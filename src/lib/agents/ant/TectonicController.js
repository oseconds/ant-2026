import { AntAgent, ANT_MAX_TURN_RATE } from './AntAgent.js';
import { LocalOccupancy } from './LocalOccupancy.js';
import { PheromoneField } from './PheromoneField.js';
import { GaitController } from './GaitController.js';
import { BodyPoseController, gasterRearPoint } from './BodyPoseController.js';
import { GasterDeposition } from './GasterDeposition.js';
import { TectonicCrustField } from './TectonicCrustField.js';
import { TectonicSolver } from '../../audio/TectonicSolver.js';

const STEP_MS = 1000 / 60;
const MAX_FRAME_GAP_MS = 100;
const TAU = Math.PI * 2;
const TRAIL_HALF_SATURATION = 0.035;
const TRAIL_RESPONSE_EXPONENT = 3;
const TRAIL_SCORE_GAIN = 2.8;
const DECISION_TEMPERATURE = 0.85;
const MIN_EXPLORATION_PROBABILITY = 0.04;
const SENSOR_OFFSETS = [-1, -0.5, 0, 0.5, 1];
const LOCAL_SENSOR_DISTANCES = [0.016, 0.028];
const LOCAL_SENSOR_HALF_WIDTH = 0.009;
const LOCAL_BAND_HALF_WIDTH = 0.003;
const LOCAL_STEERING_LIMIT = 0.45;
const LOCAL_TRAIL_HALF_SATURATION = 0.018;
const LOCAL_TURN_DAMPING = 0.65;
const ADHERENCE_RISE_SECONDS = 0.25;
const ADHERENCE_FADE_SECONDS = 1.8;
const ADHERENCE_HEADING_WEIGHT = 0.82;
const ADHERENCE_DIRECTION_SCORE = 3;
const DEPOSITION_BASELINE = 0.5;
const DEPOSITION_ADHERENCE_EXPONENT = 2;
const SEPARATION_ACCELERATION = 0.003;
const HESITATION_SPEED_RATIO = 0.05;
const MATERIAL_SYNC_INTERVAL_TICKS = 15;
const ARENA_MARGIN = 0.055;
const SPAWN_INTERVAL_MS = 550;

const DEFAULT_STATE = Object.freeze({
  model: 'antTectonic',
  population: { count: 24 },
  pheromone: {
    halfLifeSeconds: 15,
    amountPerUnitDistance: 4.5,
    radius: 0.0045,
    reinforcementGain: 5,
    depositionMode: 'dab'
  },
  behavior: { sensorDistance: 0.042, sensorWidth: 0.014, bodyRadius: 0.006 },
  tectonic: {
    avalancheTransfer: 0.72,
    strainGain: 1.0,
    fatigueGain: 1.0,
    vibToAntGain: 1.0,
    piezoDesorptionGain: 1.6,
    vitalityFatigueEnabled: true,
    cleavageCutEnabled: true,
    scarChannelGain: 1.0,
    quakeAudioEnabled: false,
    boundaryMode: 'open'
  }
});

/**
 * Free-exploration Cleavage-Shard Piezo-Tectonic ant world:
 * - Configurable open-exit perimeter or reflective arena
 * - Directional 2x2 cleavage cuts dividing continuous sintered plates into stiff resonant shards
 * - Piezo-chemical pheromone desorption under sustained vibration
 * - Vibrational arousal & vitality exhaustion cycles + anisotropic crack channeling
 */
export class TectonicController {
  constructor({
    state,
    random = Math.random,
    fieldFactory = (options) => new PheromoneField(options),
    gaitController = new GaitController(),
    bodyPoseController = new BodyPoseController(),
    gasterDeposition = null,
    tectonicField = null,
    worldSolver = null,
    audioBridge = null
  } = {}) {
    this.state = normalizeState(state || {});
    this.random = random;
    this.fieldFactory = fieldFactory;
    this.listeners = new Set();
    this.destroyed = false;
    this.initialized = false;
    this.running = false;
    this.lastFrameTimestamp = null;
    this.accumulatorMs = 0;
    this.simulationTimeMs = 0;
    this.tickCount = 0;
    this.nextSpawnTimeMs = null;
    this.nextAgentId = 1;
    this.totalSpawned = 0;
    this.totalRetired = 0;
    this.totalExitedEdges = 0;
    this.agents = [];
    this.field = null;
    this.occupancy = new LocalOccupancy();
    this.gaitController = gaitController;
    this.bodyPoseController = bodyPoseController;
    this.gasterDeposition = gasterDeposition || new GasterDeposition({ mode: this.state.pheromone.depositionMode });
    this.tectonicField = tectonicField || new TectonicCrustField({
      avalancheTransfer: this.state.tectonic.avalancheTransfer,
      strainGain: this.state.tectonic.strainGain,
      fatigueGain: this.state.tectonic.fatigueGain,
      cleavageCutEnabled: this.state.tectonic.cleavageCutEnabled
    });
    this.worldSolver = worldSolver || new TectonicSolver();
    this.energyBuffer40 = new Float32Array(40 * 40);
    this.lastMaterialSyncTick = -MATERIAL_SYNC_INTERVAL_TICKS;
    this.lastMaterialGrid40 = this.tectonicField.deriveMaterialGrid40();
    this.audioBridge = audioBridge;
    this.blockedFrames = 0;
    this.totalTravel = 0;
    this.arousalTriggeredJumps = 0;
  }

  async init() {
    this.assertAlive();
    if (this.initialized) return this;
    this.field = this.fieldFactory({ decayHalfLifeSeconds: this.state.pheromone.halfLifeSeconds });
    this.lastMaterialGrid40 = this.tectonicField.deriveMaterialGrid40();
    this.worldSolver.updateMaterial(this.lastMaterialGrid40);
    this.audioBridge?.syncMaterial?.(this.lastMaterialGrid40, this.tectonicField.revision);
    this.initialized = true;
    this.running = true;
    for (let i = 0; i < Math.min(8, this.state.population.count); i += 1) {
      this.spawnNextAnt(true);
    }
    if (this.agents.length < this.state.population.count) {
      this.nextSpawnTimeMs = this.simulationTimeMs + SPAWN_INTERVAL_MS;
    }
    this.emit('update');
    return this;
  }

  getState() { return structuredClone(this.state); }

  getSnapshot() {
    let speedSum = 0;
    let arousalSum = 0;
    let vitalitySum = 0;
    const agents = this.agents.map((agent) => {
      speedSum += Math.hypot(agent.vx, agent.vy);
      arousalSum += agent.arousal ?? 0;
      vitalitySum += agent.vitality ?? 1;
      return {
        ...agent.getSnapshot(),
        arousal: agent.arousal ?? 0,
        vitality: agent.vitality ?? 1,
        gait: this.gaitController.getSnapshot(agent),
        bodyPose: this.bodyPoseController.getSnapshot(agent)
      };
    });
    const field = this.field?.getSnapshot() || {
      width: 0, height: 0, values: new Float32Array(), maxValue: 0, nodeSum: 0, reconstructedIntegral: 0
    };
    const tectonic = this.tectonicField.getSnapshot();
    const n = agents.length || 1;
    return {
      state: this.getState(),
      status: this.running ? 'active' : 'stopped',
      agents,
      pheromone: field,
      tectonic,
      vibration: {
        grid: this.worldSolver.grid,
        displacement: this.worldSolver.cur.slice(),
        nonFinite: this.worldSolver.nonFinite,
        maxOutputAbs: this.worldSolver.maxOutputAbs,
        outputL: this.worldSolver.outputL,
        outputR: this.worldSolver.outputR
      },
      audio: {
        enabled: this.audioBridge?.enabled ?? false,
        loading: this.audioBridge?.loading ?? false,
        error: this.audioBridge?.error ?? null,
        volume: this.audioBridge?.volume ?? 1,
        diagnostics: this.audioBridge?.getDiagnostics?.() ?? null
      },
      analysis: {
        population: agents.length,
        totalSpawned: this.totalSpawned,
        totalRetired: this.totalRetired,
        totalExitedEdges: this.totalExitedEdges,
        meanSpeed: agents.length ? speedSum / agents.length : 0,
        meanArousal: agents.length ? arousalSum / n : 0,
        meanVitality: agents.length ? vitalitySum / n : 1,
        blockedFrames: this.blockedFrames,
        totalTravel: this.totalTravel,
        arousalTriggeredJumps: this.arousalTriggeredJumps,
        pheromoneNodeSum: field.nodeSum,
        pheromoneReconstructedIntegral: field.reconstructedIntegral,
        simulationTimeMs: this.simulationTimeMs,
        tectonicStats: tectonic.stats
      }
    };
  }

  subscribe(listener) {
    this.assertAlive();
    if (typeof listener !== 'function') throw new TypeError('Listener must be a function.');
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  update(timestampMs) {
    if (this.destroyed || !this.initialized || !this.running || !Number.isFinite(timestampMs)) return false;
    if (this.lastFrameTimestamp === null) {
      this.lastFrameTimestamp = timestampMs;
      return false;
    }
    const elapsed = Math.max(0, Math.min(MAX_FRAME_GAP_MS, timestampMs - this.lastFrameTimestamp));
    this.lastFrameTimestamp = timestampMs;
    this.accumulatorMs += elapsed;
    let steps = 0;
    while (this.accumulatorMs + 1e-9 >= STEP_MS) {
      this.accumulatorMs -= STEP_MS;
      this.tick(STEP_MS / 1000);
      steps += 1;
    }
    if (steps) this.emit('update');
    return steps > 0;
  }

  configure(patch = {}) {
    this.assertAlive();
    this.state = normalizeState(mergeState(this.state, patch));
    this.tectonicField.config.avalancheTransfer = this.state.tectonic.avalancheTransfer;
    this.tectonicField.config.strainGain = this.state.tectonic.strainGain;
    this.tectonicField.config.fatigueGain = this.state.tectonic.fatigueGain;
    this.tectonicField.config.cleavageCutEnabled = this.state.tectonic.cleavageCutEnabled;
    const target = this.state.population.count;
    if (this.agents.length > target) {
      for (const a of this.agents.slice(target)) {
        this.applyDeposits(this.gasterDeposition.retire(a.id,
          this.bodyPoseController.getSnapshot(a)?.gasterRear || gasterRearPoint(a)));
      }
      this.totalRetired += this.agents.length - target;
      this.agents.length = target;
      this.gaitController.retain?.(this.agents.map((a) => a.id));
      this.bodyPoseController.retain(this.agents.map((a) => a.id));
      this.gasterDeposition.retain(this.agents.map((a) => a.id));
    }
    if (this.agents.length < target && this.nextSpawnTimeMs === null && this.running) {
      this.nextSpawnTimeMs = this.simulationTimeMs + SPAWN_INTERVAL_MS;
    }
    this.emit('update');
    return this.getState();
  }

  stop() {
    this.audioBridge?.stop();
    if (this.destroyed || !this.initialized || !this.running) return false;
    this.running = false;
    this.nextSpawnTimeMs = null;
    this.lastFrameTimestamp = null;
    this.accumulatorMs = 0;
    this.emit('update');
    return true;
  }

  strike() { return false; }
  setPickup() { return false; }

  async setAudioEnabled(enabled) {
    this.assertAlive();
    if (!this.audioBridge) return false;
    this.audioBridge.syncMaterial(this.lastMaterialGrid40, this.tectonicField.revision);
    const pending = this.audioBridge.setEnabled(Boolean(enabled));
    this.emit('update');
    try { return await pending; }
    finally { this.emit('update'); }
  }

  setAudioVolume(volume) {
    this.assertAlive();
    if (!this.audioBridge) return false;
    const res = this.audioBridge.setVolume(volume);
    this.emit('update');
    return res;
  }

  requestAudioDiagnostics() { return this.audioBridge?.requestDiagnostics?.() ?? false; }

  async destroy() {
    if (this.destroyed) return;
    this.running = false;
    this.destroyed = true;
    this.initialized = false;
    this.listeners.clear();
    this.agents = [];
    this.field?.clear();
    this.gaitController.reset?.();
    this.bodyPoseController.reset();
    this.gasterDeposition.reset();
    this.tectonicField.reset();
    this.worldSolver.clearVibration();
    await this.audioBridge?.destroy();
  }

  tick(dt) {
    if (this.destroyed || !this.initialized || !this.running || !Number.isFinite(dt) || dt <= 0) return;
    const current = this.agents;
    const vibGain = this.state.tectonic.vibToAntGain;
    const fatigueEnabled = this.state.tectonic.vitalityFatigueEnabled;

    // 1. Update internal arousal (from fast vibration) and vitality (effort vs rest)
    for (const agent of current) {
      const { fast } = this.tectonicField.sampleVibrationAt(agent.x, agent.y);
      const speedNorm = clamp01(Math.hypot(agent.vx, agent.vy) / 0.12);
      const stim = clamp01(vibGain * Math.max(0, fast - 0.03) * 2.4);
      const prevArousal = agent.arousal ?? 0;
      if (stim > prevArousal) {
        agent.arousal = clamp01(prevArousal + (stim - prevArousal) * (1 - Math.exp(-dt / 0.14)));
        if (prevArousal < 0.25 && agent.arousal >= 0.25) this.arousalTriggeredJumps += 1;
      } else {
        agent.arousal = clamp01(prevArousal * Math.exp(-dt / 1.4));
      }

      if (fatigueEnabled) {
        const vit = agent.vitality ?? 1;
        const drain = (0.015 + 0.030 * agent.arousal) * speedNorm;
        const recover = 0.036 * (1 - 0.7 * speedNorm);
        agent.vitality = clamp01(vit + (recover - drain) * dt);
        if (agent.vitality < 0.18) agent.resting = true;
        else if (agent.vitality > 0.50) agent.resting = false;
      } else {
        agent.vitality = 1;
        agent.resting = false;
      }
      agent.ageSec = (agent.ageSec ?? 0) + dt;
    }

    const integrities = current.map((a) => this.tectonicField.sampleIntegrityAt(a.x, a.y));
    const cleavages = current.map((a) => this.tectonicField.sampleCleavageAt(a.x, a.y));
    const reflectiveBoundary = this.state.tectonic.boundaryMode === 'reflective';
    const scarGain = this.state.tectonic.scarChannelGain ?? 0;
    const previousRear = current.map((a) => this.bodyPoseController.getSnapshot(a)?.gasterRear || gasterRearPoint(a));
    const sensed = current.map((a, idx) => this.occupancy.sense(a, current, 1 + 0.35 * integrities[idx]));

    this.tectonicField.relax(dt);
    this.field.decay(dt);

    // 2. Piezo-chemical pheromone desorption: intense slow vibration destabilizes old trails
    const piezoGain = this.state.tectonic.piezoDesorptionGain;
    if (piezoGain > 0 && this.field) {
      const FW = this.field.width, FH = this.field.height;
      const SW = this.tectonicField.solverGrid;
      const slow = this.tectonicField.vibSlow;
      const vals = this.field.values;
      for (let fy = 0; fy < FH; fy += 1) {
        const sy = Math.min(SW - 1, Math.floor((fy * SW) / FH));
        const row = fy * FW;
        const srow = sy * SW;
        for (let fx = 0; fx < FW; fx += 1) {
          const sx = Math.min(SW - 1, Math.floor((fx * SW) / FW));
          const vs = slow[srow + sx];
          if (vs > 0.015) {
            vals[row + fx] *= Math.exp(-dt * piezoGain * vs * 0.45);
          }
        }
      }
    }

    const localTrails = current.map((a) => this.senseLocalTrail(a));
    for (let i = 0; i < current.length; i += 1) {
      this.updateIntention(current[i], current, sensed[i], dt, localTrails[i]);
    }

    const displacements = current.map((agent, i) => {
      const info = sensed[i];
      const integrity = integrities[i];
      const cl = cleavages[i];
      const arousal = agent.arousal ?? 0;
      const separationMagnitude = Math.hypot(info.separationX, info.separationY);
      const localTurn = clamp(
        localTrails[i].steering * (0.35 + 0.65 * agent.trailAdherence)
        - clamp(agent.angularVelocity, -2.2, 2.2) * LOCAL_TURN_DAMPING * agent.trailAdherence,
        -LOCAL_STEERING_LIMIT, LOCAL_STEERING_LIMIT
      );
      let targetHeading = blendAngle(agent.intentHeading, agent.heading,
        agent.trailAdherence * ADHERENCE_HEADING_WEIGHT) + localTurn;

      // Smooth boundary turning force applies ONLY in reflective arena mode
      if (reflectiveBoundary) {
        const bTurn = boundaryRepulsionVector(agent.x, agent.y);
        if (bTurn.mag > 0) {
          targetHeading = blendAngle(targetHeading, bTurn.angle, Math.min(0.85, bTurn.mag));
        }
      }

      // Irreversible cleaved-seam channeling: subtle physical deflection along crack tangent when hitting steep ridge
      let crossCleavage = 0;
      if (scarGain > 0 && cl.lMax > 0.08) {
        const hx = Math.cos(agent.heading), hy = Math.sin(agent.heading);
        crossCleavage = Math.abs(hx * cl.nx + hy * cl.ny);
        let tx = -cl.ny, ty = cl.nx;
        if (hx * tx + hy * ty < 0) { tx = -tx; ty = -ty; }
        targetHeading = blendAngle(targetHeading, Math.atan2(ty, tx),
          clamp(scarGain * 0.28 * cl.lMax * crossCleavage, 0, 0.40));
      }

      if (separationMagnitude > 0.03) {
        targetHeading = blendAngle(targetHeading, Math.atan2(info.separationY, info.separationX),
          Math.min(0.66, separationMagnitude * 0.34));
      }
      if (info.frontCrowding > 0.12 && Math.abs(info.leftCrowding - info.rightCrowding) > 0.02) {
        const side = info.leftCrowding < info.rightCrowding ? -1 : 1;
        targetHeading = blendAngle(targetHeading, agent.heading + side * 0.42, Math.min(0.58, info.frontCrowding * 0.6));
      }
      agent.turnToward(targetHeading, dt, ANT_MAX_TURN_RATE * (1 - 0.30 * integrity) * (1 + 0.25 * arousal));

      let desiredSpeed = agent.personality.preferredSpeed * (0.62 + 0.32 * (Math.sin(agent.speedPhase) + 1) * 0.5);
      desiredSpeed *= (1 - info.frontCrowding) ** 2;
      desiredSpeed *= 1 - Math.min(0.45, separationMagnitude * 0.1);
      desiredSpeed = Math.min(desiredSpeed, info.followingSpeedLimit);
      if (agent.hesitationRemaining > 0) desiredSpeed *= HESITATION_SPEED_RATIO;
      if (agent.resting) desiredSpeed *= 0.12;
      else desiredSpeed *= (1 - 0.08 * integrity) * (1 + 0.55 * arousal);
      if (scarGain > 0 && cl.lMax > 0.08) {
        desiredSpeed *= 1 - clamp(scarGain * 0.34 * cl.lMax * crossCleavage, 0, 0.42);
      }

      agent.targetSpeed = desiredSpeed;
      agent.accelerateToward(desiredSpeed, dt);
      agent.vx += info.separationX * SEPARATION_ACCELERATION * dt;
      agent.vy += info.separationY * SEPARATION_ACCELERATION * dt;
      const movement = {
        x: clamp(agent.vx * dt, -0.008, 0.008),
        y: clamp(agent.vy * dt, -0.008, 0.008)
      };
      movement.depositionMultiplier = (DEPOSITION_BASELINE * (0.75 + 0.25 * localTrails[i].strength)
        + this.state.pheromone.reinforcementGain * agent.trailAdherence ** DEPOSITION_ADHERENCE_EXPONENT)
        * (1 + 0.85 * arousal);
      return movement;
    });

    const collisionScales = this.occupancy.constrainDisplacements(current, displacements);
    const survivors = [];
    const pheromoneSampler = (x, y) => this.field.sample(x, y);

    for (let i = 0; i < current.length; i += 1) {
      const agent = current[i];
      const d = displacements[i];
      const scale = collisionScales[i];
      if (scale < 0.999) {
        this.blockedFrames += 1;
        agent.vx *= scale;
        agent.vy *= scale;
      }
      const from = { x: agent.x, y: agent.y };
      let nextX = agent.x + d.x * scale;
      let nextY = agent.y + d.y * scale;
      let exiting = false;
      if (reflectiveBoundary) {
        nextX = clamp(nextX, 0.015, 0.985);
        nextY = clamp(nextY, 0.015, 0.985);
      } else {
        exiting = nextX < 0 || nextX > 1 || nextY < 0 || nextY > 1;
      }
      agent.x = nextX;
      agent.y = nextY;
      const to = exiting ? observedSegmentEnd(from, agent) : { x: agent.x, y: agent.y };
      const travelled = Math.hypot(to.x - from.x, to.y - from.y);
      this.totalTravel += travelled;

      this.bodyPoseController.advance(agent, dt, localTrails[i]);
      const rear = this.bodyPoseController.getSnapshot(agent)?.gasterRear || gasterRearPoint(agent);
      this.applyDeposits(this.gasterDeposition.advance(agent.id, travelled, previousRear[i], rear,
        this.state.pheromone.amountPerUnitDistance * d.depositionMultiplier));

      const contacts = this.gaitController.advance(agent, travelled, dt, this.simulationTimeMs + dt * 1000, { from, to });
      const speed = travelled / dt;
      for (const event of contacts) {
        const responses = this.tectonicField.applyFootContact(event, {
          heading: agent.heading, speed, arousal: agent.arousal ?? 0, pheromoneSampler
        });
        this.routeFootToSolver(this.worldSolver, event, responses);
        this.emit('foot-contact', event);
        try {
          const delivered = this.audioBridge?.handleFootContact(event, { responses });
          void Promise.resolve(delivered).catch((err) => this.emit('error', { message: err.message }));
        } catch (err) { this.emit('error', { message: err.message }); }
      }

      // Natural lifecycle turnover or open-perimeter boundary departure
      if (exiting || (agent.ageSec ?? 0) >= (agent.maxLifeSec ?? 95)) {
        if (exiting) this.totalExitedEdges += 1;
        this.applyDeposits(this.gasterDeposition.retire(agent.id, rear));
      } else {
        agent.speedPhase = wrapAngle(agent.speedPhase + dt * TAU / agent.speedCycle);
        survivors.push(agent);
      }
    }

    const retired = current.length - survivors.length;
    if (retired) {
      this.agents = survivors;
      this.totalRetired += retired;
      this.gaitController.retain?.(survivors.map((a) => a.id));
      this.bodyPoseController.retain(survivors.map((a) => a.id));
      this.gasterDeposition.retain(survivors.map((a) => a.id));
    }

    this.simulationTimeMs += dt * 1000;
    this.tickCount += 1;

    // 3. Stick-slip tectonic avalanches -> cleave tensor updates (and optional dipole audio impulses)
    const quakes = this.tectonicField.advanceTectonics(this.simulationTimeMs);
    if (this.state.tectonic.quakeAudioEnabled) {
      for (const q of quakes) {
        this.worldSolver.applyQuakeDipole(q);
        this.audioBridge?.handleQuake?.(q);
      }
    }

    // 4. Advance physical PDE + fast/slow acoustic vibration envelopes
    this.worldSolver.stepSimulationTick(dt);
    this.worldSolver.computeEnergyField40(this.energyBuffer40);
    this.tectonicField.advanceVibration(this.energyBuffer40, dt);

    if (this.tickCount - this.lastMaterialSyncTick >= MATERIAL_SYNC_INTERVAL_TICKS) {
      this.lastMaterialSyncTick = this.tickCount;
      this.lastMaterialGrid40 = this.tectonicField.deriveMaterialGrid40();
      this.worldSolver.updateMaterial(this.lastMaterialGrid40);
      this.audioBridge?.syncMaterial?.(this.lastMaterialGrid40, this.tectonicField.revision);
    }

    if (this.agents.length < this.state.population.count) {
      if (this.nextSpawnTimeMs === null) this.nextSpawnTimeMs = this.simulationTimeMs + SPAWN_INTERVAL_MS;
      else if (this.simulationTimeMs + 1e-9 >= this.nextSpawnTimeMs) this.spawnNextAnt(false);
    }
  }

  routeFootToSolver(solver, event, responses) {
    const strength = Number(event?.strength);
    if (!Number.isFinite(strength) || strength <= 0 || !responses?.length) return;
    const base = Math.min(0.06, strength) / Math.sqrt(responses.length);
    const norm = Math.sqrt(responses.reduce((s, r) => s + (r.strengthTransfer ?? 1) ** 2, 0));
    const scale = Math.min(1, Math.sqrt(responses.length) / Math.max(norm, 1e-9));
    for (const r of responses) {
      solver.applyFootStrike({
        position: r.position,
        strength: base * (r.strengthTransfer ?? 1) * scale,
        footprintRadius: r.footprintRadius ?? 0.014,
        hardness: r.hardness ?? 0.2
      });
    }
  }

  spawnNextAnt(spreadInit = false) {
    if (this.destroyed || !this.initialized || !this.running || this.agents.length >= this.state.population.count) {
      this.nextSpawnTimeMs = null;
      return false;
    }
    const radius = this.state.behavior.bodyRadius;
    const isReflective = this.state.tectonic.boundaryMode === 'reflective';
    const center = { x: 0.5, y: 0.5 };
    const spawnR = spreadInit ? 0.26 : 0.06;
    for (let attempt = 0; attempt < 16; attempt += 1) {
      let x;
      let y;
      let heading;
      if (isReflective) {
        const ang = this.random() * TAU;
        const r = Math.sqrt(this.random()) * spawnR;
        x = clamp(center.x + Math.cos(ang) * r, 0.08, 0.92);
        y = clamp(center.y + Math.sin(ang) * r, 0.08, 0.92);
        heading = -Math.PI + TAU * this.random();
      } else if (spreadInit) {
        x = 0.12 + 0.76 * this.random();
        y = 0.12 + 0.76 * this.random();
        heading = -Math.PI + TAU * this.random();
      } else {
        const edge = Math.floor(this.random() * 4);
        const tangentPos = 0.12 + 0.76 * this.random();
        let inwardNormal = 0;
        if (edge === 0) {
          x = 0.025;
          y = tangentPos;
          inwardNormal = 0;
        } else if (edge === 1) {
          x = 0.975;
          y = tangentPos;
          inwardNormal = Math.PI;
        } else if (edge === 2) {
          x = tangentPos;
          y = 0.025;
          inwardNormal = Math.PI * 0.5;
        } else {
          x = tangentPos;
          y = 0.975;
          inwardNormal = -Math.PI * 0.5;
        }
        const rawHeading = inwardNormal + (this.random() * 2 - 1) * 0.55;
        heading = Math.atan2(Math.sin(rawHeading), Math.cos(rawHeading));
      }
      if (this.agents.some((a) => Math.hypot(x - a.x, y - a.y) < radius + a.radius + 0.004)) continue;
      const agent = new AntAgent({
        id: 'tant-' + this.nextAgentId++,
        x, y, radius, random: this.random, heading
      });
      agent.arousal = 0;
      agent.vitality = 0.75 + 0.25 * this.random();
      agent.resting = false;
      agent.ageSec = 0;
      agent.maxLifeSec = 75 + 45 * this.random();
      this.agents.push(agent);
      this.totalSpawned += 1;
      const intervalMs = isReflective ? SPAWN_INTERVAL_MS : 260;
      if (this.agents.length < this.state.population.count) this.nextSpawnTimeMs = this.simulationTimeMs + intervalMs;
      else this.nextSpawnTimeMs = null;
      return true;
    }
    this.nextSpawnTimeMs = this.simulationTimeMs + 120;
    return false;
  }

  applyDeposits(deposits) {
    for (const d of deposits) {
      const radius = this.state.pheromone.radius;
      if (d.type === 'point') this.field?.depositPoint(d.position, { amount: d.amount, radius });
      else this.field?.depositSegment(d.from, d.to, { amountPerUnitDistance: d.amountPerUnitDistance, radius });
    }
  }

  updateIntention(agent, agents, occupancy, dt, localTrail) {
    this.updateTrailAdherence(agent, localTrail, dt);
    const persistence = Math.max(agent.trailConfidence, agent.trailAdherence);
    agent.decisionRemaining -= dt;
    agent.committedRemaining -= dt;
    agent.inspectionRemaining -= dt;
    agent.hesitationRemaining = Math.max(0, agent.hesitationRemaining - dt * (1 + (agent.arousal ?? 0)));
    if (agent.inspectionRemaining <= 0) {
      agent.inspectionRemaining = 1.2 + this.random() * 2.4;
      if (this.random() < 0.20 && (agent.arousal ?? 0) < 0.35) {
        agent.intentHeading = wrapAngle(agent.intentHeading + (this.random() * 2 - 1) * 0.24 * (1 - 0.8 * persistence));
        agent.hesitationRemaining = Math.max(agent.hesitationRemaining, 0.6 + this.random() * 0.7);
      }
    }
    const blocked = occupancy.frontCrowding > 0.25;
    const newlyBlocked = blocked && !agent.wasBlocked;
    agent.wasBlocked = blocked;
    if (agent.decisionRemaining > 0 && agent.committedRemaining > 0 && !newlyBlocked) return;

    const offsets = [-0.92, -0.47, 0, 0.47, 0.92];
    const options = offsets.map((offset) => {
      const jitter = 0.12 * (1 - 0.8 * persistence);
      const heading = wrapAngle(agent.heading + offset + (this.random() - 0.5) * jitter);
      const distance = this.state.behavior.sensorDistance;
      const trail = trailResponse(this.senseTrail(agent, heading));
      const crowding = this.occupancy.crowdingInDirection(agent, agents, heading, distance * 1.45);
      return { heading, offset, trail, crowding };
    });

    agent.trailConfidence = Math.max(...options.map((o) => o.trail)) - Math.min(...options.map((o) => o.trail));
    const confidence = Math.max(agent.trailConfidence, agent.trailAdherence);
    const exploration = Math.max(MIN_EXPLORATION_PROBABILITY,
      clamp01(agent.personality.exploration * (1.2 - confidence) + 0.14 * (agent.arousal ?? 0)));
    const evidenceDuration = 0.8 + 0.2 * localTrail.strength;
    agent.decisionRemaining = (0.25 + this.random() * 0.42) * (1 + 0.35 * confidence) * evidenceDuration;
    agent.committedRemaining = (0.3 + this.random() * 0.9) * evidenceDuration;

    for (const option of options) {
      option.score = option.trail * agent.personality.pheromoneSensitivity * TRAIL_SCORE_GAIN
        - option.crowding * 3.2
        + (Math.cos(option.offset) - 1) * confidence * 0.55
        + (Math.cos(option.offset) - 1) * agent.trailAdherence * ADHERENCE_DIRECTION_SCORE
        + (this.random() - 0.5) * 0.42 * (1 - 0.85 * confidence);
    }
    const chosen = this.random() < exploration
      ? options[Math.floor(this.random() * options.length)]
      : weightedChoice(options, this.random, DECISION_TEMPERATURE * (1 - 0.4 * confidence));
    agent.intentHeading = chosen.heading;
  }

  senseTrail(agent, heading) {
    const { sensorDistance, sensorWidth } = this.state.behavior;
    const x = agent.x + Math.cos(heading) * sensorDistance;
    const y = agent.y + Math.sin(heading) * sensorDistance;
    const nx = -Math.sin(heading), ny = Math.cos(heading);
    let signal = 0;
    for (const offset of SENSOR_OFFSETS) {
      const w = 1 - Math.abs(offset) * 0.45;
      const sx = x + nx * sensorWidth * offset, sy = y + ny * sensorWidth * offset;
      if (sx < 0 || sx > 1 || sy < 0 || sy > 1) continue;
      signal = Math.max(signal, this.field.sample(sx, sy) * w);
    }
    return signal;
  }

  senseLocalTrail(agent) {
    const dx = Math.cos(agent.heading), dy = Math.sin(agent.heading);
    const nx = -dy, ny = dx;
    const profiles = LOCAL_SENSOR_DISTANCES.map((dist) => [-1, 0, 1].map((side) => {
      const x = agent.x + dx * dist + nx * LOCAL_SENSOR_HALF_WIDTH * side;
      const y = agent.y + dy * dist + ny * LOCAL_SENSOR_HALF_WIDTH * side;
      return [-1, 0, 1].reduce((sig, off) => {
        const sx = x + nx * LOCAL_BAND_HALF_WIDTH * off;
        const sy = y + ny * LOCAL_BAND_HALF_WIDTH * off;
        if (sx < 0 || sx > 1 || sy < 0 || sy > 1) return sig;
        return sig + this.field.sample(sx, sy) * (off === 0 ? 0.5 : 0.25);
      }, 0);
    }));
    const [left, center, right] = profiles[0].map((v, i) => (v + profiles[1][i]) * 0.5);
    const peaks = profiles.map((p) => Math.max(...p));
    const strength = trailResponse(Math.sqrt(peaks[0] * peaks[1]), LOCAL_TRAIL_HALF_SATURATION);
    const coherence = Math.min(...profiles.map((p) => {
      const peak = Math.max(...p), floor = Math.min(...p);
      const split = Math.max(0, Math.min(p[0], p[2]) - p[1]);
      return (peak - floor) / (peak + 1e-9) * (1 - split / (peak + 1e-9));
    }));
    const balance = (right - left) / (left + center + right + 1e-9);
    return { left, center, right, strength, coherence, steering: LOCAL_STEERING_LIMIT * balance * strength };
  }

  updateTrailAdherence(agent, localTrail, dt) {
    const target = clamp(localTrail.strength * localTrail.coherence, 0, 1);
    const previous = agent.trailAdherence;
    const sec = target > previous ? ADHERENCE_RISE_SECONDS : ADHERENCE_FADE_SECONDS;
    agent.trailAdherence = clamp(previous + (target - previous) * -Math.expm1(-dt / sec), 0, 1);
  }

  assertAlive() { if (this.destroyed) throw new Error('TectonicController has been destroyed.'); }
  emit(type, payload) {
    if (this.destroyed || this.listeners.size === 0) return;
    const event = { type, payload: payload === undefined ? this.getSnapshot() : payload };
    for (const listener of [...this.listeners]) listener(event);
  }
}

function boundaryRepulsionVector(x, y) {
  let rx = 0, ry = 0;
  if (x < ARENA_MARGIN) rx += (ARENA_MARGIN - x) / ARENA_MARGIN;
  else if (x > 1 - ARENA_MARGIN) rx -= (x - (1 - ARENA_MARGIN)) / ARENA_MARGIN;
  if (y < ARENA_MARGIN) ry += (ARENA_MARGIN - y) / ARENA_MARGIN;
  else if (y > 1 - ARENA_MARGIN) ry -= (y - (1 - ARENA_MARGIN)) / ARENA_MARGIN;
  const mag = Math.hypot(rx, ry);
  return { mag, angle: mag > 0 ? Math.atan2(ry, rx) : 0 };
}

function normalizeState(input) {
  const s = mergeState(DEFAULT_STATE, input);
  s.model = 'antTectonic';
  s.population.count = Math.round(clampFinite(s.population.count, 4, 80, DEFAULT_STATE.population.count));
  s.pheromone.halfLifeSeconds = clampFinite(s.pheromone.halfLifeSeconds, 0.5, 120, DEFAULT_STATE.pheromone.halfLifeSeconds);
  s.pheromone.amountPerUnitDistance = clampFinite(s.pheromone.amountPerUnitDistance, 0.1, 30, DEFAULT_STATE.pheromone.amountPerUnitDistance);
  s.pheromone.radius = clampFinite(s.pheromone.radius, 0.002, 0.04, DEFAULT_STATE.pheromone.radius);
  s.pheromone.reinforcementGain = clampFinite(s.pheromone.reinforcementGain, 0, 5, DEFAULT_STATE.pheromone.reinforcementGain);
  if (!['dab', 'continuous'].includes(s.pheromone.depositionMode)) s.pheromone.depositionMode = 'dab';
  s.tectonic.avalancheTransfer = clampFinite(s.tectonic.avalancheTransfer, 0, 1.5, 0.72);
  s.tectonic.strainGain = clampFinite(s.tectonic.strainGain, 0, 5, 1.0);
  s.tectonic.fatigueGain = clampFinite(s.tectonic.fatigueGain, 0, 10, 1.0);
  s.tectonic.vibToAntGain = clampFinite(s.tectonic.vibToAntGain, 0, 6, 1.0);
  s.tectonic.piezoDesorptionGain = clampFinite(s.tectonic.piezoDesorptionGain, 0, 12, 1.6);
  s.tectonic.vitalityFatigueEnabled = s.tectonic.vitalityFatigueEnabled !== false;
  s.tectonic.cleavageCutEnabled = s.tectonic.cleavageCutEnabled !== false;
  s.tectonic.scarChannelGain = clampFinite(s.tectonic.scarChannelGain, 0, 4, 1.0);
  s.tectonic.quakeAudioEnabled = Boolean(s.tectonic.quakeAudioEnabled);
  s.tectonic.boundaryMode = s.tectonic.boundaryMode === 'reflective' ? 'reflective' : 'open';
  return s;
}

function observedSegmentEnd(from, to) {
  let fraction = 1;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx < 0) fraction = Math.min(fraction, (0 - from.x) / dx);
  else if (dx > 0) fraction = Math.min(fraction, (1 - from.x) / dx);
  if (dy < 0) fraction = Math.min(fraction, (0 - from.y) / dy);
  else if (dy > 0) fraction = Math.min(fraction, (1 - from.y) / dy);
  fraction = Math.max(0, Math.min(1, fraction));
  return { x: clamp(from.x + dx * fraction, 0, 1), y: clamp(from.y + dy * fraction, 0, 1) };
}

function mergeState(base, patch) {
  return {
    ...structuredClone(base),
    ...structuredClone(patch),
    population: { ...structuredClone(base.population), ...structuredClone(patch.population || {}) },
    pheromone: { ...structuredClone(base.pheromone), ...structuredClone(patch.pheromone || {}) },
    behavior: { ...structuredClone(base.behavior), ...structuredClone(patch.behavior || {}) },
    tectonic: { ...structuredClone(base.tectonic), ...structuredClone(patch.tectonic || {}) }
  };
}
function clampFinite(v, min, max, fallback) { const n = Number(v); return Number.isFinite(n) ? clamp(n, min, max) : fallback; }
function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }
function clamp01(v) { return Math.min(1, Math.max(0, v)); }
function trailResponse(sig, half = TRAIL_HALF_SATURATION) { const n = (sig / half) ** TRAIL_RESPONSE_EXPONENT; return n / (1 + n); }
function wrapAngle(v) { return ((v + Math.PI) % TAU + TAU) % TAU - Math.PI; }
function blendAngle(a, b, t) { return a + wrapAngle(b - a) * t; }
function weightedChoice(options, random, temp) {
  const max = Math.max(...options.map((o) => o.score));
  const w = options.map((o) => Math.exp((o.score - max) / temp));
  const total = w.reduce((s, v) => s + v, 0);
  let r = random() * total;
  for (let i = 0; i < options.length; i += 1) { r -= w[i]; if (r <= 0) return options[i]; }
  return options.at(-1);
}

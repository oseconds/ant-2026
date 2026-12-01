import { AntAgent, ANT_MAX_TURN_RATE } from './AntAgent.js';
import { LocalOccupancy } from './LocalOccupancy.js';
import { PheromoneField } from './PheromoneField.js';
import { GaitController } from './GaitController.js';
import { BodyPoseController, gasterRearPoint } from './BodyPoseController.js';
import { GasterDeposition } from './GasterDeposition.js';
import { ColonyActivation } from './ColonyActivation.js';
import { AcousticCrustField } from './AcousticCrustField.js';
import { AcousticCrustSolver } from '../../audio/AcousticCrustSolver.js';

const STEP_MS = 1000 / 60;
const MAX_FRAME_GAP_MS = 100;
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
const HESITATION_MIN_SECONDS = 0.7;
const HESITATION_RANGE_SECONDS = 0.8;
const TAU = Math.PI * 2;
const SPAWN_CENTER = { x: 0.5, y: 0.72 };
const SPAWN_RADIUS = 0.018;
const SPAWN_HEADING_SPREAD = 0.3;
const SPAWN_FLOW_INNER_RADIUS = 0.018;
const SPAWN_FLOW_OUTER_RADIUS = 0.085;
const SPAWN_FLOW_MIN_SPEED = 0.008;
const SPAWN_FLOW_MIN_ANTS = 3;
const SPAWN_FLOW_MIN_RESULTANT = 1e-9;
const SPAWN_INTERVAL_MIN_MS = 400;
const SPAWN_INTERVAL_RANGE_MS = 500;
const SPAWN_RETRY_MS = 120;
const SPAWN_PLACEMENT_ATTEMPTS = 12;
const SPAWN_CLEARANCE = 0.004;
const MATERIAL_SYNC_INTERVAL_TICKS = 15; // 4 Hz material topology sync

const DEFAULT_STATE = Object.freeze({
  model: 'antCrust',
  population: { count: 28, activationFeedback: true },
  pheromone: {
    halfLifeSeconds: 15, amountPerUnitDistance: 4.5, radius: 0.0045, reinforcementGain: 5,
    depositionMode: 'dab'
  },
  behavior: { sensorDistance: 0.042, sensorWidth: 0.014, bodyRadius: 0.006 },
  crust: {
    anisotropic: true,
    fatigueGain: 1.0,
    climateToAntGain: 0.0,
    climateToCrustGain: 0.0
  }
});

/**
 * Exploratory ANT world coupling continuous heterogeneous crust formation,
 * unified 48x48 anisotropic acoustic resonance, and optional pre-master
 * acoustic climate feedback.
 */
export class AcousticCrustController {
  constructor({
    state,
    random = Math.random,
    fieldFactory = (options) => new PheromoneField(options),
    gaitController = new GaitController(),
    bodyPoseController = new BodyPoseController(),
    gasterDeposition = null,
    crustField = null,
    worldSolver = null,
    simulatePhysicsClimate = true,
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
    this.agents = [];
    this.completedMovementSegments = [];
    this.field = null;
    this.occupancy = new LocalOccupancy();
    this.gaitController = gaitController;
    this.bodyPoseController = bodyPoseController;
    this.gasterDeposition = gasterDeposition || new GasterDeposition({ mode: this.state.pheromone.depositionMode });
    this.colonyActivation = new ColonyActivation({ ceiling: this.state.population.count, origin: SPAWN_CENTER });
    this.crustField = crustField || new AcousticCrustField({
      anisotropic: this.state.crust.anisotropic,
      fatigueGain: this.state.crust.fatigueGain,
      climateToCrustGain: this.state.crust.climateToCrustGain
    });
    this.simulatePhysicsClimate = simulatePhysicsClimate !== false;
    this.worldSolver = worldSolver || (this.simulatePhysicsClimate ? new AcousticCrustSolver() : null);
    this.energyBuffer48 = new Float32Array(48 * 48);
    this.lastMaterialSyncTick = -MATERIAL_SYNC_INTERVAL_TICKS;
    this.lastMaterialGrid48 = this.crustField.deriveMaterialGrid48();
    this.audioBridge = audioBridge;
    this.blockedFrames = 0;
    this.totalTravel = 0;
    this.hesitationTicks = 0;
  }

  async init() {
    this.assertAlive();
    if (this.initialized) return this;
    this.field = this.fieldFactory({ decayHalfLifeSeconds: this.state.pheromone.halfLifeSeconds });
    this.lastMaterialGrid48 = this.crustField.deriveMaterialGrid48();
    this.worldSolver?.updateMaterial(this.lastMaterialGrid48);
    this.audioBridge?.syncMaterial?.(this.lastMaterialGrid48, this.crustField.revision);
    this.initialized = true;
    this.running = true;
    this.spawnNextAnt();
    this.emit('update');
    return this;
  }

  getState() { return clone(this.state); }

  getSnapshot() {
    const agents = this.agents.map((agent) => ({
      ...agent.getSnapshot(),
      gait: this.gaitController.getSnapshot(agent),
      bodyPose: this.bodyPoseController.getSnapshot(agent)
    }));
    const field = this.field?.getSnapshot() || {
      width: 0, height: 0, values: new Float32Array(), maxValue: 0,
      nodeSum: 0, reconstructedIntegral: 0, totalMass: 0
    };
    let speedTotal = 0;
    for (const agent of agents) speedTotal += Math.hypot(agent.vx, agent.vy);
    const crustSnapshot = this.crustField.getSnapshot();
    return {
      state: this.getState(),
      status: this.running ? 'active' : 'stopped',
      agents,
      pheromone: field,
      crust: crustSnapshot,
      vibration: this.worldSolver ? {
        grid: this.worldSolver.grid,
        displacement: this.worldSolver.cur.slice(),
        nonFinite: this.worldSolver.nonFinite,
        maxOutputAbs: this.worldSolver.maxOutputAbs
      } : null,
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
        meanSpeed: agents.length ? speedTotal / agents.length : 0,
        blockedFrames: this.blockedFrames,
        totalTravel: this.totalTravel,
        hesitationTicks: this.hesitationTicks,
        pheromoneNodeSum: field.nodeSum,
        pheromoneReconstructedIntegral: field.reconstructedIntegral,
        simulationTimeMs: this.simulationTimeMs,
        crustStats: crustSnapshot.stats,
        colonyActivation: {
          ...this.colonyActivation.getSnapshot(),
          enabled: this.state.population.activationFeedback,
          desiredPopulation: this.state.population.activationFeedback
            ? this.colonyActivation.getSnapshot().desiredPopulation
            : this.state.population.count,
          recruitmentLimit: this.recruitmentLimit
        }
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
    this.crustField.config.anisotropic = this.state.crust.anisotropic;
    this.crustField.config.fatigueGain = this.state.crust.fatigueGain;
    this.crustField.config.climateToCrustGain = this.state.crust.climateToCrustGain;
    if (this.gasterDeposition.mode !== this.state.pheromone.depositionMode) {
      for (const agent of this.agents) {
        this.applyDeposits(this.gasterDeposition.retire(agent.id,
          this.bodyPoseController.getSnapshot(agent)?.gasterRear || gasterRearPoint(agent)));
      }
      this.gasterDeposition.mode = this.state.pheromone.depositionMode;
    }
    if (this.field) this.field.decayHalfLifeSeconds = this.state.pheromone.halfLifeSeconds;
    const retainedCount = Math.min(this.agents.length, this.state.population.count);
    for (const agent of this.agents.slice(retainedCount)) {
      this.applyDeposits(this.gasterDeposition.retire(agent.id,
        this.bodyPoseController.getSnapshot(agent)?.gasterRear || gasterRearPoint(agent)));
    }
    this.totalRetired += this.agents.length - retainedCount;
    this.agents.length = retainedCount;
    this.gaitController.retain?.(this.agents.map((a) => a.id));
    this.bodyPoseController.retain(this.agents.map((a) => a.id));
    this.gasterDeposition.retain(this.agents.map((a) => a.id));
    for (const agent of this.agents) agent.radius = this.state.behavior.bodyRadius;
    this.colonyActivation.configure({ ceiling: this.state.population.count });
    this.syncRecruitment();
    this.emit('update');
    return this.getState();
  }

  stop() {
    this.audioBridge?.stop();
    if (this.destroyed || !this.initialized || !this.running) return false;
    this.running = false;
    this.nextSpawnTimeMs = null;
    this.resetFrameClock();
    this.emit('update');
    return true;
  }

  strike() { return false; }
  setPickup() { return false; }

  async setAudioEnabled(enabled) {
    this.assertAlive();
    if (!this.audioBridge) return false;
    this.audioBridge.syncMaterial(this.lastMaterialGrid48, this.crustField.revision);
    const pending = this.audioBridge.setEnabled(Boolean(enabled));
    this.emit('update');
    try { return await pending; }
    finally { this.emit('update'); }
  }

  setAudioVolume(volume) {
    this.assertAlive();
    if (!this.audioBridge) return false;
    const result = this.audioBridge.setVolume(volume);
    this.emit('update');
    return result;
  }

  requestAudioDiagnostics() {
    return this.audioBridge?.requestDiagnostics?.() ?? false;
  }

  async destroy() {
    if (this.destroyed) return;
    this.running = false;
    this.destroyed = true;
    this.initialized = false;
    this.nextSpawnTimeMs = null;
    this.listeners.clear();
    this.agents = [];
    this.completedMovementSegments = [];
    this.field?.clear();
    this.field = null;
    this.lastFrameTimestamp = null;
    this.accumulatorMs = 0;
    this.gaitController.reset?.();
    this.bodyPoseController.reset();
    this.gasterDeposition.reset();
    this.colonyActivation.reset();
    this.crustField.reset();
    this.worldSolver?.clearVibration();
    await this.audioBridge?.destroy();
  }

  tick(dt) {
    if (this.destroyed || !this.initialized || !this.running || !Number.isFinite(dt) || dt <= 0) return;
    const current = this.agents;
    const integrities = current.map((agent) => this.crustField.sampleIntegrityAt(agent.x, agent.y));
    const climates = current.map((agent) => this.crustField.sampleClimateAt(agent.x, agent.y));
    const climateGain = this.state.crust.climateToAntGain;

    const previousRear = current.map((agent) => this.bodyPoseController.getSnapshot(agent)?.gasterRear
      || gasterRearPoint(agent));
    const sensed = current.map((agent, index) => {
      const headwayMult = 1 + 0.35 * integrities[index];
      return this.occupancy.sense(agent, current, headwayMult);
    });

    this.crustField.relax(dt);
    this.field.decay(dt);
    const localTrails = current.map((agent) => this.senseLocalTrail(agent));
    for (let index = 0; index < current.length; index += 1) {
      this.updateIntention(current[index], current, sensed[index], dt, localTrails[index], climates[index], climateGain);
    }

    const displacements = current.map((agent, index) => {
      const info = sensed[index];
      const integrity = integrities[index];
      const climate = climates[index];
      const separationMagnitude = Math.hypot(info.separationX, info.separationY);
      const steeringAngularVelocity = clamp(agent.angularVelocity, -2.2, 2.2);
      const localTurn = clamp(
        localTrails[index].steering * (0.35 + 0.65 * agent.trailAdherence)
        - steeringAngularVelocity * LOCAL_TURN_DAMPING * agent.trailAdherence,
        -LOCAL_STEERING_LIMIT,
        LOCAL_STEERING_LIMIT
      );
      let targetHeading = blendAngle(agent.intentHeading, agent.heading,
        agent.trailAdherence * ADHERENCE_HEADING_WEIGHT) + localTurn;
      if (separationMagnitude > 0.03) {
        const awayHeading = Math.atan2(info.separationY, info.separationX);
        targetHeading = blendAngle(targetHeading, awayHeading, Math.min(0.66, separationMagnitude * 0.34));
      }
      if (info.frontCrowding > 0.12 && Math.abs(info.leftCrowding - info.rightCrowding) > 0.02) {
        const side = info.leftCrowding < info.rightCrowding ? -1 : 1;
        targetHeading = blendAngle(targetHeading, agent.heading + side * 0.42,
          Math.min(0.58, info.frontCrowding * 0.6));
      }

      const turnMult = 1 - 0.38 * integrity;
      agent.turnToward(targetHeading, dt, ANT_MAX_TURN_RATE * turnMult);

      const cycle = Math.sin(agent.speedPhase);
      let desiredSpeed = agent.personality.preferredSpeed * (0.58 + 0.34 * (cycle + 1) * 0.5);
      desiredSpeed *= (1 - info.frontCrowding) ** 2;
      desiredSpeed *= 1 - Math.min(0.45, separationMagnitude * 0.1);
      desiredSpeed = Math.min(desiredSpeed, info.followingSpeedLimit);
      if (agent.hesitationRemaining > 0) {
        desiredSpeed *= HESITATION_SPEED_RATIO;
        this.hesitationTicks += 1;
      }
      desiredSpeed *= 1 - 0.10 * integrity;

      // Single bounded acoustic climate modulation (state, not command: zero heading target).
      if (climateGain > 0 && climate > 0) {
        desiredSpeed *= 1 - 0.18 * clamp01(climateGain * climate);
      } else if (climateGain < 0 && climate > 0) {
        desiredSpeed *= 1 + 0.16 * clamp01((-climateGain) * climate);
      }

      agent.targetSpeed = desiredSpeed;
      agent.accelerateToward(desiredSpeed, dt);
      agent.vx += info.separationX * SEPARATION_ACCELERATION * dt;
      agent.vy += info.separationY * SEPARATION_ACCELERATION * dt;
      const movement = {
        x: clamp(agent.vx * dt, -0.008, 0.008),
        y: clamp(agent.vy * dt, -0.008, 0.008)
      };
      movement.depositionMultiplier = DEPOSITION_BASELINE * (0.75 + 0.25 * localTrails[index].strength)
        + this.state.pheromone.reinforcementGain * agent.trailAdherence ** DEPOSITION_ADHERENCE_EXPONENT;
      return movement;
    });

    const collisionScales = this.occupancy.constrainDisplacements(current, displacements);
    const survivors = [];
    const completedMovementSegments = [];
    const pheromoneSampler = (x, y) => this.field.sample(x, y);

    for (let index = 0; index < current.length; index += 1) {
      const agent = current[index];
      const displacement = displacements[index];
      const scale = collisionScales[index];
      if (scale < 0.999) {
        this.blockedFrames += 1;
        agent.vx *= scale;
        agent.vy *= scale;
      }
      const from = { x: agent.x, y: agent.y };
      agent.x += displacement.x * scale;
      agent.y += displacement.y * scale;
      const exiting = agent.x < 0 || agent.x > 1 || agent.y < 0 || agent.y > 1;
      const to = exiting ? observedSegmentEnd(from, agent) : { x: agent.x, y: agent.y };
      const travelled = Math.hypot(to.x - from.x, to.y - from.y);
      this.totalTravel += travelled;
      const observedAgent = { ...agent, x: to.x, y: to.y };
      this.bodyPoseController.advance(observedAgent, dt, localTrails[index]);
      const rear = this.bodyPoseController.getSnapshot(observedAgent)?.gasterRear || gasterRearPoint(observedAgent);
      this.applyDeposits(this.gasterDeposition.advance(agent.id, travelled, previousRear[index], rear,
        this.state.pheromone.amountPerUnitDistance * displacement.depositionMultiplier));
      if (exiting) this.applyDeposits(this.gasterDeposition.retire(agent.id, rear));

      const contacts = this.gaitController.advance(observedAgent, travelled, dt,
        this.simulationTimeMs + dt * 1000, { from, to });
      const speed = travelled / dt;
      for (const event of contacts) {
        const responses = this.crustField.applyFootContact(event, {
          heading: agent.heading,
          speed,
          pheromoneSampler
        });
        if (this.worldSolver) {
          this.routeToSolver(this.worldSolver, event, responses);
        }
        this.emit('foot-contact', event);
        try {
          const delivered = this.audioBridge?.handleFootContact(event, { responses });
          void Promise.resolve(delivered).catch((error) => this.emit('error', { message: error.message }));
        } catch (error) {
          this.emit('error', { message: error.message });
        }
      }
      if (!exiting) {
        this.advanceBehaviorClocks(agent, dt);
        survivors.push(agent);
        completedMovementSegments.push({
          id: agent.id, from, to, dt,
          dx: to.x - from.x, dy: to.y - from.y
        });
      }
    }

    this.completedMovementSegments = completedMovementSegments;
    const retiredCount = current.length - survivors.length;
    if (retiredCount) {
      this.agents = survivors;
      this.totalRetired += retiredCount;
      this.gaitController.retain?.(survivors.map((a) => a.id));
      this.bodyPoseController.retain(survivors.map((a) => a.id));
      this.gasterDeposition.retain(survivors.map((a) => a.id));
    }

    this.simulationTimeMs += dt * 1000;
    this.tickCount += 1;

    if (this.worldSolver) {
      this.worldSolver.stepSimulationTick(dt);
      this.worldSolver.computeEnergyField48(this.energyBuffer48);
      this.crustField.advanceClimate(this.energyBuffer48, dt);
    }

    if (this.tickCount - this.lastMaterialSyncTick >= MATERIAL_SYNC_INTERVAL_TICKS) {
      this.lastMaterialSyncTick = this.tickCount;
      this.lastMaterialGrid48 = this.crustField.deriveMaterialGrid48();
      this.worldSolver?.updateMaterial(this.lastMaterialGrid48);
      this.audioBridge?.syncMaterial?.(this.lastMaterialGrid48, this.crustField.revision);
    }

    if (this.state.population.activationFeedback) this.colonyActivation.advance(this.field, dt);
    this.syncRecruitment();
    if (this.nextSpawnTimeMs !== null && this.simulationTimeMs + 1e-9 >= this.nextSpawnTimeMs) {
      this.spawnNextAnt();
    }
  }

  routeToSolver(solver, event, responses) {
    const strength = Number(event?.strength);
    if (!Number.isFinite(strength) || strength <= 0 || !responses?.length) return;
    const groupStrength = Math.min(0.055, strength);
    const perFootBase = groupStrength / Math.sqrt(responses.length);
    const norm = Math.sqrt(responses.reduce((s, r) => s + (r.strengthTransfer ?? 1) ** 2, 0));
    const scale = Math.min(1, Math.sqrt(responses.length) / Math.max(norm, 1e-9));
    for (const r of responses) {
      solver.applyStrike({
        position: r.position,
        strength: perFootBase * (r.strengthTransfer ?? 1) * scale,
        footprintRadius: r.footprintRadius ?? 0.014
      });
    }
  }

  spawnNextAnt() {
    if (this.destroyed || !this.initialized || !this.running
      || this.agents.length >= this.recruitmentLimit) {
      this.nextSpawnTimeMs = null;
      return false;
    }
    const radius = this.state.behavior.bodyRadius;
    for (let attempt = 0; attempt < SPAWN_PLACEMENT_ATTEMPTS; attempt += 1) {
      const angle = this.random() * TAU;
      const distance = Math.sqrt(this.random()) * SPAWN_RADIUS;
      const x = SPAWN_CENTER.x + Math.cos(angle) * distance;
      const y = SPAWN_CENTER.y + Math.sin(angle) * distance;
      if (this.agents.some((a) => Math.hypot(x - a.x, y - a.y) < radius + a.radius + SPAWN_CLEARANCE)) continue;
      const heading = this.spawnHeading(this.random());
      this.agents.push(new AntAgent({
        id: 'ant-' + this.nextAgentId++, x, y, radius, random: this.random, heading
      }));
      this.totalSpawned += 1;
      if (this.agents.length < this.recruitmentLimit) this.scheduleNextSpawn();
      else this.nextSpawnTimeMs = null;
      return true;
    }
    this.nextSpawnTimeMs = this.simulationTimeMs + SPAWN_RETRY_MS;
    return false;
  }

  spawnHeading(uniform) {
    const fallback = -Math.PI + TAU * uniform;
    const liveIds = new Set(this.agents.map((a) => a.id));
    const flow = measureOutgoingSpawnFlow(this.completedMovementSegments.filter((s) => liveIds.has(s.id)));
    if (!flow.available) return fallback;
    const halfSpread = Math.PI - (Math.PI - SPAWN_HEADING_SPREAD) * flow.resultant;
    return wrapAngle(flow.heading + (2 * uniform - 1) * halfSpread);
  }

  scheduleNextSpawn() {
    this.nextSpawnTimeMs = this.simulationTimeMs + SPAWN_INTERVAL_MIN_MS + this.random() * SPAWN_INTERVAL_RANGE_MS;
  }

  get recruitmentLimit() {
    return this.state.population.activationFeedback
      ? this.colonyActivation.getSnapshot().recruitmentLimit
      : this.state.population.count;
  }

  syncRecruitment() {
    if (this.agents.length >= this.recruitmentLimit) this.nextSpawnTimeMs = null;
    else if (this.initialized && this.running && this.nextSpawnTimeMs === null) this.scheduleNextSpawn();
  }

  applyDeposits(deposits) {
    for (const deposit of deposits) {
      const radius = this.state.pheromone.radius;
      if (deposit.type === 'point') this.field?.depositPoint(deposit.position, { amount: deposit.amount, radius });
      else this.field?.depositSegment(deposit.from, deposit.to, {
        amountPerUnitDistance: deposit.amountPerUnitDistance, radius
      });
    }
  }

  updateIntention(agent, agents, occupancy, dt, localTrail, climate = 0, climateGain = 0) {
    this.updateTrailAdherence(agent, localTrail, dt);
    const persistence = Math.max(agent.trailConfidence, agent.trailAdherence);
    agent.decisionRemaining -= dt;
    agent.committedRemaining -= dt;
    agent.inspectionRemaining -= dt;
    const hesitationStep = climateGain < 0 && climate > 0
      ? dt * (1 + 1.5 * clamp01((-climateGain) * climate))
      : dt;
    agent.hesitationRemaining -= hesitationStep;
    if (agent.hesitationRemaining <= 0) agent.hesitationRemaining = 0;

    if (agent.inspectionRemaining <= 0) {
      agent.inspectionRemaining = 1.2 + this.random() * 2.4;
      const baseProb = climateGain > 0
        ? clamp(0.23 + 0.25 * clamp01(climateGain * climate), 0.05, 0.65)
        : 0.23;
      if (this.random() < baseProb) {
        agent.intentHeading = wrapAngle(agent.intentHeading + signed(this.random) * 0.24 * (1 - 0.8 * persistence));
        agent.hesitationRemaining = Math.max(agent.hesitationRemaining,
          HESITATION_MIN_SECONDS + this.random() * HESITATION_RANGE_SECONDS);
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
    const climateExploreBoost = Math.abs(climateGain) * climate * 0.14;
    const exploration = Math.max(MIN_EXPLORATION_PROBABILITY,
      clamp01(agent.personality.exploration * (1.2 - confidence) + climateExploreBoost));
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
      const weight = 1 - Math.abs(offset) * 0.45;
      const sx = x + nx * sensorWidth * offset, sy = y + ny * sensorWidth * offset;
      if (sx < 0 || sx > 1 || sy < 0 || sy > 1) continue;
      signal = Math.max(signal, this.field.sample(sx, sy) * weight);
    }
    return signal;
  }

  senseLocalTrail(agent) {
    const dx = Math.cos(agent.heading), dy = Math.sin(agent.heading);
    const nx = -dy, ny = dx;
    const profiles = LOCAL_SENSOR_DISTANCES.map((distance) => [-1, 0, 1].map((side) => {
      const x = agent.x + dx * distance + nx * LOCAL_SENSOR_HALF_WIDTH * side;
      const y = agent.y + dy * distance + ny * LOCAL_SENSOR_HALF_WIDTH * side;
      return [-1, 0, 1].reduce((signal, offset) => {
        const sx = x + nx * LOCAL_BAND_HALF_WIDTH * offset;
        const sy = y + ny * LOCAL_BAND_HALF_WIDTH * offset;
        if (sx < 0 || sx > 1 || sy < 0 || sy > 1) return signal;
        return signal + this.field.sample(sx, sy) * (offset === 0 ? 0.5 : 0.25);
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
    const seconds = target > previous ? ADHERENCE_RISE_SECONDS : ADHERENCE_FADE_SECONDS;
    agent.trailAdherence = clamp(previous + (target - previous) * -Math.expm1(-dt / seconds), 0, 1);
  }

  advanceBehaviorClocks(agent, dt) {
    agent.speedPhase = wrapAngle(agent.speedPhase + dt * TAU / agent.speedCycle);
  }

  resetFrameClock() { this.lastFrameTimestamp = null; this.accumulatorMs = 0; }
  assertAlive() { if (this.destroyed) throw new Error('AcousticCrustController has been destroyed.'); }
  emit(type, payload) {
    if (this.destroyed || this.listeners.size === 0) return;
    const event = { type, payload: payload === undefined ? this.getSnapshot() : payload };
    for (const listener of [...this.listeners]) listener(event);
  }
}

function normalizeState(input) {
  const state = mergeState(DEFAULT_STATE, input);
  state.model = 'antCrust';
  state.population.count = Math.round(clampFinite(state.population.count, 8, 100, DEFAULT_STATE.population.count));
  state.population.activationFeedback = state.population.activationFeedback !== false;
  state.pheromone.halfLifeSeconds = clampFinite(state.pheromone.halfLifeSeconds, 0.5, 120, DEFAULT_STATE.pheromone.halfLifeSeconds);
  state.pheromone.amountPerUnitDistance = clampFinite(state.pheromone.amountPerUnitDistance, 0.1, 30, DEFAULT_STATE.pheromone.amountPerUnitDistance);
  state.pheromone.radius = clampFinite(state.pheromone.radius, 0.002, 0.04, DEFAULT_STATE.pheromone.radius);
  state.pheromone.reinforcementGain = clampFinite(state.pheromone.reinforcementGain, 0, 5, DEFAULT_STATE.pheromone.reinforcementGain);
  if (!['dab', 'continuous'].includes(state.pheromone.depositionMode)) state.pheromone.depositionMode = DEFAULT_STATE.pheromone.depositionMode;
  state.behavior.sensorDistance = clampFinite(state.behavior.sensorDistance, 0.012, 0.1, 0.042);
  state.behavior.sensorWidth = clampFinite(state.behavior.sensorWidth, 0.004, 0.04, DEFAULT_STATE.behavior.sensorWidth);
  state.behavior.bodyRadius = clampFinite(state.behavior.bodyRadius, 0.003, 0.015, 0.006);
  state.crust.anisotropic = state.crust.anisotropic !== false;
  state.crust.fatigueGain = clampFinite(state.crust.fatigueGain, 0, 10, 1.0);
  state.crust.climateToAntGain = clampFinite(state.crust.climateToAntGain, -4, 4, 0.0);
  state.crust.climateToCrustGain = clampFinite(state.crust.climateToCrustGain, 0, 5, 0.0);
  return state;
}

function mergeState(base, patch) {
  return {
    ...clone(base),
    ...clone(patch),
    population: { ...clone(base.population), ...clone(patch.population || {}) },
    pheromone: { ...clone(base.pheromone), ...clone(patch.pheromone || {}) },
    behavior: { ...clone(base.behavior), ...clone(patch.behavior || {}) },
    crust: { ...clone(base.crust), ...clone(patch.crust || {}) }
  };
}
function clone(value) { return structuredClone(value); }
function clampFinite(value, min, max, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? clamp(number, min, max) : fallback;
}
function clamp(value, min, max) { return Math.min(max, Math.max(min, value)); }
function clamp01(value) { return Math.min(1, Math.max(0, value)); }
function measureOutgoingSpawnFlow(segments) {
  const eligible = [];
  for (const segment of segments || []) {
    const dx = segment?.dx, dy = segment?.dy, dt = segment?.dt;
    const length = Math.hypot(dx, dy);
    if (!(length > 0) || !(dt > 0)) continue;
    const midpointX = (segment.from.x + segment.to.x) * 0.5;
    const midpointY = (segment.from.y + segment.to.y) * 0.5;
    const rx = midpointX - SPAWN_CENTER.x, ry = midpointY - SPAWN_CENTER.y;
    const radius = Math.hypot(rx, ry);
    const speed = length / dt;
    if (!(radius > SPAWN_FLOW_INNER_RADIUS && radius <= SPAWN_FLOW_OUTER_RADIUS
      && speed >= SPAWN_FLOW_MIN_SPEED && rx * dx + ry * dy > 0)) continue;
    eligible.push({ x: dx / length, y: dy / length });
  }
  if (eligible.length < SPAWN_FLOW_MIN_ANTS) return { available: false };
  const x = eligible.reduce((s, item) => s + item.x, 0) / eligible.length;
  const y = eligible.reduce((s, item) => s + item.y, 0) / eligible.length;
  const resultant = Math.hypot(x, y);
  if (!(resultant > SPAWN_FLOW_MIN_RESULTANT)) return { available: false };
  return { available: true, resultant, heading: Math.atan2(y, x) };
}
function signed(random) { return random() * 2 - 1; }
function trailResponse(signal, halfSaturation = TRAIL_HALF_SATURATION) {
  const normalized = (signal / halfSaturation) ** TRAIL_RESPONSE_EXPONENT;
  return normalized / (1 + normalized);
}
function wrapAngle(value) { return ((value + Math.PI) % TAU + TAU) % TAU - Math.PI; }
function blendAngle(from, to, amount) { return from + wrapAngle(to - from) * amount; }
function observedSegmentEnd(from, to) {
  const dx = to.x - from.x, dy = to.y - from.y;
  let fraction = 1;
  if (to.x < 0) fraction = Math.min(fraction, -from.x / dx);
  else if (to.x > 1) fraction = Math.min(fraction, (1 - from.x) / dx);
  if (to.y < 0) fraction = Math.min(fraction, -from.y / dy);
  else if (to.y > 1) fraction = Math.min(fraction, (1 - from.y) / dy);
  return { x: clamp(from.x + dx * fraction, 0, 1), y: clamp(from.y + dy * fraction, 0, 1) };
}
function weightedChoice(options, random, temperature) {
  const max = Math.max(...options.map((o) => o.score));
  const weights = options.map((o) => Math.exp((o.score - max) / temperature));
  const total = weights.reduce((s, w) => s + w, 0);
  let choice = random() * total;
  for (let i = 0; i < options.length; i += 1) {
    choice -= weights[i];
    if (choice <= 0) return options[i];
  }
  return options.at(-1);
}

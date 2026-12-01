export const TECTONIC_PDE_GRID = 40;
export const TECTONIC_PDE_CELLS = TECTONIC_PDE_GRID * TECTONIC_PDE_GRID;
export const TECTONIC_PDE_RATE_HZ = 9000;
export const TECTONIC_PULSE_STEPS = Math.round(TECTONIC_PDE_RATE_HZ * 0.0025); // 23 steps (~2.5 ms)
export const TECTONIC_RECOVERY_STEPS = Math.round(TECTONIC_PDE_RATE_HZ * 0.065);
export const TECTONIC_REF_DELTA_V = 0.018;
export const TECTONIC_MAX_COMPLIANCE_LOSS = 0.25;

const PULSE_ENVELOPE = new Float64Array(TECTONIC_PULSE_STEPS);
{
  let sum = 0;
  for (let s = 0; s < TECTONIC_PULSE_STEPS; s += 1) {
    PULSE_ENVELOPE[s] = Math.sin(Math.PI * (s + 0.5) / TECTONIC_PULSE_STEPS);
    sum += PULSE_ENVELOPE[s];
  }
  for (let s = 0; s < TECTONIC_PULSE_STEPS; s += 1) PULSE_ENVELOPE[s] /= sum;
}

const PICKUP_POINTS_L = Object.freeze([
  { x: 0.26, y: 0.30 },
  { x: 0.22, y: 0.56 },
  { x: 0.34, y: 0.76 }
]);
const PICKUP_POINTS_R = Object.freeze([
  { x: 0.74, y: 0.30 },
  { x: 0.78, y: 0.56 },
  { x: 0.66, y: 0.76 }
]);

function toNode(pt) {
  const gx = Math.max(1, Math.min(TECTONIC_PDE_GRID - 2, Math.round(pt.x * (TECTONIC_PDE_GRID - 1))));
  const gy = Math.max(1, Math.min(TECTONIC_PDE_GRID - 2, Math.round(pt.y * (TECTONIC_PDE_GRID - 1))));
  return gy * TECTONIC_PDE_GRID + gx;
}

export const TECTONIC_PICKUPS_L = Object.freeze(PICKUP_POINTS_L.map(toNode));
export const TECTONIC_PICKUPS_R = Object.freeze(PICKUP_POINTS_R.map(toNode));
const VELOCITY_READOUT_GAIN = 52.0 / Math.sqrt(3);

/**
 * 40x40 @ 9000 Hz self-adjoint anisotropic PDE solver with balanced flexural
 * foot impacts, shear-dipole stick-slip fracture impulses, and surface-velocity
 * stereo readout + 60 Hz DC-blocking high-pass filter.
 */
export class TectonicSolver {
  constructor() {
    this.grid = TECTONIC_PDE_GRID;
    this.cells = TECTONIC_PDE_CELLS;
    this.rateHz = TECTONIC_PDE_RATE_HZ;
    this.cur = new Float32Array(TECTONIC_PDE_CELLS);
    this.prev = new Float32Array(TECTONIC_PDE_CELLS);
    this.next = new Float32Array(TECTONIC_PDE_CELLS);
    this.lap = new Float32Array(TECTONIC_PDE_CELLS);
    this.moment = new Float32Array(TECTONIC_PDE_CELLS);
    this.contactForces = new Float32Array(TECTONIC_PDE_CELLS * TECTONIC_PULSE_STEPS);
    this.contactMemory = new Float32Array(TECTONIC_PDE_CELLS);
    this.lastContactStep = new Float64Array(TECTONIC_PDE_CELLS);
    this.contactCursor = 0;

    this.B = new Float32Array(TECTONIC_PDE_CELLS).fill(0.0003);
    this.bed = new Float32Array(TECTONIC_PDE_CELLS).fill(0.0006);
    this.invRho = new Float32Array(TECTONIC_PDE_CELLS).fill(1.0);
    this.damp = new Float32Array(TECTONIC_PDE_CELLS).fill(0.024);
    this.kE = new Float32Array(TECTONIC_PDE_CELLS).fill(0.002);
    this.kS = new Float32Array(TECTONIC_PDE_CELLS).fill(0.002);
    this.kSE = new Float32Array(TECTONIC_PDE_CELLS).fill(0.0005);
    this.kSW = new Float32Array(TECTONIC_PDE_CELLS).fill(0.0005);

    this.phase = 0;
    this.samplesSinceStep = 0;
    this.lastL = 0;
    this.lastR = 0;
    this.outputL = 0;
    this.outputR = 0;
    this.dcPrevInL = 0;
    this.dcPrevOutL = 0;
    this.dcPrevInR = 0;
    this.dcPrevOutR = 0;
    this.queueL = new Float32Array(64);
    this.queueR = new Float32Array(64);
    this.queueHead = 0;
    this.queueLength = 0;

    this.physicsSteps = 0;
    this.strikes = 0;
    this.quakes = 0;
    this.nonFinite = 0;
    this.maxOutputAbs = 0;
    this.clipped = 0;
  }

  clearVibration() {
    this.cur.fill(0);
    this.prev.fill(0);
    this.next.fill(0);
    this.lap.fill(0);
    this.moment.fill(0);
    this.contactForces.fill(0);
    this.contactMemory.fill(0);
    this.lastContactStep.fill(0);
    this.contactCursor = 0;
    this.phase = 0;
    this.samplesSinceStep = 0;
    this.lastL = 0;
    this.lastR = 0;
    this.outputL = 0;
    this.outputR = 0;
    this.dcPrevInL = 0;
    this.dcPrevOutL = 0;
    this.dcPrevInR = 0;
    this.dcPrevOutR = 0;
    this.queueHead = 0;
    this.queueLength = 0;
  }

  updateMaterial({ B, Tx, Ty, Txy, bed, invRho, damp }) {
    this.B.set(B);
    this.bed.set(bed);
    this.invRho.set(invRho);
    this.damp.set(damp);

    const W = TECTONIC_PDE_GRID;
    const invSq2 = Math.SQRT1_2;
    const dirT = (idx, ex, ey) => Tx[idx] * ex * ex + 2 * Txy[idx] * ex * ey + Ty[idx] * ey * ey;
    const harm = (a, b) => (a > 0 && b > 0) ? (2 * a * b) / (a + b) : 0;

    for (let y = 0; y < W; y += 1) {
      const row = y * W;
      for (let x = 0; x < W; x += 1) {
        const i = row + x;
        if (x + 1 < W) this.kE[i] = (2 / 3) * harm(dirT(i, 1, 0), dirT(i + 1, 1, 0));
        if (y + 1 < W) this.kS[i] = (2 / 3) * harm(dirT(i, 0, 1), dirT(i + W, 0, 1));
        if (x + 1 < W && y + 1 < W) {
          this.kSE[i] = (1 / 6) * harm(dirT(i, invSq2, invSq2), dirT(i + W + 1, invSq2, invSq2));
        }
        if (x - 1 >= 0 && y + 1 < W) {
          this.kSW[i] = (1 / 6) * harm(dirT(i, -invSq2, invSq2), dirT(i + W - 1, -invSq2, invSq2));
        }
      }
    }
  }

  /** Balanced flexural foot strike (center impulse with subtle reaction ring). */
  applyFootStrike({ position, strength = 0.035, footprintRadius = 0.014, hardness = 0.2 } = {}) {
    if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)
      || position.x < 0 || position.x > 1 || position.y < 0 || position.y > 1
      || !Number.isFinite(strength) || strength <= 0) return false;

    const W = TECTONIC_PDE_GRID;
    const radius = Number.isFinite(footprintRadius) && footprintRadius > 0 ? footprintRadius : 0.014;
    const sigma = Math.max(0.45, radius * (W - 1));
    const px = position.x * (W - 1);
    const py = position.y * (W - 1);
    const reach = Math.ceil(3.0 * sigma + 1.0);
    const minX = Math.max(1, Math.floor(px - reach));
    const maxX = Math.min(W - 2, Math.ceil(px + reach));
    const minY = Math.max(1, Math.floor(py - reach));
    const maxY = Math.min(W - 2, Math.ceil(py + reach));

    const nodes = [];
    let posSum = 0;
    let ringSum = 0;
    for (let gy = minY; gy <= maxY; gy += 1) {
      for (let gx = minX; gx <= maxX; gx += 1) {
        const d2 = (gx - px) ** 2 + (gy - py) ** 2;
        const core = Math.exp(-d2 / (2 * sigma * sigma));
        const outer = Math.exp(-d2 / (2 * (sigma * 2.1) ** 2));
        nodes.push([gy * W + gx, core, outer]);
        posSum += core;
        ringSum += outer;
      }
    }
    if (!(posSum > 1e-12)) return false;

    const balanceScale = 0.92 * (posSum / Math.max(ringSum, 1e-12));
    let normSq = 0;
    const weighted = [];
    for (const [node, core, outer] of nodes) {
      const w = core - balanceScale * outer;
      if (Math.abs(w) > 1e-6) {
        weighted.push([node, w]);
        normSq += w * w;
      }
    }
    const norm = Math.sqrt(normSq);
    if (!(norm > 1e-12)) return false;

    const impulse = Math.min(0.065, strength * (0.85 + 0.35 * clamp01(hardness)));
    for (const [node, w] of weighted) {
      const deltaV = impulse * (w / norm) * Math.sqrt(this.invRho[node]);
      const elapsed = Math.max(0, this.physicsSteps - this.lastContactStep[node]);
      const memory = this.contactMemory[node] * Math.exp(-elapsed / TECTONIC_RECOVERY_STEPS);
      const transfer = 1 - TECTONIC_MAX_COMPLIANCE_LOSS * memory;
      this.contactMemory[node] = memory + (1 - memory) * Math.min(1, Math.abs(deltaV) / TECTONIC_REF_DELTA_V);
      this.lastContactStep[node] = this.physicsSteps;
      const delivered = deltaV * transfer;
      for (let step = 0; step < TECTONIC_PULSE_STEPS; step += 1) {
        const slot = (this.contactCursor + step) % TECTONIC_PULSE_STEPS;
        this.contactForces[slot * this.cells + node] += delivered * PULSE_ENVELOPE[step];
      }
    }
    this.strikes += 1;
    return true;
  }

  /** Antisymmetric shear-dipole impulse emitted by stick-slip crust rupture. */
  applyQuakeDipole({ x, y, slip = 0.1, angle = 0, brittle = 0.5 } = {}) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || x <= 0.03 || x >= 0.97 || y <= 0.03 || y >= 0.97) return false;
    const W = TECTONIC_PDE_GRID;
    const gx = Math.max(2, Math.min(W - 3, Math.round(x * (W - 1))));
    const gy = Math.max(2, Math.min(W - 3, Math.round(y * (W - 1))));
    const nx = Math.round(-Math.sin(angle));
    const ny = Math.round(Math.cos(angle));
    const dx = nx === 0 && ny === 0 ? 1 : nx;
    const dy = ny;
    const nPos = (gy + dy) * W + (gx + dx);
    const nNeg = (gy - dy) * W + (gx - dx);
    const amp = Math.min(0.055, 0.018 * Math.sqrt(Math.max(0, slip)) * (0.7 + 0.6 * clamp01(brittle)));
    // Crisp 3-step shear snap (strong high-frequency content)
    const snapSteps = 3;
    for (let s = 0; s < snapSteps; s += 1) {
      const slot = (this.contactCursor + s) % TECTONIC_PULSE_STEPS;
      const w = (s === 1 ? 0.5 : 0.25) * amp;
      this.contactForces[slot * this.cells + nPos] += w * Math.sqrt(this.invRho[nPos]);
      this.contactForces[slot * this.cells + nNeg] -= w * Math.sqrt(this.invRho[nNeg]);
    }
    this.quakes += 1;
    return true;
  }

  advancePhysicsStep() {
    const W = TECTONIC_PDE_GRID;
    const N = this.cells;
    const offset = this.contactCursor * N;
    for (let i = 0; i < N; i += 1) {
      const f = this.contactForces[offset + i];
      if (f !== 0) {
        this.prev[i] -= f;
        this.contactForces[offset + i] = 0;
      }
    }
    this.contactCursor = (this.contactCursor + 1) % TECTONIC_PULSE_STEPS;

    const cur = this.cur, prev = this.prev, next = this.next, lap = this.lap, mom = this.moment;
    const B = this.B, bed = this.bed, invRho = this.invRho, damp = this.damp;
    const kE = this.kE, kS = this.kS, kSE = this.kSE, kSW = this.kSW;

    for (let y = 1; y < W - 1; y += 1) {
      const r = y * W;
      for (let x = 1; x < W - 1; x += 1) {
        const i = r + x;
        const lu = -4 * cur[i] + cur[i - 1] + cur[i + 1] + cur[i - W] + cur[i + W];
        lap[i] = lu;
        mom[i] = B[i] * lu;
      }
    }

    for (let y = 1; y < W - 1; y += 1) {
      const r = y * W;
      for (let x = 1; x < W - 1; x += 1) {
        const i = r + x;
        const uc = cur[i], up = prev[i];
        const lM = -4 * mom[i] + mom[i - 1] + mom[i + 1] + mom[i - W] + mom[i + W];
        const fT = kE[i - 1] * (cur[i - 1] - uc) + kE[i] * (cur[i + 1] - uc)
          + kS[i - W] * (cur[i - W] - uc) + kS[i] * (cur[i + W] - uc)
          + kSE[i - W - 1] * (cur[i - W - 1] - uc) + kSE[i] * (cur[i + W + 1] - uc)
          + kSW[i - W + 1] * (cur[i - W + 1] - uc) + kSW[i] * (cur[i + W - 1] - uc);
        const uNext = 2 * uc - up + (fT - lM - bed[i] * uc) * invRho[i] - damp[i] * (uc - up);
        if (!Number.isFinite(uNext)) {
          this.nonFinite += 1;
          next[i] = 0; cur[i] = 0; prev[i] = 0;
        } else {
          next[i] = uNext;
        }
      }
    }

    this.prev = cur;
    this.cur = next;
    this.next = prev;

    // Differential flexural velocity readout (cancels bulk bounce, accentuates plate modes)
    const nCur = this.cur, nPrev = this.prev;
    const pVel = (p) => (nCur[p] - nPrev[p]) - 0.18 * (
      (nCur[p - 1] - nPrev[p - 1]) + (nCur[p + 1] - nPrev[p + 1])
      + (nCur[p - W] - nPrev[p - W]) + (nCur[p + W] - nPrev[p + W])
    );
    const vL = (pVel(TECTONIC_PICKUPS_L[0]) + pVel(TECTONIC_PICKUPS_L[1]) + pVel(TECTONIC_PICKUPS_L[2]))
      * VELOCITY_READOUT_GAIN;
    const vR = (pVel(TECTONIC_PICKUPS_R[0]) + pVel(TECTONIC_PICKUPS_R[1]) + pVel(TECTONIC_PICKUPS_R[2]))
      * VELOCITY_READOUT_GAIN;

    // 1-pole sub-bass & DC blocker (alpha = 0.89 at 9 kHz -> ~165 Hz corner)
    const hpL = vL - this.dcPrevInL + 0.89 * this.dcPrevOutL;
    this.dcPrevInL = vL;
    this.dcPrevOutL = hpL;
    const hpR = vR - this.dcPrevInR + 0.89 * this.dcPrevOutR;
    this.dcPrevInR = vR;
    this.dcPrevOutR = hpR;

    const mixL = hpL + 0.14 * hpR;
    const mixR = hpR + 0.14 * hpL;
    this.maxOutputAbs = Math.max(this.maxOutputAbs, Math.abs(mixL), Math.abs(mixR));
    if (Math.abs(mixL) > 1 || Math.abs(mixR) > 1) this.clipped += 1;
    this.outputL = mixL / (1 + Math.abs(mixL));
    this.outputR = mixR / (1 + Math.abs(mixR));
    this.physicsSteps += 1;
  }

  stepSimulationTick(dtSeconds) {
    const steps = Math.max(1, Math.round(dtSeconds * TECTONIC_PDE_RATE_HZ));
    for (let s = 0; s < steps; s += 1) this.advancePhysicsStep();
  }

  processAudioFrames(sampleRate, outL, outR) {
    const len = outL.length;
    for (let frame = 0; frame < len; frame += 1) {
      this.phase += TECTONIC_PDE_RATE_HZ;
      this.samplesSinceStep += 1;
      if (this.phase >= sampleRate) {
        this.phase -= sampleRate;
        this.advancePhysicsStep();
        const count = this.samplesSinceStep;
        for (let s = 1; s <= count; s += 1) {
          const tail = (this.queueHead + this.queueLength) & 63;
          const a = s / count;
          this.queueL[tail] = this.lastL + (this.outputL - this.lastL) * a;
          this.queueR[tail] = this.lastR + (this.outputR - this.lastR) * a;
          this.queueLength += 1;
        }
        this.lastL = this.outputL;
        this.lastR = this.outputR;
        this.samplesSinceStep = 0;
      }
      if (this.queueLength) {
        outL[frame] = this.queueL[this.queueHead];
        outR[frame] = this.queueR[this.queueHead];
        this.queueHead = (this.queueHead + 1) & 63;
        this.queueLength -= 1;
      } else {
        outL[frame] = 0;
        outR[frame] = 0;
      }
    }
  }

  computeEnergyField40(out = new Float32Array(TECTONIC_PDE_CELLS)) {
    const cur = this.cur, prev = this.prev, bed = this.bed, invRho = this.invRho;
    for (let i = 0; i < TECTONIC_PDE_CELLS; i += 1) {
      const v = cur[i] - prev[i];
      out[i] = 0.5 * (v * v) / Math.max(invRho[i], 0.1) + 0.5 * bed[i] * cur[i] * cur[i];
    }
    return out;
  }
}

function clamp01(v) { return Math.max(0, Math.min(1, v)); }

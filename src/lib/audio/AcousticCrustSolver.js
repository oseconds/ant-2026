export const CRUST_PDE_GRID = 48;
export const CRUST_PDE_CELLS = CRUST_PDE_GRID * CRUST_PDE_GRID;
export const CRUST_PDE_RATE_HZ = 6000;
export const CRUST_CONTACT_PULSE_STEPS = Math.round(CRUST_PDE_RATE_HZ * 0.003); // 18 steps = 3 ms
export const CRUST_CONTACT_RECOVERY_STEPS = Math.round(CRUST_PDE_RATE_HZ * 0.075); // 450 steps = 75 ms
export const CRUST_CONTACT_REFERENCE_DELTA_V = 0.020;
export const CRUST_CONTACT_MAX_COMPLIANCE_LOSS = 0.25;

const CONTACT_ENVELOPE = new Float64Array(CRUST_CONTACT_PULSE_STEPS);
{
  let sum = 0;
  for (let s = 0; s < CRUST_CONTACT_PULSE_STEPS; s += 1) {
    CONTACT_ENVELOPE[s] = Math.sin(Math.PI * (s + 0.5) / CRUST_CONTACT_PULSE_STEPS);
    sum += CONTACT_ENVELOPE[s];
  }
  for (let s = 0; s < CRUST_CONTACT_PULSE_STEPS; s += 1) CONTACT_ENVELOPE[s] /= sum;
}

// Three distributed, asymmetrically placed stereo pickup anchors per hemisphere.
const PICKUP_POINTS_L = Object.freeze([
  { x: 0.27, y: 0.36 },
  { x: 0.24, y: 0.58 },
  { x: 0.37, y: 0.74 }
]);
const PICKUP_POINTS_R = Object.freeze([
  { x: 0.73, y: 0.36 },
  { x: 0.76, y: 0.58 },
  { x: 0.63, y: 0.74 }
]);
const PICKUP_GAIN = 1.65 / Math.sqrt(3);

function pickupNodeIndex(point) {
  const gx = Math.max(1, Math.min(CRUST_PDE_GRID - 2, Math.round(point.x * (CRUST_PDE_GRID - 1))));
  const gy = Math.max(1, Math.min(CRUST_PDE_GRID - 2, Math.round(point.y * (CRUST_PDE_GRID - 1))));
  return gy * CRUST_PDE_GRID + gx;
}

export const CRUST_PICKUP_NODES_L = Object.freeze(PICKUP_POINTS_L.map(pickupNodeIndex));
export const CRUST_PICKUP_NODES_R = Object.freeze(PICKUP_POINTS_R.map(pickupNodeIndex));

/**
 * Self-adjoint 48x48 heterogeneous anisotropic Kirchhoff + bond-harmonic tension
 * + bed-spring PDE solver at 6000 Hz. Shared between headless simulation/climate
 * evaluation and offline audio verification.
 */
export class AcousticCrustSolver {
  constructor() {
    this.grid = CRUST_PDE_GRID;
    this.cells = CRUST_PDE_CELLS;
    this.rateHz = CRUST_PDE_RATE_HZ;
    this.cur = new Float32Array(CRUST_PDE_CELLS);
    this.prev = new Float32Array(CRUST_PDE_CELLS);
    this.next = new Float32Array(CRUST_PDE_CELLS);
    this.lap = new Float32Array(CRUST_PDE_CELLS);
    this.moment = new Float32Array(CRUST_PDE_CELLS);
    this.contactForces = new Float32Array(CRUST_PDE_CELLS * CRUST_CONTACT_PULSE_STEPS);
    this.contactMemory = new Float32Array(CRUST_PDE_CELLS);
    this.lastContactStep = new Float64Array(CRUST_PDE_CELLS);
    this.contactCursor = 0;

    // Constitutive fields + symmetric harmonic-mean bond weights
    this.B = new Float32Array(CRUST_PDE_CELLS).fill(0.0002);
    this.bed = new Float32Array(CRUST_PDE_CELLS).fill(0.003);
    this.invRho = new Float32Array(CRUST_PDE_CELLS).fill(1.0);
    this.damp = new Float32Array(CRUST_PDE_CELLS).fill(0.030);
    this.kE = new Float32Array(CRUST_PDE_CELLS).fill(0.00133);
    this.kS = new Float32Array(CRUST_PDE_CELLS).fill(0.00133);
    this.kSE = new Float32Array(CRUST_PDE_CELLS).fill(0.00033);
    this.kSW = new Float32Array(CRUST_PDE_CELLS).fill(0.00033);

    this.phase = 0;
    this.samplesSinceStep = 0;
    this.lastL = 0;
    this.lastR = 0;
    this.outputL = 0;
    this.outputR = 0;
    this.queueL = new Float32Array(64);
    this.queueR = new Float32Array(64);
    this.queueHead = 0;
    this.queueLength = 0;

    this.physicsSteps = 0;
    this.strikes = 0;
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
    this.queueHead = 0;
    this.queueLength = 0;
  }

  updateMaterial({ B, Tx, Ty, Txy, bed, invRho, damp }) {
    this.B.set(B);
    this.bed.set(bed);
    this.invRho.set(invRho);
    this.damp.set(damp);

    const W = CRUST_PDE_GRID;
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

  applyStrike({ position, strength = 0.035, footprintRadius = 0.014 } = {}) {
    if (!position || !Number.isFinite(position.x) || !Number.isFinite(position.y)
      || position.x < 0 || position.x > 1 || position.y < 0 || position.y > 1
      || !Number.isFinite(strength) || strength <= 0) return false;

    const W = CRUST_PDE_GRID;
    const radius = Number.isFinite(footprintRadius) && footprintRadius > 0 ? footprintRadius : 0.014;
    const sigma = Math.max(0.45, radius * (W - 1));
    const px = position.x * (W - 1);
    const py = position.y * (W - 1);
    const reach = Math.ceil(3.5 * sigma + 0.5);
    const minX = Math.max(1, Math.floor(px - reach));
    const maxX = Math.min(W - 2, Math.ceil(px + reach));
    const minY = Math.max(1, Math.floor(py - reach));
    const maxY = Math.min(W - 2, Math.ceil(py + reach));

    let normSq = 0;
    const weights = [];
    for (let gy = minY; gy <= maxY; gy += 1) {
      for (let gx = minX; gx <= maxX; gx += 1) {
        const w = integratedGaussian(gx, gy, px, py, sigma);
        if (w <= 0) continue;
        const node = gy * W + gx;
        weights.push([node, w]);
        normSq += w * w;
      }
    }
    const norm = Math.sqrt(normSq);
    if (!(norm > 1e-18)) return false;

    const impulse = Math.min(0.055, strength);
    for (const [node, w] of weights) {
      if (w * w < 1e-12 * normSq) continue;
      const deltaV = impulse * (w / norm) * Math.sqrt(this.invRho[node]);
      const elapsed = Math.max(0, this.physicsSteps - this.lastContactStep[node]);
      const memory = this.contactMemory[node] * Math.exp(-elapsed / CRUST_CONTACT_RECOVERY_STEPS);
      const transfer = 1 - CRUST_CONTACT_MAX_COMPLIANCE_LOSS * memory;
      this.contactMemory[node] = memory + (1 - memory) * Math.min(1, Math.abs(deltaV) / CRUST_CONTACT_REFERENCE_DELTA_V);
      this.lastContactStep[node] = this.physicsSteps;
      const delivered = deltaV * transfer;
      for (let step = 0; step < CRUST_CONTACT_PULSE_STEPS; step += 1) {
        const slot = (this.contactCursor + step) % CRUST_CONTACT_PULSE_STEPS;
        this.contactForces[slot * this.cells + node] += delivered * CONTACT_ENVELOPE[step];
      }
    }
    this.strikes += 1;
    return true;
  }

  advancePhysicsStep() {
    const W = CRUST_PDE_GRID;
    const N = this.cells;
    // Inject compliant finite contact pulse for this step
    const offset = this.contactCursor * N;
    for (let i = 0; i < N; i += 1) {
      const f = this.contactForces[offset + i];
      if (f !== 0) {
        this.prev[i] -= f;
        this.contactForces[offset + i] = 0;
      }
    }
    this.contactCursor = (this.contactCursor + 1) % CRUST_CONTACT_PULSE_STEPS;

    const cur = this.cur;
    const prev = this.prev;
    const next = this.next;
    const lap = this.lap;
    const mom = this.moment;
    const B = this.B;
    const bed = this.bed;
    const invRho = this.invRho;
    const damp = this.damp;
    const kE = this.kE;
    const kS = this.kS;
    const kSE = this.kSE;
    const kSW = this.kSW;

    // 1. Interior 4-neighbor Laplacian and bending moment M = B * L(u) (Dirichlet 0 perimeter)
    for (let y = 1; y < W - 1; y += 1) {
      const r = y * W;
      for (let x = 1; x < W - 1; x += 1) {
        const i = r + x;
        const lu = -4 * cur[i] + cur[i - 1] + cur[i + 1] + cur[i - W] + cur[i + W];
        lap[i] = lu;
        mom[i] = B[i] * lu;
      }
    }

    // 2. Self-adjoint restoring force and explicit Verlet update
    for (let y = 1; y < W - 1; y += 1) {
      const r = y * W;
      for (let x = 1; x < W - 1; x += 1) {
        const i = r + x;
        const uc = cur[i];
        const up = prev[i];
        const lM = -4 * mom[i] + mom[i - 1] + mom[i + 1] + mom[i - W] + mom[i + W];
        const fT = kE[i - 1] * (cur[i - 1] - uc)
          + kE[i] * (cur[i + 1] - uc)
          + kS[i - W] * (cur[i - W] - uc)
          + kS[i] * (cur[i + W] - uc)
          + kSE[i - W - 1] * (cur[i - W - 1] - uc)
          + kSE[i] * (cur[i + W + 1] - uc)
          + kSW[i - W + 1] * (cur[i - W + 1] - uc)
          + kSW[i] * (cur[i + W - 1] - uc);
        const uNext = 2 * uc - up + (fT - lM - bed[i] * uc) * invRho[i] - damp[i] * (uc - up);
        if (!Number.isFinite(uNext)) {
          this.nonFinite += 1;
          next[i] = 0;
          cur[i] = 0;
          prev[i] = 0;
        } else {
          next[i] = uNext;
        }
      }
    }

    this.prev = cur;
    this.cur = next;
    this.next = prev;

    const rawL = (this.cur[CRUST_PICKUP_NODES_L[0]] + this.cur[CRUST_PICKUP_NODES_L[1]]
      + this.cur[CRUST_PICKUP_NODES_L[2]]) * PICKUP_GAIN;
    const rawR = (this.cur[CRUST_PICKUP_NODES_R[0]] + this.cur[CRUST_PICKUP_NODES_R[1]]
      + this.cur[CRUST_PICKUP_NODES_R[2]]) * PICKUP_GAIN;
    const mixL = rawL + 0.14 * rawR;
    const mixR = rawR + 0.14 * rawL;
    this.maxOutputAbs = Math.max(this.maxOutputAbs, Math.abs(mixL), Math.abs(mixR));
    if (Math.abs(mixL) > 1 || Math.abs(mixR) > 1) this.clipped += 1;
    this.outputL = mixL / (1 + Math.abs(mixL));
    this.outputR = mixR / (1 + Math.abs(mixR));
    this.physicsSteps += 1;
  }

  /** Step exact physics substeps for one simulation tick (e.g. 100 steps for 1/60 s). */
  stepSimulationTick(dtSeconds) {
    const steps = Math.max(1, Math.round(dtSeconds * CRUST_PDE_RATE_HZ));
    for (let s = 0; s < steps; s += 1) this.advancePhysicsStep();
  }

  /** Resampled audio-rate stereo output matching the AudioWorklet process() path. */
  processAudioFrames(sampleRate, outL, outR) {
    const len = outL.length;
    for (let frame = 0; frame < len; frame += 1) {
      this.phase += CRUST_PDE_RATE_HZ;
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

  /** Extract pre-master physical vibration energy field on 48x48 grid. */
  computeEnergyField48(out = new Float32Array(CRUST_PDE_CELLS)) {
    const cur = this.cur, prev = this.prev, bed = this.bed, invRho = this.invRho;
    for (let i = 0; i < CRUST_PDE_CELLS; i += 1) {
      const v = cur[i] - prev[i];
      out[i] = 0.5 * (v * v) / Math.max(invRho[i], 0.1) + 0.5 * bed[i] * cur[i] * cur[i];
    }
    return out;
  }
}

function integratedGaussian(cx, cy, x, y, sigma) {
  const q = 0.7745966692414834;
  const w0 = 0.5555555555555556;
  const w1 = 0.8888888888888888;
  let total = 0;
  for (let iy = -1; iy <= 1; iy += 1) {
    const oy = iy === 0 ? 0 : iy * q * 0.5;
    const wy = iy === 0 ? w1 : w0;
    for (let ix = -1; ix <= 1; ix += 1) {
      const ox = ix === 0 ? 0 : ix * q * 0.5;
      const wx = ix === 0 ? w1 : w0;
      const dx = cx + ox - x;
      const dy = cy + oy - y;
      total += wx * wy * Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma));
    }
  }
  return total;
}

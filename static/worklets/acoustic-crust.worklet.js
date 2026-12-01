const GRID = 48;
const CELLS = GRID * GRID;
const RATE = 6000;
const CONTACT_PULSE_STEPS = Math.round(RATE * 0.003);
const CONTACT_RECOVERY_STEPS = Math.round(RATE * 0.075);
const CONTACT_REFERENCE_DELTA_V = 0.020;
const CONTACT_MAX_COMPLIANCE_LOSS = 0.25;

const CONTACT_ENVELOPE = new Float64Array(CONTACT_PULSE_STEPS);
{
  let sum = 0;
  for (let s = 0; s < CONTACT_PULSE_STEPS; s++) {
    CONTACT_ENVELOPE[s] = Math.sin(Math.PI * (s + 0.5) / CONTACT_PULSE_STEPS);
    sum += CONTACT_ENVELOPE[s];
  }
  for (let s = 0; s < CONTACT_PULSE_STEPS; s++) CONTACT_ENVELOPE[s] /= sum;
}

const PICKUP_NODES_L = [
  Math.round(0.36 * (GRID - 1)) * GRID + Math.round(0.27 * (GRID - 1)),
  Math.round(0.58 * (GRID - 1)) * GRID + Math.round(0.24 * (GRID - 1)),
  Math.round(0.74 * (GRID - 1)) * GRID + Math.round(0.37 * (GRID - 1))
];
const PICKUP_NODES_R = [
  Math.round(0.36 * (GRID - 1)) * GRID + Math.round(0.73 * (GRID - 1)),
  Math.round(0.58 * (GRID - 1)) * GRID + Math.round(0.76 * (GRID - 1)),
  Math.round(0.74 * (GRID - 1)) * GRID + Math.round(0.63 * (GRID - 1))
];
const PICKUP_GAIN = 1.65 / Math.sqrt(3);

class AcousticCrustProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.destroyed = false;
    this.cur = new Float32Array(CELLS);
    this.prev = new Float32Array(CELLS);
    this.next = new Float32Array(CELLS);
    this.lap = new Float32Array(CELLS);
    this.moment = new Float32Array(CELLS);
    this.contactForces = new Float32Array(CELLS * CONTACT_PULSE_STEPS);
    this.contactMemory = new Float32Array(CELLS);
    this.lastContactStep = new Float64Array(CELLS);
    this.contactCursor = 0;

    this.B = new Float32Array(CELLS).fill(0.0002);
    this.bed = new Float32Array(CELLS).fill(0.003);
    this.invRho = new Float32Array(CELLS).fill(1.0);
    this.damp = new Float32Array(CELLS).fill(0.030);
    this.kE = new Float32Array(CELLS).fill(0.00133);
    this.kS = new Float32Array(CELLS).fill(0.00133);
    this.kSE = new Float32Array(CELLS).fill(0.00033);
    this.kSW = new Float32Array(CELLS).fill(0.00033);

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

    this.telemetry = {
      materialUpdates: 0,
      strikes: 0,
      dropped: 0,
      nonFinite: 0,
      clipped: 0,
      physicsSteps: 0,
      maxOutputAbs: 0
    };

    this.port.onmessage = (event) => this.handleMessage(event.data);
  }

  handleMessage(message) {
    if (!message || typeof message.type !== 'string') return;
    const p = message.payload || {};
    if (message.type === 'material') {
      if (!validMaterial(p)) { this.telemetry.dropped++; return; }
      this.installMaterial(p);
    } else if (message.type === 'strike') {
      if (!this.applyStrike(p)) this.telemetry.dropped++;
      else this.telemetry.strikes++;
    } else if (message.type === 'stop') {
      this.clearVibration();
    } else if (message.type === 'diagnostics') {
      this.port.postMessage({ type: 'diagnostics', payload: this.getDiagnostics() });
    } else if (message.type === 'destroy') {
      this.destroyed = true;
      this.clearVibration();
    }
  }

  installMaterial(m) {
    this.B.set(m.B);
    this.bed.set(m.bed);
    this.invRho.set(m.invRho);
    this.damp.set(m.damp);
    const Tx = m.Tx, Ty = m.Ty, Txy = m.Txy;
    const invSq2 = Math.SQRT1_2;
    const dirT = (idx, ex, ey) => Tx[idx] * ex * ex + 2 * Txy[idx] * ex * ey + Ty[idx] * ey * ey;
    const harm = (a, b) => (a > 0 && b > 0) ? (2 * a * b) / (a + b) : 0;

    for (let y = 0; y < GRID; y++) {
      const row = y * GRID;
      for (let x = 0; x < GRID; x++) {
        const i = row + x;
        if (x + 1 < GRID) this.kE[i] = (2 / 3) * harm(dirT(i, 1, 0), dirT(i + 1, 1, 0));
        if (y + 1 < GRID) this.kS[i] = (2 / 3) * harm(dirT(i, 0, 1), dirT(i + GRID, 0, 1));
        if (x + 1 < GRID && y + 1 < GRID) {
          this.kSE[i] = (1 / 6) * harm(dirT(i, invSq2, invSq2), dirT(i + GRID + 1, invSq2, invSq2));
        }
        if (x - 1 >= 0 && y + 1 < GRID) {
          this.kSW[i] = (1 / 6) * harm(dirT(i, -invSq2, invSq2), dirT(i + GRID - 1, -invSq2, invSq2));
        }
      }
    }
    this.telemetry.materialUpdates++;
  }

  applyStrike(p) {
    if (!p || !validPoint(p.position) || !Number.isFinite(p.strength) || p.strength <= 0) return false;
    const radius = Number.isFinite(p.footprintRadius) && p.footprintRadius > 0 ? p.footprintRadius : 0.014;
    const sigma = Math.max(0.45, radius * (GRID - 1));
    const px = p.position.x * (GRID - 1);
    const py = p.position.y * (GRID - 1);
    const reach = Math.ceil(3.5 * sigma + 0.5);
    const minX = Math.max(1, Math.floor(px - reach));
    const maxX = Math.min(GRID - 2, Math.ceil(px + reach));
    const minY = Math.max(1, Math.floor(py - reach));
    const maxY = Math.min(GRID - 2, Math.ceil(py + reach));

    let normSq = 0;
    const weights = [];
    for (let gy = minY; gy <= maxY; gy++) {
      for (let gx = minX; gx <= maxX; gx++) {
        const w = integratedGaussian(gx, gy, px, py, sigma);
        if (w <= 0) continue;
        weights.push([gy * GRID + gx, w]);
        normSq += w * w;
      }
    }
    const norm = Math.sqrt(normSq);
    if (!(norm > 1e-18)) return false;

    const impulse = Math.min(0.055, p.strength);
    for (const [node, w] of weights) {
      if (w * w < 1e-12 * normSq) continue;
      const deltaV = impulse * (w / norm) * Math.sqrt(this.invRho[node]);
      const elapsed = Math.max(0, this.telemetry.physicsSteps - this.lastContactStep[node]);
      const memory = this.contactMemory[node] * Math.exp(-elapsed / CONTACT_RECOVERY_STEPS);
      const transfer = 1 - CONTACT_MAX_COMPLIANCE_LOSS * memory;
      this.contactMemory[node] = memory + (1 - memory) * Math.min(1, Math.abs(deltaV) / CONTACT_REFERENCE_DELTA_V);
      this.lastContactStep[node] = this.telemetry.physicsSteps;
      const delivered = deltaV * transfer;
      for (let step = 0; step < CONTACT_PULSE_STEPS; step++) {
        const slot = (this.contactCursor + step) % CONTACT_PULSE_STEPS;
        this.contactForces[slot * CELLS + node] += delivered * CONTACT_ENVELOPE[step];
      }
    }
    return true;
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

  getDiagnostics() {
    return {
      ...this.telemetry,
      grid: GRID,
      totalNodes: CELLS,
      activeNodes: CELLS,
      physicsRate: RATE
    };
  }

  process(_inputs, outputs) {
    const channels = outputs[0] || [];
    const left = channels[0];
    const right = channels[1];
    if (!left || !right) return !this.destroyed;
    left.fill(0);
    right.fill(0);
    if (this.destroyed) return false;

    for (let frame = 0; frame < left.length; frame++) {
      this.phase += RATE;
      this.samplesSinceStep++;
      if (this.phase >= sampleRate) {
        this.phase -= sampleRate;
        this.advancePhysics();
        const count = this.samplesSinceStep;
        for (let s = 1; s <= count; s++) {
          const tail = (this.queueHead + this.queueLength) & 63;
          const a = s / count;
          this.queueL[tail] = this.lastL + (this.outputL - this.lastL) * a;
          this.queueR[tail] = this.lastR + (this.outputR - this.lastR) * a;
          this.queueLength++;
        }
        this.lastL = this.outputL;
        this.lastR = this.outputR;
        this.samplesSinceStep = 0;
      }
      if (this.queueLength) {
        left[frame] = this.queueL[this.queueHead];
        right[frame] = this.queueR[this.queueHead];
        this.queueHead = (this.queueHead + 1) & 63;
        this.queueLength--;
      }
    }
    return true;
  }

  advancePhysics() {
    const offset = this.contactCursor * CELLS;
    for (let i = 0; i < CELLS; i++) {
      const f = this.contactForces[offset + i];
      if (f !== 0) {
        this.prev[i] -= f;
        this.contactForces[offset + i] = 0;
      }
    }
    this.contactCursor = (this.contactCursor + 1) % CONTACT_PULSE_STEPS;

    const cur = this.cur, prev = this.prev, next = this.next, lap = this.lap, mom = this.moment;
    const B = this.B, bed = this.bed, invRho = this.invRho, damp = this.damp;
    const kE = this.kE, kS = this.kS, kSE = this.kSE, kSW = this.kSW;

    for (let y = 1; y < GRID - 1; y++) {
      const r = y * GRID;
      for (let x = 1; x < GRID - 1; x++) {
        const i = r + x;
        const lu = -4 * cur[i] + cur[i - 1] + cur[i + 1] + cur[i - GRID] + cur[i + GRID];
        lap[i] = lu;
        mom[i] = B[i] * lu;
      }
    }

    for (let y = 1; y < GRID - 1; y++) {
      const r = y * GRID;
      for (let x = 1; x < GRID - 1; x++) {
        const i = r + x;
        const uc = cur[i];
        const up = prev[i];
        const lM = -4 * mom[i] + mom[i - 1] + mom[i + 1] + mom[i - GRID] + mom[i + GRID];
        const fT = kE[i - 1] * (cur[i - 1] - uc)
          + kE[i] * (cur[i + 1] - uc)
          + kS[i - GRID] * (cur[i - GRID] - uc)
          + kS[i] * (cur[i + GRID] - uc)
          + kSE[i - GRID - 1] * (cur[i - GRID - 1] - uc)
          + kSE[i] * (cur[i + GRID + 1] - uc)
          + kSW[i - GRID + 1] * (cur[i - GRID + 1] - uc)
          + kSW[i] * (cur[i + GRID - 1] - uc);
        const uNext = 2 * uc - up + (fT - lM - bed[i] * uc) * invRho[i] - damp[i] * (uc - up);
        if (!Number.isFinite(uNext)) {
          this.telemetry.nonFinite++;
          next[i] = 0; cur[i] = 0; prev[i] = 0;
        } else {
          next[i] = uNext;
        }
      }
    }

    this.prev = cur;
    this.cur = next;
    this.next = prev;

    const rawL = (this.cur[PICKUP_NODES_L[0]] + this.cur[PICKUP_NODES_L[1]] + this.cur[PICKUP_NODES_L[2]]) * PICKUP_GAIN;
    const rawR = (this.cur[PICKUP_NODES_R[0]] + this.cur[PICKUP_NODES_R[1]] + this.cur[PICKUP_NODES_R[2]]) * PICKUP_GAIN;
    const mixL = rawL + 0.14 * rawR;
    const mixR = rawR + 0.14 * rawL;
    this.telemetry.maxOutputAbs = Math.max(this.telemetry.maxOutputAbs, Math.abs(mixL), Math.abs(mixR));
    if (Math.abs(mixL) > 1 || Math.abs(mixR) > 1) this.telemetry.clipped++;
    this.outputL = mixL / (1 + Math.abs(mixL));
    this.outputR = mixR / (1 + Math.abs(mixR));
    this.telemetry.physicsSteps++;
  }
}

function validMaterial(m) {
  return m && m.B instanceof Float32Array && m.B.length === CELLS
    && m.Tx instanceof Float32Array && m.Tx.length === CELLS
    && m.Ty instanceof Float32Array && m.Ty.length === CELLS
    && m.Txy instanceof Float32Array && m.Txy.length === CELLS
    && m.bed instanceof Float32Array && m.bed.length === CELLS
    && m.invRho instanceof Float32Array && m.invRho.length === CELLS
    && m.damp instanceof Float32Array && m.damp.length === CELLS;
}

function integratedGaussian(cx, cy, x, y, sigma) {
  const q = 0.7745966692414834;
  const w0 = 0.5555555555555556;
  const w1 = 0.8888888888888888;
  let total = 0;
  for (let iy = -1; iy <= 1; iy++) {
    const oy = iy === 0 ? 0 : iy * q * 0.5;
    const wy = iy === 0 ? w1 : w0;
    for (let ix = -1; ix <= 1; ix++) {
      const ox = ix === 0 ? 0 : ix * q * 0.5;
      const wx = ix === 0 ? w1 : w0;
      const dx = cx + ox - x;
      const dy = cy + oy - y;
      total += wx * wy * Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma));
    }
  }
  return total;
}

function validPoint(p) {
  return p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
}

registerProcessor('acoustic-crust-processor', AcousticCrustProcessor);

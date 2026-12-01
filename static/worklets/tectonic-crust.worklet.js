const GRID = 40;
const CELLS = GRID * GRID;
const RATE = 9000;
const PULSE_STEPS = Math.round(RATE * 0.0025);
const RECOVERY_STEPS = Math.round(RATE * 0.065);
const REF_DELTA_V = 0.018;
const MAX_COMPLIANCE_LOSS = 0.25;

const PULSE_ENVELOPE = new Float64Array(PULSE_STEPS);
{
  let sum = 0;
  for (let s = 0; s < PULSE_STEPS; s += 1) {
    PULSE_ENVELOPE[s] = Math.sin(Math.PI * (s + 0.5) / PULSE_STEPS);
    sum += PULSE_ENVELOPE[s];
  }
  for (let s = 0; s < PULSE_STEPS; s += 1) PULSE_ENVELOPE[s] /= sum;
}

const toNode = (x, y) => (
  Math.max(1, Math.min(GRID - 2, Math.round(y * (GRID - 1)))) * GRID
  + Math.max(1, Math.min(GRID - 2, Math.round(x * (GRID - 1))))
);
const PICKUP_L = [toNode(0.26, 0.30), toNode(0.22, 0.56), toNode(0.34, 0.76)];
const PICKUP_R = [toNode(0.74, 0.30), toNode(0.78, 0.56), toNode(0.66, 0.76)];
const VELOCITY_READOUT_GAIN = 52.0 / Math.sqrt(3);

class TectonicCrustProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.destroyed = false;
    this.cur = new Float32Array(CELLS);
    this.prev = new Float32Array(CELLS);
    this.next = new Float32Array(CELLS);
    this.lap = new Float32Array(CELLS);
    this.moment = new Float32Array(CELLS);
    this.contactForces = new Float32Array(CELLS * PULSE_STEPS);
    this.contactMemory = new Float32Array(CELLS);
    this.lastContactStep = new Float64Array(CELLS);
    this.contactCursor = 0;

    this.B = new Float32Array(CELLS).fill(0.0003);
    this.bed = new Float32Array(CELLS).fill(0.0006);
    this.invRho = new Float32Array(CELLS).fill(1.0);
    this.damp = new Float32Array(CELLS).fill(0.024);
    this.kE = new Float32Array(CELLS).fill(0.002);
    this.kS = new Float32Array(CELLS).fill(0.002);
    this.kSE = new Float32Array(CELLS).fill(0.0005);
    this.kSW = new Float32Array(CELLS).fill(0.0005);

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

    this.telemetry = {
      materialUpdates: 0,
      strikes: 0,
      quakes: 0,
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
      if (!validMaterial(p)) { this.telemetry.dropped += 1; return; }
      this.installMaterial(p);
    } else if (message.type === 'strike') {
      if (!this.applyFootStrike(p)) this.telemetry.dropped += 1;
      else this.telemetry.strikes += 1;
    } else if (message.type === 'quake') {
      if (!this.applyQuakeDipole(p)) this.telemetry.dropped += 1;
      else this.telemetry.quakes += 1;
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

    for (let y = 0; y < GRID; y += 1) {
      const row = y * GRID;
      for (let x = 0; x < GRID; x += 1) {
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
    this.telemetry.materialUpdates += 1;
  }

  applyFootStrike(p) {
    if (!p || !validPoint(p.position) || !Number.isFinite(p.strength) || p.strength <= 0) return false;
    const radius = Number.isFinite(p.footprintRadius) && p.footprintRadius > 0 ? p.footprintRadius : 0.014;
    const hardness = clamp01(Number.isFinite(p.hardness) ? p.hardness : 0.2);
    const sigma = Math.max(0.45, radius * (GRID - 1));
    const px = p.position.x * (GRID - 1);
    const py = p.position.y * (GRID - 1);
    const reach = Math.ceil(3.0 * sigma + 1.0);
    const minX = Math.max(1, Math.floor(px - reach));
    const maxX = Math.min(GRID - 2, Math.ceil(px + reach));
    const minY = Math.max(1, Math.floor(py - reach));
    const maxY = Math.min(GRID - 2, Math.ceil(py + reach));

    const nodes = [];
    let posSum = 0;
    let ringSum = 0;
    for (let gy = minY; gy <= maxY; gy += 1) {
      for (let gx = minX; gx <= maxX; gx += 1) {
        const d2 = (gx - px) ** 2 + (gy - py) ** 2;
        const core = Math.exp(-d2 / (2 * sigma * sigma));
        const outer = Math.exp(-d2 / (2 * (sigma * 2.1) ** 2));
        nodes.push([gy * GRID + gx, core, outer]);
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

    const impulse = Math.min(0.065, p.strength * (0.85 + 0.35 * hardness));
    for (const [node, w] of weighted) {
      const deltaV = impulse * (w / norm) * Math.sqrt(this.invRho[node]);
      const elapsed = Math.max(0, this.telemetry.physicsSteps - this.lastContactStep[node]);
      const memory = this.contactMemory[node] * Math.exp(-elapsed / RECOVERY_STEPS);
      const transfer = 1 - MAX_COMPLIANCE_LOSS * memory;
      this.contactMemory[node] = memory + (1 - memory) * Math.min(1, Math.abs(deltaV) / REF_DELTA_V);
      this.lastContactStep[node] = this.telemetry.physicsSteps;
      const delivered = deltaV * transfer;
      for (let step = 0; step < PULSE_STEPS; step += 1) {
        const slot = (this.contactCursor + step) % PULSE_STEPS;
        this.contactForces[slot * CELLS + node] += delivered * PULSE_ENVELOPE[step];
      }
    }
    return true;
  }

  applyQuakeDipole(q) {
    if (!q || !Number.isFinite(q.x) || !Number.isFinite(q.y)
      || q.x <= 0.03 || q.x >= 0.97 || q.y <= 0.03 || q.y >= 0.97) return false;
    const slip = Number.isFinite(q.slip) ? q.slip : 0.1;
    const angle = Number.isFinite(q.angle) ? q.angle : 0;
    const brittle = clamp01(Number.isFinite(q.brittle) ? q.brittle : 0.5);
    const gx = Math.max(2, Math.min(GRID - 3, Math.round(q.x * (GRID - 1))));
    const gy = Math.max(2, Math.min(GRID - 3, Math.round(q.y * (GRID - 1))));
    const nx = Math.round(-Math.sin(angle));
    const ny = Math.round(Math.cos(angle));
    const dx = nx === 0 && ny === 0 ? 1 : nx;
    const dy = ny;
    const nPos = (gy + dy) * GRID + (gx + dx);
    const nNeg = (gy - dy) * GRID + (gx - dx);
    const amp = Math.min(0.055, 0.018 * Math.sqrt(Math.max(0, slip)) * (0.7 + 0.6 * brittle));
    for (let s = 0; s < 3; s += 1) {
      const slot = (this.contactCursor + s) % PULSE_STEPS;
      const w = (s === 1 ? 0.5 : 0.25) * amp;
      this.contactForces[slot * CELLS + nPos] += w * Math.sqrt(this.invRho[nPos]);
      this.contactForces[slot * CELLS + nNeg] -= w * Math.sqrt(this.invRho[nNeg]);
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
    this.dcPrevInL = 0;
    this.dcPrevOutL = 0;
    this.dcPrevInR = 0;
    this.dcPrevOutR = 0;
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

    for (let frame = 0; frame < left.length; frame += 1) {
      this.phase += RATE;
      this.samplesSinceStep += 1;
      if (this.phase >= sampleRate) {
        this.phase -= sampleRate;
        this.advancePhysics();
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
        left[frame] = this.queueL[this.queueHead];
        right[frame] = this.queueR[this.queueHead];
        this.queueHead = (this.queueHead + 1) & 63;
        this.queueLength -= 1;
      }
    }
    return true;
  }

  advancePhysics() {
    const offset = this.contactCursor * CELLS;
    for (let i = 0; i < CELLS; i += 1) {
      const f = this.contactForces[offset + i];
      if (f !== 0) {
        this.prev[i] -= f;
        this.contactForces[offset + i] = 0;
      }
    }
    this.contactCursor = (this.contactCursor + 1) % PULSE_STEPS;

    const cur = this.cur, prev = this.prev, next = this.next, lap = this.lap, mom = this.moment;
    const B = this.B, bed = this.bed, invRho = this.invRho, damp = this.damp;
    const kE = this.kE, kS = this.kS, kSE = this.kSE, kSW = this.kSW;

    for (let y = 1; y < GRID - 1; y += 1) {
      const r = y * GRID;
      for (let x = 1; x < GRID - 1; x += 1) {
        const i = r + x;
        const lu = -4 * cur[i] + cur[i - 1] + cur[i + 1] + cur[i - GRID] + cur[i + GRID];
        lap[i] = lu;
        mom[i] = B[i] * lu;
      }
    }

    for (let y = 1; y < GRID - 1; y += 1) {
      const r = y * GRID;
      for (let x = 1; x < GRID - 1; x += 1) {
        const i = r + x;
        const uc = cur[i];
        const up = prev[i];
        const lM = -4 * mom[i] + mom[i - 1] + mom[i + 1] + mom[i - GRID] + mom[i + GRID];
        const fT = kE[i - 1] * (cur[i - 1] - uc) + kE[i] * (cur[i + 1] - uc)
          + kS[i - GRID] * (cur[i - GRID] - uc) + kS[i] * (cur[i + GRID] - uc)
          + kSE[i - GRID - 1] * (cur[i - GRID - 1] - uc) + kSE[i] * (cur[i + GRID + 1] - uc)
          + kSW[i - GRID + 1] * (cur[i - GRID + 1] - uc) + kSW[i] * (cur[i + GRID - 1] - uc);
        const uNext = 2 * uc - up + (fT - lM - bed[i] * uc) * invRho[i] - damp[i] * (uc - up);
        if (!Number.isFinite(uNext)) {
          this.telemetry.nonFinite += 1;
          next[i] = 0; cur[i] = 0; prev[i] = 0;
        } else {
          next[i] = uNext;
        }
      }
    }

    this.prev = cur;
    this.cur = next;
    this.next = prev;

    const nCur = this.cur, nPrev = this.prev;
    const pVel = (p) => (nCur[p] - nPrev[p]) - 0.18 * (
      (nCur[p - 1] - nPrev[p - 1]) + (nCur[p + 1] - nPrev[p + 1])
      + (nCur[p - GRID] - nPrev[p - GRID]) + (nCur[p + GRID] - nPrev[p + GRID])
    );
    const vL = (pVel(PICKUP_L[0]) + pVel(PICKUP_L[1]) + pVel(PICKUP_L[2])) * VELOCITY_READOUT_GAIN;
    const vR = (pVel(PICKUP_R[0]) + pVel(PICKUP_R[1]) + pVel(PICKUP_R[2])) * VELOCITY_READOUT_GAIN;

    const hpL = vL - this.dcPrevInL + 0.89 * this.dcPrevOutL;
    this.dcPrevInL = vL;
    this.dcPrevOutL = hpL;
    const hpR = vR - this.dcPrevInR + 0.89 * this.dcPrevOutR;
    this.dcPrevInR = vR;
    this.dcPrevOutR = hpR;

    const mixL = hpL + 0.14 * hpR;
    const mixR = hpR + 0.14 * hpL;
    this.telemetry.maxOutputAbs = Math.max(this.telemetry.maxOutputAbs, Math.abs(mixL), Math.abs(mixR));
    if (Math.abs(mixL) > 1 || Math.abs(mixR) > 1) this.telemetry.clipped += 1;
    this.outputL = mixL / (1 + Math.abs(mixL));
    this.outputR = mixR / (1 + Math.abs(mixR));
    this.telemetry.physicsSteps += 1;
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

function validPoint(p) {
  return p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
}

function clamp01(v) { return Math.max(0, Math.min(1, v)); }

registerProcessor('tectonic-crust-processor', TectonicCrustProcessor);

export const TECTONIC_GRID_SIZE = 80;
export const TECTONIC_SOLVER_GRID = 40;

const CELLS = TECTONIC_GRID_SIZE * TECTONIC_GRID_SIZE;
const SOLVER_CELLS = TECTONIC_SOLVER_GRID * TECTONIC_SOLVER_GRID;
const LN_TWO = Math.LN2;
const COMPACTION_HALF_LIFE_S = 750;
const MINERAL_HALF_LIFE_S = 2400;
const DAMAGE_HEAL_HALF_LIFE_S = 85;
const TENSOR_HALF_LIFE_S = 160;
const STRAIN_RELAX_HALF_LIFE_S = 90;
const VIB_FAST_TAU_S = 0.06;
const VIB_SLOW_TAU_S = 1.8;
const DEPOSIT_RADIUS = 0.016;
const COMPACTION_DOSE = 0.036;
const MINERAL_RATE = 0.145;
const TENSOR_DOSE = 0.105;
const SHEAR_FATIGUE_RATE = 0.28;
const STRAIN_FOOT_GAIN = 0.075;
const MAX_AVALANCHE_SWEEPS = 10;

const DEFAULT_CONFIG = Object.freeze({
  avalancheTransfer: 0.72,
  strainGain: 1.0,
  fatigueGain: 1.0,
  vibFatigueGain: 1.0,
  quenchRateScale: 1.0,
  binderHalfSaturation: 0.035,
  cleavageCutEnabled: true,
  cleavageHealHalfLifeS: 1800,
  seamReliefThreshold: 0.55
});

/**
 * 80x80 piezo-tectonic crust field supporting co-catalytic sintering, stride
 * anisotropy, elastic strain accumulation, cascading stick-slip micro-quakes,
 * symmetric 2x2 directional cleavage damage tensors, and dual fast/slow
 * pre-master vibration envelopes on a 40x40 solver grid.
 */
export class TectonicCrustField {
  constructor(config = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.width = TECTONIC_GRID_SIZE;
    this.height = TECTONIC_GRID_SIZE;
    this.solverGrid = TECTONIC_SOLVER_GRID;
    this.compaction = new Float32Array(CELLS);
    this.mineral = new Float32Array(CELLS);
    this.quench = new Float32Array(CELLS);
    this.quenchFlux = new Float32Array(CELLS);
    this.damage = new Float32Array(CELLS);
    this.cxx = new Float32Array(CELLS);
    this.cyy = new Float32Array(CELLS);
    this.cxy = new Float32Array(CELLS);
    this.strain = new Float32Array(CELLS);
    this.slipFlash = new Float32Array(CELLS);
    this.jxx = new Float32Array(CELLS);
    this.jyy = new Float32Array(CELLS);
    this.jxy = new Float32Array(CELLS);
    this.vibFast = new Float32Array(SOLVER_CELLS);
    this.vibSlow = new Float32Array(SOLVER_CELLS);
    this.reset();
  }

  reset() {
    this.compaction.fill(0);
    this.mineral.fill(0);
    this.quench.fill(0);
    this.quenchFlux.fill(0);
    this.damage.fill(0);
    this.cxx.fill(0);
    this.cyy.fill(0);
    this.cxy.fill(0);
    this.strain.fill(0);
    this.slipFlash.fill(0);
    this.jxx.fill(0);
    this.jyy.fill(0);
    this.jxy.fill(0);
    this.vibFast.fill(0);
    this.vibSlow.fill(0);
    this.revision = 0;
    this.totalFootContacts = 0;
    this.totalQuakeSlips = 0;
    this.totalAvalanches = 0;
    this.maxCascadeSize = 0;
    this.recentQuakes = [];
    this.avalancheHistory = [];
  }

  depositCleavage(idx, delta, ux, uy) {
    if (!(delta > 0)) return;
    // Normal vector across the crack running along unit direction (ux, uy)
    const len = Math.hypot(ux, uy) || 1;
    const nx = -uy / len;
    const ny = ux / len;
    const curMax = eigSym2x2(this.cxx[idx], this.cyy[idx], this.cxy[idx]).lMax;
    const headroom = Math.max(0, 1 - curMax);
    const add = Math.min(headroom, delta * (1 - 0.50 * curMax));
    if (add <= 0) return;
    this.cxx[idx] += add * nx * nx;
    this.cyy[idx] += add * ny * ny;
    this.cxy[idx] += add * nx * ny;
    this.damage[idx] = clamp01(eigSym2x2(this.cxx[idx], this.cyy[idx], this.cxy[idx]).lMax);
  }

  relax(dtSeconds) {
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return;
    const cleavageMode = this.config.cleavageCutEnabled !== false;
    const compDecay = LN_TWO * dtSeconds / COMPACTION_HALF_LIFE_S;
    const minDecay = LN_TWO * dtSeconds / MINERAL_HALF_LIFE_S;
    const healHalfLife = cleavageMode ? this.config.cleavageHealHalfLifeS : DAMAGE_HEAL_HALF_LIFE_S;
    const healMul = Number.isFinite(healHalfLife) && healHalfLife > 0
      ? Math.exp(-LN_TWO * dtSeconds / healHalfLife)
      : 1;
    const tensorMul = Math.exp(-LN_TWO * dtSeconds / TENSOR_HALF_LIFE_S);
    const strainMul = Math.exp(-LN_TWO * dtSeconds / STRAIN_RELAX_HALF_LIFE_S);
    const flashMul = Math.exp(-dtSeconds / 0.35);
    const fluxMul = Math.exp(-dtSeconds / 14);

    for (let i = 0; i < CELLS; i += 1) {
      const c = this.mineral[i];
      const d = this.damage[i];
      this.compaction[i] = clamp01(this.compaction[i] * Math.exp(-compDecay / (1 + 8 * c)));
      this.mineral[i] = clamp01(c * Math.exp(-minDecay * (1 + (cleavageMode ? 0.35 : 2.5) * d)));
      if (healMul !== 1) {
        this.cxx[i] *= healMul;
        this.cyy[i] *= healMul;
        this.cxy[i] *= healMul;
        this.damage[i] = clamp01(d * healMul);
      }
      this.strain[i] = Math.max(0, this.strain[i] * strainMul);
      this.slipFlash[i] *= flashMul;
      this.jxx[i] *= tensorMul;
      this.jyy[i] *= tensorMul;
      this.jxy[i] *= tensorMul;
      this.quenchFlux[i] *= fluxMul;
    }
  }

  /** Integrate 40x40 pre-master kinetic+potential energy into fast & slow envelopes. */
  advanceVibration(energy40, dtSeconds) {
    if (!energy40 || energy40.length !== SOLVER_CELLS || !Number.isFinite(dtSeconds) || dtSeconds <= 0) return;
    const alphaFast = 1 - Math.exp(-dtSeconds / VIB_FAST_TAU_S);
    const alphaSlow = 1 - Math.exp(-dtSeconds / VIB_SLOW_TAU_S);
    for (let i = 0; i < SOLVER_CELLS; i += 1) {
      const raw = Math.max(0, energy40[i]);
      const normFast = raw / (raw + 4.5e-8);
      const normSlow = raw / (raw + 3.0e-8);
      this.vibFast[i] = clamp01(this.vibFast[i] + (normFast - this.vibFast[i]) * alphaFast);
      this.vibSlow[i] = clamp01(this.vibSlow[i] + (normSlow - this.vibSlow[i]) * alphaSlow);
    }

    if (this.config.vibFatigueGain > 0 && this.config.strainGain > 0) {
      const W = TECTONIC_GRID_SIZE;
      const SW = TECTONIC_SOLVER_GRID;
      for (let y = 0; y < W; y += 1) {
        const sy = Math.min(SW - 1, y >> 1);
        for (let x = 0; x < W; x += 1) {
          const sx = Math.min(SW - 1, x >> 1);
          const vf = this.vibFast[sy * SW + sx];
          if (vf <= 0.04) continue;
          const idx = y * W + x;
          const c = this.mineral[idx];
          if (c > 0.12) {
            this.strain[idx] += this.config.vibFatigueGain * vf * c * (0.4 + 0.8 * this.quench[idx]) * dtSeconds * 0.085;
          }
        }
      }
    }
  }

  /**
   * Resolve stick-slip shear ruptures and stress redistribution cascades.
   * Returns newly fired quake impulses for the acoustic solver.
   */
  advanceTectonics(simulationTimeMs = 0) {
    const W = TECTONIC_GRID_SIZE;
    const transfer = Math.max(0, this.config.avalancheTransfer);
    const quakes = [];
    let cascadeCells = 0;
    let totalSlip = 0;
    let sumX = 0;
    let sumY = 0;

    if (this.config.strainGain <= 0) {
      this.recentQuakes = [];
      return quakes;
    }

    const cleavageMode = this.config.cleavageCutEnabled !== false;
    const seamRelief = this.config.seamReliefThreshold ?? 0.55;

    for (let sweep = 0; sweep < MAX_AVALANCHE_SWEEPS; sweep += 1) {
      const yielding = [];
      for (let y = 1; y < W - 1; y += 1) {
        const row = y * W;
        for (let x = 1; x < W - 1; x += 1) {
          const idx = row + x;
          const c = this.mineral[idx];
          if (c < 0.10) continue;
          const q = this.quench[idx];
          const d = this.damage[idx];
          const threshold = cleavageMode
            ? 0.18 + 0.40 * c * (1 - 0.45 * q) * (1 - 0.20 * Math.min(d, 0.40) + 1.45 * Math.max(0, d - seamRelief))
            : 0.18 + 0.40 * c * (1 - 0.50 * q) * (1 - 0.45 * d);
          if (this.strain[idx] > threshold) {
            yielding.push([idx, x, y, threshold]);
          }
        }
      }
      if (!yielding.length) break;

      for (const [idx, x, y] of yielding) {
        const sVal = this.strain[idx];
        const residual = sVal * 0.08;
        const slip = Math.min(1.5, sVal - residual);
        this.strain[idx] = Math.max(0, sVal - slip);
        const xx = this.jxx[idx], yy = this.jyy[idx], xy = this.jxy[idx];
        const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
        const ux = Math.cos(angle);
        const uy = Math.sin(angle);

        if (cleavageMode) {
          this.depositCleavage(idx, 0.24 * slip, ux, uy);
        } else {
          this.damage[idx] = clamp01(this.damage[idx] + 0.16 * slip * (1 - this.damage[idx]));
        }
        this.slipFlash[idx] = Math.min(1, this.slipFlash[idx] + 0.75 + 0.5 * slip);

        // Redistribute fraction `transfer` across valid neighbors (in cleavage mode, bias ahead into intact crust)
        const totalShare = transfer * slip;
        if (totalShare > 0) {
          if (cleavageMode) {
            const neigh = [
              [idx - 1, -1, 0],
              [idx + 1, 1, 0],
              [idx - W, 0, -1],
              [idx + W, 0, 1]
            ];
            let wSum = 0;
            const weights = [0, 0, 0, 0];
            for (let k = 0; k < 4; k += 1) {
              const [nIdx, dx, dy] = neigh[k];
              if (this.mineral[nIdx] < 0.08) continue;
              const nd = this.damage[nIdx];
              const intactFactor = Math.max(0.08, 1 - 0.75 * nd);
              const tipBias = 0.55 + 0.75 * Math.abs(dx * ux + dy * uy);
              const w = intactFactor * tipBias;
              weights[k] = w;
              wSum += w;
            }
            if (wSum > 0) {
              for (let k = 0; k < 4; k += 1) {
                if (weights[k] > 0) {
                  const nIdx = neigh[k][0];
                  this.strain[nIdx] = Math.min(2.5, this.strain[nIdx] + totalShare * (weights[k] / wSum));
                }
              }
            }
          } else {
            const share = totalShare * 0.25;
            for (const nIdx of [idx - 1, idx + 1, idx - W, idx + W]) {
              if (this.mineral[nIdx] >= 0.08) this.strain[nIdx] = Math.min(2.5, this.strain[nIdx] + share);
            }
          }
        }

        const nx = x / (W - 1);
        const ny = y / (W - 1);
        quakes.push({
          x: nx,
          y: ny,
          slip,
          angle,
          brittle: this.quench[idx]
        });
        cascadeCells += 1;
        totalSlip += slip;
        sumX += nx;
        sumY += ny;
        this.totalQuakeSlips += 1;
      }
    }

    if (cascadeCells > 0) {
      this.totalAvalanches += 1;
      if (cascadeCells > this.maxCascadeSize) this.maxCascadeSize = cascadeCells;
      this.avalancheHistory.push({
        timeMs: simulationTimeMs,
        cascadeSize: cascadeCells,
        totalSlip: Number(totalSlip.toFixed(4)),
        x: Number((sumX / cascadeCells).toFixed(3)),
        y: Number((sumY / cascadeCells).toFixed(3))
      });
      if (this.avalancheHistory.length > 512) this.avalancheHistory.shift();
      this.revision += 1;
    }
    this.recentQuakes = quakes;
    return quakes;
  }

  applyFootContact(event, { heading = 0, speed = 0, arousal = 0, pheromoneSampler = null } = {}) {
    if (event?.type !== 'FOOT_CONTACT' || !Array.isArray(event.contacts)) return [];
    const responses = [];
    const moving = Number.isFinite(speed) && speed > 0.005;
    const ux = moving ? Math.cos(heading) : 0;
    const uy = moving ? Math.sin(heading) : 0;
    const speedFactor = clamp01(speed / 0.11);
    const radius = DEPOSIT_RADIUS;
    const sigma = radius * 0.5;
    const W = TECTONIC_GRID_SIZE;
    const rx = radius * (W - 1);
    const ry = radius * (W - 1);

    for (const contact of event.contacts) {
      if (typeof contact?.legId !== 'string' || !contact.legId || !validPoint(contact.position)) continue;
      const { x, y } = contact.position;
      if (x < 0 || x > 1 || y < 0 || y > 1) continue;

      const local = this.sampleMaterialAt(x, y);
      const cleavageMode = this.config.cleavageCutEnabled !== false;
      const integrity = cleavageMode
        ? local.mineral * (1 - 0.25 * local.damage)
        : local.mineral * (1 - 0.78 * local.damage);
      const hardness = clamp01(0.15 * local.compaction + 0.85 * integrity);
      responses.push({
        legId: contact.legId,
        position: { x, y },
        hardness,
        integrity,
        mineral: local.mineral,
        damage: local.damage,
        footprintRadius: 0.020 - 0.010 * hardness,
        strengthTransfer: (0.80 + 0.38 * hardness) * (1 + 0.55 * clamp01(arousal))
      });

      const chem = typeof pheromoneSampler === 'function' ? Math.max(0, pheromoneSampler(x, y) || 0) : 0;
      const binder = chem / (chem + this.config.binderHalfSaturation);

      const gx = x * (W - 1);
      const gy = y * (W - 1);
      const minX = Math.max(0, Math.floor(gx - rx));
      const maxX = Math.min(W - 1, Math.ceil(gx + rx));
      const minY = Math.max(0, Math.floor(gy - ry));
      const maxY = Math.min(W - 1, Math.ceil(gy + ry));

      for (let iy = minY; iy <= maxY; iy += 1) {
        const cy = iy / (W - 1);
        for (let ix = minX; ix <= maxX; ix += 1) {
          const cx = ix / (W - 1);
          const dist = Math.hypot(cx - x, cy - y);
          if (dist > radius) continue;
          const weight = Math.exp(-0.5 * (dist / sigma) ** 2);
          const idx = iy * W + ix;

          const mOld = this.compaction[idx];
          const mNew = clamp01(mOld + (1 - mOld) * COMPACTION_DOSE * weight);
          this.compaction[idx] = mNew;

          if (moving) {
            const wT = TENSOR_DOSE * weight * (0.4 + 0.6 * speedFactor);
            this.jxx[idx] += wT * ux * ux;
            this.jyy[idx] += wT * uy * uy;
            this.jxy[idx] += wT * ux * uy;
          }

          const cOld = this.mineral[idx];
          const dOld = this.damage[idx];
          const cleavageMode = this.config.cleavageCutEnabled !== false;
          // Inject tectonic shear strain proportional to local stiffness & arousal (already-cleaved seams carry less load)
          if (cOld > 0.08 && this.config.strainGain > 0) {
            const loadScale = cleavageMode ? (1 - 0.72 * dOld) : (1 - 0.5 * dOld);
            this.strain[idx] += STRAIN_FOOT_GAIN * this.config.strainGain * weight
              * cOld * (0.55 + 0.90 * clamp01(arousal)) * Math.max(0.12, loadScale);
          }

          // Cross-shear micro-fracture (deposits directional cleavage cut in cleavage mode)
          if (moving && cOld > 0.12 && this.config.fatigueGain > 0) {
            const jxx = this.jxx[idx], jyy = this.jyy[idx], jxy = this.jxy[idx];
            const trace = jxx + jyy;
            const dev = Math.hypot(jxx - jyy, 2 * jxy);
            const alpha = dev / (trace + 0.05);
            if (alpha > (cleavageMode ? 0.14 : 0.10)) {
              const phi = 0.5 * Math.atan2(2 * jxy, jxx - jyy);
              const s = Math.sin(heading - phi);
              const crossShear = s * s;
              if (crossShear > (cleavageMode ? 0.20 : 0.16)) {
                const dDelta = SHEAR_FATIGUE_RATE * this.config.fatigueGain * weight
                  * (cOld ** 1.35) * alpha * crossShear * (0.45 + 0.85 * this.quench[idx]);
                if (cleavageMode) {
                  this.depositCleavage(idx, dDelta * 0.90, ux, uy);
                } else {
                  this.damage[idx] = clamp01(dOld + dDelta);
                }
              }
            }
          }

          const cDelta = MINERAL_RATE * weight * (1 - cOld) * (1 - cOld)
            * (0.08 + 0.92 * binder) * (0.20 + 0.80 * mNew) * (1 - (cleavageMode ? 0.78 : 0.60) * dOld);
          if (cDelta > 0) {
            const cNew = clamp01(cOld + cDelta);
            this.mineral[idx] = cNew;
            const flux = clamp01(this.quenchFlux[idx] + cDelta * 22.0 * this.config.quenchRateScale);
            this.quenchFlux[idx] = flux;
            const blend = cDelta / (cNew + 0.03);
            this.quench[idx] = clamp01(this.quench[idx] + (flux - this.quench[idx]) * blend);
          }
        }
      }
      this.totalFootContacts += 1;
    }
    if (responses.length) this.revision += 1;
    return responses;
  }

  sampleMaterialAt(x, y) {
    const W = TECTONIC_GRID_SIZE;
    const col = Math.max(0, Math.min(W - 1, Math.round(x * (W - 1))));
    const row = Math.max(0, Math.min(W - 1, Math.round(y * (W - 1))));
    const idx = row * W + col;
    return {
      compaction: this.compaction[idx],
      mineral: this.mineral[idx],
      quench: this.quench[idx],
      damage: this.damage[idx],
      strain: this.strain[idx]
    };
  }

  sampleIntegrityAt(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) return 0;
    const m = this.sampleMaterialAt(x, y);
    const cleavageMode = this.config.cleavageCutEnabled !== false;
    return clamp01(m.mineral * (1 - (cleavageMode ? 0.25 : 0.78) * m.damage));
  }

  sampleCleavageAt(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) {
      return { lMax: 0, lMin: 0, nx: 1, ny: 0, trace: 0 };
    }
    const W = TECTONIC_GRID_SIZE;
    const col = Math.max(0, Math.min(W - 1, Math.round(x * (W - 1))));
    const row = Math.max(0, Math.min(W - 1, Math.round(y * (W - 1))));
    const idx = row * W + col;
    const cxx = this.cxx[idx], cyy = this.cyy[idx], cxy = this.cxy[idx];
    const eig = eigSym2x2(cxx, cyy, cxy);
    return { ...eig, trace: cxx + cyy };
  }

  sampleVibrationAt(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) {
      return { fast: 0, slow: 0 };
    }
    const SW = TECTONIC_SOLVER_GRID;
    const gx = x * (SW - 1);
    const gy = y * (SW - 1);
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    const x1 = Math.min(SW - 1, x0 + 1), y1 = Math.min(SW - 1, y0 + 1);
    const tx = gx - x0, ty = gy - y0;
    const bilerp = (arr) => mix(
      mix(arr[y0 * SW + x0], arr[y0 * SW + x1], tx),
      mix(arr[y1 * SW + x0], arr[y1 * SW + x1], tx),
      ty
    );
    return {
      fast: clamp01(bilerp(this.vibFast)),
      slow: clamp01(bilerp(this.vibSlow))
    };
  }

  deriveMaterialGrid40() {
    const W = TECTONIC_GRID_SIZE;
    const SW = TECTONIC_SOLVER_GRID;
    const B = new Float32Array(SOLVER_CELLS);
    const Tx = new Float32Array(SOLVER_CELLS);
    const Ty = new Float32Array(SOLVER_CELLS);
    const Txy = new Float32Array(SOLVER_CELLS);
    const bed = new Float32Array(SOLVER_CELLS);
    const invRho = new Float32Array(SOLVER_CELLS);
    const damp = new Float32Array(SOLVER_CELLS);

    const cleavageMode = this.config.cleavageCutEnabled !== false;

    for (let sy = 0; sy < SW; sy += 1) {
      const y0 = sy * 2;
      for (let sx = 0; sx < SW; sx += 1) {
        const x0 = sx * 2;
        let m = 0, c = 0, q = 0, d = 0, xx = 0, yy = 0, xy = 0;
        let acxx = 0, acyy = 0, acxy = 0;
        let maxSubD = -1, mcxx = 0, mcyy = 0, mcxy = 0;
        for (let dy = 0; dy < 2; dy += 1) {
          const row = (y0 + dy) * W;
          for (let dx = 0; dx < 2; dx += 1) {
            const idx = row + x0 + dx;
            m += this.compaction[idx];
            c += this.mineral[idx];
            q += this.quench[idx];
            d += this.damage[idx];
            xx += this.jxx[idx];
            yy += this.jyy[idx];
            xy += this.jxy[idx];
            const sxx = this.cxx[idx], syy = this.cyy[idx], sxy = this.cxy[idx];
            acxx += sxx; acyy += syy; acxy += sxy;
            if (this.damage[idx] > maxSubD) {
              maxSubD = this.damage[idx];
              mcxx = sxx; mcyy = syy; mcxy = sxy;
            }
          }
        }
        m *= 0.25; c *= 0.25; q *= 0.25; d *= 0.25;
        xx *= 0.25; yy *= 0.25; xy *= 0.25;
        acxx *= 0.25; acyy *= 0.25; acxy *= 0.25;

        const out = sy * SW + sx;
        const alpha = clamp01(Math.hypot(xx - yy, 2 * xy) / (xx + yy + 0.05));
        const phi = 0.5 * Math.atan2(2 * xy, xx - yy);
        const cosPhi = Math.cos(phi), sinPhi = Math.sin(phi);

        if (cleavageMode) {
          // Preserve uncracked ceramic interior stiffness; sever acoustic coupling ONLY across directional cleavage cuts
          const perc = smoothstep(0.10, 0.50, c);
          const bcxx = 0.35 * acxx + 0.65 * mcxx;
          const bcyy = 0.35 * acyy + 0.65 * mcyy;
          const bcxy = 0.35 * acxy + 0.65 * mcxy;
          const crack = eigSym2x2(bcxx, bcyy, bcxy);

          const cut1 = 1 - 0.96 * smoothstep(0.10, 0.72, crack.lMax);
          const cut2 = 1 - 0.96 * smoothstep(0.10, 0.72, crack.lMin);
          const cutMin = Math.min(cut1, cut2);

          const baseBending = Math.min(0.026,
            0.0008 + 0.024 * (0.25 * c + 0.75 * perc) * (0.65 + 0.65 * q));
          const bending = baseBending * (0.18 + 0.82 * cutMin);

          const meanT = Math.min(0.20,
            0.006 + 0.185 * (0.25 * c + 0.75 * perc) * (0.70 + 0.52 * q));
          const tPar = Math.min(0.23, meanT * (1 + 0.75 * alpha * Math.max(c, perc)));
          const tPerp = Math.max(0.004, meanT * (1 - 0.55 * alpha * Math.max(c, perc)));

          const tx0 = tPar * cosPhi * cosPhi + tPerp * sinPhi * sinPhi;
          const ty0 = tPar * sinPhi * sinPhi + tPerp * cosPhi * cosPhi;
          const txy0 = (tPar - tPerp) * cosPhi * sinPhi;

          // Symmetric directional cut operator K = sqrt(cut1)*n*n^T + sqrt(cut2)*t*t^T
          const k1 = Math.sqrt(cut1);
          const k2 = Math.sqrt(cut2);
          const nx = crack.nx, ny = crack.ny;
          const kxx = k1 * nx * nx + k2 * ny * ny;
          const kyy = k1 * ny * ny + k2 * nx * nx;
          const kxy = (k1 - k2) * nx * ny;

          const axx = kxx * tx0 + kxy * txy0;
          const axy = kxx * txy0 + kxy * ty0;
          const ayx = kxy * tx0 + kyy * txy0;
          const ayy = kxy * txy0 + kyy * ty0;

          Tx[out] = axx * kxx + axy * kxy;
          Ty[out] = ayx * kxy + ayy * kyy;
          Txy[out] = axx * kxy + axy * kyy;

          const rhoVal = 1.0 + 0.45 * c * (1 - 0.50 * q) + 0.16 * m;
          const intactDamp = 0.020 * (1 - perc) + (0.0014 - 0.0008 * q) * perc;
          const dampVal = Math.min(0.026, intactDamp + 0.008 * crack.lMax * c);
          const bedVal = 0.0009 + 0.0032 * perc * (0.30 + 0.70 * cutMin);

          B[out] = bending;
          bed[out] = bedVal;
          invRho[out] = 1 / rhoVal;
          damp[out] = dampVal;
        } else {
          const integrity = clamp01(c * (1 - 0.80 * d));
          const perc = smoothstep(0.10, 0.50, integrity);
          const bending = Math.min(0.028,
            0.0008 + 0.026 * (0.25 * integrity + 0.75 * perc) * (0.65 + 0.65 * q) * (1 - 0.75 * d));
          const meanT = Math.min(0.14,
            0.008 + 0.125 * (0.30 * integrity + 0.70 * perc) * (0.70 + 0.55 * q) * (1 - 0.80 * d));
          const tPar = Math.min(0.18, meanT * (1 + 0.85 * alpha * Math.max(integrity, perc)));
          const tPerp = Math.max(0.003, meanT * (1 - 0.65 * alpha * Math.max(integrity, perc)));

          const rhoVal = 1.0 + 0.50 * integrity * (1 - 0.55 * q) + 0.16 * m;
          const intactDamp = 0.022 * (1 - perc) + (0.0014 - 0.0009 * q) * perc;
          const dampVal = Math.min(0.055, intactDamp + 0.036 * d * c);
          const bedVal = 0.0025 + 0.012 * perc * (1 - 0.50 * d);

          B[out] = bending;
          Tx[out] = tPar * cosPhi * cosPhi + tPerp * sinPhi * sinPhi;
          Ty[out] = tPar * sinPhi * sinPhi + tPerp * cosPhi * cosPhi;
          Txy[out] = (tPar - tPerp) * cosPhi * sinPhi;
          bed[out] = bedVal;
          invRho[out] = 1 / rhoVal;
          damp[out] = dampVal;
        }
      }
    }
    return { width: SW, height: SW, B, Tx, Ty, Txy, bed, invRho, damp };
  }

  getSummaryStats() {
    let minCells = 0, fracCells = 0, sumC = 0, sumD = 0, sumS = 0, maxC = 0, maxD = 0, maxS = 0;
    for (let i = 0; i < CELLS; i += 1) {
      const c = this.mineral[i], d = this.damage[i], s = this.strain[i];
      sumC += c; sumD += d; sumS += s;
      if (c > maxC) maxC = c;
      if (d > maxD) maxD = d;
      if (s > maxS) maxS = s;
      if (c >= 0.15) minCells += 1;
      if (c >= 0.15 && d >= 0.12) fracCells += 1;
    }
    let meanFast = 0, maxFast = 0, meanSlow = 0, maxSlow = 0;
    for (let i = 0; i < SOLVER_CELLS; i += 1) {
      meanFast += this.vibFast[i];
      meanSlow += this.vibSlow[i];
      if (this.vibFast[i] > maxFast) maxFast = this.vibFast[i];
      if (this.vibSlow[i] > maxSlow) maxSlow = this.vibSlow[i];
    }
    return {
      revision: this.revision,
      totalFootContacts: this.totalFootContacts,
      totalQuakeSlips: this.totalQuakeSlips,
      totalAvalanches: this.totalAvalanches,
      maxCascadeSize: this.maxCascadeSize,
      mineralizedPct: Number((100 * minCells / CELLS).toFixed(2)),
      fracturedPct: Number((100 * fracCells / CELLS).toFixed(2)),
      meanMineral: Number((sumC / CELLS).toFixed(4)),
      maxMineral: Number(maxC.toFixed(4)),
      meanDamage: Number((sumD / CELLS).toFixed(4)),
      maxDamage: Number(maxD.toFixed(4)),
      meanStrain: Number((sumS / CELLS).toFixed(4)),
      maxStrain: Number(maxS.toFixed(4)),
      meanVibFast: Number((meanFast / SOLVER_CELLS).toFixed(4)),
      maxVibFast: Number(maxFast.toFixed(4)),
      meanVibSlow: Number((meanSlow / SOLVER_CELLS).toFixed(4)),
      maxVibSlow: Number(maxSlow.toFixed(4))
    };
  }

  getSnapshot() {
    return {
      width: this.width,
      height: this.height,
      solverGrid: this.solverGrid,
      revision: this.revision,
      compaction: this.compaction.slice(),
      mineral: this.mineral.slice(),
      quench: this.quench.slice(),
      damage: this.damage.slice(),
      cxx: this.cxx.slice(),
      cyy: this.cyy.slice(),
      cxy: this.cxy.slice(),
      strain: this.strain.slice(),
      slipFlash: this.slipFlash.slice(),
      vibFast: this.vibFast.slice(),
      vibSlow: this.vibSlow.slice(),
      recentQuakes: this.recentQuakes.slice(),
      stats: this.getSummaryStats()
    };
  }
}

function eigSym2x2(cxx, cyy, cxy) {
  const halfTr = 0.5 * (cxx + cyy);
  const diff = 0.5 * (cxx - cyy);
  const rad = Math.hypot(diff, cxy);
  const lMax = Math.max(0, halfTr + rad);
  const lMin = Math.max(0, halfTr - rad);
  const theta = rad > 1e-12 ? 0.5 * Math.atan2(2 * cxy, cxx - cyy) : 0;
  return { lMax, lMin, nx: Math.cos(theta), ny: Math.sin(theta) };
}
function validPoint(p) { return p && Number.isFinite(p.x) && Number.isFinite(p.y); }
function clamp01(v) { return Math.max(0, Math.min(1, v)); }
function mix(a, b, t) { return a + (b - a) * t; }
function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

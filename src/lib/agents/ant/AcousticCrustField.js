export const CRUST_GRID_SIZE = 96;
export const CRUST_SOLVER_GRID_SIZE = 48;

const CELLS = CRUST_GRID_SIZE * CRUST_GRID_SIZE;
const SOLVER_CELLS = CRUST_SOLVER_GRID_SIZE * CRUST_SOLVER_GRID_SIZE;
const LN_TWO = Math.LN2;
const COMPACTION_HALF_LIFE_S = 900;
const MINERAL_HALF_LIFE_S = 3600;
const DAMAGE_HEAL_HALF_LIFE_S = 110;
const TENSOR_HALF_LIFE_S = 180;
const CLIMATE_TAU_S = 1.5;
const DEPOSIT_RADIUS = 0.012;
const COMPACTION_DOSE = 0.028;
const MINERAL_RATE = 0.095;
const SHEAR_FATIGUE_RATE = 0.34;
const TENSOR_DOSE = 0.085;
const QUENCH_FLUX_TAU_S = 14;

const DEFAULT_CONFIG = Object.freeze({
  anisotropic: true,
  fatigueGain: 1.0,
  quenchRateScale: 1.0,
  binderHalfSaturation: 0.035,
  climateToCrustGain: 0.0
});

/**
 * Continuous 96x96 formation-history crust medium coupled with a 48x48 physical
 * material readout and slow pre-master acoustic climate field.
 */
export class AcousticCrustField {
  constructor(config = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.width = CRUST_GRID_SIZE;
    this.height = CRUST_GRID_SIZE;
    this.solverGrid = CRUST_SOLVER_GRID_SIZE;
    this.compaction = new Float32Array(CELLS);
    this.mineral = new Float32Array(CELLS);
    this.quench = new Float32Array(CELLS);
    this.quenchFlux = new Float32Array(CELLS);
    this.damage = new Float32Array(CELLS);
    this.jxx = new Float32Array(CELLS);
    this.jyy = new Float32Array(CELLS);
    this.jxy = new Float32Array(CELLS);
    this.climate = new Float32Array(SOLVER_CELLS);
    this.reset();
  }

  reset() {
    this.compaction.fill(0);
    this.mineral.fill(0);
    this.quench.fill(0);
    this.quenchFlux.fill(0);
    this.damage.fill(0);
    this.jxx.fill(0);
    this.jyy.fill(0);
    this.jxy.fill(0);
    this.climate.fill(0);
    this.revision = 0;
    this.totalFootContacts = 0;
    this.cumulativeMineralAdded = 0;
    this.cumulativeDamageAdded = 0;
  }

  /** Relax fields over simulation time dtSeconds. */
  relax(dtSeconds) {
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return;
    const compBaseDecay = LN_TWO * dtSeconds / COMPACTION_HALF_LIFE_S;
    const minBaseDecay = LN_TWO * dtSeconds / MINERAL_HALF_LIFE_S;
    const healMul = Math.exp(-LN_TWO * dtSeconds / DAMAGE_HEAL_HALF_LIFE_S);
    const tensorMul = Math.exp(-LN_TWO * dtSeconds / TENSOR_HALF_LIFE_S);
    const fluxMul = Math.exp(-dtSeconds / QUENCH_FLUX_TAU_S);

    for (let i = 0; i < CELLS; i += 1) {
      const m = this.compaction[i];
      const c = this.mineral[i];
      const d = this.damage[i];
      // Mineralized zones retain compaction far longer; fractured crust weathers faster.
      this.compaction[i] = clamp01(m * Math.exp(-compBaseDecay / (1 + 8 * c)));
      this.mineral[i] = clamp01(c * Math.exp(-minBaseDecay * (1 + 3 * d)));
      this.damage[i] = clamp01(d * healMul);
      this.jxx[i] *= tensorMul;
      this.jyy[i] *= tensorMul;
      this.jxy[i] *= tensorMul;
      this.quenchFlux[i] *= fluxMul;
    }
  }

  /**
   * Integrate pre-master physical vibration energy (48x48) into slow acoustic
   * climate and optionally apply vibro-fatigue / marginal sintering.
   */
  advanceClimate(energy48, dtSeconds) {
    if (!energy48 || energy48.length !== SOLVER_CELLS || !Number.isFinite(dtSeconds) || dtSeconds <= 0) return;
    const alpha = 1 - Math.exp(-dtSeconds / CLIMATE_TAU_S);
    for (let i = 0; i < SOLVER_CELLS; i += 1) {
      // Compress physical PDE mechanical energy (~1e-8..5e-6) into bounded [0, 1] climate.
      const raw = Math.max(0, energy48[i]);
      const normalized = raw / (raw + 5e-7);
      this.climate[i] = clamp01(this.climate[i] + (normalized - this.climate[i]) * alpha);
    }

    const climGain = this.config.climateToCrustGain;
    if (climGain > 0) {
      for (let y = 0; y < CRUST_GRID_SIZE; y += 1) {
        const sy = Math.min(CRUST_SOLVER_GRID_SIZE - 1, y >> 1);
        for (let x = 0; x < CRUST_GRID_SIZE; x += 1) {
          const sx = Math.min(CRUST_SOLVER_GRID_SIZE - 1, x >> 1);
          const clim = this.climate[sy * CRUST_SOLVER_GRID_SIZE + sx];
          if (clim <= 0.02) continue;
          const idx = y * CRUST_GRID_SIZE + x;
          const c = this.mineral[idx];
          const q = this.quench[idx];
          // Intense sustained vibration induces micro-fatigue in brittle quenched crust;
          // mild vibration slightly settles/anneals unfractured margins.
          if (clim > 0.14 && c > 0.18) {
            const added = climGain * (clim - 0.14) * c * (0.35 + 0.9 * q) * dtSeconds * 0.12;
            this.damage[idx] = clamp01(this.damage[idx] + added);
            this.cumulativeDamageAdded += added;
          } else if (c > 0.05 && c < 0.70) {
            const anneal = climGain * clim * (1 - c) * dtSeconds * 0.025;
            this.mineral[idx] = clamp01(this.mineral[idx] + anneal);
          }
        }
      }
      this.revision += 1;
    }
  }

  /**
   * Apply a real FOOT_CONTACT event with ant realized travel vector and local
   * pheromone concentration. Returns per-leg physical excitation descriptors.
   */
  applyFootContact(event, { heading = 0, speed = 0, pheromoneSampler = null } = {}) {
    if (event?.type !== 'FOOT_CONTACT' || !Array.isArray(event.contacts)) return [];
    const responses = [];
    const moving = Number.isFinite(speed) && speed > 0.005;
    const ux = moving ? Math.cos(heading) : 0;
    const uy = moving ? Math.sin(heading) : 0;
    const speedFactor = clamp01(speed / 0.10);
    const radius = DEPOSIT_RADIUS;
    const sigma = radius * 0.5;
    const rx = radius * (CRUST_GRID_SIZE - 1);
    const ry = radius * (CRUST_GRID_SIZE - 1);
    const invHalfSat = 1;

    for (const contact of event.contacts) {
      if (typeof contact?.legId !== 'string' || !contact.legId || !validPoint(contact.position)) continue;
      const { x, y } = contact.position;
      if (x < 0 || x > 1 || y < 0 || y > 1) continue;

      const local = this.sampleMaterialAt(x, y);
      const integrity = local.mineral * (1 - 0.78 * local.damage);
      const hardness = clamp01(0.15 * local.compaction + 0.85 * integrity);
      responses.push({
        legId: contact.legId,
        position: { x, y },
        compaction: local.compaction,
        mineral: local.mineral,
        quench: local.quench,
        damage: local.damage,
        integrity,
        hardness,
        footprintRadius: 0.020 - 0.010 * hardness,
        strengthTransfer: 0.78 + 0.36 * hardness
      });

      const chem = typeof pheromoneSampler === 'function' ? Math.max(0, pheromoneSampler(x, y) || 0) : 0;
      const binder = chem / (chem + this.config.binderHalfSaturation * invHalfSat);

      const gx = x * (CRUST_GRID_SIZE - 1);
      const gy = y * (CRUST_GRID_SIZE - 1);
      const minX = Math.max(0, Math.floor(gx - rx));
      const maxX = Math.min(CRUST_GRID_SIZE - 1, Math.ceil(gx + rx));
      const minY = Math.max(0, Math.floor(gy - ry));
      const maxY = Math.min(CRUST_GRID_SIZE - 1, Math.ceil(gy + ry));

      for (let iy = minY; iy <= maxY; iy += 1) {
        const cy = iy / (CRUST_GRID_SIZE - 1);
        for (let ix = minX; ix <= maxX; ix += 1) {
          const cx = ix / (CRUST_GRID_SIZE - 1);
          const dist = Math.hypot(cx - x, cy - y);
          if (dist > radius) continue;
          const weight = Math.exp(-0.5 * (dist / sigma) ** 2);
          const idx = iy * CRUST_GRID_SIZE + ix;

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

          // Cross-shear micro-fracture when traversing across established grain.
          if (moving && cOld > 0.12 && this.config.fatigueGain > 0) {
            const jxx = this.jxx[idx], jyy = this.jyy[idx], jxy = this.jxy[idx];
            const trace = jxx + jyy;
            const dev = Math.hypot(jxx - jyy, 2 * jxy);
            const alpha = dev / (trace + 0.05);
            if (alpha > 0.10) {
              const phi = 0.5 * Math.atan2(2 * jxy, jxx - jyy);
              const crossSin = Math.sin(heading - phi);
              const crossShear = crossSin * crossSin;
              if (crossShear > 0.16) {
                const q = this.quench[idx];
                const dDelta = SHEAR_FATIGUE_RATE * this.config.fatigueGain * weight
                  * (cOld ** 1.4) * alpha * crossShear * (0.45 + 0.90 * q);
                this.damage[idx] = clamp01(dOld + dDelta);
                this.cumulativeDamageAdded += dDelta;
              }
            }
          }

          // Co-catalytic sintering: chemical binder + mechanical compaction -> mineral crust.
          const cDelta = MINERAL_RATE * weight * (1 - cOld) * (1 - cOld)
            * (0.07 + 0.93 * binder) * (0.20 + 0.80 * mNew) * (1 - 0.65 * this.damage[idx]);
          if (cDelta > 0) {
            const cNew = clamp01(cOld + cDelta);
            this.mineral[idx] = cNew;
            this.cumulativeMineralAdded += cDelta;
            // Formation velocity imprints quench vs anneal character into the fabric.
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
    const col = Math.max(0, Math.min(CRUST_GRID_SIZE - 1, Math.round(x * (CRUST_GRID_SIZE - 1))));
    const row = Math.max(0, Math.min(CRUST_GRID_SIZE - 1, Math.round(y * (CRUST_GRID_SIZE - 1))));
    const idx = row * CRUST_GRID_SIZE + col;
    return {
      compaction: this.compaction[idx],
      mineral: this.mineral[idx],
      quench: this.quench[idx],
      damage: this.damage[idx]
    };
  }

  /** Tick-entry crust integrity [0, 1] for bounded locomotion feedback. */
  sampleIntegrityAt(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) return 0;
    const m = this.sampleMaterialAt(x, y);
    return clamp01(m.mineral * (1 - 0.78 * m.damage));
  }

  /** Pre-master slow acoustic climate [0, 1] at world point (x, y). */
  sampleClimateAt(x, y) {
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x > 1 || y < 0 || y > 1) return 0;
    const gx = x * (CRUST_SOLVER_GRID_SIZE - 1);
    const gy = y * (CRUST_SOLVER_GRID_SIZE - 1);
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    const x1 = Math.min(CRUST_SOLVER_GRID_SIZE - 1, x0 + 1);
    const y1 = Math.min(CRUST_SOLVER_GRID_SIZE - 1, y0 + 1);
    const tx = gx - x0, ty = gy - y0;
    const W = CRUST_SOLVER_GRID_SIZE;
    const top = mix(this.climate[y0 * W + x0], this.climate[y0 * W + x1], tx);
    const bot = mix(this.climate[y1 * W + x0], this.climate[y1 * W + x1], tx);
    return clamp01(mix(top, bot, ty));
  }

  /**
   * Downsample 96x96 formation state into 48x48 CFL-bounded anisotropic
   * constitutive coefficients for the continuous acoustic PDE solver.
   */
  deriveMaterialGrid48() {
    const W = CRUST_SOLVER_GRID_SIZE;
    const B = new Float32Array(SOLVER_CELLS);
    const Tx = new Float32Array(SOLVER_CELLS);
    const Ty = new Float32Array(SOLVER_CELLS);
    const Txy = new Float32Array(SOLVER_CELLS);
    const bed = new Float32Array(SOLVER_CELLS);
    const invRho = new Float32Array(SOLVER_CELLS);
    const damp = new Float32Array(SOLVER_CELLS);
    const aniso = this.config.anisotropic !== false;

    for (let sy = 0; sy < W; sy += 1) {
      const y0 = sy * 2;
      for (let sx = 0; sx < W; sx += 1) {
        const x0 = sx * 2;
        let m = 0, c = 0, q = 0, d = 0, xx = 0, yy = 0, xy = 0;
        for (let dy = 0; dy < 2; dy += 1) {
          const row = (y0 + dy) * CRUST_GRID_SIZE;
          for (let dx = 0; dx < 2; dx += 1) {
            const idx = row + x0 + dx;
            m += this.compaction[idx];
            c += this.mineral[idx];
            q += this.quench[idx];
            d += this.damage[idx];
            xx += this.jxx[idx];
            yy += this.jyy[idx];
            xy += this.jxy[idx];
          }
        }
        m *= 0.25; c *= 0.25; q *= 0.25; d *= 0.25;
        xx *= 0.25; yy *= 0.25; xy *= 0.25;

        const integrity = clamp01(c * (1 - 0.80 * d));
        const trace = xx + yy;
        const dev = Math.hypot(xx - yy, 2 * xy);
        const alpha = aniso ? clamp01(dev / (trace + 0.05)) : 0;
        const phi = aniso ? 0.5 * Math.atan2(2 * xy, xx - yy) : 0;

        // Percolating crust stiffness & nonlinear damping drop: once mineral passes ~0.18,
        // grain bridges coalesce into a resonant waveguide whose pitch & loss depend on quench & alignment.
        const perc = smoothstep(0.12, 0.55, integrity);
        const bending = Math.min(0.028,
          0.0002 + 0.026 * (0.25 * integrity + 0.75 * perc) * (0.65 + 0.65 * q) * (1 - 0.75 * d));
        const meanT = Math.min(0.055,
          0.0018 + 0.048 * (0.30 * integrity + 0.70 * perc) * (0.70 + 0.55 * q) * (1 - 0.80 * d));
        const tPar = Math.min(0.095, meanT * (1 + 0.90 * alpha * Math.max(integrity, perc)));
        const tPerp = Math.max(0.001, meanT * (1 - 0.65 * alpha * Math.max(integrity, perc)));
        const cosPhi = Math.cos(phi);
        const sinPhi = Math.sin(phi);
        const cos2 = cosPhi * cosPhi;
        const sin2 = sinPhi * sinPhi;
        const cosSin = cosPhi * sinPhi;

        const rhoVal = 1.0 + 0.55 * integrity * (1 - 0.58 * q) + 0.18 * m;
        // Nonlinear percolation drop in damping so crystallized trails carry flexural waves!
        const intactDamp = 0.028 * (1 - perc) + (0.0016 - 0.00115 * q) * perc;
        const dampVal = Math.min(0.065, intactDamp + 0.045 * d * c);
        const bedVal = 0.0008 + 0.0032 * perc * (1 - 0.50 * d);

        const out = sy * W + sx;
        B[out] = bending;
        Tx[out] = tPar * cos2 + tPerp * sin2;
        Ty[out] = tPar * sin2 + tPerp * cos2;
        Txy[out] = (tPar - tPerp) * cosSin;
        bed[out] = bedVal;
        invRho[out] = 1 / rhoVal;
        damp[out] = dampVal;
      }
    }

    return { width: W, height: W, B, Tx, Ty, Txy, bed, invRho, damp };
  }

  getSummaryStats() {
    let mineralizedCells = 0, fracturedCells = 0, sumM = 0, sumC = 0, sumQ = 0, sumD = 0, sumAlpha = 0;
    let maxC = 0, maxD = 0;
    const cVals = [];
    for (let i = 0; i < CELLS; i += 1) {
      const m = this.compaction[i], c = this.mineral[i], q = this.quench[i], d = this.damage[i];
      sumM += m; sumC += c; sumQ += q; sumD += d;
      if (c > maxC) maxC = c;
      if (d > maxD) maxD = d;
      if (c >= 0.15) {
        mineralizedCells += 1;
        cVals.push(c);
        const dev = Math.hypot(this.jxx[i] - this.jyy[i], 2 * this.jxy[i]);
        sumAlpha += dev / (this.jxx[i] + this.jyy[i] + 0.05);
      }
      if (d >= 0.12 && c >= 0.15) fracturedCells += 1;
    }
    let meanClim = 0, maxClim = 0;
    for (let i = 0; i < SOLVER_CELLS; i += 1) {
      meanClim += this.climate[i];
      if (this.climate[i] > maxClim) maxClim = this.climate[i];
    }
    return {
      revision: this.revision,
      totalFootContacts: this.totalFootContacts,
      mineralizedPct: Number((100 * mineralizedCells / CELLS).toFixed(2)),
      fracturedPct: Number((100 * fracturedCells / CELLS).toFixed(2)),
      meanCompaction: Number((sumM / CELLS).toFixed(4)),
      meanMineral: Number((sumC / CELLS).toFixed(4)),
      maxMineral: Number(maxC.toFixed(4)),
      meanDamage: Number((sumD / CELLS).toFixed(4)),
      maxDamage: Number(maxD.toFixed(4)),
      meanAnisotropyOnMineral: mineralizedCells ? Number((sumAlpha / mineralizedCells).toFixed(4)) : 0,
      meanQuench: Number((sumQ / CELLS).toFixed(4)),
      meanClimate: Number((meanClim / SOLVER_CELLS).toFixed(4)),
      maxClimate: Number(maxClim.toFixed(4))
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
      jxx: this.jxx.slice(),
      jyy: this.jyy.slice(),
      jxy: this.jxy.slice(),
      climate: this.climate.slice(),
      stats: this.getSummaryStats()
    };
  }
}

function validPoint(point) {
  return point && Number.isFinite(point.x) && Number.isFinite(point.y);
}
function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}
function mix(a, b, t) {
  return a + (b - a) * t;
}
function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

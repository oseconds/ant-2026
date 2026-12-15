// Petal-Wind World (꽃잎바람) — Unscripted Wind, Swaying Flowers, Pollen, Seeds & Ant-Scale Ecology
// Pure ES module (zero DOM/Node dependencies) running deterministically at 60 Hz.
// No scripted timeline or beat grid: wind gusts, moisture cycles, pollination,
// seed germination, and ant encounters emerge purely from local physics and state.

export const WIDTH = 1200;
export const HEIGHT = 720;
export const HZ = 60;
export const DT = 1 / HZ;
export const NX = 75;
export const NY = 45;
export const TAU = Math.PI * 2;

const { sin, cos, sqrt, exp, abs, max, min, atan2, hypot } = Math;

export function clamp(v, lo = 0, hi = 1) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function createRng(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function wrapAngle(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

// Smooth 2D value noise for wind streamlines and paper grain
function createNoise2D(rng) {
  const N = 64;
  const grid = new Float32Array(N * N);
  for (let i = 0; i < grid.length; i++) grid[i] = rng() * 2 - 1;
  return function sample(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const fx = x - xi, fy = y - yi;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const x0 = ((xi % N) + N) % N, x1 = (x0 + 1) % N;
    const y0 = ((yi % N) + N) % N, y1 = (y0 + 1) % N;
    const a = grid[y0 * N + x0], b = grid[y0 * N + x1];
    const c = grid[y1 * N + x0], d = grid[y1 * N + x1];
    return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
  };
}

// Botanical formant profiles (Hz pairs) per pigment family — organic vowel-like cavities,
// continuously perturbed by each flower's individual seed genome and moisture history.
const PIGMENT_FORMANTS = [
  [310, 790],   // 0: crimson poppy — deep warm 'o' canopy
  [420, 1080],  // 1: olive ochre — earthy open 'uh/a'
  [270, 920],   // 2: umber rose — hollow translucent 'u/e'
  [480, 1320],  // 3: amber gold — sunlit airy 'a/e'
];

export function cellIndex(x, y) {
  const cx = clamp(Math.floor((x / WIDTH) * NX), 0, NX - 1);
  const cy = clamp(Math.floor((y / HEIGHT) * NY), 0, NY - 1);
  return cy * NX + cx;
}

export class PetalWindWorld {
  constructor(seed = 731429, onEvent = null) {
    this.seed = seed >>> 0;
    this.rng = createRng(this.seed);
    this.noise = createNoise2D(this.rng);
    this.onEvent = onEvent;

    this.tick = 0;
    this.time = 0;
    this.nextId = 1;

    // Hanji paper substrate fields (NX x NY)
    const cells = NX * NY;
    this.soil = {
      water: new Float32Array(cells),
      food: new Float32Array(cells),
      grain: new Float32Array(cells),
      pores: new Float32Array(cells),
      stain: new Float32Array(cells), // irreversible pigment & moisture wear
    };

    // Initialize organic paper fibers, moisture pools, and nutrient pockets
    for (let cy = 0; cy < NY; cy++) {
      for (let cx = 0; cx < NX; cx++) {
        const i = cy * NX + cx;
        const nx = cx / NX, ny = cy / NY;
        const n1 = this.noise(nx * 4.2 + 1.3, ny * 3.1 + 0.7);
        const n2 = this.noise(nx * 10.5 + 7.1, ny * 7.8 + 4.2);
        const edgeDry = 1 - 0.35 * ((nx - 0.5) ** 2 + (ny - 0.5) ** 2) * 3.2;
        this.soil.grain[i] = clamp(0.45 + 0.32 * n1 + 0.18 * n2, 0.15, 0.98);
        this.soil.water[i] = clamp((0.38 + 0.34 * n1 + 0.16 * n2) * edgeDry, 0.08, 0.92);
        this.soil.food[i] = clamp(0.42 + 0.30 * this.noise(nx * 3.5 + 11.4, ny * 2.8 + 9.2), 0.10, 0.92);
        this.soil.pores[i] = clamp(0.18 + 0.25 * max(0, n2), 0, 0.7);
        this.soil.stain[i] = 0;
      }
    }

    // Wandering invisible gusts (thermal air eddies drifting across the hanji)
    this.gusts = [];
    this.windPhase = this.rng() * 100;
    this.windDriftAngle = this.rng() * TAU;
    this.windCalm = 0.5;        // slow organic breath between stillness & breeze
    this.windSpeedL = 0;
    this.windSpeedR = 0;
    this.globalWind = 0;
    this.paperWear = 0;         // slow irreversible acoustic aging (0 -> 1)
    this.eventDensity = 0;      // smoothed real-time physical event rate (for choking!)

    // Organisms & objects
    this.flowers = [];          // living/swaying & fading flowers
    this.seeds = [];            // free resting seeds on the hanji
    this.pollens = [];          // airborne pollen motes riding the wind
    this.ants = [];             // sparse, legible ant inhabitants
    this.prints = [];           // fading ant footprints on fibers
    this.pulses = [];           // travelling bend pulses along roots
    this.stains = [];           // permanent faint pressed shadows left by fallen flowers

    // Ant's-Ear Acoustic Witness (organic phenomenological focus)
    this.focusAntId = 0;
    this.focusHold = 0;
    this.listener = {
      x: WIDTH * 0.5,
      y: HEIGHT * 0.5,
      shade: 0,           // 0 = open dry hanji, 1 = deep inside swaying flower canopy
      seedProx: 0,        // 0..1 proximity gravity to nearest resting seed
      seedFreq: 56,       // nearest seed's resonant sub-bass fundamental
      flowerFreq: 180,    // overhead canopy's fundamental
      flowerSway: 0,      // overhead canopy's live sway velocity
      flowerId: 0,        // id of overhead canopy flower when under shade
      localWind: 0,
      antId: 0,
    };

    this._seedInitialEcology();
  }

  _emit(ev) {
    this.eventDensity = min(1.5, this.eventDensity + (ev.weight ?? 0.14));
    if (this.onEvent) this.onEvent(ev);
  }

  _seedInitialEcology() {
    // 3–4 initial flowers at diverse developmental stages so the world already breathes
    // organically from t=0 without a scripted synchronized entrance.
    const flowerCount = 3 + (this.rng() < 0.55 ? 1 : 0);
    const placed = [];
    for (let k = 0; k < flowerCount; k++) {
      let x = 0, y = 0;
      for (let tries = 0; tries < 24; tries++) {
        x = 170 + this.rng() * (WIDTH - 340);
        y = 135 + this.rng() * (HEIGHT - 270);
        if (placed.every(p => hypot(p.x - x, p.y - y) > 200)) break;
      }
      placed.push({ x, y });
      const pigment = (k + Math.floor(this.rng() * 4)) % 4;
      const openInit = k === 0 ? 0.55 + this.rng() * 0.30 : (k === 1 ? 0.25 + this.rng() * 0.30 : 0.04 + this.rng() * 0.16);
      this._spawnFlower(x, y, {
        pigment,
        open: openInit,
        crown: clamp(openInit * 1.15 + 0.12, 0.12, 1.0),
        size: 48 + this.rng() * 34,
        pollen: k === 0 ? 0.55 : 0.2,
        silent: true,
      });
    }

    // 7–9 resting seeds scattered across the paper (some moist, some dry)
    const seedCount = 7 + Math.floor(this.rng() * 3);
    for (let k = 0; k < seedCount; k++) {
      const x = 110 + this.rng() * (WIDTH - 220);
      const y = 90 + this.rng() * (HEIGHT - 180);
      const pigment = Math.floor(this.rng() * 4);
      this._spawnSeed(x, y, {
        pigment,
        originFreq: 105 + this.rng() * 175,
        moisture: this.soil.water[cellIndex(x, y)] * (0.4 + this.rng() * 0.6),
        pressure: k === 0 ? 0.45 + this.rng() * 0.25 : this.rng() * 0.25,
        silent: true,
      });
    }

    // 8 purposeful ants (sparse enough that every individual interaction is audible & legible!)
    const antCount = 8;
    for (let k = 0; k < antCount; k++) {
      const x = 130 + this.rng() * (WIDTH - 260);
      const y = 100 + this.rng() * (HEIGHT - 200);
      this.ants.push({
        id: this.nextId++,
        x, y,
        theta: this.rng() * TAU,
        turn: 0,
        speed: 14 + this.rng() * 10,
        baseSpeed: 15 + this.rng() * 9,
        size: 0.90 + this.rng() * 0.22,
        stride: this.rng() * 10,
        lastStepPhase: 0,
        state: 'roam',
        cargo: null,          // carried seed object
        targetId: 0,
        stateTimer: 1 + this.rng() * 3,
        greetCooldown: 0,
        pluckCooldown: 0,
        pickupCooldown: 1 + this.rng() * 3,
        rollAccum: 0,
        shadeDepth: 0,
        shadeFlowerId: 0,
        seedProx: 0,
        nearSeedId: 0,
        pollenDust: null,     // { flowerId, freq, pigment, amount }
        memoryFreq: 140 + this.rng() * 160,
        wanderBias: (this.rng() - 0.5) * 0.5,
      });
    }
    this.focusAntId = this.ants[0].id;
  }

  _spawnFlower(x, y, opts = {}) {
    const id = this.nextId++;
    const pigment = opts.pigment ?? Math.floor(this.rng() * 4);
    const water = this.soil.water[cellIndex(x, y)];
    const size = opts.size ?? (44 + this.rng() * 38);
    // Unquantized natural modal pitch derived from size + pigment + moisture + slight inheritance
    const sizePitch = 245 - (size - 40) * 2.1;
    const baseFreq = opts.parentFreq
      ? clamp(opts.parentFreq * (0.84 + this.rng() * 0.34), 92, 315)
      : clamp(sizePitch + (pigment - 1.5) * 18 + (0.5 - water) * 28 + (this.rng() - 0.5) * 22, 92, 315);

    const [f1Base, f2Base] = PIGMENT_FORMANTS[pigment];
    const fSpread = 0.88 + this.rng() * 0.26;
    const petals = 5 + Math.floor(this.rng() * 4);

    // Grow 4–6 delicate branching root arms
    const armCount = 4 + Math.floor(this.rng() * 3);
    const arms = [];
    for (let i = 0; i < armCount; i++) {
      const a0 = (i / armCount) * TAU + (this.rng() - 0.5) * 0.55;
      const limit = 48 + this.rng() * 88;
      const initLen = opts.open ? clamp(opts.open * limit * 0.9 + 12, 8, limit) : 5;
      arms.push({
        id: this.nextId++,
        originX: x,
        originY: y,
        angle: a0,
        bend1: (this.rng() - 0.5) * 0.72,
        bend2: (this.rng() - 0.5) * 0.55,
        length: initLen,
        limit,
        wet: water,
        tension: clamp(0.35 + (1 - water) * 0.45 + this.rng() * 0.2, 0.15, 0.98),
      });
    }

    const flower = {
      id, x, y,
      pigment,
      petals,
      phase: this.rng() * TAU,
      size,
      baseFreq,
      f1: f1Base * fSpread,
      f2: f2Base * fSpread,
      crown: opts.crown ?? 0.04,
      open: opts.open ?? 0.0,
      targetOpen: opts.open ?? 0.0,
      vitality: 0.78 + this.rng() * 0.22,
      moisture: clamp(water + 0.18, 0.25, 0.98),
      brittle: 0,
      pollen: opts.pollen ?? 0.05,
      nectar: 0.4 + this.rng() * 0.5,
      fruit: 0,               // ripens into new seeds after pollination!
      fertilizedFreq: 0,
      fertilizedPigment: pigment,
      age: 0,
      stage: (opts.open ?? 0) > 0.25 ? 'bloom' : 'bud', // bud | bloom | wilt | spent
      remains: 1,
      // Living 2D spring-mass stem sway state (pushed by wind + ant touch + neighbor wake!)
      swayX: 0,
      swayY: 0,
      swayVx: 0,
      swayVy: 0,
      flutter: 0,             // high-frequency petal edge tremble
      stiffness: 1.9 + this.rng() * 1.4,
      damping: 1.25 + this.rng() * 0.55,
      tremor: 0,
      bloomNotified: (opts.open ?? 0) > 0.25,
      pollenCooldown: 0,
      pollinationCooldown: 0,
      arms,
    };
    this.flowers.push(flower);
    return flower;
  }

  _spawnSeed(x, y, opts = {}) {
    const seed = {
      id: this.nextId++,
      x: clamp(x, 42, WIDTH - 42),
      y: clamp(y, 42, HEIGHT - 42),
      vx: opts.vx ?? 0,
      vy: opts.vy ?? 0,
      angle: this.rng() * TAU,
      pigment: opts.pigment ?? Math.floor(this.rng() * 4),
      mass: 0.75 + this.rng() * 0.55,
      originFreq: opts.originFreq ?? (110 + this.rng() * 165),
      subFreq: 45 + this.rng() * 34, // Ant-scale monolith gravity fundamental (45..79 Hz)
      moisture: opts.moisture ?? 0.15,
      pressure: opts.pressure ?? 0,
      swelling: false,
      swellNotified: false,
      coat: 0.55 + this.rng() * 0.45,
      age: 0,
      carriedBy: 0,
    };
    this.seeds.push(seed);
    if (!opts.silent) {
      this._emit({
        kind: 'seed_drop',
        x: seed.x, y: seed.y,
        subFreq: seed.subFreq,
        freq: seed.originFreq,
        mass: seed.mass,
        wet: this.soil.water[cellIndex(seed.x, seed.y)],
        weight: 0.26,
      });
    }
    return seed;
  }

  // Evaluate root point along curved arm
  rootPoint(arm, s) {
    const t = s / max(1, arm.limit);
    const a = arm.angle + arm.bend1 * t + arm.bend2 * sin(t * 3.1);
    return {
      x: arm.originX + cos(a) * s,
      y: arm.originY + sin(a) * s,
      angle: a,
    };
  }

  // Living multi-scale wind vector (px/sec-like air force) at (x, y)
  windAt(x, y) {
    const t = this.time;
    const nx = x / 340, ny = y / 340;
    // Slow curl-like background breath modulated by calm/breeze ebb
    const baseMag = (0.14 + 0.58 * this.windCalm);
    const nA = this.noise(nx + t * 0.055 + this.windPhase, ny - t * 0.032);
    const nB = this.noise(nx * 1.9 - t * 0.075, ny * 1.9 + t * 0.048 + 13.7);
    const ang = this.windDriftAngle + nA * 1.35 + nB * 0.55;
    let wx = cos(ang) * baseMag;
    let wy = sin(ang) * baseMag;

    // Add wandering localized gusts / thermal eddies
    for (let i = 0; i < this.gusts.length; i++) {
      const g = this.gusts[i];
      const dx = x - g.x, dy = y - g.y;
      const d2 = dx * dx + dy * dy;
      const r2 = g.radius * g.radius;
      if (d2 > r2 * 3.2) continue;
      const falloff = exp(-d2 / r2) * g.env * g.strength;
      // Combine directional push + gentle curl swirl
      const dist = sqrt(d2) + 1;
      const swirl = g.swirl * falloff;
      wx += g.dirX * falloff - (dy / dist) * swirl;
      wy += g.dirY * falloff + (dx / dist) * swirl;
    }
    return { wx, wy, speed: hypot(wx, wy) };
  }

  _updateWind() {
    this.windDriftAngle += (this.noise(this.time * 0.07, 3.1) * 0.16) * DT;
    // Organic calm-to-breeze oscillation: allows true still silences AND sudden lively gusts!
    const calmTarget = clamp(0.42 + 0.45 * this.noise(this.time * 0.095 + 4.2, 8.7)
      + 0.22 * sin(this.time * 0.17 + this.windPhase), 0.04, 1.0);
    this.windCalm += (calmTarget - this.windCalm) * 0.35 * DT;

    // Spontaneously spawn a travelling gust eddy across the hanji
    if (this.gusts.length < 3 && this.rng() < (0.0042 + 0.006 * this.windCalm)) {
      const side = this.rng() < 0.5 ? -1 : 1;
      const ang = this.windDriftAngle + (this.rng() - 0.5) * 0.9;
      const speed = 38 + this.rng() * 58;
      const startX = cos(ang) >= 0 ? -120 : WIDTH + 120;
      const startY = 80 + this.rng() * (HEIGHT - 160);
      this.gusts.push({
        x: startX,
        y: startY,
        vx: cos(ang) * speed,
        vy: sin(ang) * speed,
        dirX: cos(ang),
        dirY: sin(ang),
        radius: 150 + this.rng() * 140,
        strength: 0.75 + this.rng() * 1.15,
        swirl: side * (0.28 + this.rng() * 0.55),
        age: 0,
        life: 9 + this.rng() * 13,
        env: 0,
      });
    }

    for (let i = this.gusts.length - 1; i >= 0; i--) {
      const g = this.gusts[i];
      g.age += DT;
      g.x += g.vx * DT;
      g.y += g.vy * DT;
      const u = g.age / g.life;
      g.env = u < 0.25 ? u / 0.25 : (u > 0.72 ? max(0, (1 - u) / 0.28) : 1);
      if (g.age >= g.life || g.x < -360 || g.x > WIDTH + 360 || g.y < -360 || g.y > HEIGHT + 360) {
        this.gusts.splice(i, 1);
      }
    }

    // Sample left/right wind speed for stereo air breath
    const wL = this.windAt(WIDTH * 0.25, HEIGHT * 0.5).speed;
    const wR = this.windAt(WIDTH * 0.75, HEIGHT * 0.5).speed;
    this.windSpeedL += (wL - this.windSpeedL) * 2.4 * DT;
    this.windSpeedR += (wR - this.windSpeedR) * 2.4 * DT;
    this.globalWind = 0.5 * (this.windSpeedL + this.windSpeedR);
  }

  _updateSoil() {
    // Run subtle moisture diffusion & evaporation every 6 ticks (10 Hz)
    if (this.tick % 6 !== 0) return;
    const { water, food, stain } = this.soil;
    let liveFlowers = 0;
    for (const f of this.flowers) if (f.stage !== 'spent') liveFlowers++;
    // Physically causal dew recovery: when few flowers remain to drink water, paper re-moistens cleanly
    const evap = (0.00045 + 0.0012 * this.globalWind);
    const dewBase = liveFlowers <= 1 ? 0.0028 : (this.globalWind < 0.45 ? 0.0014 : 0.0005);
    let stainSum = 0;
    for (let i = 0; i < water.length; i++) {
      water[i] = clamp(water[i] + dewBase - evap * (0.55 + water[i]), 0.06, 0.96);
      food[i] = clamp(food[i] + 0.00025, 0.10, 0.95);
      stainSum += stain[i];
    }
    this.paperWear = clamp(stainSum / (water.length * 0.28), 0, 1);
  }

  _spawnPollenBurst(flower, count, boostX = 0, boostY = 0) {
    if (this.pollens.length > 68) return;
    const cap = min(count, 72 - this.pollens.length);
    for (let k = 0; k < cap; k++) {
      const a = this.rng() * TAU;
      const r = 4 + this.rng() * (8 + flower.size * 0.28);
      this.pollens.push({
        id: this.nextId++,
        x: flower.x + flower.swayX + cos(a) * r,
        y: flower.y + flower.swayY + sin(a) * r,
        vx: boostX + (this.rng() - 0.5) * 14,
        vy: boostY + (this.rng() - 0.5) * 14,
        age: 0,
        life: 4.5 + this.rng() * 7.5,
        originId: flower.id,
        originFreq: flower.baseFreq,
        pigment: flower.pigment,
        size: 1.0 + this.rng() * 1.9,
        shimmer: this.rng() * TAU,
      });
    }
  }

  _triggerCrossPollination(targetFlower, sourceFreq, sourcePigment, x, y, viaAnt = false) {
    if (targetFlower.stage !== 'bloom' || targetFlower.pollinationCooldown > 0) return;
    targetFlower.pollinationCooldown = 4.2;
    targetFlower.fruit = min(1.0, targetFlower.fruit + 0.45);
    targetFlower.fertilizedFreq = sourceFreq;
    targetFlower.fertilizedPigment = sourcePigment;
    targetFlower.tremor = min(1.0, targetFlower.tremor + 0.72);
    targetFlower.nectar = min(1.0, targetFlower.nectar + 0.22);

    this._emit({
      kind: 'cross_pollinate',
      x, y,
      freqA: sourceFreq,
      freqB: targetFlower.baseFreq,
      viaAnt,
      open: targetFlower.open,
      weight: 0.28,
    });
  }

  _updateFlowers() {
    let livingCount = 0;
    for (let i = this.flowers.length - 1; i >= 0; i--) {
      const f = this.flowers[i];
      f.age += DT;
      f.tremor *= exp(-3.2 * DT);
      if (f.pollenCooldown > 0) f.pollenCooldown -= DT;
      if (f.pollinationCooldown > 0) f.pollinationCooldown -= DT;

      if (f.stage === 'spent') {
        f.remains = max(0, f.remains - 0.008 * DT);
        f.swayX *= exp(-2.5 * DT);
        f.swayY *= exp(-2.5 * DT);
        if (f.remains <= 0.01) this.flowers.splice(i, 1);
        continue;
      }
      livingCount++;

      const ci = cellIndex(f.x, f.y);
      const localW = this.soil.water[ci];
      const localFood = this.soil.food[ci];
      const w = this.windAt(f.x, f.y);

      // Update moisture & vitality from real soil + wind drying
      const intake = (localW * 0.42 + localFood * 0.25) * (0.4 + 0.6 * min(1, f.arms.length / 5));
      const drain = 0.007 + 0.018 * f.open + 0.014 * w.speed * f.open;
      f.moisture = clamp(f.moisture + (intake * 0.045 - drain) * DT, 0.02, 1.0);
      this.soil.water[ci] = clamp(localW - 0.004 * f.open * DT, 0.05, 0.96);

      // Root growth
      for (const arm of f.arms) {
        if (arm.length < arm.limit && f.stage !== 'wilt') {
          arm.length = min(arm.limit, arm.length + (2.6 + localW * 5.2) * DT);
        }
        arm.wet += (localW - arm.wet) * 0.5 * DT;
        arm.tension = clamp(0.28 + (1 - arm.wet) * 0.52 + hypot(f.swayX, f.swayY) * 0.014, 0.14, 0.99);
      }

      // Lifecycle transitions (emergent from age, moisture, pollination)
      if (f.stage === 'bud') {
        f.crown = min(1, f.crown + (0.08 + localW * 0.09) * DT);
        f.open = min(0.28, f.open + (0.045 + localW * 0.055) * DT);
        if (f.open >= 0.24) {
          f.stage = 'bloom';
          if (!f.bloomNotified) {
            f.bloomNotified = true;
            this._emit({
              kind: 'flower_bloom',
              x: f.x, y: f.y,
              freq: f.baseFreq,
              f1: f.f1, f2: f.f2,
              size: f.size,
              pigment: f.pigment,
              weight: 0.24,
            });
          }
        }
      } else if (f.stage === 'bloom') {
        f.crown = min(1, f.crown + 0.05 * DT);
        // Petals breathe subtly with humidity & wind!
        const breathTarget = clamp(0.68 + 0.26 * f.moisture - 0.14 * w.speed, 0.35, 1.0);
        f.open += (breathTarget - f.open) * 0.45 * DT;
        f.pollen = min(1, f.pollen + (0.032 + 0.025 * f.open) * DT);
        // Slow natural fruiting even without cross-pollination (faster when cross-pollinated!)
        f.fruit = min(1, f.fruit + (0.008 + 0.012 * localFood) * DT);
        f.brittle = clamp((0.32 - f.moisture) * 2.1 + max(0, f.age - 42) * 0.015, 0, 0.85);

        // Leave faint irreversible botanical stain on hanji under mature flowers
        this.soil.stain[ci] = min(1, this.soil.stain[ci] + 0.0022 * f.open * DT);

        // Ripened fruit sheds a new seed when swayed by wind or full!
        if (f.fruit >= 0.98 && this.seeds.length < 18) {
          f.fruit = 0.25;
          const dropAng = atan2(w.wy, w.wx) + (this.rng() - 0.5) * 1.4;
          const dist = 16 + f.size * (0.55 + this.rng() * 0.45);
          const mixFreq = f.fertilizedFreq
            ? 0.5 * (f.baseFreq + f.fertilizedFreq) * (0.94 + this.rng() * 0.12)
            : f.baseFreq * (0.92 + this.rng() * 0.16);
          this._spawnSeed(f.x + cos(dropAng) * dist, f.y + sin(dropAng) * dist, {
            pigment: this.rng() < 0.45 ? f.fertilizedPigment : f.pigment,
            originFreq: mixFreq,
            vx: cos(dropAng) * (10 + w.speed * 18),
            vy: sin(dropAng) * (10 + w.speed * 18),
            moisture: localW * 0.5,
          });
        }

        // Transition to wilting when dry or aged
        if (f.moisture < 0.14 || f.age > 64 + (f.id % 5) * 8) {
          f.stage = 'wilt';
        }
      } else if (f.stage === 'wilt') {
        f.brittle = min(1, f.brittle + 0.06 * DT);
        f.open = max(0.08, f.open - 0.032 * DT);
        f.vitality = max(0, f.vitality - (0.048 + 0.04 * w.speed) * DT);
        this.soil.stain[ci] = min(1, this.soil.stain[ci] + 0.005 * DT);
        if (f.vitality <= 0.02) {
          f.stage = 'spent';
          f.remains = 0.85;
          // Drop a final seed & a puff of dry pollen on collapse
          if (this.seeds.length < 18) {
            this._spawnSeed(f.x + (this.rng() - 0.5) * 26, f.y + (this.rng() - 0.5) * 26, {
              pigment: f.pigment,
              originFreq: f.baseFreq,
              moisture: localW * 0.45,
            });
          }
          this._spawnPollenBurst(f, 5, w.wx * 18, w.wy * 18);
          this._emit({
            kind: 'flower_shed',
            x: f.x, y: f.y,
            freq: f.baseFreq,
            brittle: f.brittle,
            weight: 0.22,
          });
        }
      }

      // 2D Spring-Mass Wind Sway Physics!
      // Wider petals catch stronger gusts; organic eddy flutter adds delicate edge tremble.
      const sail = (0.25 + 0.85 * f.open) * (f.size / 60);
      const eddyX = sin(this.time * (1.8 + (f.id % 7) * 0.23) + f.phase) * 0.22 * w.speed;
      const eddyY = cos(this.time * (1.5 + (f.id % 5) * 0.27) + f.phase * 1.4) * 0.22 * w.speed;
      const forceX = (w.wx + eddyX) * 44 * sail;
      const forceY = (w.wy + eddyY) * 44 * sail;

      const ax = forceX - f.stiffness * f.swayX - f.damping * f.swayVx;
      const ay = forceY - f.stiffness * f.swayY - f.damping * f.swayVy;
      f.swayVx += ax * DT;
      f.swayVy += ay * DT;
      f.swayX = clamp(f.swayX + f.swayVx * DT, -34, 34);
      f.swayY = clamp(f.swayY + f.swayVy * DT, -34, 34);

      const swaySpeed = hypot(f.swayVx, f.swayVy);
      f.flutter += (clamp(swaySpeed * 0.055 + w.speed * 0.35, 0, 1) - f.flutter) * 5 * DT;

      // Gust-driven pollen shedding (triggers sparkling granular pollen cloud!)
      if (f.stage === 'bloom' && f.pollen > 0.14 && f.pollenCooldown <= 0
          && (swaySpeed > 6.5 || w.speed > 0.68)) {
        const count = 4 + Math.floor(min(6, swaySpeed * 0.24));
        f.pollen = max(0, f.pollen - 0.12);
        f.pollenCooldown = 2.2 + this.rng() * 2.2;
        this._spawnPollenBurst(f, count, w.wx * 32 + f.swayVx * 0.55, w.wy * 32 + f.swayVy * 0.55);
        this._emit({
          kind: 'pollen_drift',
          x: f.x + f.swayX,
          y: f.y + f.swayY,
          freq: f.baseFreq,
          f2: f.f2,
          count,
          wind: w.speed,
          brittle: f.brittle,
          weight: 0.16,
        });
      }
    }

    // Keep ecology self-sustaining if every flower withered at once
    if (livingCount === 0 && this.seeds.length === 0) {
      this._spawnSeed(200 + this.rng() * (WIDTH - 400), 150 + this.rng() * (HEIGHT - 300), {
        moisture: 0.7, pressure: 0.5,
      });
    }
  }

  _updatePollens() {
    for (let i = this.pollens.length - 1; i >= 0; i--) {
      const p = this.pollens[i];
      p.age += DT;
      const w = this.windAt(p.x, p.y);
      // Light airborne pollen glides along curl streamlines with subtle thermal float
      p.vx += (w.wx * 56 - p.vx) * 2.2 * DT + sin(this.time * 4.5 + p.shimmer) * 8 * DT;
      p.vy += (w.wy * 56 - p.vy) * 2.2 * DT + cos(this.time * 3.8 + p.shimmer) * 8 * DT;
      p.x += p.vx * DT;
      p.y += p.vy * DT;

      // Check landing on ANOTHER open flower -> Wind Cross-Pollination!
      let landed = false;
      if (p.age > 0.45) {
        for (const f of this.flowers) {
          if (f.id === p.originId || f.stage !== 'bloom') continue;
          const dx = p.x - (f.x + f.swayX);
          const dy = p.y - (f.y + f.swayY);
          const catchR = 14 + f.size * (0.35 + 0.45 * f.open);
          if (dx * dx + dy * dy < catchR * catchR) {
            this._triggerCrossPollination(f, p.originFreq, p.pigment, f.x, f.y, false);
            landed = true;
            break;
          }
        }
      }

      if (landed || p.age >= p.life || p.x < -30 || p.x > WIDTH + 30 || p.y < -30 || p.y > HEIGHT + 30) {
        this.pollens.splice(i, 1);
      }
    }
  }

  _updateSeeds() {
    let activeFlowers = 0;
    for (const f of this.flowers) if (f.stage !== 'spent') activeFlowers++;

    for (let i = this.seeds.length - 1; i >= 0; i--) {
      const s = this.seeds[i];
      if (s.carriedBy) continue;
      s.age += DT;

      // Slight roll from wind gusts or drop momentum
      const w = this.windAt(s.x, s.y);
      if (w.speed > 1.15) {
        s.vx += (w.wx * 9 / s.mass) * DT;
        s.vy += (w.wy * 9 / s.mass) * DT;
      }
      s.vx *= exp(-4.8 * DT);
      s.vy *= exp(-4.8 * DT);
      s.x = clamp(s.x + s.vx * DT, 36, WIDTH - 36);
      s.y = clamp(s.y + s.vy * DT, 36, HEIGHT - 36);
      if (hypot(s.vx, s.vy) > 4) s.angle += 0.08 * DT * hypot(s.vx, s.vy);

      const ci = cellIndex(s.x, s.y);
      const localW = this.soil.water[ci];
      const localFood = this.soil.food[ci];
      s.moisture += (localW - s.moisture) * 0.25 * DT;

      // Check crowd clearance so flowers bloom with generous hanji negative space
      let nearestFlowerDist = Infinity;
      for (const f of this.flowers) {
        if (f.stage === 'spent') continue;
        const d = hypot(f.x - s.x, f.y - s.y);
        if (d < nearestFlowerDist) nearestFlowerDist = d;
      }

      if (activeFlowers < 7 && nearestFlowerDist > 135 && s.moisture > 0.30) {
        s.pressure += (0.022 + 0.055 * s.moisture * localFood) * DT;
        if (s.pressure > 0.72 && !s.swellNotified) {
          s.swelling = true;
          s.swellNotified = true;
          // Reverse-envelope internal germination suction right before cracking!
          this._emit({
            kind: 'seed_swell',
            x: s.x, y: s.y,
            subFreq: s.subFreq,
            freq: s.originFreq,
            dur: 0.65,
            weight: 0.20,
          });
        }
        if (s.pressure >= 1.0) {
          // Husk cracks open & germinates into a new living flower!
          this._emit({
            kind: 'seed_crack',
            x: s.x, y: s.y,
            subFreq: s.subFreq,
            freq: s.originFreq,
            mass: s.mass,
            wet: s.moisture,
            weight: 0.36,
          });
          this._spawnFlower(s.x, s.y, {
            pigment: s.pigment,
            parentFreq: s.originFreq,
            size: 46 + s.mass * 24 + this.rng() * 14,
          });
          activeFlowers++;
          this.seeds.splice(i, 1);
        }
      } else {
        s.pressure = max(0, s.pressure - 0.008 * DT);
      }
    }
  }

  _updateAnts() {
    for (let i = 0; i < this.ants.length; i++) {
      const a = this.ants[i];
      a.stateTimer -= DT;
      if (a.greetCooldown > 0) a.greetCooldown -= DT;
      if (a.pluckCooldown > 0) a.pluckCooldown -= DT;
      if (a.pickupCooldown > 0) a.pickupCooldown -= DT;

      const w = this.windAt(a.x, a.y);

      // Measure canopy shade depth & overhead flower interaction
      let bestShade = 0, shadeFlower = null;
      for (const f of this.flowers) {
        if (f.stage === 'spent' || f.crown < 0.08) continue;
        const fx = f.x + f.swayX * 0.75;
        const fy = f.y + f.swayY * 0.75;
        const canopyR = 16 + f.size * (0.42 + 0.62 * f.open);
        const d = hypot(a.x - fx, a.y - fy);
        if (d < canopyR) {
          const sh = clamp(1 - d / canopyR) * (0.35 + 0.65 * f.open);
          if (sh > bestShade) { bestShade = sh; shadeFlower = f; }
        }
      }
      const prevShade = a.shadeDepth;
      a.shadeDepth += (bestShade - a.shadeDepth) * 4.2 * DT;
      a.shadeFlowerId = shadeFlower ? shadeFlower.id : 0;

      // Entering deep flower shade / brushing stamens!
      if (shadeFlower) {
        const dCore = hypot(a.x - (shadeFlower.x + shadeFlower.swayX), a.y - (shadeFlower.y + shadeFlower.swayY));
        if (prevShade < 0.25 && a.shadeDepth >= 0.25) {
          // Subtle acoustic canopy threshold crossing
          shadeFlower.tremor = min(1, shadeFlower.tremor + 0.25);
          shadeFlower.swayVx += cos(a.theta) * 4.5;
          shadeFlower.swayVy += sin(a.theta) * 4.5;
          this._emit({
            kind: 'shade_enter',
            x: a.x, y: a.y,
            freq: shadeFlower.baseFreq,
            f1: shadeFlower.f1,
            open: shadeFlower.open,
            weight: 0.14,
          });
        }
        // Walking through stamen core: pick up pollen OR deliver foreign pollen!
        if (dCore < 22 && shadeFlower.stage === 'bloom') {
          a.memoryFreq = shadeFlower.baseFreq;
          if (a.pollenDust && a.pollenDust.flowerId !== shadeFlower.id && a.pollenDust.amount > 0.25) {
            this._triggerCrossPollination(shadeFlower, a.pollenDust.freq, a.pollenDust.pigment, a.x, a.y, true);
            a.pollenDust.amount *= 0.25;
          } else if (shadeFlower.pollen > 0.15 && (!a.pollenDust || a.pollenDust.flowerId !== shadeFlower.id)) {
            a.pollenDust = {
              flowerId: shadeFlower.id,
              freq: shadeFlower.baseFreq,
              pigment: shadeFlower.pigment,
              amount: 0.85,
            };
            shadeFlower.tremor = min(1, shadeFlower.tremor + 0.35);
            if (shadeFlower.pollenCooldown <= 0.3) {
              this._spawnPollenBurst(shadeFlower, 2, w.wx * 12, w.wy * 12);
              this._emit({
                kind: 'stamen_brush',
                x: a.x, y: a.y,
                freq: shadeFlower.baseFreq,
                f2: shadeFlower.f2,
                weight: 0.14,
              });
              shadeFlower.pollenCooldown = 1.4;
            }
          }
        }
      }

      // Measure nearest resting seed proximity (for ant-scale monolith gravity field!)
      let nearSeed = null, nearSeedDist = Infinity;
      for (const s of this.seeds) {
        if (s.carriedBy) continue;
        const d = hypot(a.x - s.x, a.y - s.y);
        if (d < nearSeedDist) { nearSeedDist = d; nearSeed = s; }
      }
      const proxTarget = nearSeed ? clamp(1 - nearSeedDist / 85) : 0;
      a.seedProx += (proxTarget - a.seedProx) * 4.5 * DT;
      a.nearSeedId = nearSeed ? nearSeed.id : 0;

      // Ant-to-Ant encounter (brief antenna touch + acoustic memory exchange)
      if (a.greetCooldown <= 0 && a.state !== 'greet') {
        for (let j = i + 1; j < this.ants.length; j++) {
          const b = this.ants[j];
          if (b.greetCooldown > 0) continue;
          const d = hypot(a.x - b.x, a.y - b.y);
          if (d < 22) {
            a.state = 'greet'; a.stateTimer = 0.55 + this.rng() * 0.45; a.greetCooldown = 5.5;
            b.state = 'greet'; b.stateTimer = 0.55 + this.rng() * 0.45; b.greetCooldown = 5.5;
            const angAB = atan2(b.y - a.y, b.x - a.x);
            a.theta = angAB;
            b.theta = wrapAngle(angAB + Math.PI);
            this._emit({
              kind: 'ant_greet',
              x: 0.5 * (a.x + b.x),
              y: 0.5 * (a.y + b.y),
              freqA: a.pollenDust ? a.pollenDust.freq : a.memoryFreq,
              freqB: b.pollenDust ? b.pollenDust.freq : b.memoryFreq,
              hasPollen: !!(a.pollenDust || b.pollenDust),
              weight: 0.20,
            });
            // Exchange pollen dust trace!
            if (a.pollenDust && !b.pollenDust) b.pollenDust = { ...a.pollenDust, amount: a.pollenDust.amount * 0.6 };
            else if (b.pollenDust && !a.pollenDust) a.pollenDust = { ...b.pollenDust, amount: b.pollenDust.amount * 0.6 };
            break;
          }
        }
      }

      // Steering & behavioral transitions
      let desiredAngle = a.theta;
      let targetSpeed = a.baseSpeed;

      if (a.state === 'greet') {
        targetSpeed = 1.5;
        if (a.stateTimer <= 0) a.state = a.cargo ? 'haul_seed' : 'roam';
      } else if (a.cargo) {
        // Hauling a heavy seed toward moist clear hanji (where it can swell & germinate!)
        targetSpeed = a.baseSpeed * (0.64 / max(0.75, a.cargo.mass));
        const curWater = this.soil.water[cellIndex(a.x, a.y)];
        // Sample moisture ahead left/right
        const probeL = this.soil.water[cellIndex(a.x + cos(a.theta - 0.55) * 42, a.y + sin(a.theta - 0.55) * 42)];
        const probeR = this.soil.water[cellIndex(a.x + cos(a.theta + 0.55) * 42, a.y + sin(a.theta + 0.55) * 42)];
        desiredAngle = a.theta + (probeR - probeL) * 1.8 + (this.rng() - 0.5) * 0.25;

        // Place seed if on moist open spot or haul timer expired
        let clearOfFlowers = true;
        for (const f of this.flowers) {
          if (f.stage !== 'spent' && hypot(f.x - a.x, f.y - a.y) < 130) { clearOfFlowers = false; break; }
        }
        if ((clearOfFlowers && curWater > 0.44 && a.stateTimer < 3.5) || a.stateTimer <= 0) {
          const dropped = a.cargo;
          dropped.carriedBy = 0;
          dropped.x = clamp(a.x + cos(a.theta) * 11, 40, WIDTH - 40);
          dropped.y = clamp(a.y + sin(a.theta) * 11, 40, HEIGHT - 40);
          a.cargo = null;
          a.state = 'roam';
          a.stateTimer = 4 + this.rng() * 5;
          a.pickupCooldown = 9 + this.rng() * 9; // leave the placed seed in peace to germinate!
          this._emit({
            kind: 'seed_place',
            x: dropped.x, y: dropped.y,
            subFreq: dropped.subFreq,
            freq: dropped.originFreq,
            mass: dropped.mass,
            wet: curWater,
            weight: 0.22,
          });
        }
      } else {
        // Free roaming: balanced attraction between resting seeds AND swaying flower nectar/shade
        if (a.pickupCooldown <= 0 && nearSeed && nearSeedDist < 95 && nearSeed.pressure < 0.65) {
          desiredAngle = atan2(nearSeed.y - a.y, nearSeed.x - a.x);
          targetSpeed = a.baseSpeed * 1.05;
          if (nearSeedDist < 14) {
            // Grip seed!
            a.cargo = nearSeed;
            nearSeed.carriedBy = a.id;
            a.state = 'haul_seed';
            a.stateTimer = 5.5 + this.rng() * 6.5;
            this._emit({
              kind: 'seed_grip',
              x: nearSeed.x, y: nearSeed.y,
              subFreq: nearSeed.subFreq,
              freq: nearSeed.originFreq,
              mass: nearSeed.mass,
              weight: 0.20,
            });
          }
        } else {
          // Gentle attraction toward a blooming flower (especially if carrying foreign pollen!)
          let bestF = null, bestScore = 0;
          for (const f of this.flowers) {
            if (f.stage !== 'bloom') continue;
            if (a.pollenDust && a.pollenDust.flowerId === f.id) continue; // seek a different flower!
            const d = hypot(f.x - a.x, f.y - a.y);
            if (d < 420 && d > 10) {
              const foreignBonus = (a.pollenDust && a.pollenDust.flowerId !== f.id) ? 2.6 : 1.0;
              const sc = (f.nectar * foreignBonus) / (d + 35);
              if (sc > bestScore) { bestScore = sc; bestF = f; }
            }
          }
          if (bestF && (a.pollenDust || this.rng() < 0.72)) {
            desiredAngle = atan2(bestF.y - a.y, bestF.x - a.x) + sin(this.time * 1.3 + a.id) * 0.42;
          } else {
            // Curious curved wandering over the hanji
            a.wanderBias += (this.rng() - 0.5) * 0.9 * DT;
            a.wanderBias = clamp(a.wanderBias, -0.85, 0.85);
            desiredAngle = a.theta + a.wanderBias * 0.75;
          }
          // Slow down gently inside warm flower shade to linger & explore
          if (a.shadeDepth > 0.35) targetSpeed *= (1 - 0.34 * a.shadeDepth);
        }
      }

      // Soft boundary steering so ants stay cleanly inside the hanji sheet
      const margin = 68;
      if (a.x < margin || a.x > WIDTH - margin || a.y < margin || a.y > HEIGHT - margin) {
        const toCenter = atan2(HEIGHT * 0.5 - a.y, WIDTH * 0.5 - a.x);
        desiredAngle = toCenter + (this.rng() - 0.5) * 0.4;
      }

      // Headwind slightly slows ant; strong crosswind nudges feelers
      const headWind = -(w.wx * cos(a.theta) + w.wy * sin(a.theta));
      targetSpeed *= clamp(1 - max(0, headWind) * 0.22, 0.55, 1.15);

      const dTheta = wrapAngle(desiredAngle - a.theta);
      a.turn = clamp(dTheta * 3.4, -3.2, 3.2);
      a.theta = wrapAngle(a.theta + a.turn * DT);
      a.speed += (targetSpeed - a.speed) * 4.0 * DT;

      const prevX = a.x, prevY = a.y;
      a.x = clamp(a.x + cos(a.theta) * a.speed * DT, 24, WIDTH - 24);
      a.y = clamp(a.y + sin(a.theta) * a.speed * DT, 24, HEIGHT - 24);

      const distMoved = hypot(a.x - prevX, a.y - prevY);
      a.stride += distMoved * 0.62;

      // Update carried seed position & trigger irregular organic fiber-drag rustle (NEVER a periodic beat!)
      if (a.cargo) {
        a.cargo.x = a.x + cos(a.theta) * 11.5;
        a.cargo.y = a.y + sin(a.theta) * 11.5;
        a.cargo.angle = a.theta + sin(a.stride * 0.6) * 0.14;
        a.rollAccum += distMoved * (0.55 + this.rng() * 0.9);
        if (a.rollAccum > 30) {
          a.rollAccum = 0;
          const ci = cellIndex(a.x, a.y);
          this._emit({
            kind: 'seed_roll',
            x: a.cargo.x, y: a.cargo.y,
            subFreq: a.cargo.subFreq,
            grain: this.soil.grain[ci],
            wet: this.soil.water[ci],
            mass: a.cargo.mass,
            shade: a.shadeDepth,
            weight: 0.08,
          });
        }
      }

      // Footstep on hanji fibers (rare, organic whisper on paper grain — never a rhythmic tick!)
      const stepPhase = Math.floor(a.stride / 14.5);
      if (stepPhase !== a.lastStepPhase) {
        a.lastStepPhase = stepPhase;
        if (this.prints.length > 260) this.prints.shift();
        this.prints.push({ x: a.x, y: a.y, theta: a.theta, at: this.time });

        if ((a.id === this.focusAntId && this.rng() < 0.42) || this.rng() < 0.09) {
          const ci = cellIndex(a.x, a.y);
          this._emit({
            kind: 'step',
            x: a.x, y: a.y,
            grain: this.soil.grain[ci],
            wet: this.soil.water[ci],
            shade: a.shadeDepth,
            carrying: !!a.cargo,
            isFocus: a.id === this.focusAntId,
            weight: 0.05,
          });
        }
      }

      // Root crossing -> Karplus-Strong fibrous guqin-like root pluck (precious & unhurried!)
      if (a.pluckCooldown <= 0 && distMoved > 0.08) {
        outerRoot:
        for (const f of this.flowers) {
          if (f.stage === 'spent') continue;
          if (hypot(a.x - f.x, a.y - f.y) > 155) continue;
          for (const arm of f.arms) {
            if (arm.length < 18) continue;
            const steps = 4;
            for (let k = 1; k <= steps; k++) {
              const sPos = (k / steps) * arm.length;
              const pt = this.rootPoint(arm, sPos);
              if (hypot(a.x - pt.x, a.y - pt.y) < 7.0) {
                a.pluckCooldown = 2.4 + this.rng() * 1.8;
                f.tremor = min(1, f.tremor + 0.42);
                const frac = sPos / max(1, arm.length);
                this.pulses.push({
                  armId: arm.id,
                  s: sPos,
                  at: this.time,
                  end: this.time + 0.36 + arm.wet * 0.24,
                  amp: 0.55 + (a.cargo ? 0.35 : 0),
                });
                this._emit({
                  kind: 'root_pluck',
                  x: pt.x, y: pt.y,
                  rootLen: arm.length,
                  frac,
                  wet: arm.wet,
                  tension: arm.tension,
                  flowerFreq: f.baseFreq,
                  carrying: !!a.cargo,
                  weight: 0.20,
                });
                break outerRoot;
              }
            }
          }
        }
      }

      // Slowly decay pollen dust carried on carapace
      if (a.pollenDust) {
        a.pollenDust.amount -= 0.012 * DT;
        if (a.pollenDust.amount <= 0.05) a.pollenDust = null;
      }
    }
  }

  _updateListener() {
    this.focusHold -= DT;
    let focus = this.ants.find(a => a.id === this.focusAntId) || this.ants[0];

    // Smoothly shift witness ant only after holding >= 5s when another ant enters a rich sensory moment
    if (this.focusHold <= 0 && this.ants.length > 1) {
      let bestAnt = focus;
      let bestScore = this._antInterestScore(focus) + 0.22; // hysteresis avoids rapid jumping
      for (const a of this.ants) {
        const sc = this._antInterestScore(a);
        if (sc > bestScore) { bestScore = sc; bestAnt = a; }
      }
      if (bestAnt.id !== focus.id) {
        focus = bestAnt;
        this.focusAntId = focus.id;
        this.focusHold = 6.5;
      }
    }

    if (!focus) return;
    const L = this.listener;
    L.antId = focus.id;
    L.x += (focus.x - L.x) * 2.2 * DT;
    L.y += (focus.y - L.y) * 2.2 * DT;
    L.shade += (focus.shadeDepth - L.shade) * 2.8 * DT;

    const nearSeed = this.seeds.find(s => s.id === focus.nearSeedId && !s.carriedBy);
    const seedProxVal = focus.cargo ? 0.85 : focus.seedProx;
    L.seedProx += (seedProxVal - L.seedProx) * 3.0 * DT;
    const targetSubFreq = focus.cargo ? focus.cargo.subFreq : (nearSeed ? nearSeed.subFreq : 54);
    L.seedFreq += (targetSubFreq - L.seedFreq) * 2.4 * DT;

    const shadeFlower = this.flowers.find(f => f.id === focus.shadeFlowerId);
    L.flowerId = shadeFlower ? shadeFlower.id : 0;
    if (shadeFlower) {
      L.flowerFreq += (shadeFlower.baseFreq - L.flowerFreq) * 3.0 * DT;
      L.flowerSway += (hypot(shadeFlower.swayVx, shadeFlower.swayVy) - L.flowerSway) * 4.0 * DT;
    } else {
      L.flowerSway *= exp(-3.0 * DT);
    }
    L.localWind = this.windAt(focus.x, focus.y).speed;
  }

  _antInterestScore(a) {
    let sc = a.shadeDepth * 0.95 + a.seedProx * 0.85;
    if (a.cargo) sc += 0.7;
    if (a.state === 'greet') sc += 0.9;
    if (a.pollenDust) sc += 0.35;
    return sc;
  }

  // Build compact continuous snapshot sent to the audio engine (at 30 Hz or 60 Hz)
  audioState() {
    const activeFlowers = [];
    for (const f of this.flowers) {
      if (f.stage === 'spent' || f.open < 0.04) continue;
      activeFlowers.push({
        id: f.id,
        x: f.x / WIDTH,
        y: f.y / HEIGHT,
        baseFreq: f.baseFreq,
        f1: f.f1,
        f2: f.f2,
        open: f.open,
        brittle: f.brittle,
        moisture: f.moisture,
        swayX: f.swayX / 34,
        swayY: f.swayY / 34,
        swaySpeed: clamp(hypot(f.swayVx, f.swayVy) / 28, 0, 1.5),
        flutter: f.flutter,
        tremor: f.tremor,
      });
    }
    // Keep top 6 most active/open flowers for continuous formant resonators
    activeFlowers.sort((a, b) => (b.open + b.swaySpeed + b.tremor) - (a.open + a.swaySpeed + a.tremor));
    if (activeFlowers.length > 6) activeFlowers.length = 6;

    // Track highest swelling seed pressure for continuous pre-germination sub breath
    let maxSwell = 0, swellSub = 52, swellX = 0.5;
    for (const s of this.seeds) {
      if (!s.carriedBy && s.pressure > maxSwell) {
        maxSwell = s.pressure;
        swellSub = s.subFreq;
        swellX = s.x / WIDTH;
      }
    }

    return {
      time: this.time,
      windL: this.windSpeedL,
      windR: this.windSpeedR,
      globalWind: this.globalWind,
      paperWear: this.paperWear,
      eventDensity: this.eventDensity,
      pollenCount: this.pollens.length,
      maxSwell,
      swellSub,
      swellX,
      listener: { ...this.listener, nx: this.listener.x / WIDTH },
      flowers: activeFlowers,
    };
  }

  step() {
    this.tick++;
    this.time = this.tick * DT;
    this.eventDensity *= exp(-2.2 * DT);

    this._updateWind();
    this._updateSoil();
    this._updateFlowers();
    this._updatePollens();
    this._updateSeeds();
    this._updateAnts();
    this._updateListener();

    // Prune expired root pulses & old footprints
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      if (this.time >= this.pulses[i].end) this.pulses.splice(i, 1);
    }
    while (this.prints.length && this.time - this.prints[0].at > 18) this.prints.shift();
  }
}

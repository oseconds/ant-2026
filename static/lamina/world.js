// LaminaWorld — Autonomous botanical-acoustic thin-section ecosystem.
// Builds on the soil hydrology and root-growth kinematics of Loam, adding:
//   1. Four material species aligned 1:1 with the thin-section flower pigments
//      (terracotta wood, sage mica-glass, plum silk-string, amber resin-bell).
//   2. Capillary-harmonic entrainment: neighbouring roots sharing damp soil gently
//      pull each other toward natural just-intonation intervals, while drying/empty
//      roots drift microtonally as water recedes.
//   3. Sympathetic cascades: root arrivals send delayed harmonic ripples to aligned
//      neighbours across shared soil seams or capillary reach.
//   4. Turgor dew & micro-fractures: moving moisture fronts wake delicate hydration
//      droplets and stress-release cracks even where no ant is present.
//   5. Acoustic attraction with slow local fatigue so the colony breathes between
//      dense polyphonic clusters and quiet dispersal.
import { WIDTH, HEIGHT, HZ, clamp, randomStream } from '../silk/world.js';
import { Soil, cell, NX, NY } from '../loam/soil.js';
import { settle, grow, retire, decay, touched, onRoot, atTip } from '../loam/root.js';

export { WIDTH, HEIGHT, HZ, NX, NY };
export const FPS = HZ / 2;

const TAU = Math.PI * 2;
const round = x => Math.round(x * 1e8) / 1e8;
const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const wall = d => clamp((80 - d) / 70) ** 2;

// Four botanical materials matching flower.js pigments 0..3.
export const SPECIES = [
  { id: 0, name: 'terracotta', label: '적토 · 목질', register: 0.72, reach: 165, dampBias: 0.92, sustain: 1.05 },
  { id: 1, name: 'mica',       label: '회녹 · 운모', register: 1.52, reach: 195, dampBias: 1.28, sustain: 1.42 },
  { id: 2, name: 'silk',       label: '자주 · 비단', register: 1.18, reach: 175, dampBias: 0.96, sustain: 1.12 },
  { id: 3, name: 'amber',      label: '호박 · 송진', register: 0.95, reach: 215, dampBias: 1.20, sustain: 1.35 }
];

// Natural just-intonation ratios for capillary-harmonic entrainment.
const JUST_RATIOS = [0.5, 9 / 16, 3 / 5, 2 / 3, 3 / 4, 4 / 5, 8 / 9, 1, 9 / 8, 5 / 4, 4 / 3, 3 / 2, 5 / 3, 16 / 9, 2];

function nearestJust(ratio) {
  let best = 1, bestErr = Infinity;
  for (const target of JUST_RATIOS) {
    const err = Math.abs(Math.log2(ratio / target));
    if (err < bestErr) { bestErr = err; best = target; }
  }
  return { target: best, cents: bestErr * 1200 };
}

export function rawPitch(site, water) {
  const p = site.seed;
  const spec = SPECIES[site.species];
  const span = site.arms.reduce((s, a) => s + a.length, 0) / site.arms.length;
  // Physical mass & span determine natural frequency across a wide multi-octave ecosystem.
  const sizeTerm = p ? (p.size / 42) ** 1.45 : (site.lastSize / 42) ** 1.45;
  const mass = p ? sizeTerm * (8 + 8 * p.water + 10 * p.crown + 9 * p.open + 5 * p.fruit) : 14 * sizeTerm;
  const load = (p ? 13 : 21) + 0.31 * span + mass + 7 * water;
  // Wide, musical spread: terracotta ~90-185 Hz, amber ~130-260 Hz, silk ~170-360 Hz, mica ~230-520 Hz.
  const base = (9800 / load) * spec.register;
  return clamp(base, 72, 760);
}

export function bodyState(site, water) {
  const p = site.seed;
  const spec = SPECIES[site.species];
  const raw = rawPitch(site, water);
  const hz = raw * (site.entrain ?? 1);
  const span = site.arms.reduce((s, a) => s + a.length, 0) / site.arms.length;
  const damp = p
    ? (0.34 + 0.72 * p.open + 0.28 * site.anchor) * spec.dampBias
    : (0.16 + 0.34 * site.remains);
  return {
    hz,
    rawHz: raw,
    species: site.species,
    damp,
    open: p?.open ?? 0,
    wet: water,
    anchor: site.anchor,
    empty: !p,
    remains: site.remains,
    span,
    crown: p?.crown ?? 0,
    entrain: site.entrain ?? 1
  };
}

function buildSeams(sites) {
  const at = new Map(), pairs = new Map();
  for (const s of sites) {
    const cells = new Set();
    for (const a of s.arms) for (const pt of a.points) cells.add(cell(pt.x, pt.y));
    for (const idx of cells) {
      const list = at.get(idx) ?? [];
      for (const other of list) {
        const key = other < s.id ? other + '/' + s.id : s.id + '/' + other;
        let pair = pairs.get(key);
        if (!pair) pairs.set(key, pair = { a: other, b: s.id, cells: 0 });
        pair.cells++;
      }
      list.push(s.id);
      at.set(idx, list);
    }
  }
  return Array.from(pairs.values());
}

export class LaminaWorld {
  constructor(seed = 2026, onSound = () => {}, onChange = () => {}) {
    this.seed = seed;
    this.soil = new Soil(seed);
    this.prevWater = this.soil.water.slice();
    this.onSound = onSound;
    this.onChange = onChange;
    this.tick = this.siteId = this.seedId = 0;
    this.ants = [];
    this.sites = [];
    this.pulses = [];
    this.sympathies = []; // Delayed harmonic cascades travelling between flowers
    this.ripples = [];    // Visual-acoustic wave rings
    this.arcs = [];       // Visual translucent sympathetic arcs
    this.hits = [];
    this.prints = [];
    this.seams = [];
    this.seamsBySite = new Map();
    this.moistureFlux = 0;
    this.totalBloom = 0;
    this.wetCentroidX = 0.5;
    this.weatherRand = randomStream(seed ^ 0x51a7c3);

    const rand = randomStream(seed ^ 57327);
    // Balanced distribution across the 4 material species.
    const speciesOrder = Array.from({ length: 15 }, (_, j) => j % 4);
    for (let j = speciesOrder.length - 1; j > 0; j--) {
      const k = Math.floor(rand() * (j + 1));
      [speciesOrder[j], speciesOrder[k]] = [speciesOrder[k], speciesOrder[j]];
    }
    for (let j = 0; j < 15; j++) {
      const side = j % 4, u = 0.08 + rand() * 0.84, edge = 21 + rand() * 47;
      const a = {
        id: j + 1,
        x: side === 0 ? edge : side === 2 ? WIDTH - edge : WIDTH * u,
        y: side === 1 ? edge : side === 3 ? HEIGHT - edge : HEIGHT * u,
        theta: side * TAU / 4 + (rand() - 0.5) * 1.54,
        turn: 0, drift: 0,
        rand: randomStream(seed ^ (7891 + 81173 * j)),
        size: 0.87 + 0.3 * rand(),
        stride: rand() * 5, speed: 48 + 21 * rand(),
        step: 0, distance: 0, crumbs: 0,
        load: 155 + 205 * rand(),
        last: null, since: 0, startle: 0,
        cargo: this.seedling(null, speciesOrder[j])
      };
      this.jaws(a);
      this.ants.push(a);
    }
  }

  get time() { return this.tick / HZ; }

  seedling(parent, forcedSpecies) {
    const id = ++this.seedId;
    const rand = randomStream(this.seed ^ Math.imul(id, 680721));
    let species = forcedSpecies ?? (parent ? parent.species : Math.floor(rand() * 4));
    // Occasional gentle botanical mutation on new generations keeps timbral ecology fresh.
    if (parent && forcedSpecies === undefined && rand() < 0.16) {
      species = (parent.species + 1 + Math.floor(rand() * 3)) % 4;
    }
    return {
      id,
      parent: parent?.id ?? null,
      generation: parent ? parent.generation + 1 : 0,
      species,
      phase: rand() * TAU,
      size: 33 + 19 * rand(),
      petals: 6 + Math.floor(rand() * 6),
      water: 0.09 + 0.35 * (parent?.water ?? 0),
      crown: 0, open: 0, coat: 1, fruit: 0, nectar: 0
    };
  }

  jaws(a) {
    a.cargo.x = a.x + 12.7 * a.size * Math.cos(a.theta);
    a.cargo.y = a.y + 12.7 * a.size * Math.sin(a.theta);
  }

  // Interactive dew-drop / tactile touch from the viewer (never required for autonomy).
  touch(x, y, strength = 0.85) {
    const now = this.time;
    const i = cell(x, y);
    const wet = this.soil.water[i];
    this.soil.water[i] = clamp(wet + 0.14 * strength);
    this.soil.stepOn(i, 0.12 * strength);
    this.ripples.push({ x, y, at: now, life: 2.1, maxR: 58, species: 1, kind: 'dew', amp: strength });

    // Check if near any root arm or flower center.
    let hitAny = false;
    for (const site of this.sites) {
      if (site.remains < 0.06) continue;
      const d = Math.hypot(site.x - x, site.y - y);
      const hit = touched(site, x, y, 22);
      if (hit && hit.arm.length > 1) {
        hitAny = true;
        site.last = now;
        const amp = clamp(0.42 + 0.45 * strength, 0.25, 1.0);
        const end = now + hit.s / (155 + 92 * wet + 55 * site.anchor);
        this.pulses.push({ ...hit, site, at: now, amp, end, ant: 0 });
        this.emit('fibre', onRoot(hit.arm, hit.s), amp * site.remains, {
          hz: clamp((12300 / (22 + hit.arm.length)) * (0.85 + 0.25 * SPECIES[site.species].register), 110, 1450),
          wet, s: hit.s, span: hit.arm.length, ant: 0, site: site.id, species: site.species,
          open: site.seed?.open ?? 0, empty: !site.seed
        });
      } else if (d < 46) {
        hitAny = true;
        const body = bodyState(site, wet);
        const amp = clamp((1 - d / 46) * 0.78 * strength, 0.2, 0.95);
        site.tremor += amp * (1 - Math.min(site.tremor, 1));
        this.emit('root', site, amp, { ...body, site: site.id, ant: 0, s: d });
        this.propagateSympathy(site, body, amp, now);
      }
    }
    if (!hitAny) {
      // Pure capillary dew ping on bare mineral slide tuned gently to nearest blooming flower (or soil grain).
      let refHz = 320 + this.soil.grain[i] * 260;
      let nearest = Infinity;
      for (const s of this.sites) {
        if (!s.seed) continue;
        const d2 = dist2(s, { x, y });
        if (d2 < nearest) { nearest = d2; refHz = bodyState(s, wet).hz * 2; }
      }
      this.emit('dew', { x, y }, 0.55 * strength, {
        hz: clamp(refHz, 380, 1800), wet, species: 1, open: 0.7, damp: 0.85, empty: false, ant: 0, site: 0
      });
    }
  }

  emit(kind, pos, amp, data) {
    const note = { kind, x: pos.x, y: pos.y, at: data.at ?? this.time, amp, ...data };
    if (kind !== 'step') this.hits.push(note);
    if (kind === 'root' || kind === 'land' || kind === 'dew' || kind === 'sympathy') {
      const life = kind === 'sympathy' ? 2.4 : kind === 'root' ? 1.85 : kind === 'land' ? 1.45 : 1.3;
      const maxR = kind === 'sympathy' ? 62 : kind === 'root' ? 42 + 24 * (data.open ?? 0) : kind === 'land' ? 32 : 28;
      this.ripples.push({
        x: pos.x, y: pos.y, at: note.at, life, maxR,
        species: data.species ?? 1, kind, amp: clamp(amp, 0.15, 1)
      });
    }
    this.onSound(note);
  }

  propagateSympathy(source, srcBody, amp, now) {
    if (amp < 0.14 || this.sympathies.length > 24) return;
    const spec = SPECIES[source.species];
    const sharedSet = this.seamsBySite.get(source.id);
    const candidates = [];

    for (const target of this.sites) {
      if (target === source || target.remains < 0.18) continue;
      if (now - (target.lastSympathy ?? -10) < 1.85) continue;
      const d = Math.hypot(target.x - source.x, target.y - source.y);
      const seamCells = sharedSet?.get(target.id) ?? 0;
      const maxReach = spec.reach + (seamCells > 0 ? 80 : 0);
      if (d > maxReach || d < 14) continue;

      const tWet = this.soil.water[cell(target.x, target.y)];
      const tBody = bodyState(target, tWet);
      const { target: justRatio, cents } = nearestJust(tBody.hz / srcBody.hz);
      // Stronger coupling when aligned with natural just-intonation intervals or sharing wet root seams.
      const harmonicMatch = Math.exp(-((cents / 40) ** 2));
      const prox = 1 - d / maxReach;
      const seamBoost = seamCells > 0 ? 0.45 + 0.18 * Math.min(4, seamCells) : 0;
      const wetness = 0.45 + 0.55 * (0.5 * (srcBody.wet + tWet));
      const score = (harmonicMatch * 0.74 + seamBoost) * prox * wetness * (target.seed ? 1 : 0.48 * target.remains);
      if (score > 0.28) {
        candidates.push({ target, tBody, d, score, justRatio, tWet });
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    const limit = Math.min(amp > 0.56 ? 2 : 1, candidates.length);
    for (let k = 0; k < limit; k++) {
      const c = candidates[k];
      const waveSpeed = 165 + 130 * c.tWet;
      const delay = clamp(c.d / waveSpeed, 0.18, 1.05);
      const arrival = now + delay;
      const symAmp = clamp(amp * c.score * (k === 0 ? 0.78 : 0.48), 0.10, 0.82);
      c.target.lastSympathy = arrival;
      // Pick luminous harmonic multiplier (1.5x fifth, 2x octave, or 3x twelfth) based on openness & species.
      const harmonic = c.target.seed
        ? (c.tBody.open > 0.58 && c.target.species === 1 ? 3 : c.tBody.open > 0.30 ? 2 : 1.5)
        : 2;
      this.sympathies.push({
        from: source, target: c.target, at: now, end: arrival,
        amp: symAmp, harmonic, justRatio: c.justRatio
      });
      this.arcs.push({
        x1: source.x, y1: source.y, x2: c.target.x, y2: c.target.y,
        at: now, end: arrival, life: delay + 1.55,
        species: source.species, targetSpecies: c.target.species, amp: symAmp
      });
    }
  }

  updateEntrainmentAndWeather(now, dt) {
    const { water } = this.soil;
    // Measure moisture front flux for subtle ambient weather breath & turgor events.
    let fluxSum = 0, wetSum = 0, wetX = 0;
    for (let i = 0; i < water.length; i++) {
      const dw = water[i] - this.prevWater[i];
      fluxSum += Math.abs(dw);
      wetSum += water[i];
      wetX += water[i] * ((i % NX) / NX);
      this.prevWater[i] = water[i];
    }
    const avgFlux = fluxSum / water.length;
    this.moistureFlux = this.moistureFlux * 0.85 + Math.min(1, avgFlux * 120) * 0.15;
    if (wetSum > 1e-4) this.wetCentroidX = wetX / wetSum;

    // Rebuild root-soil seam graph.
    this.seams = buildSeams(this.sites);
    const bySite = new Map();
    for (const seam of this.seams) {
      if (!bySite.has(seam.a)) bySite.set(seam.a, new Map());
      if (!bySite.has(seam.b)) bySite.set(seam.b, new Map());
      bySite.get(seam.a).set(seam.b, seam.cells);
      bySite.get(seam.b).set(seam.a, seam.cells);
    }
    this.seamsBySite = bySite;

    // Update bloom metric, acoustic fatigue, harmonic entrainment, and spontaneous turgor micro-events.
    let bloom = 0;
    const siteMap = new Map(this.sites.map(s => [s.id, s]));
    for (const s of this.sites) {
      const idx = cell(s.x, s.y);
      const w = water[idx];
      if (s.seed) bloom += s.seed.open * (0.4 + 0.6 * s.seed.crown);

      // Slow acoustic fatigue (18s decay) prevents eternal ant trapping at one loud flower.
      s.fatigue = (s.fatigue ?? 0) * Math.exp(-dt / 18);
      s.sympathyGlow = (s.sympathyGlow ?? 0) * Math.exp(-dt / 2.6);

      // Capillary-harmonic entrainment: pull active damp sites gently toward natural just ratios.
      let pullLog = 0, pullWeight = 0;
      if (s.seed && s.anchor > 0.08) {
        const myHz = rawPitch(s, w) * (s.entrain ?? 1);
        const neighbours = bySite.get(s.id);
        for (const other of this.sites) {
          if (other === s || !other.seed || other.anchor < 0.08) continue;
          const d = Math.hypot(other.x - s.x, other.y - s.y);
          const shared = neighbours?.get(other.id) ?? 0;
          if (d > 175 && !shared) continue;
          const oWet = water[cell(other.x, other.y)];
          const oHz = rawPitch(other, oWet) * (other.entrain ?? 1);
          const { target, cents } = nearestJust(myHz / oHz);
          if (cents < 95) {
            const desired = oHz * target;
            const errLog = Math.log2(desired / myHz);
            const wt = (shared ? 0.8 + 0.3 * shared : (1 - d / 175) * 0.6) * (0.3 + 0.7 * w);
            pullLog += errLog * wt;
            pullWeight += wt;
          }
        }
      }
      const cur = s.entrain ?? 1;
      if (pullWeight > 0.01) {
        // Bound entrainment within ±8% so physical size/species always stay authentic.
        const stepLog = clamp((pullLog / pullWeight) * dt * 0.45, -0.02, 0.02);
        s.entrain = clamp(cur * (2 ** stepLog), 0.92, 1.08);
      } else {
        // Drying or isolated ghost roots drift gently back & sag slightly downward as they desiccate.
        const targetEntrain = s.seed ? 1.0 : 0.965 - 0.03 * (1 - s.remains);
        s.entrain = cur + (targetEntrain - cur) * dt * 0.08;
      }

      // Accumulate subtle turgor/drying stress for spontaneous zero-ant micro-events.
      const prevW = s.lastWater ?? w;
      const dw = w - prevW;
      s.lastWater = w;
      s.stress = clamp((s.stress ?? 0) + Math.abs(dw) * 4.4 + (s.seed ? 0.015 * (0.3 + s.seed.open) : 0.022 * (1 - w * 0.6)) * dt, 0, 1.5);

      if (s.stress > 0.42 && now - (s.lastMicro ?? -10) > (s.seed ? 3.8 : 6.2) && this.weatherRand() < dt * (s.stress - 0.30) * (s.seed ? 0.72 : 0.42)) {
        s.stress *= 0.22;
        s.lastMicro = now;
        const body = bodyState(s, w);
        if (s.seed && w > 0.36 && s.seed.open > 0.08) {
          // Capillary dewdrop harmonic ping on hydrated open petals!
          const angle = this.weatherRand() * TAU;
          const r = s.seed.size * (0.3 + 0.65 * s.seed.open) * this.weatherRand();
          const mult = this.weatherRand() < 0.55 ? 2 : 3;
          this.emit('dew', { x: s.x + Math.cos(angle) * r, y: s.y + Math.sin(angle) * r },
            clamp(0.28 + 0.48 * s.seed.open * w, 0.22, 0.76), {
              ...body, hz: clamp(body.hz * mult, 460, 2600), site: s.id, ant: 0
            });
        } else if (!s.seed && s.remains > 0.16 && s.arms.length) {
          // Parched abandoned root micro-fracture / aftershock!
          const arm = s.arms[Math.floor(this.weatherRand() * s.arms.length)];
          if (arm.length > 8) {
            const pt = onRoot(arm, arm.length * (0.25 + 0.6 * this.weatherRand()));
            this.emit('crack', pt, clamp(0.26 + 0.44 * s.remains * (1 - w * 0.5), 0.18, 0.68), {
              ...body, hz: clamp(body.hz * 1.5, 160, 1100), site: s.id, ant: 0
            });
          }
        }
      }
    }
    this.totalBloom = clamp(bloom / 6.5, 0, 1);
    void siteMap;
  }

  step() {
    this.tick++;
    const now = this.time;
    if (this.tick % 12 === 0) {
      const dt = 12 / HZ;
      this.prints = this.prints.filter(p => now - p.at < 24);
      this.ripples = this.ripples.filter(r => now - r.at < r.life);
      this.arcs = this.arcs.filter(a => now - a.at < a.life);
      for (const site of this.sites) {
        if (site.seed) grow(site, this.soil, dt);
        else decay(site, this.soil, dt, true);
      }
      this.sites = this.sites.filter(s => s.remains > 0.025 || now - s.last < 2);
      this.soil.advance(now, dt);
      this.updateEntrainmentAndWeather(now, dt);
    }

    for (const site of this.sites) site.tremor *= 0.967;
    while (this.hits.length && now - this.hits[0].at > 1.7) this.hits.shift();

    // Deliver travelling root waves to flower centers.
    this.pulses = this.pulses.filter(p => {
      if (now < p.end) return true;
      const site = p.site;
      const wet = this.soil.water[cell(site.x, site.y)];
      const body = bodyState(site, wet);
      const amp = p.amp * (site.seed ? 1 : 0.85 * site.remains);
      site.tremor += amp * (1 - Math.min(site.tremor, 1));
      site.fatigue = clamp((site.fatigue ?? 0) + amp * 0.22, 0, 1.2);
      site.stress = clamp((site.stress ?? 0) + amp * 0.18, 0, 1.5);
      this.emit('root', site, amp, { ...body, at: p.end, site: site.id, ant: p.ant, s: p.s });
      this.propagateSympathy(site, body, amp, p.end);
      return false;
    });

    // Deliver delayed sympathetic harmonic echoes to aligned neighbouring flowers.
    this.sympathies = this.sympathies.filter(sym => {
      if (now < sym.end) return true;
      const target = sym.target;
      if (target.remains > 0.08) {
        const wet = this.soil.water[cell(target.x, target.y)];
        const body = bodyState(target, wet);
        target.sympathyGlow = clamp((target.sympathyGlow ?? 0) + sym.amp * 0.9, 0, 1.3);
        target.tremor += sym.amp * 0.35 * (1 - Math.min(target.tremor, 1));
        this.emit('sympathy', target, sym.amp, {
          ...body,
          hz: clamp(body.hz * sym.harmonic, 140, 2100),
          at: sym.end,
          site: target.id,
          ant: 0,
          harmonic: sym.harmonic,
          fromX: sym.from.x,
          fromY: sym.from.y
        });
      }
      return false;
    });

    for (const a of this.ants) this.walk(a);
  }

  walk(a) {
    const { water, pores } = this.soil;
    const x = Math.cos(a.theta), y = Math.sin(a.theta);
    const antenna = side => {
      const i = cell(a.x + x * 21 - y * side, a.y + y * 21 + x * side);
      return 0.55 * pores[i] - 1.7 * (water[i] - 0.45) ** 2;
    };
    let fx = 2.7 * (wall(a.x) - wall(WIDTH - a.x));
    let fy = 2.7 * (wall(a.y) - wall(HEIGHT - a.y));
    let crowded = 0;
    for (const s of this.sites) {
      const d2 = dist2(a, s);
      if (d2 > 240 ** 2 || !d2) continue;
      const p = s.seed, u = s.x - a.x, v = s.y - a.y, d = Math.sqrt(d2);
      const front = clamp((u * x + v * y) / d + 0.73);
      const near = clamp(1 - d / 113);
      if (p) crowded += near;
      // Ants hear fresh tremor + sympathetic glow, tempered by slow acoustic fatigue.
      const heard = s.tremor + 0.55 * (s.sympathyGlow ?? 0);
      const fatiguePush = Math.max(0, (s.fatigue ?? 0) - 0.55) * 1.15;
      let force = (heard * 0.92 - fatiguePush * 0.5) * clamp(1 - d / 240);
      if (s === a.last && a.since < 6) force -= 1.95 * near;
      else if (a.cargo) force -= 0.78 * near * s.remains;
      else if (p) force += (0.23 + p.coat * 1.37 + p.nectar * 1.8 + p.fruit * 0.74)
        * front * clamp(1 - d / 181) ** 1.45;
      fx += force * u / d;
      fy += force * v / d;
    }
    for (const other of this.ants) {
      const d2 = dist2(a, other);
      if (a === other || d2 > 34 ** 2) continue;
      const force = (1 - d2 / (34 ** 2)) * 17 / (d2 + 7);
      fx += (a.x - other.x) * force;
      fy += (a.y - other.y) * force;
    }
    a.drift = a.drift * 0.95 + 0.73 * (a.rand() - 0.5);
    const steer = 4.5 * (x * fy - y * fx + antenna(10) - antenna(-10)) + a.drift;
    a.turn = round(a.turn + 0.11 * (clamp(steer, -4, 4) - a.turn));
    a.theta += a.turn / HZ;
    a.startle *= 0.93;
    const i = cell(a.x, a.y);
    const speed = a.speed * (1 + 0.13 * pores[i] - 0.25 * water[i] + a.startle)
      * (a.cargo ? 0.82 : 1) * (1 - 0.09 * Math.abs(a.turn));
    a.x = round(a.x + speed / HZ * Math.cos(a.theta));
    a.y = round(a.y + speed / HZ * Math.sin(a.theta));
    if (a.x < 18 || a.x > WIDTH - 18) a.theta = Math.PI - a.theta;
    if (a.y < 18 || a.y > HEIGHT - 18) a.theta = -a.theta;
    a.x = clamp(a.x, 18, WIDTH - 18);
    a.y = clamp(a.y, 18, HEIGHT - 18);
    a.stride += speed / HZ;
    a.distance += speed / HZ;
    a.since += 1 / HZ;
    if (a.stride >= (a.step + 1) * 5) this.foot(a, ++a.step, speed);
    if (a.cargo) {
      this.jaws(a);
      a.cargo.water *= 0.9992;
      a.cargo.open += (a.cargo.crown * a.cargo.water ** 2 - a.cargo.open) / (HZ * 3.6);
      const removed = 0.0014 * a.cargo.coat;
      a.cargo.coat -= removed;
      a.crumbs += removed * 0.33;
      const shelter = clamp(Math.min(a.x, WIDTH - a.x, a.y, HEIGHT - a.y) / 95);
      const release = (a.distance / a.load) ** 3 * (0.31 + water[i] + pores[i]) * shelter / (1 + 8 * crowded);
      if (a.rand() < release / HZ) this.drop(a);
    } else {
      for (const s of this.sites) {
        if (!s.seed || (s === a.last && a.since < 5) || dist2(a, s) > (15 + 6 * s.seed.open) ** 2) continue;
        this.visit(a, s);
        break;
      }
    }
  }

  foot(a, j, speed) {
    const side = j % 2 ? 4 : -4;
    const x = a.x - Math.sin(a.theta) * side, y = a.y + Math.cos(a.theta) * side;
    const soil = this.soil, i = cell(x, y);
    soil.stepOn(i, a.cargo ? 0.105 : 0.068);
    this.prints.push({ at: this.time, ant: a.id, x, y, side, theta: a.theta, i });
    const hard = soil.grain[i] * (1 - soil.water[i]) * (1 - soil.pores[i]);
    if (hard > 0.45) {
      this.emit('step', { x, y }, clamp((hard - 0.45) * speed / 44, 0.06, 1), {
        hz: 780 + hard * 1750, wet: soil.water[i], hard, ant: a.id, species: 0
      });
    }
    // One tarsus plucks at most the strongest single root contact per footstep, with
    // fatigue-aware refractory breathing so mature slides keep lush negative space.
    let bestSite = null, bestHit = null, bestContact = -1;
    for (const site of this.sites) {
      const refractory = 1.28 + 1.25 * (site.fatigue ?? 0);
      if (this.time - site.last < refractory || site.remains < 0.055) continue;
      const hit = touched(site, x, y);
      if (!hit || hit.arm.length < 0.001) continue;
      if (hit.contact > bestContact) {
        bestContact = hit.contact;
        bestSite = site;
        bestHit = hit;
      }
    }
    if (bestSite) {
      const site = bestSite, hit = bestHit;
      site.last = this.time;
      const fatigueScale = 1 / (1 + 0.38 * (site.fatigue ?? 0));
      const amp = (0.26 + 0.54 * hit.contact) * hit.arm.length / (hit.arm.length + 4)
        * clamp(speed / 50, 0.42, 1.22) * fatigueScale;
      const wet = soil.water[i];
      const end = this.time + hit.s / (148 + 90 * wet + 55 * site.anchor);
      this.pulses.push({ ...hit, site, at: this.time, amp, end, ant: a.id });
      const spec = SPECIES[site.species];
      // Plucked fibre pitch inherits both arm length AND the flower's capillary entrainment!
      const fibreHz = clamp((12300 / (22 + hit.arm.length)) * (0.78 + 0.34 * spec.register) * (site.entrain ?? 1), 115, 1480);
      this.emit('fibre', onRoot(hit.arm, hit.s), amp * site.remains, {
        hz: fibreHz, wet, s: hit.s, span: hit.arm.length, ant: a.id, site: site.id,
        species: site.species, open: site.seed?.open ?? 0, empty: !site.seed
      });
      a.startle += amp * 0.14 * site.remains;
    }
  }

  drop(a) {
    const p = a.cargo;
    const s = settle(p, ++this.siteId, this.time, this.seed);
    s.species = p.species;
    s.lastSize = p.size;
    s.entrain = 1;
    s.fatigue = 0;
    s.sympathyGlow = 0;
    s.stress = 0;
    s.lastSympathy = -10;
    s.lastMicro = -10;
    this.sites.push(s);
    const i = cell(s.x, s.y);
    this.soil.food[i] = clamp(this.soil.food[i] + a.crumbs);
    a.crumbs = 0;
    a.cargo = null;
    a.since = 0;
    a.last = s;
    this.emit('land', s, 0.76, { ...bodyState(s, this.soil.water[i]), site: s.id, ant: a.id });
    this.onChange('land', this, a, s, p);
  }

  visit(a, s) {
    const p = s.seed;
    a.last = s;
    a.since = 0;
    const fruit = a.rand() < p.fruit ** 3;
    const lift = a.rand() < (0.27 + 0.86 * p.coat) * (1 - s.anchor) ** 5;
    p.nectar *= 0.18;
    const i = cell(s.x, s.y);
    this.soil.food[i] = clamp(this.soil.food[i] + p.coat * 0.2 * 0.33);
    p.coat *= 0.8;
    if (!fruit && !lift) return;
    a.cargo = fruit ? this.seedling(p) : p;
    a.distance = 0;
    a.load = 153 + 196 * a.rand();
    const wet = this.soil.water[i];
    this.emit('tear', s, 0.58 + 0.32 * s.anchor, {
      ...bodyState(s, wet), site: s.id, ant: a.id, daughter: fruit
    });
    retire(s, this.time, fruit);
    this.onChange(fruit ? 'daughter' : 'lift', this, a, s, a.cargo);
    this.jaws(a);
  }

  // Lightweight audio snapshot for each 30 Hz frame (consumed by the DSP synth).
  audioSnapshot(notes) {
    const { water } = this.soil;
    const glowing = [];
    for (const s of this.sites) {
      const glow = (s.sympathyGlow ?? 0) + (s.seed ? s.tremor * 0.45 * s.seed.open : 0);
      if (glow > 0.045 && s.remains > 0.12) {
        const w = water[cell(s.x, s.y)];
        const b = bodyState(s, w);
        glowing.push({
          id: s.id, x: s.x, y: s.y, hz: b.hz, species: s.species,
          glow: clamp(glow, 0, 1.2), open: b.open, wet: w, empty: b.empty
        });
      }
    }
    return {
      tick: this.tick,
      time: this.time,
      notes,
      glowing,
      moistureFlux: this.moistureFlux,
      totalBloom: this.totalBloom,
      wetCentroidX: this.wetCentroidX
    };
  }
}

export { atTip };

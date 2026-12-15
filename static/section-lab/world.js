// RelationalSectionWorld — Evolved relational ecology for 박편 (Section Lab).
// Preserves 100% native compatibility with static/section/ visual assets
// (ground.js, root.js, flower.js, ant.js) while deepening 3 core relationships:
//   1. Ant <-> Ant   : antennal greetings, jaw-to-jaw seed handoffs (ripening +
//                      harmonic memory transfer), memory blend, and spacious
//                      tandem walking stereo hockets.
//   2. Ant <-> Flower: lingering/orbiting inside blooms (driving live `bow`
//                      excitation), crowd overheat -> burst, dry-season dormant
//                      ghosts -> wake, and sympathetic root-to-root relays that
//                      physically flex neighbor root arms on canvas.
//   3. Ant <-> Seed  : seeds carry fixed pitch/pigment/memory capsules; carrying
//                      shifts ant perception from bright bloom-explorer to quiet
//                      damp-clearing seeker.
//
// Macro time: ZERO continuous pitch-siren gliding. Tonal atmosphere shifts
// organically through 4 ecological seasons via biological turnover over shared
// pivot tones on a fixed 110 Hz natural-harmonic lattice.

import { WIDTH, HEIGHT, HZ, clamp, randomStream } from '../silk/world.js';
import { Soil, cell } from '../loam/soil.js';
import { settle, grow, retire, decay, touched, onRoot } from '../loam/root.js';

export { WIDTH, HEIGHT, HZ };
const TAU = Math.PI * 2;
const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const wall = d => clamp((78 - d) / 68) ** 2;

export const BASE_HZ = 110.0;
const LATTICE_RATIOS = [
  1,      // 0: A2
  9 / 8,  // 1: B2
  6 / 5,  // 2: C3
  5 / 4,  // 3: C#3
  4 / 3,  // 4: D3
  3 / 2,  // 5: E3
  8 / 5,  // 6: F3
  5 / 3,  // 7: F#3
  16 / 9, // 8: G3
  15 / 8, // 9: G#3
  2,      // 10: A3
  9 / 4,  // 11: B3
  5 / 2,  // 12: C#4
  8 / 3,  // 13: D4
  3,      // 14: E4
  10 / 3, // 15: F#4
];

export const SEASONS = [
  { name: 'Morning Dew',    ko: '이슬',      degrees: [0, 1, 3, 5, 10, 11, 14],    humidity: 0.62, rt60: 3.4 },
  { name: 'High Bloom',     ko: '만개',      degrees: [0, 1, 4, 5, 7, 10, 11, 15], humidity: 0.78, rt60: 4.5 },
  { name: 'Dry Paper Dusk', ko: '마른 박편', degrees: [0, 4, 5, 8, 10, 13, 14],    humidity: 0.24, rt60: 2.3 },
  { name: 'Late Rain',      ko: '늦비',      degrees: [0, 1, 2, 4, 5, 6, 10, 13],  humidity: 0.72, rt60: 4.8 },
];

export function latticeHz(degree, detuneCents = 0) {
  const len = LATTICE_RATIOS.length;
  const oct = Math.floor(degree / len);
  const idx = ((degree % len) + len) % len;
  return BASE_HZ * LATTICE_RATIOS[idx] * Math.pow(2, oct + detuneCents / 1200);
}

// Exact same pigment index formula used by static/section/flower.js
export function flowerPigment(p) {
  return Math.floor((0.5 + 0.49 * Math.sin(5.53 * p.id + p.phase)) * 4);
}

export class RelationalSectionWorld {
  constructor(seed = 2026, onEvent = () => {}) {
    this.seed = seed;
    this.soil = new Soil(seed);
    this.onEvent = onEvent;
    this.tick = 0;
    this.siteId = 0;
    this.seedId = 0;
    this.ants = [];
    this.sites = [];
    this.pulses = [];
    this.hits = [];
    this.prints = [];
    this.bonds = [];
    this.links = [];
    this.flashes = [];
    this.rand = randomStream(seed ^ 0x51a7c9);

    this.seasonIdx = 0;
    this.humidityTide = SEASONS[0].humidity;
    this.lastHocketAt = -10;
    this.lastMeetAt = -10;
    this.lastRootVoiceAt = -10;

    const rand = randomStream(seed ^ 57327);

    const initPos = [
      [255, 255, 0.58, 0.42, 0.25],
      [620, 445, 0.72, 0.76, 0.74],
      [970, 290, 0.50, 0.34, 0.18],
    ];
    for (let k = 0; k < initPos.length; k++) {
      const [bx, by, w, cr, op] = initPos[k];
      const p = this.seedling(null);
      p.x = bx + (rand() - 0.5) * 90;
      p.y = by + (rand() - 0.5) * 85;
      p.water = w;
      p.crown = cr;
      p.open = op;
      p.nectar = 0.55;
      p.coat = 0.45;
      const s = settle(p, ++this.siteId, 0, this.seed);
      s.born = 0;
      s.lastVisit = 0;
      s.overheat = 0;
      s.dwellers = 0;
      s.dormant = false;
      s.bow = op * 0.22;
      s.lastVoice = -5;
      s.lastRelay = -10;
      s.pigment = flowerPigment(p);
      // Naturally root the initial blooms so t=00:00 opens with real anchored poppies & dendritic roots
      const preSteps = k === 1 ? 36 : 20;
      for (let g = 0; g < preSteps; g++) grow(s, this.soil, 0.45);
      p.open = Math.max(p.open, op);
      p.crown = Math.max(p.crown, cr);
      this.sites.push(s);
    }

    for (let j = 0; j < 16; j++) {
      const side = j % 4;
      const u = 0.12 + rand() * 0.76;
      const edge = 30 + rand() * 62;
      const hasCargo = j < 6;
      const a = {
        id: j + 1,
        x: side === 0 ? edge : side === 2 ? WIDTH - edge : WIDTH * u,
        y: side === 1 ? edge : side === 3 ? HEIGHT - edge : HEIGHT * u,
        theta: side * TAU / 4 + (rand() - 0.5) * 1.4,
        turn: 0,
        drift: 0,
        rand: randomStream(seed ^ (7891 + 81173 * j)),
        size: 0.88 + 0.28 * rand(),
        stride: rand() * 5,
        speed: 44 + 22 * rand(),
        step: 0,
        distance: 0,
        crumbs: 0,
        load: 155 + 215 * rand(),
        last: null,
        since: 0,
        startle: 0,
        cargo: hasCargo ? this.seedling(null) : null,
        mode: hasCargo ? 'seeker' : 'explorer',
        dwellSite: null,
        dwellTimer: 0,
        greetPartner: null,
        greetTimer: 0,
        greetCooldown: 0,
        tandemPartner: null,
        tandemTimer: 0,
        hocketClock: 0.6 + rand() * 1.2,
        hocketStep: 0,
        memoryDegree: SEASONS[0].degrees[j % SEASONS[0].degrees.length],
      };
      if (a.cargo) this.jaws(a);
      this.ants.push(a);
    }
  }

  get time() { return this.tick / HZ; }
  get season() { return SEASONS[this.seasonIdx]; }

  pickSeasonDegree(rand, preferNear = null) {
    const degs = this.season.degrees;
    if (preferNear != null && rand() < 0.65) {
      const candidates = degs.filter(d => d !== preferNear && Math.abs(d - preferNear) <= 5);
      if (candidates.length) return candidates[Math.floor(rand() * candidates.length)];
    }
    return degs[Math.floor(rand() * degs.length)];
  }

  seedling(parent, carriedMemory = null) {
    const id = ++this.seedId;
    const rand = randomStream(this.seed ^ Math.imul(id, 680721));
    const deg = carriedMemory?.degree ?? this.pickSeasonDegree(rand, parent?.degree ?? null);
    const detune = (rand() - 0.5) * 9;
    const p = {
      id,
      parent: parent?.id ?? null,
      generation: parent ? parent.generation + 1 : 0,
      phase: rand() * TAU,
      size: 34 + 20 * rand(),
      petals: 6 + Math.floor(rand() * 5),
      water: 0.14 + 0.35 * (parent?.water ?? 0.3),
      crown: 0,
      open: 0,
      coat: 1,
      fruit: 0,
      nectar: 0,
      degree: deg,
      detune,
      hz: latticeHz(deg, detune),
      handoffs: carriedMemory?.handoffs ?? 0,
      ripeness: carriedMemory?.ripeness ?? 0,
      seasonBorn: this.seasonIdx,
    };
    p.pigment = flowerPigment(p);
    return p;
  }

  jaws(a) {
    if (!a.cargo) return;
    a.cargo.x = a.x + 12.7 * a.size * Math.cos(a.theta);
    a.cargo.y = a.y + 12.7 * a.size * Math.sin(a.theta);
  }

  emit(kind, x, y, amp, data = {}) {
    this.onEvent({ kind, x, y, at: this.time, amp: clamp(amp, 0, 1.4), ...data });
  }

  flash(kind, x, y, r = 34) {
    this.flashes.push({ kind, x, y, r, at: this.time });
    if (this.flashes.length > 24) this.flashes.shift();
  }

  stateFrame() {
    let openSum = 0, bowSum = 0, dwellingAnts = 0, seekerAnts = 0, tandemPairs = 0;
    const activeFlowers = [];
    for (const s of this.sites) {
      if (s.seed) {
        openSum += s.seed.open;
        bowSum += s.bow || 0;
        activeFlowers.push({
          id: s.id,
          x: s.x,
          y: s.y,
          open: s.seed.open,
          crown: s.seed.crown,
          water: s.seed.water,
          size: s.seed.size,
          degree: s.seed.degree,
          pigment: s.pigment ?? s.seed.pigment ?? 0,
          generation: s.seed.generation,
          handoffs: s.seed.handoffs,
          tremor: s.tremor,
          bow: s.bow || 0,
          overheat: s.overheat || 0,
          dwellers: s.dwellers || 0,
          dormant: !!s.dormant,
          hz: s.seed.hz * Math.pow(2, ((s.overheat || 0) * 6) / 1200),
        });
      }
    }
    for (const a of this.ants) {
      if (a.mode === 'dwelling') dwellingAnts++;
      if (a.cargo) seekerAnts++;
      if (a.tandemPartner && a.id < a.tandemPartner.id) tandemPairs++;
    }
    return {
      time: this.time,
      tick: this.tick,
      seasonIdx: this.seasonIdx,
      seasonName: this.season.name,
      seasonKo: this.season.ko,
      humidityTide: this.humidityTide,
      rt60Target: this.season.rt60,
      openSum,
      bowSum,
      dwellingAnts,
      seekerAnts,
      tandemPairs,
      activeFlowers,
      links: this.links.slice(),
    };
  }

  step() {
    this.tick++;
    const now = this.time;
    const dt = 1 / HZ;

    const seasonLen = 78;
    const sPos = (now / seasonLen) % SEASONS.length;
    this.seasonIdx = Math.floor(sPos);
    const nextIdx = (this.seasonIdx + 1) % SEASONS.length;
    const sf = sPos - this.seasonIdx;
    const blend = sf * sf * (3 - 2 * sf);
    const targetHum = SEASONS[this.seasonIdx].humidity * (1 - blend) + SEASONS[nextIdx].humidity * blend;
    this.humidityTide += (targetHum - this.humidityTide) * 0.03 * dt;

    if (this.tick % 12 === 0) {
      const sdt = 12 / HZ;
      this.prints = this.prints.filter(p => now - p.at < 24);
      this.flashes = this.flashes.filter(f => now - f.at < 2.6);

      const wArr = this.soil.water;
      const targetW = 0.16 + 0.64 * this.humidityTide;
      for (let i = 0; i < wArr.length; i += 3) {
        wArr[i] = clamp(wArr[i] + (targetW - wArr[i]) * 0.022 * sdt);
      }

      for (const s of this.sites) s.dwellers = 0;
      for (const a of this.ants) {
        if (a.mode === 'dwelling' && a.dwellSite) a.dwellSite.dwellers++;
      }

      for (const s of this.sites) {
        if (s.seed) {
          if (s.dwellers >= 2) {
            s.overheat = clamp((s.overheat || 0) + sdt * 0.16 * s.dwellers, 0, 1.2);
          } else {
            s.overheat = Math.max(0, (s.overheat || 0) - sdt * 0.065);
          }

          const idleSec = now - (s.lastVisit ?? s.born ?? 0);
          s.dormant = idleSec > 16 && s.seed.open > 0.28 && this.humidityTide < 0.44;

          const ambientFloor = s.dormant ? 0.0 : s.seed.open * (0.015 + 0.045 * this.humidityTide);
          const bowTarget = clamp(
            ambientFloor +
            (s.dwellers > 0 ? 0.56 + 0.22 * Math.min(2, s.dwellers) : 0) +
            s.tremor * 0.34 +
            (s.overheat || 0) * 0.36,
            0, 1.0
          );
          const rate = bowTarget > (s.bow || 0) ? 0.52 : 0.16;
          s.bow = (s.bow || 0) + (bowTarget - (s.bow || 0)) * clamp(rate * sdt, 0, 1);

          if (!s.dormant) {
            grow(s, this.soil, sdt * (1 + 0.42 * (s.seed.ripeness || 0)));
            if (s.dwellers === 1) {
              s.seed.open = clamp(s.seed.open + Math.sin(now * 1.2 + s.id) * 0.012, 0.18, 1);
            }
          }

          if (s.overheat >= 1.0 && s.seed.crown > 0.32) {
            s.overheat = 0.22;
            s.seed.fruit = Math.min(1, s.seed.fruit + 0.72);
            s.bow = 1.0;
            this.flash('burst', s.x, s.y, 48);
            this.emit('burst', s.x, s.y, 0.94, {
              site: s.id, hz: s.seed.hz, degree: s.seed.degree, pigment: s.pigment,
              handoffs: s.seed.handoffs, generation: s.seed.generation, open: s.seed.open,
              wet: this.soil.water[cell(s.x, s.y)]
            });
          }
        } else {
          s.bow = Math.max(0, (s.bow || 0) * 0.84);
          decay(s, this.soil, sdt, true);
        }
      }

      this.sites = this.sites.filter(s => s.remains > 0.025 || now - s.last < 2);
      this.soil.advance(now, sdt);

      this.links = [];
      for (let i = 0; i < this.sites.length; i++) {
        const a = this.sites[i];
        if (!a.seed) continue;
        for (let j = i + 1; j < this.sites.length; j++) {
          const b = this.sites[j];
          if (!b.seed) continue;
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < 295) {
            this.links.push({
              a: a.id, b: b.id, dist: d, strength: clamp(1 - d / 295),
              ax: a.x, ay: a.y, bx: b.x, by: b.y,
            });
          }
        }
      }
    }

    for (const s of this.sites) s.tremor *= 0.968;
    while (this.hits.length && now - this.hits[0].at > 1.7) this.hits.shift();

    this.pulses = this.pulses.filter(p => {
      if (now < p.end) return true;
      const site = p.site;
      const wet = this.soil.water[cell(site.x, site.y)];
      const hz = site.seed ? site.seed.hz : latticeHz(site.mark?.degree ?? 0);
      const amp = p.amp * (site.seed ? 1 : 0.72 * site.remains);
      site.tremor += amp * (1 - Math.min(site.tremor, 1));
      site.bow = clamp((site.bow || 0) + amp * 0.36, 0, 1);

      const wasDormant = !!site.dormant;
      if (wasDormant) {
        site.dormant = false;
        site.lastVisit = now;
        this.flash('wake', site.x, site.y, 44);
      }

      const canSpeak = wasDormant || (now - (site.lastVoice ?? -10) > 3.8 && (p.relayed || now - this.lastRootVoiceAt > 0.92));
      if (canSpeak) {
        site.lastVoice = now;
        if (!p.relayed) this.lastRootVoiceAt = now;
        this.emit(wasDormant ? 'wake' : 'root', site.x, site.y, amp, {
          hz, degree: site.seed?.degree ?? 0, pigment: site.pigment ?? 0,
          wet, open: site.seed?.open ?? 0, empty: !site.seed,
          site: site.id, generation: site.seed?.generation ?? 0,
          relayed: !!p.relayed, ant: p.ant
        });
      }

      if (!p.relayed && site.seed && amp > 0.36) {
        const link = this.links.find(l => l.a === site.id || l.b === site.id);
        if (link) {
          const otherId = link.a === site.id ? link.b : link.a;
          const other = this.sites.find(x => x.id === otherId);
          if (other && other.seed && other.arms.length && now - (other.lastRelay || -10) > 3.8) {
            other.lastRelay = now;
            const aim = Math.atan2(site.y - other.y, site.x - other.x);
            let bestArm = other.arms[0], bestDiff = Infinity;
            for (const arm of other.arms) {
              if (arm.length < 3) continue;
              const tip = onRoot(arm, Math.min(arm.length, 24));
              const aAng = Math.atan2(tip.y - other.y, tip.x - other.x);
              const diff = Math.abs(Math.atan2(Math.sin(aAng - aim), Math.cos(aAng - aim)));
              if (diff < bestDiff) { bestDiff = diff; bestArm = arm; }
            }
            if (bestArm && bestArm.length > 2) {
              this.pulses.push({
                arm: bestArm,
                site: other,
                s: Math.min(bestArm.length * 0.85, 42),
                at: now,
                end: now + 0.32 + link.dist / 320,
                amp: amp * 0.62 * link.strength,
                ant: p.ant,
                relayed: true
              });
            }
          }
        }
      }
      return false;
    });

    this.bonds = [];
    for (let i = 0; i < this.ants.length; i++) {
      const a = this.ants[i];
      a.greetCooldown = Math.max(0, a.greetCooldown - dt);
      if (a.tandemPartner && a.tandemTimer > 0) {
        a.tandemTimer -= dt;
        const b = a.tandemPartner;
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (a.tandemTimer <= 0 || d > 145 || a.mode === 'dwelling' || b.mode === 'dwelling') {
          a.tandemPartner = null;
          if (b.tandemPartner === a) b.tandemPartner = null;
        } else if (a.id < b.id) {
          this.bonds.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y, kind: 'tandem', dist: d, alpha: clamp(a.tandemTimer / 2, 0, 1) });
          a.hocketClock -= dt;
          if (a.hocketClock <= 0) {
            a.hocketClock = 1.15 + 0.95 * a.rand();
            if (now - this.lastHocketAt > 0.72) {
              this.lastHocketAt = now;
              const speaker = (a.hocketStep++ % 2 === 0) ? a : b;
              const deg = speaker.cargo
                ? speaker.cargo.degree
                : this.pickSeasonDegree(speaker.rand, speaker.memoryDegree);
              const role = speaker.cargo ? 'seeker' : 'explorer';
              this.emit('hocket', speaker.x, speaker.y, 0.56 + 0.24 * (speaker.cargo?.ripeness ?? 0.3), {
                ant: speaker.id,
                hz: latticeHz(deg, speaker.cargo?.detune ?? 0),
                degree: deg,
                role,
                handoffs: speaker.cargo?.handoffs ?? 0,
                wet: this.soil.water[cell(speaker.x, speaker.y)]
              });
            }
          }
        }
      }

      if (a.greetTimer > 0 || a.greetCooldown > 0 || a.mode === 'dwelling') continue;
      for (let j = i + 1; j < this.ants.length; j++) {
        const b = this.ants[j];
        if (b.greetTimer > 0 || b.greetCooldown > 0 || b.mode === 'dwelling') continue;
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < 22) {
          this.meetAnts(a, b);
          break;
        }
      }
    }

    for (const a of this.ants) this.walk(a, dt);
  }

  meetAnts(a, b) {
    const now = this.time;
    a.greetTimer = b.greetTimer = 0.62 + 0.35 * a.rand();
    a.greetCooldown = b.greetCooldown = 6.2;
    a.greetPartner = b;
    b.greetPartner = a;
    a.mode = b.mode = 'greeting';
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    a.theta = ang;
    b.theta = ang + Math.PI;

    const mx = 0.5 * (a.x + b.x), my = 0.5 * (a.y + b.y);
    let action = 'touch';
    let degA = a.cargo ? a.cargo.degree : a.memoryDegree;
    let degB = b.cargo ? b.cargo.degree : b.memoryDegree;

    if (a.cargo && !b.cargo && a.rand() < 0.64) {
      b.cargo = a.cargo;
      a.cargo = null;
      b.cargo.handoffs++;
      b.cargo.ripeness = clamp(b.cargo.ripeness + 0.32, 0, 1);
      b.cargo.degree = this.pickSeasonDegree(b.rand, b.cargo.degree);
      b.cargo.hz = latticeHz(b.cargo.degree, b.cargo.detune);
      b.distance = 0;
      this.jaws(b);
      action = 'handoff';
      degA = b.cargo.degree;
      this.flash('handoff', mx, my, 26);
    } else if (b.cargo && !a.cargo && b.rand() < 0.64) {
      a.cargo = b.cargo;
      b.cargo = null;
      a.cargo.handoffs++;
      a.cargo.ripeness = clamp(a.cargo.ripeness + 0.32, 0, 1);
      a.cargo.degree = this.pickSeasonDegree(a.rand, a.cargo.degree);
      a.cargo.hz = latticeHz(a.cargo.degree, a.cargo.detune);
      a.distance = 0;
      this.jaws(a);
      action = 'handoff';
      degA = a.cargo.degree;
      this.flash('handoff', mx, my, 26);
    } else if (a.cargo && b.cargo) {
      a.cargo.ripeness = clamp(a.cargo.ripeness + 0.25, 0, 1);
      b.cargo.ripeness = clamp(b.cargo.ripeness + 0.25, 0, 1);
      action = 'blend';
      this.flash('handoff', mx, my, 24);
    }

    if (!a.tandemPartner && !b.tandemPartner && a.rand() < 0.45) {
      a.tandemPartner = b;
      b.tandemPartner = a;
      a.tandemTimer = b.tandemTimer = 7.0 + 5.5 * a.rand();
      a.hocketClock = 0.75;
      a.hocketStep = 0;
    }

    if (now - this.lastMeetAt > 1.25 || action !== 'touch') {
      this.lastMeetAt = now;
      this.emit('meet', mx, my, action === 'handoff' ? 0.90 : action === 'blend' ? 0.80 : 0.44, {
        action,
        hzA: latticeHz(degA),
        hzB: latticeHz(degB),
        degA, degB,
        handoffs: (a.cargo?.handoffs || b.cargo?.handoffs || 0),
        wet: this.soil.water[cell(mx, my)]
      });
    }
  }

  walk(a, dt) {
    if (a.cargo) a.cargo.ripeness = clamp(a.cargo.ripeness + 0.008 * dt, 0, 1);

    if (a.greetTimer > 0) {
      a.greetTimer = Math.max(0, a.greetTimer - dt);
      if (a.greetTimer === 0) {
        a.greetPartner = null;
        a.mode = a.cargo ? 'seeker' : 'explorer';
        a.theta += (a.rand() > 0.5 ? 1 : -1) * (0.55 + 0.5 * a.rand());
      }
      if (a.cargo) this.jaws(a);
      return;
    }

    if (a.mode === 'dwelling') {
      a.dwellTimer -= dt;
      const s = a.dwellSite;
      if (!s || !s.seed || a.dwellTimer <= 0) {
        a.mode = a.cargo ? 'seeker' : 'explorer';
        a.dwellSite = null;
        a.since = 0;
        return;
      }
      const orbitAng = Math.atan2(a.y - s.y, a.x - s.x) + dt * 0.78;
      const r = 4.5 + 5 * s.seed.open;
      a.x = s.x + Math.cos(orbitAng) * r;
      a.y = s.y + Math.sin(orbitAng) * r;
      a.theta = orbitAng + Math.PI * 0.5;
      a.stride += 11 * dt;
      s.tremor = clamp(s.tremor + 0.011, 0, 0.85);
      return;
    }

    const { water, pores } = this.soil;
    const x = Math.cos(a.theta), y = Math.sin(a.theta);
    const antenna = side => {
      const i = cell(a.x + x * 21 - y * side, a.y + y * 21 + x * side);
      return 0.55 * pores[i] - 1.6 * (water[i] - 0.48) ** 2;
    };
    let fx = 2.7 * (wall(a.x) - wall(WIDTH - a.x));
    let fy = 2.7 * (wall(a.y) - wall(HEIGHT - a.y));
    let crowded = 0;

    for (const s of this.sites) {
      const d2 = dist2(a, s);
      if (d2 > 240 ** 2 || !d2) continue;
      const p = s.seed, u = s.x - a.x, v = s.y - a.y, d = Math.sqrt(d2);
      const front = clamp((u * x + v * y) / d + 0.72);
      const near = clamp(1 - d / 118);
      if (p) crowded += near;
      let force = 0;
      if (a.cargo) {
        force = p ? -1.18 * near : 0.34 * near * s.remains;
      } else {
        force = s.tremor * 0.85 * clamp(1 - d / 240);
        if (s === a.last && a.since < 7.5) force -= 1.85 * near;
        else if (p) force += (0.34 + p.coat * 1.1 + p.nectar * 1.65 + p.fruit * 0.8) * front * clamp(1 - d / 195) ** 1.3;
      }
      fx += force * u / d;
      fy += force * v / d;
    }

    if (a.tandemPartner) {
      const b = a.tandemPartner;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
      if (d > 28 && d < 135) {
        fx += (dx / d) * 0.82;
        fy += (dy / d) * 0.82;
      }
    }

    for (const other of this.ants) {
      if (a === other) continue;
      const d2 = dist2(a, other);
      if (d2 < 24 ** 2 && d2 > 0.5) {
        const push = (1 - d2 / 576) * 10 / (d2 + 6);
        fx += (a.x - other.x) * push;
        fy += (a.y - other.y) * push;
      }
    }

    a.drift = a.drift * 0.945 + 0.72 * (a.rand() - 0.5);
    const steer = 4.2 * (x * fy - y * fx + antenna(10) - antenna(-10)) + a.drift;
    a.turn += 0.12 * (clamp(steer, -4, 4) - a.turn);
    a.theta += a.turn * dt;
    a.startle *= 0.93;

    const i = cell(a.x, a.y);
    const speed = a.speed * (1 + 0.12 * pores[i] - 0.24 * water[i] + a.startle)
      * (a.cargo ? 0.76 : 1.04) * (1 - 0.1 * Math.abs(a.turn));
    a.x = clamp(a.x + speed * dt * Math.cos(a.theta), 18, WIDTH - 18);
    a.y = clamp(a.y + speed * dt * Math.sin(a.theta), 18, HEIGHT - 18);
    if (a.x <= 19 || a.x >= WIDTH - 19) a.theta = Math.PI - a.theta;
    if (a.y <= 19 || a.y >= HEIGHT - 19) a.theta = -a.theta;

    a.stride += speed * dt;
    a.distance += speed * dt;
    a.since += dt;
    if (a.stride >= (a.step + 1) * 5.2) this.foot(a, ++a.step, speed);

    if (a.cargo) {
      this.jaws(a);
      a.cargo.water *= 0.9994;
      const shelter = clamp(Math.min(a.x, WIDTH - a.x, a.y, HEIGHT - a.y) / 95);
      const release = (a.distance / a.load) ** 2.6 * (0.28 + water[i] + pores[i]) * shelter / (1 + 7 * crowded);
      if (a.rand() < release * dt) this.drop(a);
    } else {
      for (const s of this.sites) {
        if (!s.seed || (s === a.last && a.since < 6.5) || dist2(a, s) > (17 + 8 * s.seed.open) ** 2) continue;
        this.visit(a, s);
        break;
      }
    }
  }

  foot(a, j, speed) {
    const side = j % 2 ? 4 : -4;
    const x = a.x - Math.sin(a.theta) * side;
    const y = a.y + Math.cos(a.theta) * side;
    const soil = this.soil;
    const i = cell(x, y);
    soil.stepOn(i, a.cargo ? 0.1 : 0.065);
    this.prints.push({ at: this.time, ant: a.id, x, y, side, theta: a.theta, i });

    const hard = soil.grain[i] * (1 - soil.water[i]) * (1 - soil.pores[i]);
    if (hard > 0.30 && a.rand() < 0.42) {
      this.emit('step', x, y, clamp((hard - 0.30) * speed / 50, 0.06, 0.85), {
        hz: 700 + hard * 1200, wet: soil.water[i], ant: a.id, carrying: !!a.cargo
      });
    }

    for (const site of this.sites) {
      if (this.time - site.last < 1.25 || site.remains < 0.055) continue;
      const hit = touched(site, x, y);
      if (!hit || hit.arm.length < 0.001) continue;
      site.last = this.time;
      const amp = (0.28 + 0.48 * hit.contact) * hit.arm.length / (hit.arm.length + 4) * clamp(speed / 50, 0.45, 1.2);
      const wet = soil.water[i];
      const end = this.time + hit.s / (140 + 90 * wet + 50 * site.anchor);
      this.pulses.push({ ...hit, site, at: this.time, amp, end, ant: a.id, relayed: false });
      const pt = onRoot(hit.arm, hit.s);
      this.emit('fibre', pt.x, pt.y, amp * site.remains, {
        hz: 1100 + 1300 * (1 - clamp(hit.arm.length / 170)),
        wet, s: hit.s, ant: a.id, site: site.id
      });
    }
  }

  drop(a) {
    const p = a.cargo;
    const s = settle(p, ++this.siteId, this.time, this.seed);
    s.born = this.time;
    s.lastVisit = this.time;
    s.overheat = 0;
    s.dwellers = 0;
    s.dormant = false;
    s.bow = 0.25;
    s.lastVoice = this.time;
    s.lastRelay = -10;
    s.pigment = p.pigment ?? flowerPigment(p);
    this.sites.push(s);

    const i = cell(s.x, s.y);
    this.soil.food[i] = clamp(this.soil.food[i] + a.crumbs);
    a.crumbs = 0;
    a.cargo = null;
    a.mode = 'explorer';
    a.since = 0;
    a.last = s;
    a.memoryDegree = p.degree;

    this.flash('land', s.x, s.y, 32);
    this.emit('land', s.x, s.y, 0.72 + 0.28 * p.ripeness, {
      site: s.id, hz: p.hz, degree: p.degree, pigment: s.pigment,
      handoffs: p.handoffs, ripeness: p.ripeness, generation: p.generation,
      wet: this.soil.water[i], ant: a.id
    });
  }

  visit(a, s) {
    const p = s.seed;
    const wasDormant = !!s.dormant;
    s.lastVisit = this.time;
    s.dormant = false;
    a.last = s;
    a.since = 0;
    a.memoryDegree = p.degree;

    if (wasDormant) {
      s.bow = 0.75;
      this.flash('wake', s.x, s.y, 44);
      this.emit('wake', s.x, s.y, 0.85, {
        site: s.id, hz: p.hz, degree: p.degree, pigment: s.pigment,
        open: p.open, wet: this.soil.water[cell(s.x, s.y)], ant: a.id
      });
    }

    const dwellChance = this.humidityTide < 0.44 ? 0.22 : 0.46;
    if (p.open > 0.34 && a.rand() < dwellChance) {
      a.mode = 'dwelling';
      a.dwellSite = s;
      a.dwellTimer = 3.8 + 4.4 * a.rand();
      this.emit('dwell', s.x, s.y, 0.62, {
        site: s.id, hz: p.hz, degree: p.degree, pigment: s.pigment,
        open: p.open, wet: this.soil.water[cell(s.x, s.y)], ant: a.id
      });
      return;
    }

    const fruit = a.rand() < (0.18 + p.fruit ** 2.2);
    const lift = a.rand() < (0.24 + 0.72 * p.coat) * (1 - s.anchor) ** 4;
    p.nectar *= 0.25;
    p.coat *= 0.82;
    if (!fruit && !lift) return;

    a.cargo = fruit ? this.seedling(p, { degree: this.pickSeasonDegree(a.rand, p.degree), handoffs: 0, ripeness: 0.15 }) : p;
    a.mode = 'seeker';
    a.distance = 0;
    a.load = 148 + 195 * a.rand();
    this.emit('tear', s.x, s.y, 0.62 + 0.28 * s.anchor, {
      site: s.id, hz: p.hz, degree: p.degree, pigment: s.pigment,
      anchor: s.anchor, wet: this.soil.water[cell(s.x, s.y)], ant: a.id
    });
    retire(s, this.time, fruit);
    this.jaws(a);
  }
}

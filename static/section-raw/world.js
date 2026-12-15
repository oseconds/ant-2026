// RawOrganismWorld — Unscripted, non-musical, physically coupled hanji-slide world.
// NO scripted seasons, NO chord tables, NO global timers.
// Reuses static/loam/{soil,root}.js and stays 100% compatible with
// static/section/{ground,root,flower,ant}.js visual assets.
//
// Core coupled loops:
//   1. Endogenous soil water & dryness: Soil rain/evap + flower drinking + ant footprints
//      shift local wet/dry stiffness organically across the sheet.
//   2. True 2D substrate vibration field (`this.vib`): Root plucks/drags, stick-slip
//      flower resonance, inter-flower feedback surges, stridulation & tears stamp energy
//      into the paper. Ants physically feel `vib` -> curiosity, stridulation contagion,
//      agitation, startled scattering, or dropping seeds along vibration rims.
//   3. Raw physical encounters: mandible seed tug-of-war (`tug`), chitin stridulation
//      bursts (`strid`), root-length microtonal plucks & parallel root-drags, irregular
//      crawling inside blooms driving real stick-slip friction, and inter-flower spatial
//      bridges that feed real audio between neighboring flowers.

import { WIDTH, HEIGHT, HZ, clamp, randomStream } from '../silk/world.js';
import { Soil, NX, NY, cell } from '../loam/soil.js';
import { settle, grow, retire, decay, touched, onRoot } from '../loam/root.js';

export { WIDTH, HEIGHT, HZ, NX, NY };
const TAU = Math.PI * 2;
const N = NX * NY;
const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const wall = d => clamp((72 - d) / 64) ** 2;

export class RawOrganismWorld {
  constructor(seed = 104729, onEvent = () => {}) {
    this.seed = seed >>> 0;
    this.soil = new Soil(this.seed);
    this.onEvent = onEvent;
    this.tick = 0;
    this.siteId = 0;
    this.seedId = 0;
    this.ants = [];
    this.sites = [];
    this.pulses = [];
    this.hits = [];
    this.prints = [];
    this.couplings = []; // active acoustic bridges between close flowers
    this.ripples = [];   // transient physical paper shock / feedback ripples
    this.vib = new Float32Array(N);
    this.vibNext = new Float32Array(N);
    this.totalVib = 0;
    this.shock = 0; // instantaneous slide bump/thump (perturbs contact-surface speed!)

    const rand = randomStream(this.seed ^ 0x6a09e667);

    // Unscripted starting layout: 2 to 5 blooms in arbitrary seed-driven positions & maturities
    const initCount = 2 + Math.floor(rand() * 4);
    for (let k = 0; k < initCount; k++) {
      const p = this.seedling(null);
      p.x = 140 + rand() * (WIDTH - 280);
      p.y = 115 + rand() * (HEIGHT - 230);
      p.water = 0.25 + 0.55 * rand();
      const s = settle(p, ++this.siteId, 0, this.seed);
      s.born = 0;
      s.scrapeSpeed = 0;
      s.scrapeLoad = 0;
      s.feedback = 0;
      s.brittle = 0;
      const preGrow = Math.floor(6 + rand() * 34);
      for (let g = 0; g < preGrow; g++) grow(s, this.soil, 0.45);
      this.sites.push(s);
    }

    // 14 to 19 individual ants with distinct size, gait speed & irritability
    const antCount = 14 + Math.floor(rand() * 6);
    for (let j = 0; j < antCount; j++) {
      const side = Math.floor(rand() * 4);
      const u = 0.08 + rand() * 0.84;
      const edge = 24 + rand() * 72;
      const hasCargo = rand() < 0.36;
      const a = {
        id: j + 1,
        x: side === 0 ? edge : side === 2 ? WIDTH - edge : WIDTH * u,
        y: side === 1 ? edge : side === 3 ? HEIGHT - edge : HEIGHT * u,
        theta: rand() * TAU,
        turn: 0,
        drift: 0,
        rand: randomStream(this.seed ^ (13397 + 91813 * j)),
        size: 0.78 + 0.50 * rand(), // directly shifts chitin stridulation pitch!
        stride: rand() * 6,
        speed: 38 + 30 * rand(),
        step: 0,
        distance: 0,
        crumbs: 0,
        load: 120 + 240 * rand(),
        last: null,
        since: 0,
        startle: 0,
        agitation: 0,
        nerve: 0.55 + 0.9 * rand(), // individual sensitivity to substrate vibration
        cargo: hasCargo ? this.seedling(null) : null,
        // Raw physical states:
        state: 'roam', // roam | scrape | tug
        scrapeSite: null,
        scrapeTimer: 0,
        scrapeDir: rand() < 0.5 ? 1 : -1,
        tugPartner: null,
        tugTimer: 0,
        tugCooldown: 0,
        stridTimer: 0,
        stridCooldown: 0.4 + rand() * 2.0,
        onArmSiteId: 0,
        onArmIdx: -1,
        dragTicks: 0,
      };
      if (a.cargo) this.jaws(a);
      this.ants.push(a);
    }
  }

  get time() { return this.tick / HZ; }

  seedling(parent) {
    const id = ++this.seedId;
    const rand = randomStream(this.seed ^ Math.imul(id, 719393));
    return {
      id,
      parent: parent?.id ?? null,
      generation: parent ? parent.generation + 1 : 0,
      phase: rand() * TAU,
      size: 28 + 26 * rand(),
      petals: 5 + Math.floor(rand() * 7), // 5..11 petals -> shifts raw inharmonic mode ratio!
      water: 0.12 + 0.38 * (parent?.water ?? rand() * 0.5),
      crown: 0,
      open: 0,
      coat: 1,
      fruit: 0,
      nectar: 0,
      stiffness: 0.7 + 0.65 * rand(), // unique physical shell/petal stiffness
    };
  }

  jaws(a) {
    if (!a.cargo) return;
    a.cargo.x = a.x + 12.7 * a.size * Math.cos(a.theta);
    a.cargo.y = a.y + 12.7 * a.size * Math.sin(a.theta);
  }

  injectVib(x, y, amount, radius = 1) {
    const cx = clamp(Math.floor(x / 12), 0, NX - 1);
    const cy = clamp(Math.floor(y / 12), 0, NY - 1);
    for (let dy = -radius; dy <= radius; dy++) {
      const yy = cy + dy;
      if (yy < 0 || yy >= NY) continue;
      for (let dx = -radius; dx <= radius; dx++) {
        const xx = cx + dx;
        if (xx < 0 || xx >= NX) continue;
        const fall = 1 / (1 + dx * dx + dy * dy);
        const idx = yy * NX + xx;
        this.vib[idx] = clamp(this.vib[idx] + amount * fall, 0, 2.5);
      }
    }
  }

  emit(kind, x, y, amp, data = {}) {
    this.onEvent({ kind, x, y, at: this.time, amp: clamp(amp, 0, 1.8), ...data });
  }

  ripple(x, y, amp, kind = 'shock') {
    this.ripples.push({ x, y, amp, kind, at: this.time });
    if (this.ripples.length > 28) this.ripples.shift();
  }

  stateFrame() {
    const flowers = [];
    for (const s of this.sites) {
      if (!s.seed) continue;
      const i = cell(s.x, s.y);
      const wet = this.soil.water[i];
      flowers.push({
        id: s.id,
        x: s.x,
        y: s.y,
        size: s.seed.size,
        petals: s.seed.petals,
        stiffness: s.seed.stiffness ?? 1,
        open: s.seed.open,
        crown: s.seed.crown,
        wet,
        tremor: s.tremor,
        scrapeSpeed: s.scrapeSpeed || 0,
        scrapeLoad: s.scrapeLoad || 0,
        feedback: s.feedback || 0,
      });
    }
    return {
      time: this.time,
      tick: this.tick,
      totalVib: this.totalVib,
      shock: this.shock,
      flowers,
      couplings: this.couplings.slice(),
    };
  }

  step() {
    this.tick++;
    const now = this.time;
    const dt = 1 / HZ;

    this.shock *= 0.88;

    // 1. Propagate & damp real 2D substrate vibration across the hanji sheet (every 2 ticks = 30 Hz)
    if (this.tick % 2 === 0) {
      const { vib, vibNext, soil } = this;
      const wArr = soil.water;
      let sum = 0;
      for (let i = 0; i < N; i++) {
        const x = i % NX;
        const nb = (x > 0 ? vib[i - 1] : vib[i]) + (x < NX - 1 ? vib[i + 1] : vib[i])
          + (i >= NX ? vib[i - NX] : vib[i]) + (i < N - NX ? vib[i + NX] : vib[i]);
        const wet = wArr[i];
        // Dry taut paper rings longer & conducts wider; wet soggy paper damps fast!
        const diff = 0.14 + 0.08 * (1 - wet);
        const damp = 0.86 + 0.085 * (1 - wet);
        const v = (vib[i] + diff * (nb - 4 * vib[i])) * damp;
        vibNext[i] = v > 0.001 ? v : 0;
        sum += vibNext[i];
      }
      this.vib = vibNext;
      this.vibNext = vib;
      this.totalVib = clamp(sum / 35, 0, 2.5);
    }

    // 2. Slow botanical & endogenous soil update (5 Hz) — ZERO scripted seasons!
    if (this.tick % 12 === 0) {
      const sdt = 12 / HZ;
      this.prints = this.prints.filter(p => now - p.at < 24);
      this.ripples = this.ripples.filter(r => now - r.at < 1.8);

      for (const s of this.sites) {
        s.scrapeSpeed = 0;
        s.scrapeLoad = 0;
      }

      // Accumulate real irregular leg-slip scraping from ants inside flowers!
      for (const a of this.ants) {
        if (a.state === 'scrape' && a.scrapeSite) {
          const s = a.scrapeSite;
          s.scrapeLoad += a.size;
          // Pulsing leg-step traction so stick-slip catches, squeaks, and slips erratically!
          const stepPulse = 0.5 + 0.5 * Math.sin(a.stride * 1.45);
          s.scrapeSpeed += (Math.abs(a.speed * (0.35 + 0.85 * a.agitation)) / 62) * (0.28 + 1.15 * stepPulse);
        }
      }

      for (const s of this.sites) {
        if (s.seed) {
          grow(s, this.soil, sdt);
          const wet = this.soil.water[cell(s.x, s.y)];
          // Dry hanji patch dries petals brittle -> spontaneous crisp dry-paper snaps!
          s.brittle = clamp((0.46 - wet) * 3.4, 0, 1);
          if (s.brittle > 0.25 && s.seed.open > 0.26 && s.rand() < 0.048 * s.brittle) {
            s.tremor = clamp(s.tremor + 0.52, 0, 1.5);
            this.injectVib(s.x, s.y, 0.44, 2);
            this.emit('snap', s.x, s.y, 0.58 + 0.48 * s.brittle, {
              site: s.id, wet, size: s.seed.size, petals: s.seed.petals,
            });
          }
        } else {
          decay(s, this.soil, sdt, true);
        }
      }

      this.sites = this.sites.filter(s => s.remains > 0.025 || now - s.last < 2);
      this.soil.advance(now, sdt);

      // Real acoustic coupling bridges between nearby living flowers!
      this.couplings = [];
      for (const s of this.sites) s.feedback = (s.feedback || 0) * 0.78;

      for (let i = 0; i < this.sites.length; i++) {
        const a = this.sites[i];
        if (!a.seed || a.seed.crown < 0.12) continue;
        for (let j = i + 1; j < this.sites.length; j++) {
          const b = this.sites[j];
          if (!b.seed || b.seed.crown < 0.12) continue;
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < 310) {
            const mx = 0.5 * (a.x + b.x), my = 0.5 * (a.y + b.y);
            const midWet = this.soil.water[cell(mx, my)];
            const dryBridge = clamp(1.28 - midWet * 1.05, 0.22, 1.25);
            const prox = clamp(1 - d / 310);
            const openCouple = (0.34 + 0.66 * a.seed.open) * (0.34 + 0.66 * b.seed.open);
            const gain = clamp(Math.pow(prox, 1.45) * dryBridge * openCouple * 1.85, 0, 1.35);
            if (gain > 0.07) {
              this.couplings.push({
                a: a.id, b: b.id, dist: d, gain, dryBridge,
                ax: a.x, ay: a.y, bx: b.x, by: b.y,
              });
              const energy = (a.tremor + b.tremor + a.scrapeLoad * 0.42 + b.scrapeLoad * 0.42 + 0.08 * gain) * gain;
              if (energy > 0.12) {
                a.feedback = clamp((a.feedback || 0) + energy * 0.52, 0, 1.5);
                b.feedback = clamp((b.feedback || 0) + energy * 0.52, 0, 1.5);
                a.tremor = clamp(a.tremor + energy * 0.22, 0, 1.5);
                b.tremor = clamp(b.tremor + energy * 0.22, 0, 1.5);
                this.injectVib(mx, my, energy * 0.36, 2);
                if (energy > 0.42) {
                  this.shock = Math.max(this.shock, clamp(energy * 0.52, 0, 1));
                  this.ripple(mx, my, clamp(energy, 0.3, 1.3), 'feedback');
                }
              }
            }
          }
        }
      }
    }

    for (const s of this.sites) s.tremor *= 0.962;
    while (this.hits.length && now - this.hits[0].at > 1.7) this.hits.shift();

    // 3. Traveling root waves -> arrive at flower & whack its physical membrane!
    this.pulses = this.pulses.filter(p => {
      if (now < p.end) return true;
      const site = p.site;
      const wet = this.soil.water[cell(site.x, site.y)];
      const amp = p.amp * (site.seed ? 1 : 0.7 * site.remains);
      site.tremor = clamp(site.tremor + amp * 0.75, 0, 1.5);
      this.injectVib(site.x, site.y, amp * 0.45, 2);
      this.emit('whack', site.x, site.y, amp, {
        site: site.id,
        wet,
        empty: !site.seed,
        size: site.seed?.size ?? site.mark?.size ?? 38,
        petals: site.seed?.petals ?? 7,
        open: site.seed?.open ?? 0,
        armLen: p.arm?.length ?? 40,
      });
      return false;
    });

    // 4. Raw Ant <-> Ant physical collisions: stridulation or jaw-locked seed tug-of-war!
    for (let i = 0; i < this.ants.length; i++) {
      const a = this.ants[i];
      a.tugCooldown = Math.max(0, a.tugCooldown - dt);
      a.stridCooldown = Math.max(0, a.stridCooldown - dt);
      a.stridTimer = Math.max(0, a.stridTimer - dt);

      if (a.state !== 'roam' || a.tugCooldown > 0) continue;
      for (let j = i + 1; j < this.ants.length; j++) {
        const b = this.ants[j];
        if (b.state !== 'roam' || b.tugCooldown > 0) continue;
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < 19) {
          this.collideAnts(a, b);
          break;
        }
      }
    }

    // 5. Walk / scrape / tug every ant
    for (const a of this.ants) this.stepAnt(a, dt);
  }

  stridulate(a, intensity = 0.6, reason = 'contact') {
    if (a.stridCooldown > 0) return;
    a.stridCooldown = 0.28 + 0.55 * a.rand();
    a.stridTimer = 0.22;
    const i = cell(a.x, a.y);
    const wet = this.soil.water[i];
    this.injectVib(a.x, a.y, 0.26 * intensity, 2);
    this.emit('strid', a.x, a.y, intensity, {
      ant: a.id,
      size: a.size,
      agitation: a.agitation,
      wet,
      reason,
      pulses: Math.floor(4 + intensity * 8 + a.agitation * 5),
    });
  }

  collideAnts(a, b) {
    a.tugCooldown = b.tugCooldown = 2.8 + 2.5 * a.rand();
    const hasOneSeed = Boolean(a.cargo) !== Boolean(b.cargo);
    const agitated = a.agitation > 0.35 || b.agitation > 0.35;

    // Seed tug-of-war when one carries a seed or both are agitated!
    if ((hasOneSeed && a.rand() < 0.58) || (agitated && a.rand() < 0.42)) {
      a.state = b.state = 'tug';
      a.tugPartner = b;
      b.tugPartner = a;
      const dur = 0.75 + 1.85 * a.rand();
      a.tugTimer = b.tugTimer = dur;
      a.agitation = clamp(a.agitation + 0.45, 0, 1.2);
      b.agitation = clamp(b.agitation + 0.45, 0, 1.2);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      a.theta = ang;
      b.theta = ang + Math.PI;
      this.stridulate(a, 0.85, 'tug');
      return;
    }

    // Brief sharp antennal rasp / startle brush
    this.stridulate(a, 0.42 + 0.35 * a.agitation, 'brush');
    if (b.rand() < 0.55) this.stridulate(b, 0.38 + 0.35 * b.agitation, 'reply');
    a.theta += (a.rand() > 0.5 ? 1 : -1) * (0.65 + 0.8 * a.rand());
    b.theta += (b.rand() > 0.5 ? 1 : -1) * (0.65 + 0.8 * b.rand());
  }

  stepAnt(a, dt) {
    const i = cell(a.x, a.y);
    const localVib = this.vib[i];
    const wet = this.soil.water[i];

    // Ants physically react to substrate vibration!
    if (localVib > 0.14) {
      a.agitation = clamp(a.agitation + localVib * 0.48 * a.nerve * dt, 0, 1.3);
      // Stridulation contagion: moderate vibration makes an ant rasp back!
      if (localVib > 0.22 && a.stridCooldown <= 0 && a.rand() < localVib * 0.12 * a.nerve) {
        this.stridulate(a, clamp(0.45 + localVib * 0.65, 0.3, 1.2), 'contagion');
      }
      // Hollow carried seed rattles like a tiny gourd when jolted by substrate vibration or slide shock!
      if (a.cargo && (localVib + this.shock * 0.85) > 0.28 && a.rand() < 0.08) {
        this.emit('rattle', a.cargo.x, a.cargo.y, clamp(localVib * 0.8 + this.shock * 0.65, 0.2, 1.2), {
          wet, size: a.cargo.size, stiffness: a.cargo.stiffness ?? 1,
        });
      }
      // Strong vibration startles the ant!
      if (localVib > 0.58 && a.startle < 0.35) {
        a.startle = clamp(0.65 + localVib * 0.5, 0, 1.3);
        a.theta += (a.rand() - 0.5) * 2.2;
        if (a.cargo && a.distance > 45 && a.rand() < 0.16) {
          this.drop(a);
        }
      }
    } else {
      a.agitation = Math.max(0, a.agitation - 0.22 * dt);
    }

    // STATE 1: Jaw-locked seed tug-of-war!
    if (a.state === 'tug') {
      a.tugTimer -= dt;
      const b = a.tugPartner;
      if (!b || b.state !== 'tug' || a.tugTimer <= 0) {
        // Resolve tug: stronger/heavier ant (with randomness) wins the seed!
        if (b && a.id < b.id) {
          const holder = a.cargo ? a : b.cargo ? b : null;
          const other = holder === a ? b : a;
          if (holder && other && !other.cargo && a.rand() < 0.55) {
            other.cargo = holder.cargo;
            holder.cargo = null;
            other.distance = 0;
            this.jaws(other);
          }
          const mx = 0.5 * (a.x + b.x), my = 0.5 * (a.y + b.y);
          this.injectVib(mx, my, 0.42, 2);
          this.emit('tug_snap', mx, my, 0.78, { wet, size: a.size });
          a.startle = b.startle = 0.55;
        }
        a.state = 'roam';
        a.tugPartner = null;
        a.theta += Math.PI + (a.rand() - 0.5) * 1.1;
        return;
      }
      // Physically yank back and forth!
      if (a.id < b.id) {
        const pull = Math.sin(this.time * 26 + a.id) * 1.65;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
        const ux = dx / d, uy = dy / d;
        const targetD = 16 + pull;
        const err = (d - targetD) * 0.25;
        a.x = clamp(a.x + ux * err + (a.rand() - 0.5) * 0.9, 18, WIDTH - 18);
        a.y = clamp(a.y + uy * err + (a.rand() - 0.5) * 0.9, 18, HEIGHT - 18);
        b.x = clamp(b.x - ux * err + (b.rand() - 0.5) * 0.9, 18, WIDTH - 18);
        b.y = clamp(b.y - uy * err + (b.rand() - 0.5) * 0.9, 18, HEIGHT - 18);
        a.theta = Math.atan2(dy, dx);
        b.theta = a.theta + Math.PI;
        a.stride += 28 * dt;
        b.stride += 28 * dt;
        // Frantic wrestling legs ACTUALLY pluck any roots lying beneath the tug-of-war!
        if (a.stride >= (a.step + 1) * 5.1) this.foot(a, ++a.step, 74);
        if (b.stride >= (b.step + 1) * 5.1) this.foot(b, ++b.step, 74);
        if (a.cargo) this.jaws(a);
        if (b.cargo) this.jaws(b);
        if (a.rand() < 0.14) {
          this.emit('husk', 0.5 * (a.x + b.x), 0.5 * (a.y + b.y), 0.65, {
            wet, grain: this.soil.grain[i], size: a.size, tug: true,
          });
        }
        if (a.rand() < 0.06) this.stridulate(a, 0.72, 'tug');
      }
      return;
    }

    // STATE 2: Crawling & scraping inside a bloom -> real stick-slip friction!
    if (a.state === 'scrape') {
      a.scrapeTimer -= dt;
      const s = a.scrapeSite;
      if (!s || !s.seed || a.scrapeTimer <= 0 || a.startle > 0.75) {
        a.state = 'roam';
        a.scrapeSite = null;
        a.since = 0;
        return;
      }
      // Irregular speed modulated by agitation & jitter -> enters/exits stick-slip catch zone naturally!
      const jitter = 0.55 + 0.75 * Math.sin(this.time * (1.7 + 0.4 * a.id)) + 0.5 * a.agitation;
      const omega = a.scrapeDir * (0.55 + 0.85 * Math.abs(jitter));
      const ang = Math.atan2(a.y - s.y, a.x - s.x) + omega * dt;
      const r = 3.5 + (4 + 8 * s.seed.open) * (0.65 + 0.35 * Math.sin(this.time * 2.3 + a.id));
      a.x = s.x + Math.cos(ang) * r;
      a.y = s.y + Math.sin(ang) * r;
      a.theta = ang + a.scrapeDir * Math.PI * 0.5;
      a.stride += (14 + 22 * Math.abs(jitter)) * dt;
      s.tremor = clamp(s.tremor + 0.016 * Math.abs(jitter), 0, 1.3);
      if (a.rand() < 0.05) this.injectVib(s.x, s.y, 0.18, 1);
      // Occasional seed harvest or abrupt tear while scraping!
      if (a.scrapeTimer < 0.3 && !a.cargo && a.rand() < 0.08) {
        this.tryHarvest(a, s);
      }
      return;
    }

    // STATE 3: Free roaming across hanji soil, roots, and vibration gradients
    const { water, pores } = this.soil;
    const x = Math.cos(a.theta), y = Math.sin(a.theta);
    const antenna = side => {
      const idx = cell(a.x + x * 21 - y * side, a.y + y * 21 + x * side);
      const v = this.vib[idx];
      // Curious toward mild vibration, wary of extreme howling vibration!
      const vibPref = v < 0.45 ? v * 1.45 * a.nerve : -(v - 0.45) * 2.8 * a.nerve;
      return 0.52 * pores[idx] - 1.5 * (water[idx] - 0.46) ** 2 + vibPref;
    };

    let fx = 2.8 * (wall(a.x) - wall(WIDTH - a.x));
    let fy = 2.8 * (wall(a.y) - wall(HEIGHT - a.y));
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
        force = p ? -1.1 * near : 0.3 * near * s.remains;
      } else {
        // Empty ants are drawn toward trembling flowers, unless feedback is violently loud!
        const fbPush = (s.feedback || 0) > 0.75 ? -1.6 * near : s.tremor * 1.15 * clamp(1 - d / 240);
        force = fbPush;
        if (s === a.last && a.since < 5.5) force -= 1.8 * near;
        else if (p) force += (0.32 + p.coat * 1.05 + p.nectar * 1.6 + p.fruit * 0.85) * front * clamp(1 - d / 195) ** 1.3;
      }
      fx += force * u / d;
      fy += force * v / d;
    }

    for (const other of this.ants) {
      if (a === other) continue;
      const d2 = dist2(a, other);
      if (d2 < 22 ** 2 && d2 > 0.5) {
        const push = (1 - d2 / 484) * 9 / (d2 + 6);
        fx += (a.x - other.x) * push;
        fy += (a.y - other.y) * push;
      }
    }

    a.drift = a.drift * 0.94 + (0.78 + 0.5 * a.agitation) * (a.rand() - 0.5);
    const steer = 4.2 * (x * fy - y * fx + antenna(11) - antenna(-11)) + a.drift;
    a.turn += 0.13 * (clamp(steer, -4.5, 4.5) - a.turn);
    a.theta += a.turn * dt;
    a.startle *= 0.92;

    const speed = a.speed * (1 + 0.14 * pores[i] - 0.26 * water[i] + a.startle + 0.25 * a.agitation)
      * (a.cargo ? 0.74 : 1.05) * (1 - 0.1 * Math.abs(a.turn));
    a.x = clamp(a.x + speed * dt * Math.cos(a.theta), 18, WIDTH - 18);
    a.y = clamp(a.y + speed * dt * Math.sin(a.theta), 18, HEIGHT - 18);
    if (a.x <= 19 || a.x >= WIDTH - 19) a.theta = Math.PI - a.theta;
    if (a.y <= 19 || a.y >= HEIGHT - 19) a.theta = -a.theta;

    a.stride += speed * dt;
    a.distance += speed * dt;
    a.since += dt;
    if (a.stride >= (a.step + 1) * 5.1) this.foot(a, ++a.step, speed);

    if (a.cargo) {
      this.jaws(a);
      a.cargo.water *= 0.9994;
      // Heavy carried seed occasionally drags across rough dry paper grain!
      const dryGrain = this.soil.grain[i] * (1 - water[i]);
      if (dryGrain > 0.36 && a.rand() < 0.032) {
        this.emit('husk', a.cargo.x, a.cargo.y, clamp((dryGrain - 0.30) * speed / 55, 0.08, 0.65), {
          wet: water[i], grain: this.soil.grain[i], size: a.size, tug: false,
        });
      }
      const shelter = clamp(Math.min(a.x, WIDTH - a.x, a.y, HEIGHT - a.y) / 90);
      const release = (a.distance / a.load) ** 2.4 * (0.28 + water[i] + pores[i]) * shelter / (1 + 6 * crowded);
      if (a.rand() < release * dt) this.drop(a);
    } else {
      for (const s of this.sites) {
        if (!s.seed || (s === a.last && a.since < 5.5) || dist2(a, s) > (17 + 8 * s.seed.open) ** 2) continue;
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
    soil.stepOn(i, a.cargo ? 0.11 : 0.07);
    this.prints.push({ at: this.time, ant: a.id, x, y, side, theta: a.theta, i });

    // Raw contact-mic footstep on paper grain (crisp on dry hard grain, muted sticky tick on wet)
    const hard = soil.grain[i] * (1 - soil.water[i] * 0.72) * (1 - soil.pores[i] * 0.6);
    if (hard > 0.27 && a.rand() < 0.44) {
      this.emit('step', x, y, clamp((hard - 0.25) * speed / 52, 0.06, 0.85), {
        wet: soil.water[i], grain: soil.grain[i], size: a.size, carrying: !!a.cargo,
      });
    }

    let hitAnyArm = false;
    for (const site of this.sites) {
      if (site.remains < 0.055) continue;
      const hit = touched(site, x, y);
      if (!hit || hit.arm.length < 2) continue;
      hitAnyArm = true;
      const armIdx = site.arms.indexOf(hit.arm);
      const sameArm = a.onArmSiteId === site.id && a.onArmIdx === armIdx;
      const wet = soil.water[i];
      const pt = onRoot(hit.arm, hit.s);
      const pos = clamp(hit.s / Math.max(4, hit.arm.length), 0.06, 0.94);

      if (sameArm && a.dragTicks < 10) {
        // Ant is walking ALONG this root arm -> continuous thread-drag friction!
        a.dragTicks++;
        if (this.time - site.last > 0.16) {
          site.last = this.time;
          const amp = clamp(speed / 58, 0.25, 1.0) * site.remains * 0.68;
          this.injectVib(pt.x, pt.y, amp * 0.22, 1);
          this.emit('drag', pt.x, pt.y, amp, {
            site: site.id, armIdx, armLen: hit.arm.length, pos, wet,
            spent: !site.seed, speed,
          });
        }
      } else if (this.time - site.last > 0.68) {
        // Crisp single waveguide pluck of this exact root arm!
        a.onArmSiteId = site.id;
        a.onArmIdx = armIdx;
        a.dragTicks = 0;
        site.last = this.time;
        const amp = (0.34 + 0.56 * hit.contact) * hit.arm.length / (hit.arm.length + 5)
          * clamp(speed / 48, 0.4, 1.35) * site.remains;
        const end = this.time + hit.s / (135 + 85 * wet + 50 * site.anchor);
        this.pulses.push({ ...hit, site, at: this.time, amp, end, ant: a.id });
        this.injectVib(pt.x, pt.y, amp * 0.36, 1);
        this.emit('pluck', pt.x, pt.y, amp, {
          site: site.id, armIdx, armLen: hit.arm.length, pos, wet,
          spent: !site.seed, speed,
        });
      }
      break;
    }
    if (!hitAnyArm) {
      a.onArmSiteId = 0;
      a.onArmIdx = -1;
      a.dragTicks = 0;
    }
  }

  drop(a) {
    const p = a.cargo;
    const s = settle(p, ++this.siteId, this.time, this.seed);
    s.born = this.time;
    s.scrapeSpeed = 0;
    s.scrapeLoad = 0;
    s.feedback = 0;
    s.brittle = 0;
    this.sites.push(s);

    const i = cell(s.x, s.y);
    this.soil.food[i] = clamp(this.soil.food[i] + a.crumbs);
    a.crumbs = 0;
    a.cargo = null;
    a.since = 0;
    a.last = s;

    this.injectVib(s.x, s.y, 0.32, 1);
    this.emit('drop', s.x, s.y, 0.68, {
      site: s.id, wet: this.soil.water[i], grain: this.soil.grain[i], size: p.size,
    });
  }

  visit(a, s) {
    const p = s.seed;
    a.last = s;
    a.since = 0;

    // Enter bloom to crawl/scrape stamens (driving live nonlinear stick-slip!)
    if (p.open > 0.24 && a.rand() < 0.58) {
      a.state = 'scrape';
      a.scrapeSite = s;
      a.scrapeTimer = 2.6 + 5.8 * a.rand();
      a.scrapeDir = a.rand() < 0.5 ? 1 : -1;
      return;
    }
    this.tryHarvest(a, s);
  }

  tryHarvest(a, s) {
    const p = s.seed;
    if (!p) return;
    // Well-anchored mature flowers hold onto their roots longer so multi-bloom clusters can form & couple!
    const hold = 1 - clamp(s.anchor * 0.65, 0, 0.55);
    const fruit = a.rand() < (0.11 + p.fruit ** 2.4) * hold;
    const lift = a.rand() < (0.20 + 0.65 * p.coat) * (1 - s.anchor) ** 4.5;
    p.nectar *= 0.28;
    p.coat *= 0.84;
    if (!fruit && !lift) return;

    a.cargo = fruit ? this.seedling(p) : p;
    a.distance = 0;
    a.load = 125 + 215 * a.rand();
    const wet = this.soil.water[cell(s.x, s.y)];
    // Visceral root-tear shock across the whole hanji slide!
    this.shock = Math.max(this.shock, 0.45 + 0.55 * s.anchor);
    this.injectVib(s.x, s.y, 0.72 + 0.5 * s.anchor, 3);
    this.ripple(s.x, s.y, 0.75 + 0.4 * s.anchor, 'tear');
    this.emit('tear', s.x, s.y, 0.75 + 0.45 * s.anchor, {
      site: s.id, anchor: s.anchor, wet, size: p.size,
    });
    retire(s, this.time, fruit);
    this.jaws(a);
  }
}

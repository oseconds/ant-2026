import { WIDTH, HEIGHT, HZ, clamp, randomStream } from '../silk/world.js';
import { Soil, cell } from './soil.js';
import { settle, grow, retire, decay, touched, onRoot } from './root.js';

export { WIDTH, HEIGHT, HZ };
const TAU = Math.PI * 2;
const round = x => Math.round(x * 1e8) / 1e8;
const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const wall = d => clamp((80 - d) / 70) ** 2;

export function resonance(site, water) {
  const p = site.seed;
  const span = site.arms.reduce((s, a) => s + a.length, 0) / site.arms.length;
  const mass = p ? (p.size / 43) ** 2 * (10 + 12 * p.water + 14 * p.crown + 17 * p.open + 6 * p.fruit) : 0;
  const load = (p ? 10 : 20) + 0.42 * span + mass + 8 * water;
  return { hz: 10600 / load, damp: p ? 0.29 + 0.66 * p.open + 0.22 * site.anchor : 0.15 * site.remains,
    open: p?.open ?? 0, wet: water, anchor: site.anchor, empty: !p };
}

export class Loam {
  constructor(seed = 2026, onSound = () => {}, onChange = () => {}) {
    this.seed = seed;
    this.soil = new Soil(seed);
    this.onSound = onSound;
    this.onChange = onChange;
    this.tick = this.siteId = this.seedId = 0;
    this.ants = [];
    this.sites = [];
    this.pulses = [];
    this.hits = [];
    this.prints = [];
    this.returnFood = () => true;
    this.sense = (ant, site) => site.tremor;
    const rand = randomStream(seed ^ 57327);
    // No flower coordinates. The initial seeds arrive in jaws at the margins.
    for (let j = 0; j < 15; j++) {
      const side = j % 4, u = 0.08 + rand() * 0.84, edge = 21 + rand() * 47;
      const a = { id: j + 1, x: side === 0 ? edge : side === 2 ? WIDTH - edge : WIDTH * u,
        y: side === 1 ? edge : side === 3 ? HEIGHT - edge : HEIGHT * u,
        theta: side * TAU / 4 + (rand() - 0.5) * 1.54, turn: 0, drift: 0,
        rand: randomStream(seed ^ (7891 + 81173 * j)), size: 0.87 + 0.3 * rand(),
        stride: rand() * 5, speed: 48 + 21 * rand(), step: 0, distance: 0, crumbs: 0,
        load: 165 + 215 * rand(), last: null, since: 0, startle: 0, cargo: this.seedling(null) };
      this.jaws(a);
      this.ants.push(a);
    }
  }

  get time() { return this.tick / HZ; }

  seedling(parent) {
    const id = ++this.seedId, rand = randomStream(this.seed ^ Math.imul(id, 680721));
    return { id, parent: parent?.id ?? null, generation: parent ? parent.generation + 1 : 0,
      phase: rand() * TAU, size: 34 + 18 * rand(), petals: 6 + Math.floor(rand() * 6),
      water: 0.08 + 0.35 * (parent?.water ?? 0), crown: 0, open: 0, coat: 1, fruit: 0, nectar: 0 };
  }

  jaws(a) {
    a.cargo.x = a.x + 12.7 * a.size * Math.cos(a.theta);
    a.cargo.y = a.y + 12.7 * a.size * Math.sin(a.theta);
  }

  step() {
    this.tick++;
    const now = this.time;
    if (this.tick % 12 === 0) {
      this.prints = this.prints.filter(print => now - print.at < 24);
      for (const site of this.sites) {
        if (site.seed) grow(site, this.soil, 12 / HZ);
        else decay(site, this.soil, 12 / HZ, this.returnFood(site));
      }
      this.sites = this.sites.filter(s => s.remains > 0.025 || now - s.last < 2);
      this.soil.advance(now, 12 / HZ);
    }
    for (const site of this.sites) site.tremor *= 0.967;
    while (this.hits.length && now - this.hits[0].at > 1.7) this.hits.shift();
    this.pulses = this.pulses.filter(p => {
      if (now < p.end) return true;
      const site = p.site;
      const body = resonance(site, this.soil.water[cell(site.x, site.y)]);
      const amp = p.amp * (site.seed ? 1 : 0.83 * site.remains);
      site.tremor += amp * (1 - Math.min(site.tremor, 1));
      this.sound('root', site, amp, { ...body, at: p.end, site: site.id, ant: p.ant, s: p.s });
      return false;
    });
    for (const a of this.ants) this.walk(a);
  }

  sound(kind, pos, amp, data) {
    const note = { kind, x: pos.x, y: pos.y, at: this.time, amp, ...data };
    if (kind !== 'step') this.hits.push(note);
    this.onSound(note);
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
      if (d2 > 230 ** 2 || !d2) continue;
      const p = s.seed, u = s.x - a.x, v = s.y - a.y, d = Math.sqrt(d2);
      const front = clamp((u * x + v * y) / d + 0.73);
      const near = clamp(1 - d / 113);
      if (p) crowded += near;
      let force = this.sense(a, s) * 0.85 * clamp(1 - d / 230);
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
    if (hard > 0.36) this.sound('step', { x, y }, (hard - 0.36) * speed / 58,
      { hz: 570 + hard * 880, wet: soil.water[i], ant: a.id });
    for (const site of this.sites) {
      if (this.time - site.last < 0.82 || site.remains < 0.055) continue;
      const hit = touched(site, x, y);
      if (!hit || hit.arm.length < 0.001) continue;
      site.last = this.time;
      const amp = (0.27 + 0.48 * hit.contact) * hit.arm.length / (hit.arm.length + 4) * clamp(speed / 50, 0.4, 1.2);
      const wet = soil.water[i];
      const end = this.time + hit.s / (151 + 92 * wet + 55 * site.anchor);
      this.pulses.push({ ...hit, site, at: this.time, amp, end, ant: a.id });
      this.sound('fibre', onRoot(hit.arm, hit.s), amp * site.remains,
        { hz: 12300 / (22 + hit.arm.length), wet, s: hit.s, ant: a.id, site: site.id });
      a.startle += amp * 0.14 * site.remains;
    }
  }

  drop(a) {
    const p = a.cargo, s = settle(p, ++this.siteId, this.time, this.seed);
    this.sites.push(s);
    const i = cell(s.x, s.y);
    this.soil.food[i] = clamp(this.soil.food[i] + a.crumbs);
    a.crumbs = 0;
    a.cargo = null;
    a.since = 0;
    a.last = s;
    this.sound('land', s, 0.72, { ...resonance(s, this.soil.water[i]), site: s.id, ant: a.id });
    this.onChange('land', this, a, s, p);
  }

  visit(a, s) {
    const p = s.seed;
    a.last = s;
    a.since = 0;
    const fruit = a.rand() < p.fruit ** 3;
    // A young, dampened seed can still be moved. The grip continuously
    // falls with rooting, independently of what the corolla looks like.
    const lift = a.rand() < (0.27 + 0.86 * p.coat) * (1 - s.anchor) ** 5;
    p.nectar *= 0.18;
    const i = cell(s.x, s.y);
    this.soil.food[i] = clamp(this.soil.food[i] + p.coat * 0.2 * 0.33);
    p.coat *= 0.8;
    if (!fruit && !lift) return;
    a.cargo = fruit ? this.seedling(p) : p;
    a.distance = 0;
    a.load = 153 + 196 * a.rand();
    this.sound('tear', s, 0.55 + 0.31 * s.anchor,
      { ...resonance(s, this.soil.water[cell(s.x, s.y)]), site: s.id, ant: a.id });
    retire(s, this.time, fruit);
    this.onChange(fruit ? 'daughter' : 'lift', this, a, s, a.cargo);
    this.jaws(a);
  }
}

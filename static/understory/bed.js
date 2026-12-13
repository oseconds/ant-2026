// Vibration travels through two different contacts. Buried roots can share
// a soil cell. Seed coats, including the ones in jaws, have a shorter reach
// than a mature taproot and need no common soil.
import { Loam, HZ, resonance } from '../loam/world.js';
import { cell } from '../loam/soil.js';

export const FPS = HZ / 2;
export const REACH = 90;
const square = x => x * x;
const decay = life => Math.exp(-1 / (life * FPS));
export const response = heard => 0.72 * heard / (0.055 + heard);
const siteKey = s => s.seed ? s.seed.id : -s.id;

// Sample the centre and the junctions ten units apart along each grown
// arm. Multiple hits in the same soil cell count only once per plant.
function seams(sites) {
  const at = new Map(), pairs = new Map();
  for (const s of sites) {
    const cells = new Set();
    for (const a of s.arms) for (const p of a.points) cells.add(cell(p.x, p.y));
    for (const index of cells) {
      const neighbours = at.get(index) ?? [];
      for (const other of neighbours) {
        const id = other + '/' + s.id;
        let pair = pairs.get(id);
        if (!pair) pairs.set(id, pair = { a: other, b: s.id, cells: 0 });
        pair.cells++;
      }
      neighbours.push(s.id);
      at.set(index, neighbours);
    }
  }
  return Array.from(pairs.values());
}

// Transfer the difference in pressure, not a copy. Compute all fluxes
// before applying any of them. Even a crowded patch cannot give away
// more than the pressure it had at the start of this frame.
export function exchange(edges, nodes) {
  for (const { a, b, k } of edges) {
    a.degree += k;
    b.degree += k;
  }
  for (const e of edges) {
    const { a, b, k } = e;
    const d = e.flux = (a.energy - b.energy) * k / Math.max(FPS, a.degree, b.degree);
    if (d > 0) { a.sent += d; b.got += d; }
    else { b.sent -= d; a.got -= d; }
  }
  for (const n of nodes) {
    const retained = Math.max(0, n.energy - n.sent);
    n.shared = (n.energy ? n.shared * retained / n.energy : 0) + n.got;
    n.energy = retained + n.got;
  }
}

export class Bed {
  constructor(seed = 2026, { feedback = false, reach = REACH, soil = true, cut } = {}) {
    this.world = new Loam(seed);
    this.pending = [];
    this.world.onSound = n => this.pending.push(n);
    this.sites = new Map();
    this.bodies = new Map();
    this.reach = reach;
    this.soil = soil;
    this.cut = cut;
    if (feedback) this.world.sense = (ant, site) => {
      const heard = this.sites.get(site.id)?.shared ?? 0;
      return site.tremor + response(heard);
    };
  }

  step() {
    const w = this.world;
    w.step();
    w.step();
    const notes = this.pending;
    this.pending = [];
    const { water, grain, pores } = w.soil;
    const bodies = new Map(), sites = new Map(), seeds = [], edges = [];
    const moving = w.ants.filter(a => a.cargo);
    const opening = new Map();
    // A lift divides the old vibration between the abandoned root and
    // the travelling coat. A daughter can take a smaller share.
    for (const s of w.sites) {
      if (s.seed || this.sites.get(s.id)?.key < 0) continue;
      const before = this.sites.get(s.id);
      if (!before) continue;
      const carried = moving.find(a => a.cargo.id === before.key || a.cargo.parent === before.key);
      const fraction = !carried ? 0 : s.mark ? 0.2 : 0.48;
      opening.set(-s.id, { from: before, fraction: 1 - fraction });
      if (carried) opening.set(carried.cargo.id, { from: before, fraction });
    }
    function node(key, x, y, previous, state, life, site, carrier) {
      const part = opening.get(key);
      const old = part?.from ?? previous;
      const keep = decay(life) * (part?.fraction ?? 1);
      const n = { key, x, y, site, carrier, ...state,
        energy: (old?.energy ?? 0) * keep, shared: (old?.shared ?? 0) * keep,
        degree: 0, sent: 0, got: 0, split: part?.from.key, fraction: part?.fraction };
      bodies.set(key, n);
      if (site) sites.set(site, n);
      if (key > 0) seeds.push(n);
      return n;
    }
    for (const s of w.sites) {
      const k = siteKey(s), info = resonance(s, water[cell(s.x, s.y)]);
      info.remains = s.remains;
      node(k, s.x, s.y, this.bodies.get(k), info, s.seed ? 1.6 + 1.9 * info.open : 0.45 + 1.2 * s.remains, s.id);
    }
    for (const a of moving) {
      const p = a.cargo, old = this.bodies.get(p.id);
      const wet = water[cell(p.x, p.y)];
      const info = { wet, hz: 12200 / (p.size * (1 + 0.64 * p.water + p.crown)),
        damp: 0.32, open: p.open, anchor: 0, remains: 1, empty: false };
      const n = node(p.id, p.x, p.y, old, info, 1.15, null, a.id);
      n.foot = a.step;
      if (old?.carrier && old.foot !== a.step) n.energy += 0.0015 * (1 - wet);
    }
    for (const note of notes) {
      const n = sites.get(note.site);
      if (!n) continue;
      const factor = { root: 0.78, fibre: 0.09, tear: 0.038, land: 0.048 }[note.kind];
      n.energy += factor * square(note.amp);
    }
    if (this.soil) {
      if (!this.seams || w.tick % 12 === 0) this.seams = seams(w.sites);
      for (const { a: i, b: j, cells } of this.seams) {
        const a = sites.get(i), b = sites.get(j);
        if (!a || !b) continue;
        const k = 0.19 * Math.sqrt(cells * a.remains * b.remains) * (0.7 + a.wet + b.wet);
        edges.push({ a, b, k, cells });
      }
    }
    for (let i = 0; i < seeds.length; i++) for (let j = i + 1; j < seeds.length; j++) {
      const a = seeds[i], b = seeds[j];
      const d2 = square(a.x - b.x) + square(a.y - b.y);
      if (d2 >= this.reach ** 2 || this.cut?.(a, b, w.time)) continue;
      const near = 1 - d2 / square(this.reach);
      // A similar fundamental, or one close to an octave, transfers more.
      const octave = Math.log2(a.hz / b.hz);
      const tune = 1 / (1 + 36 * square(octave - Math.round(octave)));
      const k = (1.05 + 2.3 * tune) * square(near);
      edges.push({ a, b, k });
    }
    exchange(edges, bodies.values());
    this.bodies = bodies;
    this.sites = sites;
    this.edges = edges;
    const ants = w.ants.map(a => {
      const i = cell(a.x, a.y);
      return { id: a.id, x: a.x, y: a.y, stride: a.stride, turn: a.turn, size: a.size,
        load: a.cargo ? 0.36 + a.cargo.crown + a.cargo.open : 0,
        hard: grain[i] * (1 - water[i]) * (1 - pores[i]), wet: water[i] };
    });
    return { tick: w.tick, time: w.time, notes, bodies, sites, ants };
  }
}

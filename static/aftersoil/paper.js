// A drop carries mobile pigment between fibres. Part of it catches on each
// crossing and sinks more slowly. Music and image read the same two fields.
import { randomStream } from '../silk/world.js';
import { FPS } from '../understory/bed.js';

const M = 256, MASK = M - 1;
const tile = (x, y) => (x & MASK) + M * (y & MASK);
export const N = 43, LIFE = 11;
const C = (N - 1) / 2, AREA = N * N;
const line = () => new Float32Array(AREA);
const offsets = [1, N, N + 1, N - 1];
const roll = new Float32Array(AREA);
for (let i = 0; i < AREA; i++) roll[i] = (i % N - C) ** 2 + (Math.floor(i / N) - C) ** 2;

// Laid fibres conduct in both directions. Store only the forward edges.
// A rough ground under the long fibres allows slow transverse seepage.
function makePaper() {
  const random = randomStream(92191);
  const threads = offsets.map(() => Float32Array.from({ length: M * M }, () => 0.00065 + 0.055 * random() ** 7));
  const drag = Float32Array.from({ length: M * M }, () => 0.13 + 3.04 * random() ** 2.55);
  const dx = [1,0,1,-1], dy = [0,1,1,1];
  for (let n = 0; n < 2380; n++) {
    let x = random() * M, y = random() * M;
    let a = random() * Math.PI;
    const length = 5 + 40 * random() ** 1.7;
    const k = 0.09 + 0.101 * random();
    for (let j = 0; j < length; j++) {
      a += (random() - 0.5) * 0.39;
      const d = (Math.round(4 * a / Math.PI) + 8) & 3;
      const axis = [0, 2, 1, 3][d];
      const i = tile(x, y);
      const arr = threads[axis];
      arr[i] = Math.min(0.191, arr[i] + k);
      x += dx[axis]; y += dy[axis];
    }
  }
  return { threads, drag };
}
let paper;

// Water occupies the leading edge. Pigment is slower, rides the outgoing
// flux and is captured preferentially at the drying edge of each fibre.
export class Patch {
  constructor(x, y, wet) {
    this.water = line();
    this.free = line();
    this.fixed = line();
    this.next = line();
    this.flow = line();
    this.trap = line();
    this.links = offsets.map(line);
    const { drag, threads } = paper ??= makePaper();
    let sum = 0;
    for (let i = 0; i < AREA; i++) {
      const u = i % N, v = Math.floor(i / N);
      const j = tile(x + u - C, y + v - C);
      this.trap[i] = (0.0023 + 0.0044 * (1 - wet)) * drag[j];
      for (let d = 0; d < 4; d++) {
        if (v === N - 1 && d !== 0 || u === N - 1 && (d === 0 || d === 2) || !u && d === 3) continue;
        this.links[d][i] = threads[d][j] * (0.47 + 0.34 * wet) * (d > 1 ? 0.59 : 1);
      }
      sum += this.free[i] = Math.exp(-0.42 * roll[i]);
    }
    for (let i = 0; i < AREA; i++) this.water[i] = this.free[i] /= sum;
  }

  step() {
    const { links, free, fixed, next, water, flow, trap } = this;
    // All outgoing coefficients sum to < 1, even on eight wet fibres.
    for (let q = 0; q < 4; q++) {
      next.set(free);
      flow.set(water);
      for (let d = 0; d < 4; d++) {
        const stride = offsets[d], link = links[d];
        for (let i = 0; i < AREA - stride; i++) {
          const j = i + stride;
          const flux = link[i] * (water[i] - water[j]);
          flow[i] -= flux;
          flow[j] += flux;
          const advect = flux * (flux > 0 ? free[i] : free[j]) / (0.0003 + water[i] + water[j]);
          const amount = 0.28 * link[i] * (free[i] - free[j]) + 0.68 * advect;
          next[i] -= amount;
          next[j] += amount;
        }
      }
      for (let i = 0; i < AREA; i++) {
        water[i] = 0.9975 * flow[i];
        const caught = next[i] * trap[i] * (0.42 + 0.00136 / (0.00026 + water[i]));
        free[i] = next[i] - caught;
        fixed[i] = fixed[i] * 0.9971 + caught;
      }
    }
  }

  read() {
    const { free, fixed, water } = this;
    const mask = new Uint8ClampedArray(AREA);
    let mobile = 0, bound = 0, moment = 0, x = 0, y = 0, front = 0, liquid = 0;
    for (let i = 0; i < AREA; i++) {
      const q = free[i];
      mobile += q;
      bound += fixed[i];
      moment += roll[i] * q;
      x += (i % N - C) * q;
      y += (Math.floor(i / N) - C) * q;
      liquid += water[i];
      front += roll[i] * water[i];
      const v = 124 * q + 297 * fixed[i] + 8 * water[i];
      const k = v * Math.cbrt(v);
      mask[i] = 255 * k / (0.46 + k) * Math.min(1, (441 - roll[i]) / 105);
    }
    return { mobile, bound, mask, liquid,
      radius: Math.sqrt(moment / mobile), reach: Math.sqrt(front / liquid),
      dx: x / mobile, dy: y / mobile };
  }
}

// A finite swatch book for real-time playback. Drops landing on the same
// paper cell in the same moisture band share their entire diffusion solve.
// Only the current field and a byte per pixel of each past state are kept.
const swatches = new Map();
function impression(event, frame) {
  const u = Math.floor(event.x / 8), v = Math.floor(event.y / 8);
  const pattern = ((u * 379) ^ (v * 337) ^ (v >>> 1)) & 7;
  const band = Math.round(event.wet * 5);
  const key = pattern + 8 * band;
  if (!swatches.has(key)) {
    const patch = new Patch(48 * pattern, 19 + 63 * pattern, band / 5);
    swatches.set(key, { patch, images: [patch.read()] });
  }
  const { images, patch } = swatches.get(key);
  while (images.length <= frame) {
    patch.step();
    images.push(patch.read());
  }
  const sample = images[frame];
  // Orient the swatch with its landing cell, including the sonic centroid.
  const angle = 0.24 + 2.4 * u + 1.2 * v;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return { ...sample, cos, sin, dx: sample.dx * cos - sample.dy * sin, dy: sample.dx * sin + sample.dy * cos };
}

export function deposits(f) {
  const events = [];
  for (const n of f.notes) {
    if (n.kind !== 'fibre' || n.amp < 0.235) continue;
    const body = f.sites.get(n.site);
    if (!body) continue;
    events.push({ type: 'touch', at: n.at, x: n.x, y: n.y, wet: n.wet, amp: n.amp,
      hz: body.hz, string: n.hz, s: n.s, size: 1.69, id: n.site, ant: n.ant });
  }
  for (const [list, type] of [[f.calls, 'call'], [f.answers, 'answer']]) {
    for (const link of list) {
      const reply = type === 'answer';
      const p = reply ? link.to : link.from;
      events.push({ type, at: reply ? link.at : link.start, x: p.x, y: p.y,
        wet: link.wet, amp: link.amp, hz: p.body, string: p.string, s: p.s,
        size: reply ? 2.28 : 1.69, id: link.id, ant: link.ant, link });
    }
  }
  return events;
}

export class Sheet {
  constructor() { this.drops = []; }
  advance(f) {
    const active = [];
    function add(event, key, frame) {
      if (frame >= LIFE * FPS) return;
      active.push({ event, key, frame, age: frame / FPS, ...impression(event, frame) });
    }
    for (const drop of this.drops) add(drop.event, drop.key, drop.frame + 1);
    let n = 0;
    for (const e of deposits(f)) add(e, f.tick * 256 + n++, 0);
    return this.drops = active;
  }
}

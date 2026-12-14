import { WIDTH, HEIGHT } from '../loam/world.js';
import { FPS } from '../understory/bed.js';
import { Foot, BLOCK, position } from './contact.js';
import { Coat } from './resonator.js';
import { Room } from './room.js';
import { Scatter } from './scatter.js';

export { RATE, BLOCK } from './contact.js';
const full = [0, 0, WIDTH, HEIGHT];

export const studies = {
  fibre: { feet: 0.178, root: 2.5, memory: 1.7, direct: 1.7, ink: 0,
    hit: 0.153, air: 0.011, shared: 0.063, room: 0.12, time: 1.33, gain: 1.14 },
  coat: { feet: 0.096, root: 0.57, memory: 1.5, direct: 1.06, ink: 0,
    hit: 0.083, air: 0.235, shared: 0.55, room: 0.39, time: 4.4, gain: 0.66 },
  ink: { feet: 0.172, root: 1.34, memory: 1.72, direct: 0.84, ink: 1.66, wick: 0.245,
    hit: 0.125, air: 0.147, shared: 0.385, room: 0.28, time: 3.36, gain: 1.09 }
};

export class Microphone {
  constructor(study = 'ink') {
    this.mix = { ...studies[study] };
    this.room = new Room(this.mix.time);
    this.scatter = new Scatter();
    this.coats = new Map();
    this.feet = new Map();
    this.tails = [];
    this.low = new Float64Array(BLOCK);
    this.high = new Float64Array(BLOCK);
    this.blotsL = new Float32Array(BLOCK);
    this.blotsR = new Float32Array(BLOCK);
    this.gain = 0;
    this.bassL = this.bassR = 0;
  }

  render(f, drops, view = full, rotated = false) {
    const { mix, low, high, blotsL, blotsR } = this;
    const l = new Float32Array(BLOCK), r = new Float32Array(BLOCK);
    const drag = new Map(), touch = new Map(), hit = new Map();
    for (const n of f.notes) {
      if (n.kind === 'fibre') touch.set(n.site, n);
      if (n.kind === 'land' || n.kind === 'root') hit.set(n.site, n);
      if (n.kind === 'tear' || n.kind === 'fibre') drag.set(n.ant, Math.max(drag.get(n.ant) ?? 0, n.amp));
    }
    for (const a of f.ants) {
      if (!this.feet.has(a.id)) this.feet.set(a.id, new Foot(a));
      this.feet.get(a.id).sound(a, position(a, view, rotated), drag.get(a.id) ?? 0, mix.feet, l, r);
    }
    for (const [key, coat] of this.coats) {
      const node = f.bodies.get(key);
      if (node && node.site === coat.node.site) continue;
      this.tails.push({ coat, n: { ...coat.node, energy: 0, shared: 0 }, age: 0 });
      this.coats.delete(key);
    }
    this.tails = this.tails.filter(t => {
      t.coat.sound(t.n, position(t.n, view, rotated), null, null, f, mix, l, r, low, high);
      return ++t.age < FPS * 5;
    });
    for (const n of f.bodies.values()) {
      const pos = position(n, view, rotated);
      if (pos.near < 0.001 && !this.coats.has(n.key)) continue;
      if (!this.coats.has(n.key)) this.coats.set(n.key, new Coat(n));
      this.coats.get(n.key).sound(n, pos, touch.get(n.site), hit.get(n.site), f, mix, l, r, low, high);
    }
    this.scatter.play(drops, f, view, rotated, mix, l, r, blotsL, blotsR);
    // A wider frame takes in more roots but hears each from farther away.
    // Use a continuous distance law through the pull-back to the full field.
    const span = Math.sqrt(view[2] * view[3]);
    const radius = span / 322;
    this.room.mix(l, r, blotsL, blotsR, mix.room * (0.92 + 0.13 * radius));
    const volume = mix.gain / (1 + radius * radius) ** 0.29;
    for (let i = 0; i < BLOCK; i++) {
      this.gain += 0.00068 * (volume - this.gain);
      // Keep the higher partials audible when many coats share a low mode.
      this.bassL += 0.036 * (l[i] - this.bassL);
      this.bassR += 0.036 * (r[i] - this.bassR);
      l[i] = 0.94 * Math.tanh(this.gain * (1.31 * l[i] - 0.36 * this.bassL));
      r[i] = 0.94 * Math.tanh(this.gain * (1.31 * r[i] - 0.36 * this.bassR));
    }
    return [l, r];
  }
}

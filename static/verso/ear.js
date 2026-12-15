import { WIDTH, HEIGHT } from '../loam/world.js';
import { BLOCK, Foot, position } from '../aftersoil/contact.js';
import { Room } from '../aftersoil/room.js';
import { Surface } from './surface.js';

export { BLOCK, RATE } from '../aftersoil/contact.js';
const full = [0, 0, WIDTH, HEIGHT];
const block = () => new Float32Array(BLOCK);

export function faces(n) {
  const v = n.film;
  if (!v) return [n.front, 0];
  return [(1 - v.depth) * v.front + Math.max(0, v.strain), Math.max(0, -v.strain)];
}

export class Ear {
  constructor({ solo, feet = 0.49, room = 0.275, ground = 0.395, skin = 1.44, gain = 5.55 } = {}) {
    this.solo = solo;
    this.mix = { feet, room, ground, skin, gain };
    this.room = new Room(2.25);
    this.coats = new Map();
    this.feet = new Map();
    this.rough = block();
    this.felt = block();
    this.motion = block();
    this.side = block();
    this.blank = block();
    this.gain = this.hush = 0;
    this.dcL = this.dcR = 0;
  }

  render(f, view = full, rotated = false) {
    const l = block(), r = block();
    const { mix, solo } = this;
    const voices = [];
    let contact = 0;
    for (const n of f.bodies.values()) {
      if (solo && n.key !== solo) continue;
      const pos = position(n, view, rotated);
      const d = n.film?.depth ?? 0;
      contact = Math.max(contact, d * pos.near);
      if (pos.near < 0.002 || n.empty && n.remains < 0.1) continue;
      voices.push({ n, pos, d });
    }
    // A nearby coated seed brings the listening point under the surface.
    // Keep the distance the same when equal pressures go quiet.
    this.hush += (contact - this.hush) * 0.086;
    const field = solo ? 0 : 1 / (1 + 2.15 * this.hush);
    if (field && mix.feet) for (const a of f.ants) {
      if (!this.feet.has(a.id)) this.feet.set(a.id, new Foot(a));
      this.feet.get(a.id).sound(a, position(a, view, rotated), 0, field * mix.feet, l, r);
    }
    // When the plant itself has disappeared, the last moving water on
    // the sheet can still load the paper. It passes through the same
    // surface as a seed, with its own original fibre length.
    if (!solo && f.drops) for (const drop of f.drops) {
      const { event: e, bound, mobile, liquid, age } = drop;
      if (!e.link?.gone) continue;
      const pos = position(e, view, rotated);
      if (pos.near < 0.012) continue;
      const front = e.amp * (mobile * liquid + 0.28 * bound) * Math.min(1, age * 14, 11 - age);
      const n = { key: -1000000000 - drop.key, wet: e.wet, hz: e.string * (1.16 - 0.15 * bound),
        front, open: 0.6, paper: true };
      voices.push({ n, pos, d: 0 });
    }
    const active = new Set();
    for (const { n, pos, d } of voices) {
      const [face, back] = faces(n);
      const bare = n.empty ? 0.33 * n.remains : 1;
      const weight = solo ? 1 : n.paper ? 0.89 * field : (1 - d) * mix.ground * field * bare + d ** 2 * mix.skin;
      const level = weight * (0.21 + 0.79 * pos.near ** 2);
      const { key } = n;
      if (!this.coats.has(key)) {
        if (n.front + back < 0.001) continue;
        this.coats.set(key, { speaker: new Surface(n) });
      }
      const voice = this.coats.get(key);
      voice.n = n;
      active.add(key);
      voice.speaker.render(n, face, back, level * pos.left, level * pos.right,
        l, r, this.rough, this.felt, this.motion, this.side);
    }
    for (const [key, { n, speaker }] of this.coats) {
      if (active.has(key)) continue;
      speaker.render(n, 0, 0, 0, 0, l, r, this.rough, this.felt, this.motion, this.side);
      this.coats.delete(key);
    }
    this.room.mix(l, r, this.blank, this.blank, mix.room);
    const goal = mix.gain / (1 + view[2] * view[3] / 121000) ** 0.36;
    for (let i = 0; i < BLOCK; i++) {
      this.gain += 0.0005 * (goal - this.gain);
      this.dcL += 0.0052 * (l[i] - this.dcL);
      this.dcR += 0.0052 * (r[i] - this.dcR);
      l[i] = 0.95 * Math.tanh(this.gain * (l[i] - this.dcL));
      r[i] = 0.95 * Math.tanh(this.gain * (r[i] - this.dcR));
    }
    return [l, r];
  }
}

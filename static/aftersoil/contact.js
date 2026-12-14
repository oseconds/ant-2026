// Pressure, not pitch classes. The same moving foot excites two materials:
// a series of small stick-slip failures, and a tensioned root.
import { clamp, randomStream } from '../silk/world.js';
import { FPS } from '../understory/bed.js';

export const RATE = 48000, BLOCK = RATE / FPS, tau = Math.PI * 2;
export const pole = hz => 1 - Math.exp(-tau * hz / RATE);
export const frameOffset = (event, frame) =>
  clamp(Math.round((event.at - frame.time) * RATE) + BLOCK, 0, BLOCK - 1);

// Listen just outside the frame too. The camera never changes the experiment.
export function position(n, [x, y, w, h], rotated) {
  const u = (n.x - x) / w, v = (n.y - y) / h;
  const d = Math.hypot(1.3 * (u - 0.5), v - 0.5);
  const near = 1 / (1 + (d / 0.61) ** 3.7);
  const level = 0.005 + 0.995 * near;
  const pan = 0.5 + 0.84 * (clamp(rotated ? 1 - v : u) - 0.5);
  const apparent = clamp(184 / Math.sqrt(w * h), 0.18, 1.25) ** 0.68;
  return { near, pan, apparent, left: level * Math.cos(pan * tau / 4), right: level * Math.sin(pan * tau / 4) };
}

// Excite a fractional-delay transverse waveguide for a third of a second.
// The direct sound dies on the fibre. The paper can keep this particular
// strike in circulation, without re-triggering the ant or the entire note.
export function thread(e) {
  const old = e.type === 'call' ? e.link.from : e.type === 'answer' ? e.link.to : null;
  const salt = (old?.at ?? e.at) * RATE ^ (old?.ant ?? e.ant) * 72167;
  const random = randomStream(salt);
  const length = Math.max(1, 12300 / e.string - 22);
  const point = clamp(e.s / length, 0.065, 0.935);
  const pitch = e.string * (1.02 + 0.014 * random());
  const period = RATE / pitch;
  const offset = Math.round(period * point);
  const shade = pole(310 + 490 * random() + 590 * (1 - e.wet));
  const drag = pole(650 + 1040 * (1 - e.wet) + 1060 * random());
  const loss = Math.exp(-1 / (pitch * (0.32 - 0.14 * e.wet)));
  // Compensate for the low-frequency group delay of the loss filter.
  const dispersion = 0.12 + 0.24 * random();
  const delay = period - (1 - drag) / drag - (1 + dispersion) / (1 - dispersion);
  const line = new Float64Array(Math.floor(delay));
  const fraction = delay - line.length;
  const drive = Math.ceil(RATE * (0.031 + random() * 0.061));
  const force = new Float32Array(drive + offset);
  let colour = 0, felt = 0;
  const touch = 0.006 + 0.012 * random();
  for (let i = 0; i < drive; i++) {
    colour += shade * (random() * 2 - 1 - colour);
    felt += touch * (colour - felt);
    const v = (colour * 0.46 + 1.09 * felt) * Math.sin(Math.PI * i / drive) ** 2;
    force[i] += v;
    force[i + offset] -= v;
  }
  const samples = new Float32Array(10 * BLOCK);
  let low = 0, high = 0, previous = 0, ap = 0, dc = 0, energy = 0, k = 0;
  const pickup = pole(old ? 940 : 1300 + 1300 * random());
  for (let i = 0; i < samples.length; i++) {
    const tap = line[k] + fraction * (previous - line[k]);
    previous = line[k];
    const out = ap - dispersion * tap;
    ap = tap + dispersion * out;
    low += drag * (out - low);
    const z = line[k] = (i < force.length ? force[i] : 0) + loss * low;
    dc += 0.005 * (z - dc);
    high += pickup * (z - dc - high);
    samples[i] = high;
    energy += high * high;
    if (++k === line.length) k = 0;
  }
  const gain = 0.035 / Math.sqrt(0.00033 + energy / samples.length);
  for (let i = 0; i < samples.length; i++) samples[i] *= gain;
  return samples;
}

export class Foot {
  constructor(a) {
    this.random = randomStream(a.id * 912787 ^ 7193673);
    this.stride = a.stride;
    this.gap = this.drag = this.wood = this.dust = this.air = this.felt = 0;
    this.left = this.right = this.pressure = 0;
    this.crack = this.grip = this.next = 0;
    this.crossing = 0;
  }

  sound(a, pos, force, volume, l, r) {
    const step = (a.stride - this.stride) / BLOCK;
    const speed = clamp(RATE * step / 58);
    const bear = (0.18 + 0.59 * a.hard + 0.28 * a.load) * speed;
    const level = volume * bear * (0.6 + 0.36 * Math.abs(a.turn) + 0.36 * a.load);
    const dl = (level * pos.left - this.left) / BLOCK, dr = (level * pos.right - this.right) / BLOCK;
    const cutoff = pole(1520 + 6200 * a.hard + 1000 * pos.near);
    const roughness = 0.16 + 0.43 * a.hard + 0.18 * a.load;
    this.pressure = Math.min(1.4, this.pressure + force);
    for (let i = 0; i < BLOCK; i++) {
      this.stride += step;
      this.gap -= step;
      if (this.gap <= 0) {
        const span = this.random();
        this.gap += 0.001 + 0.086 * span ** 3;
        this.drag += (this.random() - 0.5) * (0.046 + span ** 4);
        this.crack = this.random() ** 2;
        if (this.stride >= this.crossing) {
          this.crossing = this.stride + 0.35 + this.random() ** 2 * 4.9;
          this.next = this.random() ** 3;
        }
      }
      this.drag *= 0.94;
      this.dust += 0.6 * (this.crack * (this.random() - 0.5) - this.dust);
      const scrape = this.drag + this.dust * roughness;
      this.wood += 0.026 * (scrape - this.wood);
      this.air += cutoff * (scrape - this.air);
      this.felt += 0.151 * (this.air - this.felt);
      this.grip += 0.0023 * (this.next - this.grip);
      const grip = (0.69 + 0.31 * Math.sin(tau * this.stride / 5)) * this.grip;
      const grain = (this.felt - this.wood) + (this.air - this.felt) * (0.4 + a.hard);
      this.left += dl;
      this.right += dr;
      const sample = (0.052 + 1.27 * grip + 1.67 * this.pressure) * grain;
      l[i] += sample * this.left;
      r[i] += sample * this.right;
      this.pressure *= 0.9994;
    }
    this.stride = a.stride;
  }
}

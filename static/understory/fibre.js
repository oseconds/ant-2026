import { clamp, randomStream } from '../silk/world.js';
import { RATE } from './air.js';

// A short loop for the transverse motion of a plucked arm. A wave meets
// its inverted reflection at the point of contact. Two different feet on
// the same root therefore leave different holes in the spectrum.
export class Fibre {
  constructor(n, pos, level) {
    this.pos = pos;
    const span = 12300 / n.hz - 22;
    const place = clamp(n.s / Math.max(1, span), 0.045, 0.955);
    const pitch = 1.94 * n.hz;
    const delay = RATE / pitch - 0.5;
    this.line = new Float32Array(Math.floor(delay));
    this.part = delay % 1;
    this.dc = 0;
    this.loss = Math.exp(-1 / (pitch * (0.38 - 0.17 * n.wet)));
    this.stop = Math.round(RATE * (2.3 - 0.85 * n.wet));
    this.prev = this.tap = this.i = this.n = this.pick = 0;
    const rand = randomStream((n.at * RATE) ^ (n.ant * 41287) ^ (n.site * 313));
    const width = Math.floor(0.012 * RATE + 0.031 * RATE * rand());
    const offset = Math.round(delay * place);
    this.input = new Float32Array(width + offset);
    let x = 0;
    for (let j = 0; j < width; j++) {
      x += (0.12 + 0.13 * (1 - n.wet)) * (rand() - 0.5 - x);
      const v = x * Math.sin(Math.PI * j / width) ** 2;
      this.input[j] += v;
      this.input[j + offset] -= v;
    }
    this.gain = level * n.amp ** 1.27 * Math.sqrt(delay / width) * (0.32 + 0.68 * pos.near);
  }

  render(left, right, start) {
    const { line, part, input, gain, pos } = this;
    for (let i = start; i < left.length; i++) {
      const sample = line[this.i];
      const z = sample + part * (this.tap - sample);
      this.tap = sample;
      const x = (this.n < input.length ? input[this.n] : 0) + this.loss * (z + this.prev) * 0.5;
      this.prev = z;
      line[this.i] = x;
      this.dc += 0.019 * (x - this.dc);
      this.pick += 0.44 * (x - this.dc - this.pick);
      const out = gain * this.pick;
      left[i] += out * pos.left;
      right[i] += out * pos.right;
      if (++this.i === line.length) this.i = 0;
      this.n++;
    }
    return this.n < this.stop;
  }
}

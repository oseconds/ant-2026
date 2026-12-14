// Continuous seed coats. A high, rough, fast component follows impact.
// A softer pair of beating modes lives on pressure received from neighbours.
import { randomStream } from '../silk/world.js';
import { BLOCK, RATE, tau, frameOffset } from './contact.js';

const decay = t => Math.exp(-1 / (t * RATE));

export class Coat {
  constructor(n) {
    const random = this.random = randomStream(n.key ^ 0xa52c8e);
    this.ratios = [1, 1.994 + 0.012 * random(), 2.006 + 0.024 * random(),
      3.01 + 0.069 * random(), 4.37 + 0.57 * random(), 5.42 + random()];
    this.phase = this.ratios.map(() => random() * tau);
    this.tone = this.air = this.pin = this.hit = this.edge = this.soft = this.drive = 0;
    this.vary = this.pressure = this.left = this.right = 0;
    this.hz = n.hz;
    this.node = n;
  }

  sound(n, pos, touch, hit, frame, mix, left, right, low, high) {
    this.node = n;
    const step = touch ? frameOffset(touch, frame) : -1;
    const ring = hit ? frameOffset(hit, frame) : -1;
    const amount = n.empty ? 0.39 * n.remains ** 0.55 : n.carrier ? 0.64 : 1;
    const warm = 1 - decay(0.071 + n.open * 0.211);
    const quick = 1 - decay(0.008 + 0.028 * n.open);
    const life = decay(0.138 + 0.54 * n.damp);
    const breath = mix.air * Math.max(0, n.energy - n.shared) ** 0.74 + mix.shared * n.shared ** 0.72;
    const change = (amount * breath - this.drive) / BLOCK;
    for (let i = 0; i < BLOCK; i++) {
      if (i === step) {
        this.pin = Math.min(1, this.pin + touch.amp);
        this.hit *= 1 - 0.72 * touch.amp;
      }
      if (i === ring) {
        this.hit += amount * mix.hit * (hit.kind === 'land' ? 0.014 : hit.amp ** 1.55);
      }
      this.hit *= life;
      this.pin *= 0.99962;
      this.soft += 0.002 * (this.pin - this.soft);
      this.drive += change;
      this.pressure += warm * (this.drive - this.pressure);
      this.tone += quick * (this.hit - this.tone);
      this.edge += 0.004 * (this.hit - this.edge);
      const z = this.random() - 0.5;
      this.vary += 0.00038 * (z - this.vary);
      this.air += 0.049 * (z - this.air);
      const hum = this.pressure * (1 + 15 * this.vary + 0.43 * this.air);
      low[i] = (this.tone + hum) * (1 - 0.54 * this.soft);
      high[i] = (this.edge + 0.29 * hum) * (1 - 0.83 * this.soft);
    }
    const dl = (pos.left - this.left) / BLOCK, dr = (pos.right - this.right) / BLOCK;
    const bend = 1 + 0.004 * this.hit + 0.019 * this.vary;
    const hz = this.hz + (n.hz * bend - this.hz) * (n.carrier ? 0.034 : 0.24);
    const colour = (n.empty ? 0.24 : n.carrier ? 0.31 : 0.38 + 0.62 * n.open) * (0.26 + 0.74 * pos.near);
    const amps = [0.68, 0.42, 0.16 * (0.34 + n.open), 0.23 * colour, 0.097 * colour, 0.044 * colour];
    for (let k = 0; k < this.ratios.length; k++) {
      // Quadrature recurrence. Correct the phase once per block.
      const step = tau * this.ratios[k] * (this.hz + hz) * 0.5 / RATE;
      const co = Math.cos(step), si = Math.sin(step);
      let x = Math.cos(this.phase[k]), y = Math.sin(this.phase[k]);
      let l = this.left, r = this.right;
      const signal = k < 3 ? low : high;
      const gain = amps[k];
      for (let i = 0; i < BLOCK; i++) {
        const sample = y * signal[i] * gain;
        left[i] += sample * l;
        right[i] += sample * r;
        l += dl;
        r += dr;
        const next = co * x - si * y;
        y = si * x + co * y;
        x = next;
      }
      this.phase[k] = (this.phase[k] + step * BLOCK) % tau;
    }
    this.hz = hz;
    this.left = pos.left;
    this.right = pos.right;
  }
}

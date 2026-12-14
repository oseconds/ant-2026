// A common acoustic enclosure for the three microphone placements. Early
// diffusion, then eight incommensurate paths with a slowly moving read head,
// orthogonal scattering and frequency-dependent absorption.
import { BLOCK, RATE, pole, tau } from './contact.js';

function allpass(count, feedback) {
  let i = 0;
  const line = new Float64Array(count);
  return input => {
    const out = line[i] - feedback * input;
    line[i] = input + feedback * out;
    if (++i === count) i = 0;
    return out;
  };
}

const prime = [1693, 1901, 2237, 2437, 2819, 3167, 3673, 4099];
const pattern = [1, 1, -1, 1, -1, -1, 1, 1];

export class Room {
  constructor(seconds) {
    this.lines = prime.map(n => new Float64Array(n + 24));
    this.time = 0;
    this.index = new Uint16Array(8);
    this.drift = new Float64Array(8);
    this.change = new Float64Array(8);
    this.keep = prime.map(n => 0.001 ** (n / (RATE * seconds)));
    this.loss = prime.map((_, i) => pole(3000 + 252 * i));
    this.ground = new Float64Array(8);
    this.tone = new Float64Array(8);
    this.taps = new Float64Array(8);
    this.a = allpass(331, 0.69);
    this.b = allpass(691, -0.58);
    this.c = allpass(977, 0.61);
    this.d = allpass(241, 0.67);
    this.e = allpass(577, -0.64);
    this.f = allpass(1087, 0.57);
  }

  mix(l, r, blotsL, blotsR, amount) {
    const { index, drift, change, lines, tone, ground, taps: t, keep, loss } = this;
    this.time += BLOCK / RATE;
    for (let j = 0; j < 8; j++) {
      const offset = 11 + 7 * Math.sin(this.time * tau * (0.083 + 0.024 * j) + j * 1.17);
      change[j] = (offset - drift[j]) / BLOCK;
    }
    const floor = pole(31);
    for (let i = 0; i < BLOCK; i++) {
      const a = this.c(this.b(this.a(l[i] + 1.23 * blotsL[i])));
      const b = this.f(this.e(this.d(r[i] + 1.23 * blotsR[i])));
      for (let j = 0; j < 8; j++) {
        const line = lines[j];
        drift[j] += change[j];
        const whole = Math.floor(drift[j]);
        let k = index[j] + whole;
        if (k >= line.length) k -= line.length;
        const next = k + 1 === line.length ? 0 : k + 1;
        const z = line[k] + (drift[j] - whole) * (line[next] - line[k]);
        tone[j] += loss[j] * (z - tone[j]);
        ground[j] += floor * (tone[j] - ground[j]);
        t[j] = tone[j] - ground[j];
      }
      l[i] += blotsL[i] + amount * (0.29 * a + 0.67 * (t[0] - t[2] - t[5] + t[6]));
      r[i] += blotsR[i] + amount * (0.29 * b + 0.67 * (t[1] + t[3] - t[4] - t[7]));
      for (let stride = 1; stride < 8; stride *= 2) {
        for (let j = 0; j < 8; j++) {
          if (j & stride) continue;
          const x = t[j], y = t[j + stride];
          t[j] = x + y;
          t[j + stride] = x - y;
        }
      }
      for (let j = 0; j < 8; j++) {
        const input = (j & 1 ? a : b) * pattern[j] * 0.5;
        lines[j][index[j]] = input + keep[j] * t[j] * Math.SQRT1_2 * 0.5;
        if (++index[j] === lines[j].length) index[j] = 0;
      }
    }
  }
}

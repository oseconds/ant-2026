// The tail consists of overlapping, windowed grains taken from the actual
// onset of this string. Pigment in motion and pigment caught by the sheet
// read out different parts of it, over different areas, at different times.
import { clamp, randomStream } from '../silk/world.js';
import { N, LIFE } from './paper.js';
import { BLOCK, RATE, frameOffset, position, thread, pole, tau } from './contact.js';

const origin = (N - 1) / 2;
const windowSize = 4096;
const window = Float32Array.from({ length: windowSize }, (_, i) =>
  Math.sin(Math.PI * i / windowSize) ** 2);

// Read a carbon deposit on the appropriate side of the moving front.
// The centre of a dark patch has many more chances than a bare fibre.
function landing(drop, random) {
  const { mask, radius, reach, cos, sin } = drop;
  let x = drop.dx, y = drop.dy, best = 0;
  const span = Math.min(origin, Math.ceil(radius * 1.25 + reach * 0.48));
  for (let j = 0; j < 9; j++) {
    const u = Math.round(span * (random() * 2 - 1));
    const v = Math.round(span * (random() * 2 - 1));
    const weight = mask[u + origin + (v + origin) * N] * random();
    if (weight > best) {
      best = weight;
      x = u * cos - v * sin;
      y = v * cos + u * sin;
    }
  }
  return [x, y];
}

// Friction excites a set of narrow bands in the paper at the old coat's
// frequency. The moving front carries these upper partials first. The
// denser grains lag behind and take the string itself back into the soil.
function wick(e, wave, seed) {
  const random = randomStream(seed ^ 0x32d1ed93);
  const breath = new Float32Array(wave.length);
  const f = Math.min(310, e.hz);
  let force = 0;
  const air = new Float32Array(wave.length);
  for (let i = 0; i < wave.length; i++) {
    force += 0.003 * (Math.abs(wave[i]) - force);
    air[i] = (random() - 0.5) * (0.36 + 23 * force);
  }
  for (const [ratio, bw, gain] of [[1.999, 4, 0.26], [3.009, 6, 0.49], [4.04, 11, 0.52],
    [5.088, 44, 0.39], [9.11, 201, 0.63], [16.7, 530, 0.52]]) {
    const phase = tau * f * (ratio + 0.015 * (random() - 0.5)) / RATE;
    const depth = Math.exp(-Math.PI * bw / RATE);
    const a = 2 * depth * Math.cos(phase), b = depth ** 2;
    const level = gain * Math.sin(phase) * Math.sqrt(1 - depth);
    let v = 0, u = 0;
    for (let i = 0; i < air.length; i++) {
      const z = a * u - b * v + level * air[i];
      breath[i] += z;
      v = u;
      u = z;
    }
  }
  let energy = 0;
  for (let i = 0; i < breath.length; i++) energy += breath[i] * breath[i];
  const normal = 0.031 / Math.sqrt(0.001 + energy / breath.length);
  for (let i = 0; i < breath.length; i++) breath[i] *= normal;
  return breath;
}

class Strike {
  constructor(drop, frame, mix) {
    const e = this.event = drop.event;
    const history = e.link;
    const link = history?.gone ? 2.24 : 0.71;
    this.gain = history ? link * (e.type === 'answer' ? 1.97 : 1.28) * e.amp * mix.memory :
      e.amp ** 1.45 * mix.root;
    this.index = -frameOffset(e, frame);
    this.random = randomStream(drop.key ^ 0x8965be13);
    this.wave = thread(e);
    if (history) {
      // The absent coat is reconstructed at the pitch of that particular
      // footfall. Its later receiver is a new, independently tuned body.
      const phase = this.random() * tau;
      const w = tau * e.hz / RATE;
      for (let i = 0; i < this.wave.length; i++) {
        const bow = (1 - Math.exp(-i / 2200)) * Math.exp(-i / 18700);
        const z = Math.sin(i * w + phase) + 0.63 * Math.sin(2.006 * i * w);
        this.wave[i] = this.wave[i] * 0.43 + bow * z * 0.057;
      }
    }
    if (mix.ink) this.air = wick(e, this.wave, drop.key);
  }

  direct(pos, mix, l, r) {
    const { wave, event: e } = this;
    if (this.index >= wave.length) return;
    const volume = this.gain * (0.48 + 0.52 * pos.near) * (e.link ? 0.65 : 1) * mix.direct;
    for (let i = Math.max(0, -this.index); i < BLOCK; i++) {
      const j = this.index + i;
      if (j >= wave.length) break;
      const level = Math.min(1, (wave.length - j) / 5700);
      const z = wave[j] * volume * level * level;
      l[i] += z * pos.left;
      r[i] += z * pos.right;
    }
    this.index += BLOCK;
  }

  scatter(drop, pos, rotated, mix, l, r) {
    const { age, reach, radius, bound, mobile, liquid } = drop;
    if (!age || !mix.ink || pos.near < 0.004) return;
    const { wave, random, event } = this;
    const loosen = clamp((radius - 1.5) / 2.8);
    const running = loosen * mobile * liquid;
    const held = bound ** 1.3 * clamp((LIFE - age) / 2);
    const shining = 0.96 * running + 0.22 * held;
    const dark = 0.26 * running + 0.84 * held;
    const power = Math.hypot(shining, dark) * this.gain * mix.ink;
    if (power < 0.001) return;
    const density = Math.min(1, 0.11 + 5 * power * Math.sqrt(pos.near));
    if (random() > density) return;
    const [dx, dy] = landing(drop, random);
    const side = rotated ? -dy : dx;
    const spread = (0.062 + 0.054 * held) * event.size * pos.apparent;
    const pan = clamp(pos.pan + spread * side);
    const distance = Math.hypot(dx, dy);
    const stained = held / (running + held);
    const gain = power * (0.005 + 0.995 * pos.near) / Math.sqrt(density);
    const left = gain * Math.cos(pan * tau / 4), right = gain * Math.sin(pan * tau / 4);
    // At the leading edge short, airy reflections arrive. After adsorption
    // the same string leaks back out in longer, less sharply focused pieces.
    const count = Math.round(RATE * (0.095 + 0.059 * random() + 0.066 * stained));
    const step = 1 + (random() - 0.5) * (0.005 + 0.015 * stained) - 0.0006 * distance;
    const k = pole(200 + 440 * mobile ** 2 + 170 * liquid + 90 * random());
    const w = pole(465 + 3400 * liquid + random() * 270);
    const normal = 1 / Math.hypot(shining, dark);
    const haze = normal * shining * mix.wick, silk = normal * dark;
    const first = Math.floor(BLOCK * random() + RATE * (distance * 0.002 + reach * 0.0013));
    let index = 4030 + random() * (wave.length - count * step - 4032);
    let low = 0, breath = 0;
    for (let j = 0; j < count; j++) {
      const t = Math.floor(index);
      low += k * (wave[t] + (wave[t + 1] - wave[t]) * (index - t) - low);
      breath += w * (this.air[t] + (this.air[t + 1] - this.air[t]) * (index - t) - breath);
      const z = (silk * low + haze * breath) * window[Math.floor(j * windowSize / count)];
      l[first + j] += z * left;
      r[first + j] += z * right;
      index += step;
    }
  }
}

export class Scatter {
  constructor() {
    this.strikes = new Map();
    this.l = new Float32Array(12 * BLOCK);
    this.r = new Float32Array(12 * BLOCK);
  }

  play(drops, frame, view, rotated, mix, l, r, wetL, wetR) {
    const next = new Map();
    for (const drop of drops) {
      const pos = position(drop.event, view, rotated);
      let voice = this.strikes.get(drop.key);
      if (!voice && pos.near > 0.003) {
        voice = new Strike(drop, frame, mix);
        // Opening a microphone mid-tail must never re-strike the past.
        if (drop.frame > 0) voice.index = voice.wave.length;
      }
      if (!voice) continue;
      voice.direct(pos, mix, l, r);
      voice.scatter(drop, pos, rotated, mix, this.l, this.r);
      next.set(drop.key, voice);
    }
    this.strikes = next;
    wetL.set(this.l.subarray(0, BLOCK));
    wetR.set(this.r.subarray(0, BLOCK));
    for (const ring of [this.l, this.r]) {
      ring.copyWithin(0, BLOCK);
      ring.fill(0, -BLOCK);
    }
  }
}

import { clamp, randomStream, WIDTH, HEIGHT } from '../silk/world.js';

// The pickup listens to a rough interface and to the material behind it.
// All its input comes from the original Loam contacts. No free-running pad,
// samples or tuned oscillator bank. Both the page and the film run this DSP.
export const RATE = 48000;
const N = 1 << 17, MASK = N - 1;
const tau = 2 * Math.PI;
const frames = t => Math.round(t * RATE);
const pole = f => 1 - Math.exp(-tau * f / RATE);

// Eight unequal paths. A reflection about their common mean redistributes
// the motion without creating energy, then the higher frequencies die out.
class Scatter {
  constructor() {
    this.tubes = [367, 449, 509, 571, 761, 877, 1061, 1277].map(n => new Float32Array(n));
    this.at = new Uint32Array(8);
    this.damped = new Float32Array(8);
  }

  step(l, r) {
    const { tubes, at, damped } = this;
    let sum = 0;
    for (let j = 0; j < 8; j++) {
      const e = tubes[j][at[j]];
      damped[j] += 0.46 * (e - damped[j]);
      sum += damped[j];
    }
    for (let j = 0; j < 8; j++) {
      const send = j & 1 ? l : r;
      tubes[j][at[j]] = 0.72 * (0.25 * sum - damped[j]) + (j & 2 ? send : -send);
      if (++at[j] === tubes[j].length) at[j] = 0;
    }
    this.left = damped[0] + damped[1] - damped[5] - damped[7];
    this.right = damped[3] + damped[6] - damped[2] - damped[4];
  }
}

function channel() {
  let stone = 0, shale = 0, sand = 0, air = 0, depth = 0, hollow = 0, floor = 0;
  const direct = new Float32Array(4096);
  let i = 0;
  const a = pole(94), b = pole(276), c = pole(1650), d = pole(6700), e = pole(43);
  return (surface, under, far) => {
    // Several overlapping, lossy paths through the same material.
    depth += a * (under - depth);
    hollow += b * (under - hollow);
    air += d * (surface - air);
    sand += c * (surface - sand);
    shale += b * (surface + under - shale);
    stone += e * (shale - stone);
    const x = 0.63 * air + 0.25 * sand + 0.3 * shale + 0.27 * depth + 0.56 * hollow - 0.81 * stone;
    const u = x + direct[(i - 299) & 4095] * 0.21 - direct[(i - 917) & 4095] * 0.12
      + direct[(i - 1803) & 4095] * 0.081 + direct[(i - 3461) & 4095] * 0.043;
    direct[i] = 0.78 * x + far * 0.22;
    i = (i + 1) & 4095;
    floor += 0.014 * (u - floor);
    return u - floor;
  };
}

export class Pickup {
  constructor(time = 0) {
    this.head = frames(time);
    this.tracks = Array.from({ length: 4 }, () => new Float32Array(N));
    this.scatter = new Scatter();
    this.left = channel();
    this.right = channel();
  }

  contact(n, weight = 1) {
    const t = frames(n.at);
    if (t < this.head || t + 1.83 * RATE > this.head + N) throw Error('Contact outside audio window');
    const salt = t ^ Math.imul(n.ant, 356423) ^ Math.imul(n.site ?? 0, 0x171383f);
    const rand = randomStream(salt ^ 0xf7de2b);
    const [l, r, lowL, lowR] = this.tracks;
    const x = clamp(n.x / WIDTH), y = n.y / HEIGHT;
    // Two stationary points on the support hear nearby grains more clearly.
    // Distant fibres still transmit pressure through the surrounding soil.
    const point = u => 1 / (1 + 30 * (x - u) ** 2 + 14 * (y - 0.54) ** 2);
    const a = point(0.32), b = point(0.68);
    const left = 0.052 + 0.94 * a, right = 0.052 + 0.94 * b;
    const presence = Math.max(a, b);
    const level = weight * 1.44;
    const dt = Math.round(23 * (0.5 - x));
    const wet = n.wet, dry = 1 - wet;

    // Friction is an irregular run of local slips, each with a different
    // pressure envelope, duration and spectrum. The noise itself is indexed
    // by the contact, independent of buffer size and transport position.
    function slip(start, duration, gain, cutoff, mass, attack = 0.16) {
      const count = Math.max(12, frames(duration)), tick = t + frames(start);
      const a = pole(cutoff), b = pole(cutoff * (0.08 + rand() * 0.27));
      const surface = level * gain * Math.sqrt(0.39 / a);
      const edge = surface * (1 - mass) * (0.31 + 0.69 * presence), core = surface * mass;
      const speed = 1 / (count * attack);
      const q = 1 / count;
      let u = 0, v = 0, grit = 0.5, target = 0.5;
      for (let j = 0; j < count; j++) {
        const z = rand() - 0.5;
        // A bruised, uneven edge with small voids in it.
        if ((j & 127) === 0) target = 0.18 + rand();
        grit += 0.018 * (target - grit);
        u += a * (z - u);
        v += b * (u - v);
        const release = 1 - j * q;
        const pressure = (u - v) * Math.min(1, j * speed) * release * release * grit;
        const i = (tick + j + Math.max(0, -dt)) & MASK, k = (tick + j + Math.max(0, dt)) & MASK;
        l[i] += pressure * edge * left;
        r[k] += pressure * edge * right;
        lowL[i] += pressure * core * left;
        lowR[k] += pressure * core * right;
      }
    }
    function grit(count, span, gain, cutoff, mass, size) {
      for (let j = 0; j < count; j++) {
        const t = j ? rand() ** 1.56 : 0;
        slip(span * t, size * (0.12 + 1.32 * rand() ** 2), gain * (1 - 0.8 * t) * (0.08 + rand() ** 3),
          cutoff * (0.31 + rand() * 1.43), mass, 0.045 + rand() * 0.21);
      }
    }
    const power = n.amp ** 1.34;
    if (n.kind === 'step') {
      const gain = 2 * (0.28 + 0.86 * rand()) * power;
      slip(0, 0.026 + rand() * 0.054, gain * 0.16, 1570 * (1 + dry), 0.06);
      grit(4, 0.028, gain * 0.39, 5500, 0.16, 0.008);
    } else if (n.kind === 'fibre') {
      const scratch = 0.043 + Math.min(0.3, n.s / 207) * (0.52 + rand());
      slip(0, scratch, power * 0.046, 1280 + n.hz * 3 + 3870 * dry ** 2, 0.26, 0.21);
      grit(7 + 12 * dry, scratch * 0.91, power * (0.032 + dry * 0.093), 2000 + dry * 5710, 0.17, 0.017);
    } else if (n.kind === 'land') {
      const time = 0.12 + rand() * 0.22;
      slip(0, time, 0.011 + 0.013 * rand(), 1040 + 1960 * dry, 0.4, 0.19);
      grit(19, 1.8 * time, 0.043, 3280 + 1970 * dry, 0.32, 0.011);
      grit(6, 2.26 * time, 0.039, 1600 + rand() * 1680, 0.31, 0.022);
    } else if (n.kind === 'tear') {
      const time = 0.082 + 0.58 * n.anchor;
      for (let j = 0; j < 7; j++) {
        const q = (j + rand()) / 7;
        slip(q * time, 0.017 + rand() * time * 0.55, power * (0.022 + 0.048 * rand()),
          (0.68 + rand()) * (530 + 3746 * (1 - q) ** 2), 0.29 + 0.53 * q, 0.049);
      }
      grit(9 + 51 * n.anchor, time, power * 0.084, 4510 + 1260 * dry, 0.26, 0.021);
    } else if (n.empty) {
      const level = n.amp ** 1.1;
      slip(0, 0.041 + rand() * 0.24, level * 0.074, 1290 + rand() * 2100, 0.62, 0.053);
      grit(10, 0.05 + rand() * 0.19, level * 0.18, 4980, 0.16, 0.009);
    } else {
      const time = 0.49 + (0.61 + 0.5 * rand()) * n.damp;
      // The corresponding pitch in the first forest is used here only to
      // set a broad pressure bandwidth. A wetter plant settles more slowly.
      slip(0, time, power * 0.085, 212 + n.hz * 0.79 + 152 * dry, 0.94, 0.37 + wet * 0.23);
      for (let j = 0; j < 6; j++) {
        const q = rand() ** 1.41;
        slip(q * time * 0.67, 0.086 + 0.36 * rand(), power * (0.019 + rand() * 0.028) * (1 - 0.78 * q),
          (380 + n.hz * 2.7) * (0.72 + rand() * 1.6), 0.47, 0.21 + rand() * 0.15);
      }
      grit(12, 0.31 * time, power * (0.038 + 0.064 * dry), 1600 + 3290 * dry, 0.22, 0.023);
    }
  }

  read(count) {
    const left = new Float32Array(count), right = new Float32Array(count);
    const [l, r, u, v] = this.tracks;
    for (let i = 0; i < count; i++) {
      const k = this.head++ & MASK;
      const a = this.left(l[k], u[k], r[k] + v[k]);
      const b = this.right(r[k], v[k], l[k] + u[k]);
      this.scatter.step(a, b);
      left[i] = 0.92 * Math.tanh(69 * (a + 0.051 * this.scatter.left));
      right[i] = 0.92 * Math.tanh(69 * (b + 0.051 * this.scatter.right));
      l[k] = r[k] = u[k] = v[k] = 0;
    }
    return [left, right];
  }
}

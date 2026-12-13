import { clamp, randomStream, WIDTH, HEIGHT } from '../silk/world.js';
import { Air, RATE } from './air.js';
import { Fibre } from './fibre.js';
import { FPS } from './bed.js';

export { RATE };
export const BLOCK = RATE / FPS;
const tau = Math.PI * 2;
// A 4096-entry interpolated sinusoid avoids recalculating sin for six
// modes of every seed at audio rate, including on mobile devices.
const size = 4096;
const sine = Float64Array.from({ length: size + 1 }, (_, i) => Math.sin(tau * i / size));
const full = [0, 0, WIDTH, HEIGHT];
const fall = t => Math.exp(-1 / (t * RATE));
const at = (n, f) => clamp(Math.round(n.at * RATE) - (f.tick / 2 - 1) * BLOCK, 0, BLOCK - 1);

export const studies = {
  string: { pluck: 0.89, breath: 0.036, receive: 0.23, paper: 5.2, fibre: 1.5, room: 0.26, tail: 2.8, gain: 0.47 },
  resonance: { pluck: 0.29, breath: 0.114, receive: 0.54, paper: 6.2, fibre: 1.04, room: 0.37, tail: 4.2, gain: 0.49 },
  air: { pluck: 0.15, breath: 0.199, receive: 0.63, paper: 7.5, fibre: 0.55, room: 0.39, tail: 4.7, gain: 0.44 }
};

function position(n, view, portrait) {
  const [x, y, w, h] = view;
  const u = (n.x - x) / w, v = (n.y - y) / h;
  const radius = Math.hypot((u - 0.5) * 1.35, v - 0.5);
  const near = 1 / (1 + (radius / 0.65) ** 3.4);
  const scale = w === WIDTH ? 0.73 : 1;
  const level = scale * (0.021 + 0.979 * near);
  const a = (0.09 + 0.82 * clamp(portrait ? 1 - v : u)) * tau / 4;
  return { near, left: level * Math.cos(a), right: level * Math.sin(a) };
}

class StringBody {
  constructor(n) {
    const rand = randomStream(n.key ^ 0xa5f27e33);
    this.phase = Array.from({ length: 6 }, () => size * rand());
    this.ratio = [1, 1.999, 2 + 0.024 * rand(), 3.024 + 0.026 * rand(), 4.13 + 0.3 * rand(), 5.37 + rand()];
    this.pressure = 0;
    this.stroke = 0;
    this.release = 0;
    this.damp = 0;
    this.hz = n.hz;
    this.left = this.right = 0;
    this.flux = 0;
    this.texture = rand;
    this.sway = this.swell = 0;
    this.tint = this.newTint = 0.5;
    this.pin = this.edge = 0;
    this.site = n.site;
  }

  sound(n, pos, notes, f, settings, left, right, low, high) {
    const { near } = pos;
    const event = notes?.find(e => e.kind === 'root' || e.kind === 'land');
    const touch = notes?.find(e => e.kind === 'fibre');
    const pluck = event ? at(event, f) : -1;
    const press = touch ? at(touch, f) : -1;
    const colour = n.empty ? 0.57 : n.carrier ? 0.49 : 0.8 + 0.2 * n.open;
    const level = n.empty ? 0.7 * n.remains ** 0.3 : 1;
    const drive = settings.breath * Math.max(0, n.energy - n.shared) ** 0.78 +
      settings.receive * n.shared ** 0.68;
    const diff = (drive * level - this.flux) / BLOCK;
    const slow = 1 - fall(0.14 + 0.24 * n.open);
    const life = fall(n.empty ? 0.13 + 0.14 * n.remains : 0.22 + 0.56 * n.damp);
    const attack = 1 - fall(n.empty ? 0.008 : 0.012 + 0.018 * n.open);
    const fade = fall(0.067);
    for (let i = 0; i < BLOCK; i++) {
      if (i === press) {
        this.pin = Math.max(this.pin, touch.amp * 0.96);
        this.release *= 1 - 0.69 * touch.amp;
        this.newTint = 0.23 + 0.74 * Math.sin(1.3 + touch.s * 0.087) ** 2;
      }
      if (i === pluck) {
        const force = event.kind === 'land' ? 0.025 : event.amp ** 1.8;
        this.release += force * settings.pluck;
      }
      this.release *= life;
      this.stroke += attack * (this.release - this.stroke);
      this.flux += diff;
      this.pressure += slow * (this.flux - this.pressure);
      this.pin *= fade;
      this.damp += 0.005 * (this.pin - this.damp);
      this.tint += 0.003 * (this.newTint - this.tint);
      this.edge += 0.007 * (this.release - this.edge);
      const q = this.texture() - 0.5;
      this.sway += 0.00081 * (q - this.sway);
      this.swell += 0.075 * (q - this.swell);
      const breath = this.pressure * (1 + 9 * this.sway + 0.27 * this.swell);
      low[i] = (this.stroke + breath) * (1 - 0.76 * this.damp);
      high[i] = (this.edge + 0.46 * breath) * (1 - this.damp) * colour * this.tint;
    }
    const dl = (pos.left - this.left) / BLOCK, dr = (pos.right - this.right) / BLOCK;
    const hz = this.hz + (n.hz - this.hz) * (n.carrier ? 0.028 : 0.19);
    const ratios = this.ratio;
    const tone = 0.34 + 0.66 * near;
    const amps = [0.68, 0.41, 0.17 * (0.4 + n.open), 0.21, 0.09, 0.04];
    for (let m = 0; m < ratios.length; m++) {
      let phase = this.phase[m];
      const step = size * ratios[m] * this.hz / RATE;
      const inc = size * ratios[m] * (hz - this.hz) / RATE / BLOCK;
      const env = m < 3 ? low : high;
      const amp = amps[m] * (m < 2 ? 1 : tone);
      let l = this.left, r = this.right;
      for (let i = 0; i < BLOCK; i++) {
        const j = phase | 0, k = j & (size - 1);
        const z = (sine[k] + (sine[k + 1] - sine[k]) * (phase - j)) * env[i] * amp;
        left[i] += z * l;
        right[i] += z * r;
        l += dl; r += dr;
        phase += step + inc * i;
      }
      this.phase[m] = phase % size;
    }
    this.hz = hz;
    this.left = pos.left;
    this.right = pos.right;
  }
}

// Fine friction follows distance walked. A turn changes drag, a seed
// bears against the surface, the six legs shift weight between two tripods.
class Paper {
  constructor(a) {
    const rand = randomStream(a.id ^ 0x9286a91);
    this.grain = Float32Array.from({ length: 8192 }, () => rand() - 0.5);
    this.position = this.air = this.sand = this.depth = this.rough = this.left = this.right = 0;
    this.stride = a.stride;
    this.scratch = 0;
  }

  rub(a, pos, force, amount, l, r) {
    const stride = a.stride - this.stride;
    const speed = stride * FPS;
    const dy = stride / BLOCK;
    const dx = dy * 157;
    const pressure = (0.12 + 0.84 * a.hard + 0.13 * a.load) * clamp(speed / 60);
    const gain = 0.034 * amount * pressure * (0.51 + 0.35 * Math.abs(a.turn) + a.load);
    const dl = (pos.left * gain - this.left) / BLOCK;
    const dr = (pos.right * gain - this.right) / BLOCK;
    const alpha = 0.15 + 0.65 * a.hard;
    this.scratch = Math.min(1, this.scratch + force);
    const q = this.grain;
    for (let i = 0; i < BLOCK; i++) {
      const j = Math.floor(this.position), d = this.position - j;
      const grain = q[j & 8191] * (1 - d) + q[(j + 1) & 8191] * d;
      this.rough += 0.002 * (grain - this.rough);
      this.air += alpha * (grain - this.air);
      this.sand += 0.091 * (this.air - this.sand);
      this.depth += 0.016 * (this.sand - this.depth);
      const gait = 0.7 + 0.3 * Math.sin(this.stride * tau / 5);
      const grit = Math.min(2.9, (0.38 + 13 * this.rough) ** 2);
      const z = (this.sand - this.depth + (this.air - this.sand) * 0.56) * grit *
        (gait + this.scratch * 2.4);
      this.left += dl; this.right += dr;
      l[i] += this.left * z; r[i] += this.right * z;
      this.stride += dy;
      this.position += dx;
      this.scratch *= 0.99965;
    }
    this.position %= 8192;
    this.stride = a.stride;
  }
}

export class Instrument {
  constructor(study = 'resonance') {
    this.settings = { ...studies[study] };
    this.bodies = new Map();
    this.feet = new Map();
    this.plucked = [];
    this.tails = [];
    this.room = new Air(this.settings.tail);
    this.low = new Float64Array(BLOCK);
    this.high = new Float64Array(BLOCK);
  }

  render(f, view = full, portrait = false) {
    const left = new Float32Array(BLOCK), right = new Float32Array(BLOCK);
    this.plucked = this.plucked.filter(string => string.render(left, right, 0));
    const input = new Map(), friction = new Map();
    for (const n of f.notes) {
      if (n.kind === 'fibre' && n.amp > 0.025) {
        const fibre = new Fibre(n, position(n, view, portrait), this.settings.fibre);
        fibre.render(left, right, at(n, f));
        this.plucked.push(fibre);
      }
      if (n.site) {
        if (!input.has(n.site)) input.set(n.site, []);
        input.get(n.site).push(n);
      }
      if (n.kind === 'fibre' || n.kind === 'tear') friction.set(n.ant, n.amp);
    }
    // A carried seed and a planted seed have different boundary conditions.
    // Let the former motion decay at its last pitch when the new one starts.
    for (const [key, body] of this.bodies) {
      if (f.bodies.get(key)?.site === body.site && f.bodies.has(key)) continue;
      const old = { ...body.node, energy: 0, shared: 0, hz: body.hz };
      this.tails.push({ body, old, age: 0 });
      this.bodies.delete(key);
    }
    this.tails = this.tails.filter(t => {
      t.body.sound(t.old, position(t.old, view, portrait), null, f, this.settings, left, right, this.low, this.high);
      return ++t.age < FPS * 6;
    });
    for (const n of f.bodies.values()) {
      if (!this.bodies.has(n.key)) this.bodies.set(n.key, new StringBody(n));
      const body = this.bodies.get(n.key);
      body.node = n;
      body.sound(n, position(n, view, portrait), input.get(n.site), f, this.settings, left, right, this.low, this.high);
    }
    for (const a of f.ants) {
      if (!this.feet.has(a.id)) this.feet.set(a.id, new Paper(a));
      this.feet.get(a.id).rub(a, position(a, view, portrait), friction.get(a.id) || 0, this.settings.paper, left, right);
    }
    this.room.mix(left, right, this.settings.room);
    const gain = this.settings.gain;
    for (let i = 0; i < BLOCK; i++) {
      left[i] = 0.92 * Math.tanh(gain * left[i]);
      right[i] = 0.92 * Math.tanh(gain * right[i]);
    }
    return [left, right];
  }
}

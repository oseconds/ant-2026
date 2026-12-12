import { WIDTH, HEIGHT, clamp, randomStream } from '../silk/world.js';

export const CELL = 12, NX = WIDTH / CELL, NY = HEIGHT / CELL;
const N = NX * NY;
const field = () => new Float32Array(N);
export const cell = (x, y) => clamp(Math.floor(y / CELL), 0, NY - 1) * NX
  + clamp(Math.floor(x / CELL), 0, NX - 1);

// The weather is an external source of water. Fixed grain, recent disturbance,
// and crumbs of organic matter have different residence times in this field.
export class Soil {
  constructor(seed) {
    this.water = field();
    this.next = field();
    this.pores = field();
    this.food = field();
    this.grain = field();
    this.shade = field();
    this.front = field();
    this.back = field();
    const rand = randomStream(seed ^ 0x8762);
    const phases = Array.from({ length: 7 }, () => rand() * Math.PI * 2);
    const [a, b, c, d, e, f, g] = phases;
    for (let i = 0; i < N; i++) {
      const x = i % NX, y = Math.floor(i / NX);
      const u = x * 0.114 + 0.87 * Math.sin(y * 0.172 + a);
      const v = y * 0.156 + 0.71 * Math.cos(x * 0.21 + b);
      const h = clamp(0.49 + 0.21 * Math.cos(u + v + c) + 0.16 * Math.sin(u - v + d)
        + 0.11 * Math.cos(u * 2 + v * 1.72 + e) + 0.16 * (rand() - 0.5));
      this.grain[i] = h;
      this.front[i] = u * 0.53 - v * 0.37 + f;
      this.back[i] = v * 0.63 + u * 0.36 + g;
      this.water[i] = clamp(0.12 + 0.52 * h + 0.2 * Math.sin(this.front[i]) + 0.09 * Math.cos(this.back[i]));
      this.food[i] = 0.11 + 0.37 * h + 0.12 * rand();
    }
  }

  // A foot stirs the surface. A path can wet faster in a shower AND dry
  // more quickly afterwards. It never permanently increments fertility.
  stepOn(i, weight) {
    this.pores[i] += weight * (1 - this.pores[i]);
  }

  advance(time, dt) {
    const { water, next, grain, pores, food, front, back, shade } = this;
    for (let i = 0; i < N; i++) {
      const x = i % NX, w = water[i], h = grain[i], p = pores[i];
      const neighbours = water[x ? i - 1 : i] + water[x < NX - 1 ? i + 1 : i]
        + water[i >= NX ? i - NX : i] + water[i < N - NX ? i + NX : i];
      const rain = clamp(0.32 + 0.46 * Math.sin(front[i] - time * 0.087)
        + 0.27 * Math.cos(back[i] + time * 0.063));
      const soak = (0.055 + 0.064 * h + 0.095 * p) * rain * (1 - w);
      const loss = w * (0.027 + 0.020 * (1 - h) + 0.057 * p) / (1 + 2.5 * shade[i]);
      next[i] = clamp(w + dt * (soak - loss + 0.072 * (neighbours - 4 * w)));
      pores[i] *= 1 - 0.028 * dt;
      food[i] += dt * (0.16 + h * 0.45 - food[i]) * 0.009;
      shade[i] = 0;
    }
    this.next = water;
    this.water = next;
  }
}

// Pressure is sampled twice as slowly as the clock that writes the intervals.
// An odd number of ticks places the back between two neighbouring samples.
import { HZ } from '../loam/world.js';
import { FPS } from '../understory/bed.js';

const stride = HZ / FPS;
export const MAX_GAP = 4.5 * HZ;

export function bend(front, back, depth) {
  const strain = depth * (front - back) / 2;
  return { front, back, depth, strain, felt: (1 - depth) * front + Math.abs(strain) };
}

export class Skin {
  constructor(load, gap = load.ticks) {
    if (!Number.isInteger(gap) || gap < stride || gap > MAX_GAP) throw RangeError('Invalid delay');
    this.load = load;
    this.gap = gap;
    this.mass = 0;
    this.samples = new Float64Array(Math.ceil(MAX_GAP / stride) + 1);
    this.head = 0;
  }

  // Read the most recent pressure at a different delay, leaving the
  // material and all earlier pressures untouched.
  past(gap = this.gap) {
    const a = this.samples, n = a.length;
    const k = (this.head + n - 1 - Math.floor(gap / stride)) % n;
    return a[k] + (a[(k + n - 1) % n] - a[k]) * (gap % stride) / stride;
  }

  // The buffer is born empty. Only pressures experienced by the receiving
  // seed, after contact, can ever make it to the other side.
  press(front) {
    this.samples[this.head] = front;
    this.head = (this.head + 1) % this.samples.length;
    return bend(front, this.past(), 1 - Math.exp(-24 * this.mass));
  }
}

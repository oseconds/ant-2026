// These are camera positions selected after watching seed 2026. The film
// follows one lineage at the clock rate of the full view. No actor reads this.
import { WIDTH, HEIGHT, clamp } from '../../static/silk/world.js';

// Time, optical centre, field width. Hold the wide view from 207 to 219
// so that the abandoned and the replanted roots can be seen together.
const keys = [
  [0, 664, 77, 255], [7, 565, 221, 290], [16, 565, 221, 290],
  [24.5, 791, 81, 270], [59, 791, 81, 270], [82, 791, 90, 300],
  [100, 791, 90, 300], [103.8, 798, 102, 340], [109.8, 830, 194, 300],
  [115, 830, 194, 300], [123.5, 794, 354, 385], [147, 794, 354, 385],
  [179, 794, 354, 312], [192, 794, 354, 312],
  [199.6, 787, 406, 431], [207.3, 703, 441, 522], [219, 703, 441, 522],
  [243, 606, 527, 323], [266, 606, 527, 323], [309, 606, 527, 386],
  [335, 606, 527, 386], [345, 685, 503, 515], [360, 685, 503, 515]
];

export function frameAt(time) {
  const j = clamp(keys.findLastIndex(k => k[0] <= time), 0, keys.length - 2);
  const a = keys[j], b = keys[j + 1];
  const u = clamp((time - a[0]) / (b[0] - a[0]));
  const interpolate = i => a[i] + (b[i] - a[i]) * u * u * (3 - 2 * u);
  const w = interpolate(3), h = w * HEIGHT / WIDTH;
  return [clamp(interpolate(1) - w / 2, 0, WIDTH - w), clamp(interpolate(2) - h / 2, 0, HEIGHT - h), w, h];
}

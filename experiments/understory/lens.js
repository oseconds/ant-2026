import { frameAt } from '../loam/lens.js';

function ease(t, start, end) {
  const u = Math.min(1, Math.max(0, (t - start) / (end - start)));
  return u * u * u * (10 - 15 * u + 6 * u * u);
}

// Still for the three contacts in the lower right. Cross the unoccupied
// ground, linger at the edge of the group and open out after the first tap.
function crossing(time) {
  const u = ease(time, 1006, 1020);
  const arch = Math.sin(Math.PI * u);
  const v = ease(time, 1036, 1055);
  const w = 186 + 289 * arch + 216 * v;
  const cx = 1085 - 563 * u - 91 * v;
  const cy = 652 - 130 * u - 52 * arch - 51 * v;
  return [cx - w / 2, cy - w * 0.3, w, w * 0.6];
}

export function lens(take, time) {
  if (take.moving === 'crossing') return crossing(time);
  if (take.moving) return frameAt(time);
  return take.region;
}

// A second, more local pickup for the two flowers. In the wide shot
// the two pickups coincide. They are mixed at the same instant.
export function centre([x, y, w, h]) {
  const v = Math.min(1, 0.39 + 0.61 * (w - 186) / 216);
  return [x + w * (1 - v) / 2, y + h * (1 - v) / 2, w * v, h * v];
}

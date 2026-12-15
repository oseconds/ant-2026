// Observational cuts in world seconds, made after watching initial world 2026.
// Three fixed observations of precisely the same twelve seconds.
export const distances = {
  detail: [743, 263, 84, 50.4],
  seat: [691, 232, 184, 110.4],
  field: [0, 0, 1200, 720]
};

export const pieces = {
  ...Object.fromEntries(Object.keys(distances).map(name => [name, [[934, 946]]])),
  portrait: [[191,211],[361,366],[496,505],[560,570],[586,622]],
  left: [[590,610]],
  right: [[590,610]],
  ear: [[589,605]],
  wash: [[39,48],[60,67],[933,963]]
};
const ease = (t, lo, hi) => {
  const u = Math.max(0, Math.min(1, (t - lo) / (hi - lo)));
  return u * u * u * (10 + u * (6 * u - 15));
};
const glass = (x, y, w) => [x - w / 2, y - w * 8 / 9, w, w * 16 / 9];

export function frameAt(t, piece) {
  if (Object.hasOwn(distances, piece)) return distances[piece];
  if (piece === 'wash') {
    // Keep both footfalls at the same coordinates through two time cuts.
    // After the ink starts to sink, let the off-screen colony come into earshot.
    const width = 184 * (1200 / 184) ** ease(t, 942, 956.5);
    const part = (1200 - width) / (1200 - 184);
    return [691 * part, 232 * part, width, 0.6 * width];
  }
  if (piece === 'ear') return [141, 428, 295, 177];
  if (piece === 'left' || piece === 'right') return glass(232, 479, 222);
  const open = ease(t, 201, 211);
  const take = ease(t, 366, 496) - ease(t, 505, 560);
  const near = ease(t, 587, 596) - ease(t, 603, 615);
  const follow = ease(t, 604, 621);
  return glass(207 + 25 * open + 12 * take + 7 * near - 31 * follow,
    508 - 55 * open + 38 * near - 63 * follow, 226 + 62 * open - 61 * near + 21 * follow);
}

export const omit = r => r.call.id === 297 && r.call.use === 2 && r.site === 171;

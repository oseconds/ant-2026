// Camera paths chosen after observing the run. These coordinates affect
// framing and the pair of microphones only.
export const cuts = {
  verso: [[139, 150], [154, 161], [418, 429], [441, 466], [503, 529]],
  fork: [[508, 523], [544, 554]],
  inside: [[507, 518]],
  hollow: [[641, 685]]
};

const ease = (t, a, b) => {
  const x = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return x ** 3 * (10 + x * (6 * x - 15));
};
const vertical = (x, y, w) => [x - w / 2, y - w * 8 / 9, w, w * 16 / 9];

export function lens(t, name) {
  if (name === 'fork' && t >= 540) return [149, 347, 210, 210 * 670 / 1080];
  if (name === 'fork') return [201, 292, 316, 316 * 670 / 1080];
  if (name === 'hollow') return [723, 307, 140, 84];
  if (name === 'inside') return vertical(298, 394, 88);
  if (t < 440) return vertical(174, 415, 127);
  if (t < 500) {
    const lift = ease(t, 444, 448.5), back = ease(t, 448.5, 452);
    const pass = ease(t, 454.5, 459), rise = ease(t, 458, 464);
    return vertical(181 + 64 * lift - 26 * back + 72 * pass,
      429 - 44 * lift + 72 * back - 50 * rise, 143 + 18 * lift - 22 * rise);
  }
  const leave = ease(t, 517.5, 523.8), home = ease(t, 523, 528);
  return vertical(302 + 7 * leave - 71 * home, 400 + 34 * leave - 5 * home, 133 + 42 * leave);
}

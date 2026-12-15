// The first, wet wash still lasts eleven seconds. A much smaller residue
// persists where a pressure failed to find a living plant. It can move.
import { randomStream, clamp } from '../silk/world.js';
import { N } from '../aftersoil/paper.js';
import { plate } from '../aftersoil/plate.js';

const grain = new WeakMap();
function dry(answer) {
  if (grain.has(answer)) return grain.get(answer);
  const random = randomStream(answer.to.i * 3761);
  const mask = new Uint8ClampedArray(N * N);
  const angle = random() * Math.PI, cos = Math.cos(angle), sin = Math.sin(angle);
  for (let i = 0; i < mask.length; i++) {
    const x = i % N - (N - 1) / 2, y = Math.floor(i / N) - (N - 1) / 2;
    const d = Math.hypot(x + 1.6 * Math.sin(y * 0.45), 1.19 * y - Math.sin(x * 0.51));
    const grit = 0.29 + 1.39 * random() ** 3;
    mask[i] = 255 * grit * clamp((17 - d) / 10) * (1 + 0.27 * Math.sin(1.64 * x - y * 0.17));
  }
  const field = { mask, cos, sin, mobile: 0, age: 1 };
  grain.set(answer, field);
  return field;
}

export function residue(v) {
  const marks = [];
  function place(answer, n, size, amp) {
    if (amp < 0.004) return;
    marks.push({ ...dry(answer), event: { type: 'answer', link: answer, x: n.x, y: n.y, size, amp } });
  }
  for (const { answer, mass } of v.pores.values()) {
    const stain = (1 - Math.exp(-6 * mass)) * clamp((v.world.time - answer.at) / 6);
    place(answer, answer.to, 0.77, 0.18 * stain);
  }
  for (const [key, skin] of v.skins) {
    const n = v.bodies.get(key);
    place(skin.load.answer, n, 0.65, 0.22 * n.film.depth);
  }
  return marks;
}

// Only the drawing sees a copy of the petal displacement. The positions,
// growing roots and raw pressure in the moving world stay untouched.
export function print(canvas, world, lens) {
  const surface = Object.create(world);
  const draw = plate(canvas, surface, lens);
  return (portrait, frame) => {
    surface.sites = world.sites.map(site => {
      const pressure = frame?.sites.get(site.id)?.film;
      return pressure ? { ...site, tremor: pressure.felt } : site;
    });
    draw(portrait, frame ? frame.drops.concat(frame.marks) : []);
  };
}

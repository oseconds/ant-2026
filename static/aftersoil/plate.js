import { wash } from './wash.js';
import { roots } from '../section/root.js';
import { WIDTH, HEIGHT } from '../loam/world.js';
import { section } from '../section/ground.js';
import { herbarium } from '../section/flower.js';
import { prepareAnt } from '../section/ant.js';

const full = [0, 0, WIDTH, HEIGHT];

export function plate(canvas, world, lens, amount = 1.06) {
  const print = wash(amount);
  const g = canvas.getContext('2d', { alpha: false });
  const density = lens || Math.max(canvas.width, canvas.height) > 1300 ? 2 : 1;
  const soil = section(world, density), root = roots(world, lens ? 3 : density);
  const flower = herbarium(world.seed), ant = prepareAnt();
  return function draw(portrait = false, drops = []) {
    g.resetTransform();
    const view = lens?.(world.time);
    const [x, y, width, height] = view ?? full;
    if (portrait) {
      g.scale(canvas.width / height, canvas.height / width);
      g.translate(height, 0);
      g.rotate(Math.PI / 2);
    } else g.scale(canvas.width / width, canvas.height / height);
    g.translate(-x, -y);
    g.lineCap = g.lineJoin = 'round';
    g.drawImage(soil(), 0, 0, WIDTH, HEIGHT);
    if (amount) print(g, drops, view ?? full);
    root(g, view);
    const scale = canvas.width / (portrait ? height : width);
    for (const s of world.sites) if (s.mark && s.remains * s.mark.crown > 0.01) flower(g, s.mark, s, world.time, scale);
    for (const s of world.sites) if (s.seed) flower(g, s.seed, s, world.time, scale);
    for (const a of world.ants) {
      if (a.cargo) flower(g, a.cargo, null, world.time, scale, a);
      ant(g, a, world.time, scale);
    }
  };
}

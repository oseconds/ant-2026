import { WIDTH, HEIGHT } from '../loam/world.js';
import { NX, NY, cell } from '../loam/soil.js';
import { clamp, dot, layer, noise, randomStream, shade, stroke, TAU } from './ink.js';

const { sin, cos } = Math;

// One transparency made of clumps, broken mineral edges and inclusions.
// Its irregularities stay put as water passes through the same patch.
function dust(g, world, density) {
  const rand = randomStream(world.seed ^ 0x312bf8);
  const field = noise(rand), { grain } = world.soil;
  const { width, height } = g.canvas;
  const paper = g.createImageData(width, height);
  for (let py = 0, k = 0; py < height; py++) {
    for (let px = 0; px < width; px++, k += 4) {
      const x = px / density, y = py / density;
      const drift = field(x / 104, y / 91), silt = field(x / 24 + drift, y / 19);
      const u = x + silt * 7 + drift * 52, v = y + silt * 11 - drift * 21;
      const vein = field(u / 43, v / 32);
      const pulp = field(u / 6, v / 5);
      const fleck = field(u * 0.65, v * 0.77);
      const edge = Math.min(1, Math.abs(vein + 0.08 * pulp + fleck * 0.04) * 54);
      const tone = 225 + 16 * drift + 10 * silt + 11 * vein + 9 * pulp + 9 * fleck
        + 15 * (rand() - 0.5) - 5.5 * (1 - edge) - 12 * (x / WIDTH - 0.49) ** 2;
      const stain = silt * 0.4 + drift;
      paper.data[k] = tone + 9 + 3 * stain;
      paper.data[k + 1] = tone + 3;
      paper.data[k + 2] = tone - 11 - 7 * stain;
      paper.data[k + 3] = 255;
    }
  }
  g.putImageData(paper, 0, 0);
  g.scale(density, density);
  const silt = new Path2D(), light = new Path2D(), dark = new Path2D();
  for (let i = 0; i < 44000; i++) {
    const x = WIDTH * rand(), y = HEIGHT * rand();
    const clump = (field(x / 22, y / 20) + 0.5) * grain[cell(x, y)];
    if (rand() > 0.22 + clump) continue;
    const r = 0.12 + rand() ** 4 * (0.28 + clump * 1.95);
    const path = rand() < 0.4 ? light : rand() < 0.89 ? silt : dark;
    path.moveTo(x + r, y);
    for (let j = 0; j < 6; j++) {
      const a = (j + 1) * TAU / 6, q = r * (0.6 + rand() * 0.9);
      path.lineTo(x + q * cos(a), y + q * 0.87 * sin(a));
    }
  }
  for (const [path, color] of [[silt, '#38281335'], [light, '#fffff8a0'], [dark, '#2618119b']]) {
    g.fillStyle = color;
    g.fill(path);
  }
  for (let j = 0; j < 970; j++) {
    const x = WIDTH * rand(), y = HEIGHT * rand();
    const alpha = grain[cell(x, y)] * (rand() * 0.48 + rand() ** 3 * 0.7);
    const a = TAU * rand(), len = 1 + rand() ** 4 * 34;
    g.save();
    g.globalAlpha = alpha;
    g.translate(x, y);
    g.rotate(a);
    if (j % 4) {
      g.beginPath();
      g.moveTo(0, 0);
      g.bezierCurveTo(len * rand() * 0.58, (rand() - 0.5) * len * 0.38,
        len * 0.8, (rand() - 0.5) * len * 0.22, len, 0);
      stroke(g, '#4d331f', rand() * 0.67 + 0.11);
    } else {
      const r = 0.58 + rand() ** 5 * 4;
      shade(g, 0, 0, r * 5.6, r * 4, '#74361849');
      dot(g, 0, 0, r * 1.34, '#56341849', r);
      stroke(g, '#553323', 0.34);
      for (let k = 0; k < 8; k++) dot(g, (rand() - 0.5) * r * 2, (rand() - 0.5) * r * 1.3,
        (0.05 + rand() * 0.2) * r, '#382210a7');
    }
    g.restore();
  }
}

export function section(world, density) {
  const texture = layer(WIDTH * density, HEIGHT * density, false);
  dust(texture, world, density);
  const wash = layer(NX, NY);
  const plate = layer(WIDTH * density, HEIGHT * density, false);
  const fluid = wash.createImageData(NX, NY);
  plate.scale(density, density);
  let revision = -1;
  return () => {
    const current = Math.floor(world.tick / 12);
    if (revision === current) return plate.canvas;
    revision = current;
    const { water, food, grain, pores } = world.soil;
    for (let i = 0; i < NX * NY; i++) {
      const p = i * 4;
      fluid.data[p] = 103 + 42 * food[i] - 64 * water[i];
      fluid.data[p + 1] = 69 + 9 * water[i];
      fluid.data[p + 2] = 39 + 58 * water[i] - 36 * food[i];
      fluid.data[p + 3] = 4 + 50 * water[i] ** 2 + 18 * (grain[i] - 0.22) + 45 * pores[i];
    }
    wash.putImageData(fluid, 0, 0);
    plate.drawImage(texture.canvas, 0, 0, WIDTH, HEIGHT);
    plate.drawImage(wash.canvas, 0, 0, WIDTH, HEIGHT);

    // A stirred grain catches the light on its rim. No trail is traced.
    const traces = Array.from({ length: 6 }, () => new Path2D());
    for (const p of world.prints) {
      const k = Math.floor(clamp(1 - (world.time - p.at) / 17) ** 1.7 * 5);
      if (!k) continue;
      const dx = 0.96 * cos(p.theta), dy = 0.96 * sin(p.theta);
      const path = traces[k];
      path.moveTo(p.x - dx, p.y - dy);
      path.lineTo(p.x + dx, p.y + dy);
    }
    for (let j = 1; j < traces.length; j++) {
      plate.globalAlpha = j * 0.042;
      stroke(plate, '#57361c', 0.84, traces[j]);
      plate.translate(0.28, -0.73);
      stroke(plate, '#fffef0', 0.63, traces[j]);
      plate.translate(-0.28, 0.73);
    }
    plate.globalAlpha = 1;
    return plate.canvas;
  };
}

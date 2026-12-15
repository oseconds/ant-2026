// Herbarium thin-section flowers — preserves the exact backlit botanical plate
// craft of static/section/flower.js, aligning the four pigments 1:1 with the
// four acoustic material species and adding subtle sympathetic-resonance breath.
import { clamp, dot, layer, noise, print, randomStream, shade, stroke, TAU } from '../section/ink.js';

const { sin, cos, PI } = Math;

// 0: Terracotta / Clay-Wood, 1: Sage / Mica-Glass, 2: Plum / Silk-String, 3: Amber / Resin-Bell
export const PIGMENTS = [
  ['#45170dee', '#89352191', '#b8674759', '#95372098', '#551f14'],
  ['#201e16ed', '#60563b97', '#867e5c57', '#504d3586', '#362e22'],
  ['#281a18ea', '#76483c96', '#a7747151', '#64352986', '#43251b'],
  ['#4b2c0df4', '#92612b8e', '#cf9d4b51', '#9e641289', '#652e0b']
];

function petal(rand, pigment) {
  const g = layer(252, 294);
  g.translate(8, 147);
  const curl = rand() * 0.25 - 0.125, skew = rand() * 0.18 - 0.09;
  const phase = rand() * TAU, asym = 0.6 + rand() * 0.32;
  const tattered = 0.16 + rand() * 0.84;
  const cut = rand() * 1.7 - 0.85;
  const ripple = v => 0.035 * sin(v * 5.5 + phase) + 0.013 * sin(19 * v)
    + 0.008 * sin(46 * v + 7 * phase) + 0.004 * sin(90 * v + phase);
  function point(u, v) {
    const notch = tattered * 0.16 * Math.exp(-Math.abs(v - cut) * 31);
    const edge = 1 - 0.32 * v ** 4 + skew * v - notch + ripple(v) * tattered;
    const x = 201 * u * edge;
    const y = 201 * (v * u ** asym * (0.45 + 0.095 * sin(PI * (u - 0.06)))
      + curl * sin(u * 3.86) + 0.055 * u * sin(v * 4.65 + phase)
      + 0.013 * u * sin(7 * u + v * 10 + phase));
    return [x, y];
  }
  const skin = new Path2D();
  skin.moveTo(0, 0);
  for (let k = 1; k <= 70; k++) skin.lineTo(...point(k / 70, -1 + (rand() - 0.5) * 0.019));
  for (let k = 0; k <= 200; k++) {
    const v = (k - 100) / 100;
    const [x, y] = point(1 - (rand() - 0.5) * 0.015, v);
    skin.lineTo(x, y);
  }
  for (let k = 70; k >= 0; k--) skin.lineTo(...point(k / 70, 1 - (rand() - 0.5) * 0.017));
  skin.closePath();
  const colour = g.createLinearGradient(0, 0, 206, 0);
  for (const [i, t] of [0, 0.29, 0.73, 1].entries()) colour.addColorStop(t, pigment[i]);
  g.fillStyle = colour;
  g.fill(skin);
  stroke(g, pigment[4] + '83', 1.31, skin);
  g.clip(skin);
  stroke(g, pigment[4] + '21', 5.6, skin);
  g.lineCap = 'round';
  for (let i = 0; i < 144; i++) {
    const v = 2 * rand() - 1, reach = rand() < 0.64 ? 1 : 0.37 + 0.63 * rand();
    const heavy = i % 11 === 0;
    const line = new Path2D();
    line.moveTo(0, 0);
    const lean = rand() * 0.12 - 0.06;
    for (let j = 1; j <= 18; j++) {
      const u = reach * j / 18, q = v + lean * sin(PI * u);
      const [x, y] = point(u, q);
      line.lineTo(x, y + rand() * 0.92);
      if (heavy && rand() < 0.48 && u > 0.3) {
        const f = rand() > 0.5 ? 1 : -1;
        line.quadraticCurveTo(...point(u + 0.046, q + f * 0.074), ...point(u + 0.16, q + 0.082 * f));
        line.moveTo(x, y);
      }
    }
    const pale = i % 5 === 0;
    stroke(g, pale ? '#fff6d657' : pigment[4] + (heavy ? '79' : '44'),
      heavy ? 0.84 + rand() * 0.76 : 0.28 + rand() * 0.76, line);
    if (heavy) stroke(g, pigment[4] + '20', 3.1 + rand() * 8, line);
  }
  for (let j = 0; j < 350; j++) {
    const u = j < 120 ? 0.19 + rand() * 0.19 : rand();
    const [x, y] = point(u, 2 * rand() - 1);
    const r = 0.35 + 2.5 * rand() ** 5;
    dot(g, x, y, r, j % 4 ? pigment[4] + '63' : '#fff7cd96', r * 0.46, rand() * 1.5 - 0.75);
  }
  const fibres = g.getImageData(0, 0, 252, 294);
  const field = noise(rand);
  for (let y = 0, k = 0; y < 294; y++) {
    for (let x = 0; x < 252; x++, k += 4) {
      if (!fibres.data[k + 3]) continue;
      fibres.data[k + 3] *= 0.83 + 0.31 * field(x * 0.07, y * 0.17) + 0.51 * (rand() - 0.5);
    }
  }
  g.putImageData(fibres, 0, 0);
  return print(g.canvas);
}

function stamens(rand) {
  const g = layer(230, 230);
  g.translate(115, 115);
  shade(g, 0, 0, 94, 85, '#241812fa');
  dot(g, 0, 0, 37, '#39251acb', 31);
  for (let i = 0; i < 178; i++) {
    const a = rand() * TAU, d = 34 + 53 * rand() + 13 * sin(3 * a) + 9 * sin(7 * a);
    const x = d * cos(a), y = d * sin(a);
    g.beginPath();
    g.moveTo(16 * cos(a), 16 * sin(a));
    g.quadraticCurveTo(x * 0.6 + 11 * sin(a), y * 0.8, x, y);
    stroke(g, '#382119ad', 0.7 + rand() * 1.62);
    dot(g, x, y, 1.75 + 3.47 * rand(), rand() < 0.37 ? '#995b1ebd' : '#201810da',
      1.32 + rand() * 2.25, a + rand() * PI);
  }
  for (let j = 0; j < 146; j++) {
    const a = rand() * TAU, d = rand() * 47;
    dot(g, cos(a) * d, sin(a) * d, 0.6 + rand() * 2.32, j % 4 ? '#0f110eea' : '#edd399d9');
  }
  return print(g.canvas);
}

function husk(rand) {
  const g = layer(176, 108);
  g.translate(88, 54);
  g.scale(76, 76);
  const shell = new Path2D();
  shell.moveTo(-0.95, 0.19);
  shell.bezierCurveTo(-0.75, -0.46, 0.33, -0.89, 0.97, -0.24);
  shell.bezierCurveTo(1.01, 0.55, -0.73, 0.84, -0.95, 0.19);
  const pigment = g.createLinearGradient(0, -0.55, 0.16, 0.55);
  pigment.addColorStop(0, '#432515');
  pigment.addColorStop(0.37, '#ad7743');
  pigment.addColorStop(0.66, '#785029');
  pigment.addColorStop(1, '#321b0c');
  g.fillStyle = pigment;
  g.fill(shell);
  stroke(g, '#533019b0', 0.05, shell);
  g.clip(shell);
  for (let i = -9; i <= 9; i++) {
    const y = 0.109 * i + (rand() - 0.5) * 0.11;
    g.beginPath();
    g.moveTo(-0.94, 0.19);
    g.bezierCurveTo(-0.45, 0.61 * y + rand() * 0.13, 0.39, 0.57 * y, 0.98, -0.25);
    stroke(g, i % 3 ? '#37180eb6' : '#f7dfaab0', 0.027 * rand() + 0.008);
  }
  for (let j = 0; j < 1700; j++) {
    dot(g, 2 * rand() - 1, rand() * 1.12 - 0.56, rand() * 0.028,
      j % 3 ? '#f2dbac4a' : '#321b139e', 0.007, -0.12);
  }
  return print(g.canvas);
}

export function herbarium(seed) {
  const rand = randomStream(seed ^ 0x40e6a3);
  const petals = PIGMENTS.map(p => Array.from({ length: 3 }, () => petal(rand, p)));
  const core = Array.from({ length: 4 }, () => stamens(rand));
  const kernel = husk(rand);

  return function flower(g, p, site, now, scale, carrier) {
    const spent = site && !site.seed;
    const opacity = spent ? site.remains * (0.54 + 0.46 * p.crown) : 1;
    const pattern = (p.species ?? site?.species ?? 0) % petals.length;
    const age = clamp(p.crown * 1.8);
    const width = (0.91 + 0.26 * sin(p.phase * 5) + 0.31 * p.open) * Math.sqrt(8 / p.petals);
    const r = 1.7 + p.size * (0.49 * p.crown + 0.97 * p.open);
    const response = (site?.tremor ?? 0) + 0.42 * (site?.sympathyGlow ?? 0);
    const glow = clamp(site?.sympathyGlow ?? 0, 0, 1);
    const walk = carrier ? sin(carrier.stride * PI / 5) * 0.025 + 0.045 * carrier.turn : 0;

    g.save();
    g.translate(p.x, p.y);
    g.rotate(p.phase + walk);
    if (p.crown > 0.005) {
      // Subtle transmitted backlight halo when sympathetically singing.
      if (glow > 0.04 && !spent) {
        g.globalAlpha = glow * 0.34 * age;
        shade(g, 0, 0, r * 1.18, r * 1.18, '#fff7df88');
        g.globalAlpha = 1;
      }
      shade(g, 0, 0, r * 0.54, r * 0.52, '#432b163e');
      for (let j = p.petals - 1; j >= 0; j--) {
        const q = j * TAU / p.petals;
        const a = q + 0.18 * sin(10.8 * j + p.phase) + 0.09 * cos(2 * q - p.phase);
        const tilt = 0.96 + 0.19 * cos(q + p.phase) + 0.17 * sin(42 * j + p.id);
        const strain = response * Math.sin(34 * now + 2 * j + p.phase);
        const breath = glow * 0.032 * sin(4.5 * now + j * 0.9 + p.phase);
        const len = r * (tilt + strain * 0.041 + breath + walk * cos(q));
        const span = width * (0.78 + 0.25 * cos(7.8 * j + p.id) + 0.28 * p.open + 0.059 * strain + breath);
        g.save();
        g.rotate(a + 0.31 * (1 - p.open) * sin(j + p.phase) - walk * sin(q) + 0.034 * strain);
        g.globalAlpha = opacity * age * (0.82 + 0.18 * cos(q + p.phase));
        const k = len / 201, m = r * span / 201;
        petals[pattern][j % 3](g, -8 * k, -147 * m, 252 * k, 294 * m, scale);
        g.restore();
      }
      const disk = 3.8 + p.crown * 10.5 + 2.9 * p.nectar + 0.048 * r;
      g.globalAlpha = age * opacity;
      core[p.id % core.length](g, -disk, -disk, 2 * disk, 2 * disk, scale);
    }
    if (!spent) {
      g.globalAlpha = 1;
      const a = 1.43 + 4.67 * (1 - p.crown) ** 2 + p.fruit * 5.81;
      const k = a / 76;
      kernel(g, -88 * k, -54 * k, 176 * k, 108 * k, scale);
      if (p.coat > 0.02) {
        const x = -0.9 * a, y = 0.21 * a, sz = p.coat * a;
        dot(g, x, y, 0.35 * sz, '#b99f70e5', 0.27 * sz, -0.46);
        shade(g, x, y - 0.11 * sz, 0.39 * sz, 0.29 * sz, '#eedaaeef');
        for (let j = 0; j < 7; j++) dot(g, x + sz * 0.22 * sin(2.6 * j),
          y + sz * 0.17 * cos(8 * j), 0.043 * sz, '#5d391e77');
      }
    }
    g.restore();
  };
}

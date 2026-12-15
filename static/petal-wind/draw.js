// Living Hanji Botanical Renderer for Petal-Wind World (꽃잎바람)
// Preserves the fibrous hanji paper, veined translucent poppy petals, striped seed husks,
// and articulated ants of `section`, while adding living wind sway, cast canopy shade,
// ants walking beneath translucent swaying petals, and drifting pollen motes.

import { clamp, dot, layer, noise, print, randomStream, shade, stroke, TAU } from '../section/ink.js';
import { prepareAnt } from '../section/ant.js';
import { WIDTH, HEIGHT, NX, NY, cellIndex } from './world.js';

const { sin, cos, PI, hypot, max } = Math;

const PIGMENTS = [
  ['#45170dee', '#89352191', '#b8674759', '#95372098', '#551f14'], // 0: crimson poppy
  ['#201e16ed', '#60563b97', '#867e5c57', '#504d3586', '#362e22'], // 1: olive ochre
  ['#281a18ea', '#76483c96', '#a7747151', '#64352986', '#43251b'], // 2: umber rose
  ['#4b2c0df4', '#92612b8e', '#cf9d4b51', '#9e641289', '#652e0b'], // 3: amber gold
];

const POLLEN_COLORS = ['#edd292', '#d7be79', '#e6b89c', '#f5d276'];

// Hand-crafted veined translucent poppy petal plate (cached mip-pyramid at startup)
function buildPetalPlate(rand, pigment) {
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

  for (let i = 0; i < 120; i++) {
    const v = 2 * rand() - 1, reach = rand() < 0.64 ? 1 : 0.37 + 0.63 * rand();
    const heavy = i % 11 === 0;
    const line = new Path2D();
    line.moveTo(0, 0);
    const lean = rand() * 0.12 - 0.06;
    for (let j = 1; j <= 16; j++) {
      const u = reach * j / 16, q = v + lean * sin(PI * u);
      const [x, y] = point(u, q);
      line.lineTo(x, y + rand() * 0.9);
      if (heavy && rand() < 0.45 && u > 0.3) {
        const f = rand() > 0.5 ? 1 : -1;
        line.quadraticCurveTo(...point(u + 0.046, q + f * 0.074), ...point(u + 0.16, q + 0.082 * f));
        line.moveTo(x, y);
      }
    }
    const pale = i % 5 === 0;
    stroke(g, pale ? '#fff6d657' : pigment[4] + (heavy ? '79' : '44'),
      heavy ? 0.84 + rand() * 0.76 : 0.28 + rand() * 0.76, line);
    if (heavy) stroke(g, pigment[4] + '20', 3.1 + rand() * 7.5, line);
  }
  for (let j = 0; j < 280; j++) {
    const u = j < 100 ? 0.19 + rand() * 0.19 : rand();
    const [x, y] = point(u, 2 * rand() - 1);
    const r = 0.35 + 2.4 * rand() ** 5;
    dot(g, x, y, r, j % 4 ? pigment[4] + '63' : '#fff7cd96', r * 0.46, rand() * 1.5 - 0.75);
  }
  const fibres = g.getImageData(0, 0, 252, 294);
  const field = noise(rand);
  for (let y = 0, k = 0; y < 294; y++) {
    for (let x = 0; x < 252; x++, k += 4) {
      if (!fibres.data[k + 3]) continue;
      fibres.data[k + 3] *= 0.82 + 0.30 * field(x * 0.07, y * 0.17) + 0.45 * (rand() - 0.5);
    }
  }
  g.putImageData(fibres, 0, 0);
  return print(g.canvas);
}

function buildStamenPlate(rand) {
  const g = layer(230, 230);
  g.translate(115, 115);
  shade(g, 0, 0, 94, 85, '#241812f2');
  dot(g, 0, 0, 37, '#39251acb', 31);
  for (let i = 0; i < 165; i++) {
    const a = rand() * TAU, d = 34 + 52 * rand() + 12 * sin(3 * a) + 8 * sin(7 * a);
    const x = d * cos(a), y = d * sin(a);
    g.beginPath();
    g.moveTo(16 * cos(a), 16 * sin(a));
    g.quadraticCurveTo(x * 0.6 + 11 * sin(a), y * 0.8, x, y);
    stroke(g, '#382119ad', 0.7 + rand() * 1.55);
    dot(g, x, y, 1.75 + 3.4 * rand(), rand() < 0.38 ? '#b87a24cc' : '#201810da',
      1.32 + rand() * 2.2, a + rand() * PI);
  }
  for (let j = 0; j < 130; j++) {
    const a = rand() * TAU, d = rand() * 47;
    dot(g, cos(a) * d, sin(a) * d, 0.6 + rand() * 2.2, j % 4 ? '#0f110eea' : '#f2d99ad9');
  }
  return print(g.canvas);
}

function buildHuskPlate(rand) {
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
  for (let j = 0; j < 1300; j++) {
    dot(g, 2 * rand() - 1, rand() * 1.12 - 0.56, rand() * 0.028,
      j % 3 ? '#f2dbac4a' : '#321b139e', 0.007, -0.12);
  }
  return print(g.canvas);
}

// Fibrous hanji paper substrate (with persistent moisture & botanical stain washes)
function buildHanjiGround(world) {
  const texture = layer(WIDTH, HEIGHT, false);
  const rand = randomStream(world.seed ^ 0x312bf8);
  const field = noise(rand);
  const { grain } = world.soil;
  const paper = texture.createImageData(WIDTH, HEIGHT);

  for (let y = 0, k = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++, k += 4) {
      const drift = field(x / 104, y / 91), silt = field(x / 24 + drift, y / 19);
      const u = x + silt * 7 + drift * 52, v = y + silt * 11 - drift * 21;
      const vein = field(u / 43, v / 32);
      const pulp = field(u / 6, v / 5);
      const fleck = field(u * 0.65, v * 0.77);
      const edge = Math.min(1, Math.abs(vein + 0.08 * pulp + fleck * 0.04) * 54);
      const tone = 226 + 15 * drift + 10 * silt + 10 * vein + 8 * pulp + 8 * fleck
        + 13 * (rand() - 0.5) - 5.2 * (1 - edge) - 11 * (x / WIDTH - 0.49) ** 2;
      const stain = silt * 0.4 + drift;
      paper.data[k] = clamp(tone + 9 + 3 * stain, 0, 255);
      paper.data[k + 1] = clamp(tone + 3, 0, 255);
      paper.data[k + 2] = clamp(tone - 11 - 7 * stain, 0, 255);
      paper.data[k + 3] = 255;
    }
  }
  texture.putImageData(paper, 0, 0);

  const siltPath = new Path2D(), lightPath = new Path2D(), darkPath = new Path2D();
  for (let i = 0; i < 36000; i++) {
    const x = WIDTH * rand(), y = HEIGHT * rand();
    const clump = (field(x / 22, y / 20) + 0.5) * grain[cellIndex(x, y)];
    if (rand() > 0.22 + clump) continue;
    const r = 0.12 + rand() ** 4 * (0.28 + clump * 1.9);
    const path = rand() < 0.4 ? lightPath : rand() < 0.89 ? siltPath : darkPath;
    path.moveTo(x + r, y);
    for (let j = 0; j < 6; j++) {
      const a = (j + 1) * TAU / 6, q = r * (0.6 + rand() * 0.9);
      path.lineTo(x + q * cos(a), y + q * 0.87 * sin(a));
    }
  }
  for (const [path, color] of [[siltPath, '#38281332'], [lightPath, '#fffff898'], [darkPath, '#26181192']]) {
    texture.fillStyle = color;
    texture.fill(path);
  }
  // Long mulberry paper fibers & mineral inclusions
  for (let j = 0; j < 860; j++) {
    const x = WIDTH * rand(), y = HEIGHT * rand();
    const alpha = grain[cellIndex(x, y)] * (rand() * 0.45 + rand() ** 3 * 0.65);
    const a = TAU * rand(), len = 1.2 + rand() ** 4 * 34;
    texture.save();
    texture.globalAlpha = alpha;
    texture.translate(x, y);
    texture.rotate(a);
    if (j % 4) {
      texture.beginPath();
      texture.moveTo(0, 0);
      texture.bezierCurveTo(len * rand() * 0.58, (rand() - 0.5) * len * 0.36,
        len * 0.8, (rand() - 0.5) * len * 0.22, len, 0);
      stroke(texture, '#4d331f', rand() * 0.65 + 0.11);
    } else {
      const r = 0.55 + rand() ** 5 * 3.8;
      shade(texture, 0, 0, r * 5.2, r * 3.8, '#74361844');
      dot(texture, 0, 0, r * 1.3, '#56341844', r);
      stroke(texture, '#553323', 0.32);
    }
    texture.restore();
  }

  const wash = layer(NX, NY);
  const plate = layer(WIDTH, HEIGHT, false);
  const fluid = wash.createImageData(NX, NY);
  let rev = -1;

  return () => {
    const cur = Math.floor(world.tick / 12);
    if (rev === cur) return plate.canvas;
    rev = cur;
    const { water, food, grain: gr, pores, stain } = world.soil;
    for (let i = 0; i < NX * NY; i++) {
      const p = i * 4;
      const st = stain[i];
      fluid.data[p] = clamp(104 + 40 * food[i] - 60 * water[i] - 18 * st, 25, 190);
      fluid.data[p + 1] = clamp(70 + 8 * water[i] - 26 * st, 20, 150);
      fluid.data[p + 2] = clamp(40 + 54 * water[i] - 32 * food[i] - 15 * st, 15, 145);
      fluid.data[p + 3] = clamp(5 + 46 * water[i] ** 2 + 16 * (gr[i] - 0.22) + 38 * pores[i] + 58 * st, 0, 145);
    }
    wash.putImageData(fluid, 0, 0);
    plate.drawImage(texture.canvas, 0, 0, WIDTH, HEIGHT);
    plate.drawImage(wash.canvas, 0, 0, WIDTH, HEIGHT);

    // Subtle stirred-fiber footprints
    const traces = Array.from({ length: 6 }, () => new Path2D());
    for (const p of world.prints) {
      const k = Math.floor(clamp(1 - (world.time - p.at) / 18) ** 1.7 * 5);
      if (!k) continue;
      const dx = 0.96 * cos(p.theta), dy = 0.96 * sin(p.theta);
      traces[k].moveTo(p.x - dx, p.y - dy);
      traces[k].lineTo(p.x + dx, p.y + dy);
    }
    for (let j = 1; j < traces.length; j++) {
      plate.globalAlpha = j * 0.04;
      stroke(plate, '#57361c', 0.82, traces[j]);
      plate.translate(0.28, -0.72);
      stroke(plate, '#fffef0', 0.60, traces[j]);
      plate.translate(-0.28, 0.72);
    }
    plate.globalAlpha = 1;
    return plate.canvas;
  };
}

export function createPetalWindPainter(canvas, world) {
  const g = canvas.getContext('2d', { alpha: false });
  const ground = buildHanjiGround(world);
  const rand = randomStream(world.seed ^ 0x40e6a3);
  const petalPlates = PIGMENTS.map(p => Array.from({ length: 3 }, () => buildPetalPlate(rand, p)));
  const stamenPlates = Array.from({ length: 4 }, () => buildStamenPlate(rand));
  const huskPlate = buildHuskPlate(rand);
  const drawAntSprite = prepareAnt();

  // Ambient translucent air-motes for gentle wind-streamline legibility during gusts
  const airMotes = Array.from({ length: 28 }, () => ({
    x: rand() * WIDTH,
    y: rand() * HEIGHT,
    px: 0,
    py: 0,
    phase: rand() * TAU,
    alpha: 0.25 + rand() * 0.45,
  }));
  for (const m of airMotes) { m.px = m.x; m.py = m.y; }

  // Pre-seed deterministic delicate root hair geometry per arm
  const rootProfiles = new WeakMap();
  function getRootProfile(arm) {
    let p = rootProfiles.get(arm);
    if (p) return p;
    const r = randomStream((arm.id * 17971) ^ world.seed);
    const hairs = [];
    for (let d = 6; d < arm.limit; d += 3.2 + r() * 5.2) {
      const side = r() < 0.5 ? -1 : 1;
      const len = 3.5 + r() * 9.5 + (r() < 0.2 ? 12 * r() : 0);
      hairs.push({ d, side, len, ang: side * (0.48 + r() * 0.72), curve: (r() - 0.5) * 0.45 });
    }
    p = { phase: r() * TAU, hairs };
    rootProfiles.set(arm, p);
    return p;
  }

  function drawRoots() {
    const pulseByArm = new Map();
    for (const p of world.pulses) pulseByArm.set(p.armId, p);

    for (const f of world.flowers) {
      const old = f.stage === 'spent';
      const alpha = old ? f.remains ** 0.72 * 0.72 : 0.86;
      const tone = old ? '#724c2e' : '#3d2818';

      for (const arm of f.arms) {
        if (arm.length < 4) continue;
        const prof = getRootProfile(arm);
        const pulse = pulseByArm.get(arm.id);
        const front = pulse ? pulse.s * (pulse.end - world.time) / max(0.01, pulse.end - pulse.at) : -999;

        const pts = [];
        const segs = max(5, Math.ceil(arm.length / 6));
        for (let k = 0; k <= segs; k++) {
          const s = (k / segs) * arm.length;
          const pt = world.rootPoint(arm, s);
          let bend = (0.55 * sin(s * 0.36 + prof.phase) + 0.28 * sin(s * 0.17)) * clamp(s / 12);
          if (pulse) {
            const q = (s - front) / 8.5;
            bend += Math.exp(-0.55 * q * q) * sin(1.9 * q) * 5.2 * pulse.amp * clamp(s / 6);
          }
          pts.push([pt.x - sin(pt.angle) * bend, pt.y + cos(pt.angle) * bend, pt.angle]);
        }

        g.save();
        g.globalAlpha = alpha;
        // Soft root shadow halo + main fibrous stem
        g.beginPath();
        g.moveTo(pts[0][0], pts[0][1]);
        for (let k = 1; k < pts.length; k++) g.lineTo(pts[k][0], pts[k][1]);
        stroke(g, tone + '24', 2.4);
        stroke(g, tone + 'bf', old ? 0.75 : 1.02);

        // Pale sheath rim highlight
        g.beginPath();
        g.moveTo(pts[0][0] + 0.4, pts[0][1] - 0.4);
        for (let k = 1; k < pts.length; k++) g.lineTo(pts[k][0] + 0.4, pts[k][1] - 0.4);
        stroke(g, '#ffedc688', 0.34);

        // Lateral root hairs
        g.beginPath();
        for (const h of prof.hairs) {
          if (h.d > arm.length) break;
          const grow = clamp((arm.length - h.d) / 14);
          const pt = world.rootPoint(arm, h.d);
          const a = pt.angle + h.ang;
          const ex = pt.x + cos(a) * h.len * grow;
          const ey = pt.y + sin(a) * h.len * grow;
          const cx = pt.x + cos(a + h.curve) * h.len * 0.55 * grow;
          const cy = pt.y + sin(a + h.curve) * h.len * 0.55 * grow;
          g.moveTo(pt.x, pt.y);
          g.quadraticCurveTo(cx, cy, ex, ey);
        }
        stroke(g, tone + '96', 0.46);
        g.restore();
      }
    }
  }

  function drawCanopyShadows() {
    // Soft translucent shadows cast onto the hanji BELOW ants — shifting smoothly as petals sway!
    for (const f of world.flowers) {
      if (f.crown < 0.05) continue;
      const r = 10 + f.size * (0.42 * f.crown + 0.78 * f.open);
      const sx = f.x + f.swayX * 0.55 + 4;
      const sy = f.y + f.swayY * 0.55 + 6;
      const op = f.stage === 'spent' ? f.remains * 0.22 : (0.16 + 0.22 * f.open);
      g.save();
      g.globalAlpha = op;
      shade(g, sx, sy, r * 0.92, r * 0.84, '#3a241485');
      g.restore();
    }
  }

  function drawSeed(s, scale) {
    g.save();
    g.translate(s.x, s.y);
    // Subtle glistening dew/pressure halo when a seed swells right before germination!
    if (s.pressure > 0.25 && !s.carriedBy) {
      const pulse = 0.7 + 0.3 * sin(world.time * 5.2 + s.id);
      const haloR = (8 + s.pressure * 16) * s.mass;
      g.globalAlpha = clamp((s.pressure - 0.25) * 0.75) * pulse;
      shade(g, 0, 0, haloR, haloR * 0.9, '#6e522e68');
      g.globalAlpha = 1;
    }
    g.rotate(s.angle);
    const sz = (5.4 + s.mass * 2.4 + s.pressure * 1.9);
    const k = sz / 76;
    // Soft contact shadow directly under husk
    shade(g, 0.9, 1.4, sz * 1.05, sz * 0.65, '#2b1b0f4d');
    huskPlate(g, -88 * k, -54 * k, 176 * k, 108 * k, scale);
    if (s.coat > 0.1) {
      const cx = -0.88 * sz, cy = 0.20 * sz, csz = s.coat * sz * 0.9;
      dot(g, cx, cy, 0.34 * csz, '#b99f70dc', 0.26 * csz, -0.45);
      shade(g, cx, cy - 0.1 * csz, 0.38 * csz, 0.28 * csz, '#eedaaee2');
    }
    g.restore();
  }

  function drawSwayingFlower(f, scale) {
    if (f.crown < 0.015) return;
    const spent = f.stage === 'spent';
    const baseOpacity = spent
      ? f.remains * (0.48 + 0.42 * f.crown)
      : clamp(f.crown * 1.6) * (1 - f.brittle * 0.28);

    const r = 2.4 + f.size * (0.44 * f.crown + 0.96 * f.open);
    const width = (0.90 + 0.24 * sin(f.phase * 5) + 0.30 * f.open - 0.22 * f.brittle) * Math.sqrt(8 / f.petals);
    const swayDist = hypot(f.swayX, f.swayY);
    const swayAngle = Math.atan2(f.swayY, f.swayX);

    g.save();
    // Stem connects grounded root base (f.x, f.y) to swaying translucent crown (f.x + swayX, f.y + swayY)!
    if (!spent && swayDist > 1.2) {
      g.beginPath();
      g.moveTo(f.x, f.y);
      g.quadraticCurveTo(f.x + f.swayX * 0.35, f.y + f.swayY * 0.35, f.x + f.swayX, f.y + f.swayY);
      stroke(g, '#40291866', 1.45);
    }

    g.translate(f.x + f.swayX, f.y + f.swayY);
    // Gentle rotational twist as the wind pushes one edge of the petals
    const windTwist = 0.012 * (f.swayX * cos(f.phase) - f.swayY * sin(f.phase));
    g.rotate(f.phase + windTwist);

    const pat = f.pigment % petalPlates.length;
    for (let j = f.petals - 1; j >= 0; j--) {
      const q = (j * TAU) / f.petals;
      const a = q + 0.17 * sin(10.8 * j + f.phase) + 0.08 * cos(2 * q - f.phase);
      // Individual petal bends & stretches slightly along the wind direction + edge flutter!
      const alignWind = swayDist > 0.2 ? cos((a + f.phase) - swayAngle) : 0;
      const flutterWave = (f.flutter * 0.048 + f.tremor * 0.065) * sin(world.time * (14 + j * 1.9) + f.phase * 2);
      const tilt = 0.95 + 0.18 * cos(q + f.phase) + 0.14 * sin(42 * j + f.id);
      const len = r * (tilt + alignWind * swayDist * 0.0045 + flutterWave);
      const span = width * (0.78 + 0.24 * cos(7.8 * j + f.id) + 0.26 * f.open + flutterWave * 0.9);

      g.save();
      const foldAngle = a + 0.30 * (1 - f.open) * sin(j + f.phase) - alignWind * swayDist * 0.003 + flutterWave * 0.7;
      g.rotate(foldAngle);
      g.globalAlpha = baseOpacity * (0.78 + 0.18 * cos(q + f.phase));
      const k = len / 201, m = (r * span) / 201;
      petalPlates[pat][j % 3](g, -8 * k, -147 * m, 252 * k, 294 * m, scale);
      g.restore();
    }

    // Stamen core — glows subtly warm when fertilized/trembling!
    const disk = 3.8 + f.crown * 10.2 + 2.8 * f.nectar + 0.045 * r;
    g.globalAlpha = baseOpacity;
    stamenPlates[f.id % stamenPlates.length](g, -disk, -disk, 2 * disk, 2 * disk, scale);
    if (!spent && (f.fruit > 0.35 || f.tremor > 0.18)) {
      g.globalAlpha = clamp(f.fruit * 0.38 + f.tremor * 0.45, 0, 0.72);
      shade(g, 0, 0, disk * 0.95, disk * 0.95, '#f2cc7896');
    }
    g.restore();
  }

  function drawPollensAndWind() {
    // 1. Real drifting golden/ochre pollen motes riding the wind!
    for (const p of world.pollens) {
      const lifeFade = p.age < 0.35 ? p.age / 0.35 : clamp((p.life - p.age) / 1.1);
      const col = POLLEN_COLORS[p.pigment % POLLEN_COLORS.length];
      g.save();
      g.globalAlpha = lifeFade * 0.78;
      shade(g, p.x, p.y, p.size * 3.8, p.size * 3.8, col + '58');
      dot(g, p.x, p.y, p.size, col, p.size * 0.85, p.shimmer);
      g.restore();
    }

    // 2. Ultra-delicate translucent wind-dust gossamer traces (visible ONLY when wind blows!)
    for (const m of airMotes) {
      const w = world.windAt(m.x, m.y);
      m.px = m.x;
      m.py = m.y;
      m.x += w.wx * 1.45;
      m.y += w.wy * 1.45;
      if (m.x < -10) { m.x = WIDTH + 10; m.px = m.x; }
      if (m.x > WIDTH + 10) { m.x = -10; m.px = m.x; }
      if (m.y < -10) { m.y = HEIGHT + 10; m.py = m.y; }
      if (m.y > HEIGHT + 10) { m.y = -10; m.py = m.y; }

      if (w.speed > 0.68) {
        const vis = clamp((w.speed - 0.68) * 0.42, 0, 0.28) * m.alpha;
        g.save();
        g.globalAlpha = vis;
        g.beginPath();
        g.moveTo(m.px - w.wx * 8, m.py - w.wy * 8);
        g.lineTo(m.x, m.y);
        stroke(g, '#fff9e6', 0.75);
        g.restore();
      }
    }
  }

  return function draw(opts = {}) {
    const scale = canvas.width / WIDTH;
    g.resetTransform();
    g.scale(canvas.width / WIDTH, canvas.height / HEIGHT);
    g.lineCap = g.lineJoin = 'round';

    // 1. Fibrous hanji paper + moisture/stain washes + fading footprints
    g.drawImage(ground(), 0, 0, WIDTH, HEIGHT);

    // 2. Branching roots (visibly flexing on pluck!)
    drawRoots();

    // 3. Soft cast shadows of swaying flowers ON the hanji
    drawCanopyShadows();

    // 4. Resting seeds on the hanji
    for (const s of world.seeds) {
      if (!s.carriedBy) drawSeed(s, scale);
    }

    // 5. Ants walking across fibers (and physically passing UNDER translucent swaying canopies!)
    for (const a of world.ants) {
      // Optional ultra-delicate sensory halo around witness ant ONLY when in explicit Ant's-Ear lens mode
      if (opts.showWitness && a.id === world.focusAntId) {
        g.save();
        g.globalAlpha = 0.22 + 0.14 * sin(world.time * 2.8);
        shade(g, a.x, a.y, 26, 26, '#c69a5242');
        g.restore();
      }
      if (a.cargo) drawSeed(a.cargo, scale);
      drawAntSprite(g, a, world.time, scale);
      // Faint golden pollen dusting on ant's back after visiting a flower!
      if (a.pollenDust && a.pollenDust.amount > 0.12) {
        const col = POLLEN_COLORS[a.pollenDust.pigment % POLLEN_COLORS.length];
        g.save();
        g.globalAlpha = clamp(a.pollenDust.amount * 0.85);
        dot(g, a.x + cos(a.theta) * 2.2, a.y + sin(a.theta) * 2.2, 1.55, col, 1.2, a.theta);
        g.restore();
      }
    }

    // 6. Living swaying translucent flowers ON TOP of ants!
    for (const f of world.flowers) drawSwayingFlower(f, scale);

    // 7. Drifting pollen motes & subtle gust air-wisps
    drawPollensAndWind();
  };
}

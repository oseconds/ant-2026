import { along, clamp, tiredness, HEIGHT, randomStream, WIDTH } from './world.js';

const { sin, cos, PI, exp } = Math, TAU = 2 * PI;
function layer(w, h, scale = 2) {
  const c = document.createElement('canvas');
  c.width = w * scale;
  c.height = h * scale;
  const g = c.getContext('2d');
  g.scale(scale, scale);
  return g;
}

function dot(g, x, y, r, colour) {
  g.fillStyle = colour;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}

function halo(g, x, y, r, rgb, a) {
  const gradient = g.createRadialGradient(x, y, 0, x, y, r);
  gradient.addColorStop(0, 'rgba(' + rgb + ',' + a + ')');
  gradient.addColorStop(0.36, 'rgba(' + rgb + ',' + a * 0.42 + ')');
  gradient.addColorStop(1, 'rgba(' + rgb + ',0)');
  g.fillStyle = gradient;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

function line(g, colour, weight) {
  g.strokeStyle = colour;
  g.lineWidth = weight;
  g.stroke();
}

// The ground is a seeded, motionless ink wash. Only shells, silk and ants emit light.
function ground(world) {
  const g = layer(WIDTH, HEIGHT), rand = randomStream(world.seed + 4201);
  g.fillStyle = '#041016';
  g.fillRect(0, 0, WIDTH, HEIGHT);
  for (const p of world.pods) {
    halo(g, p.x, p.y, p.r * 7.6, '6,62,67', 0.5);
    // Local contour lines are faint enough to sit below even the thinnest single strand.
    for (let i = 0; i < 22; i++) {
      const d = p.r * (1.1 + i * 0.16);
      g.beginPath();
      for (let j = 0; j <= 160; j++) {
        const u = j / 160 * TAU;
        const r = d * (1 + 0.12 * sin(u * 3 + d * 0.025 + p.phase) + 0.09 * cos(u * 5 - d * 0.03)
          + 0.034 * sin(13 * u + p.phase));
        g.lineTo(p.x + cos(u) * r, p.y + sin(u) * r * 0.92);
      }
      line(g, 'rgba(63,151,148,' + (0.125 * (1 - i / 22)) + ')', 0.67);
    }
  }
  for (let i = 0; i < 47000; i++) {
    const v = rand();
    g.fillStyle = v > 0.985 ? '#b6f2df55' : v > 0.4 ? '#7bd3c218' : '#00071244';
    g.fillRect(rand() * WIDTH, rand() * HEIGHT, 0.4 + v, 0.5 + v * 0.55);
  }
  return g.canvas;
}

// Draw each seed as an individual rosette. Cache the many fine radial filaments.
function shell(p) {
  const g = layer(148, 148, 3), rand = randomStream(Math.floor(p.phase * 10000));
  g.translate(74, 74);
  g.rotate(p.phase);
  const n = 5 + Math.floor(rand() * 8), r = p.r;
  halo(g, 0, 0, r * 2, '40,209,177', 0.31);
  dot(g, 0, 0, r * 0.91, '#062328');
  const radius = a => r * (1 + 0.12 * cos(a * n) + 0.045 * sin(a * 3 + p.phase));
  for (let i = 0; i < 200; i++) {
    const a = TAU * i / 200, d = radius(a) * (0.9 + rand() * 0.27);
    g.beginPath();
    g.moveTo(cos(a) * r * 0.2, sin(a) * r * 0.2);
    g.quadraticCurveTo(cos(a - 0.37) * d * 0.78, sin(a - 0.37) * d * 0.78, cos(a) * d, sin(a) * d);
    line(g, i % 5 ? '#6fe3c32d' : '#a7ffe678', 0.49);
    if (rand() < 0.29) dot(g, cos(a) * d, sin(a) * d, rand() * 0.97 + 0.19, '#a1ffdfaa');
  }
  for (let i = 0; i < 13; i++) {
    g.beginPath();
    for (let j = 0; j <= 156; j++) {
      const a = j / 156 * TAU;
      const d = radius(a + i * 0.034) * (1.03 - i * 0.06);
      g.lineTo(cos(a) * d, sin(a) * d);
    }
    line(g, i % 5 ? '#64ebc64a' : '#baffdfba', 0.61);
  }
  dot(g, 0, 0, r * 0.4, '#07262b');
  for (let i = 0; i < 31; i++) {
    const d = r * (0.18 + i * 0.007), a = i * 2.399;
    dot(g, d * cos(a), d * sin(a), 0.39 + rand() * 0.51, '#92efcdad');
  }
  return g.canvas;
}

function seed(g, p, now, fatigue, sprite) {
  const tired = fatigue ? tiredness(p) : 0;
  const radius = 74 * (1 + 0.024 * sin(now * 1.37 + p.phase) + p.heat * 0.08);
  g.save();
  g.globalAlpha = 1 - 0.48 * tired;
  g.drawImage(sprite, p.x - radius, p.y - radius, radius * 2, radius * 2);
  g.restore();
  if (tired > 0) {
    halo(g, p.x, p.y, p.r * 1.7, '253,85,43', 0.4 * tired);
    g.beginPath();
    g.arc(p.x, p.y, p.r * 0.46, -PI / 2, TAU * tired - PI / 2);
    line(g, '#ff9660', 1.35);
  }
  if (p.heat > 0.01) halo(g, p.x, p.y, p.r * 1.8, '109,255,221', p.heat * 0.43);
  dot(g, p.x, p.y, 1.6 + p.r * 0.06 + p.heat, tired > 0.5 ? '#ffb07b' : '#defff0');
}

function strand(t) {
  const paths = [], rand = randomStream(t.id * 2987);
  for (let j = 0; j < 22; j++) {
    const path = new Path2D(), a = rand() * TAU, b = 0.6 + rand() * 1.4;
    const depth = (0.2 + rand()) * (j < 7 ? 5 : 10);
    t.points.forEach((p, i, ps) => {
      const before = ps[Math.max(i - 1, 0)], after = ps[Math.min(i + 1, ps.length - 1)];
      const u = p.s / t.length, theta = Math.atan2(after.y - before.y, after.x - before.x);
      const offset = depth * sin(u * PI) * sin(u * TAU * b + a);
      path.lineTo(p.x - sin(theta) * offset, p.y + cos(theta) * offset);
    });
    paths.push(path);
  }
  return paths;
}

function silk(g, t, paths, now) {
  const alpha = clamp(t.life / 8) * clamp((now - t.born) * 5);
  g.globalAlpha = alpha;
  g.lineWidth = 0.61;
  for (let i = 0; i < 4 + 3 * t.fibres; i++) {
    g.strokeStyle = i === 0 ? '#b5fff9bb' : i % 3 ? '#6fc7ea60' : '#3dc9bd63';
    g.stroke(paths[i]);
  }
  const shine = Math.exp(-4 * (now - t.last));
  if (shine > 0.01) {
    g.globalAlpha *= shine;
    g.lineWidth = 1.2;
    g.strokeStyle = '#ffdf8c';
    g.stroke(paths[0]);
  }
  g.globalAlpha = 1;
}

function wave(g, w, now) {
  const t = w.thread;
  const s = w.s + (now - w.at) * t.speed * w.dir;
  const p = along(t, s), size = 0.6 + 2.2 * w.amp;
  g.globalAlpha = clamp(0.18 + 1.45 * w.amp);
  g.beginPath();
  for (let i = 0; i < 7; i++) {
    const q = along(t, s - i * 3.5 * w.dir);
    g.lineTo(q.x, q.y);
  }
  line(g, '#fff3ae8c', size);
  halo(g, p.x, p.y, size * 8, '255,196,79', 0.7);
  dot(g, p.x, p.y, size, '#fff7bf');
  g.globalAlpha = 1;
}

function legs(g, a) {
  g.beginPath();
  // Alternating tripods. The stroke is driven by distance actually walked.
  for (const side of [-1, 1]) {
    for (let j = -1; j <= 1; j++) {
      const phase = a.stride * 0.65 + (j === 0 ? PI : 0) + side * PI / 2;
      const swing = 2.3 * sin(phase), lift = Math.max(0, cos(phase));
      g.moveTo(j * 1.6, 0);
      g.lineTo(j * 3.7 + swing, side * (4.4 - lift));
      g.lineTo(j * 8.5 - 1.5 + swing, side * (8 - lift * 1.8 - Math.abs(j)));
    }
    g.moveTo(6, side);
    g.lineTo(10, side * (3 + sin(a.stride * 0.21 + side)));
    g.lineTo(13, side * 4.6);
  }
  line(g, '#271410', 1.85);
  line(g, '#ffbc74', 0.97);
}

function ant(g, a, awake) {
  g.save();
  g.translate(a.x, a.y);
  g.rotate(a.theta);
  g.scale(a.size, a.size);
  if (!awake) g.globalAlpha = 0.52;
  halo(g, 0, 0, 20, '1,6,9', 0.89);
  legs(g, a);
  for (const [x, rx, ry] of [[-6.2, 4.7, 3.3], [0.45, 2.9, 1.94], [5.4, 2.97, 2.64]]) {
    g.beginPath();
    g.ellipse(x, 0, rx, ry, 0, 0, TAU);
    g.fillStyle = x > 0 ? '#ffae57' : '#fa702e';
    g.fill();
    line(g, '#4f1e0e', 1);
    g.beginPath();
    g.ellipse(x + 0.3, -ry * 0.33, rx * 0.69, ry * 0.37, 0, 0, TAU);
    g.fillStyle = '#ffe69c';
    g.fill();
  }
  for (const side of [-1, 1]) dot(g, 6.1, side * 1.75, 0.62, '#29170f');
  g.restore();
}

function ripple(g, r, now) {
  const age = now - r.at, size = (r.kind === 'pod' ? 38 : 23) + r.amp * 45;
  g.globalAlpha = clamp(r.amp * 1.4) * (1 - age / 1.6) ** 2;
  g.beginPath();
  g.arc(r.x, r.y, 3 + size * (1 - exp(-1.45 * age)), 0, TAU);
  line(g, r.kind === 'pod' ? '#90ffe3' : r.kind === 'cut' ? '#ff683e' : '#ffeab4', 1);
  g.globalAlpha = 1;
}

export function painter(canvas, world) {
  const g = canvas.getContext('2d', { alpha: false });
  const floor = ground(world);
  const seeds = world.pods.map(shell), paths = new WeakMap();
  return function paint(portrait = false) {
    g.resetTransform();
    g.scale(canvas.width / (portrait ? HEIGHT : WIDTH), canvas.height / (portrait ? WIDTH : HEIGHT));
    if (portrait) {
      g.translate(HEIGHT, 0);
      g.rotate(PI / 2);
    }
    g.drawImage(floor, 0, 0, WIDTH, HEIGHT);
    g.lineCap = g.lineJoin = 'round';
    const now = world.time;
    for (const t of world.threads) {
      if (!paths.has(t)) paths.set(t, strand(t));
      silk(g, t, paths.get(t), now);
    }
    g.setLineDash([1.5, 2.5]);
    for (const a of world.ants) {
      g.beginPath();
      for (const p of a.path) g.lineTo(p.x, p.y);
      g.lineTo(a.x, a.y);
      line(g, world.awake ? '#ffa86293' : '#ffa86230', 0.86);
    }
    g.setLineDash([]);
    for (const p of world.pods) seed(g, p, now, world.fatigue && world.listening, seeds[p.id]);
    for (const w of world.waves) wave(g, w, now);
    for (const r of world.rings) ripple(g, r, now);
    for (const a of world.ants) ant(g, a, world.awake);
  };
}

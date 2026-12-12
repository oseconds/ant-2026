import { WIDTH, HEIGHT, clamp, randomStream } from '../silk/world.js';
import { NX, NY } from './soil.js';
import { atTip, onRoot } from './root.js';

const { PI, sin, cos } = Math, TAU = 2 * PI;

function layer(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d');
}

function ink(g, colour, width, path) {
  g.lineWidth = width;
  g.strokeStyle = colour;
  if (path) g.stroke(path);
  else g.stroke();
}

function bead(g, x, y, r, colour) {
  g.fillStyle = colour;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}

function glow(g, x, y, r, colour) {
  const gradient = g.createRadialGradient(x, y, 0, x, y, r);
  gradient.addColorStop(0, colour);
  gradient.addColorStop(1, colour.slice(0, 7) + '00');
  g.fillStyle = gradient;
  g.fillRect(x - r, y - r, 2 * r, 2 * r);
}

function bed(world, scale) {
  const texture = layer(WIDTH * scale, HEIGHT * scale);
  const rand = randomStream(world.seed ^ 728100);
  texture.scale(scale, scale);
  for (let i = 0; i < 105000; i++) {
    const x = rand() * WIDTH, y = rand() * HEIGHT, u = rand();
    if (u < 0.989) {
      texture.fillStyle = u < 0.55 ? '#02091155' : u < 0.89 ? '#649b951b' : '#b5b38b27';
      texture.fillRect(x, y, 0.4 + u, 0.45 + u * 0.43);
    } else {
      const r = 0.55 + 2.4 * rand() ** 5, a = rand() * TAU;
      texture.beginPath();
      texture.ellipse(x, y, r * 1.3, r * 0.71, a, 0, TAU);
      texture.fillStyle = '#00050a88';
      texture.fill();
      texture.beginPath();
      texture.ellipse(x, y, r * 1.3, r * 0.71, a, PI - a, PI * 1.75 - a);
      ink(texture, rand() < 0.75 ? '#b99b6c5e' : '#96cdc47a', 0.74);
    }
  }
  const field = layer(NX, NY), img = field.createImageData(NX, NY);
  return background => {
    const { water, food, pores, grain } = world.soil;
    for (let i = 0; i < NX * NY; i++) {
      const w = water[i], h = grain[i], r = food[i], p = pores[i];
      img.data[4 * i] = 4 + 11 * r + 24 * p + 3 * h - 5 * w;
      img.data[4 * i + 1] = 9 + 19 * w + 11 * h + 16 * p;
      img.data[4 * i + 2] = 13 + 23 * w + 8 * h - 3 * p;
      img.data[4 * i + 3] = 255;
    }
    field.putImageData(img, 0, 0);
    background.drawImage(field.canvas, 0, 0, WIDTH, HEIGHT);
    background.drawImage(texture.canvas, 0, 0, WIDTH, HEIGHT);
    background.lineCap = 'round';
    const prints = Array.from({ length: 20 }, () => new Path2D());
    for (const p of world.prints) {
      const strength = clamp(1 - (world.time - p.at) / 24);
      const dx = 1.65 * cos(p.theta), dy = 1.65 * sin(p.theta);
      const bucket = Math.floor(strength ** 2 * (0.25 + pores[p.i] * 0.41) * 15);
      if (!bucket) continue;
      const path = prints[bucket + (water[p.i] > 0.34 ? 10 : 0)];
      path.moveTo(p.x - dx, p.y - dy);
      path.lineTo(p.x + dx, p.y + dy);
    }
    for (let j = 0; j < prints.length; j++) {
      background.globalAlpha = (j % 10) / 15;
      ink(background, '#010906', 1.98, prints[j]);
      ink(background, j >= 10 ? '#96c3ab' : '#c89262', 0.81, prints[j]);
    }
    background.globalAlpha = 1;
  };
}

// Small hairs around the primary roots are etched texture. The primary
// polylines and the travelling impulses use exactly the contact geometry.
function etch(s) {
  const thread = new Path2D(), hairs = new Path2D(), tips = new Path2D();
  for (let i = 0; i < s.arms.length; i++) {
    const a = s.arms[i], rand = randomStream(s.id * 3781 + i * 2357);
    thread.moveTo(s.x, s.y);
    for (const p of a.points) thread.lineTo(p.x, p.y);
    const tip = atTip(a);
    thread.lineTo(tip.x, tip.y);
    tips.moveTo(tip.x + 1, tip.y);
    tips.arc(tip.x, tip.y, 0.88, 0, TAU);
    for (let t = 3; t < a.length; t += 1.8 + 2.6 * rand()) {
      const p = onRoot(a, t), q = onRoot(a, t - 1);
      const angle = Math.atan2(p.y - q.y, p.x - q.x);
      const side = rand() > 0.5 ? -1 : 1, b = angle + side * (0.44 + 0.72 * rand());
      const k = (3 + 26 * rand() ** 3) * clamp((a.length - t) / 15) * clamp(t / 23);
      const ex = p.x + cos(b) * k, ey = p.y + sin(b) * k;
      hairs.moveTo(p.x, p.y);
      hairs.quadraticCurveTo(p.x + 0.47 * cos(angle) * k, p.y + 0.47 * sin(angle) * k, ex, ey);
      const fork = b - 0.74 * side;
      hairs.lineTo(ex + k * 0.44 * cos(fork), ey + k * 0.44 * sin(fork));
      hairs.moveTo(ex, ey);
      hairs.lineTo(ex + k * 0.3 * cos(b + 0.4 * side), ey + k * 0.3 * sin(b + 0.4 * side));
    }
  }
  return { thread, hairs, tips, reach: s.reach };
}

function root(g, s, paths, retired) {
  if (s.reach < 0.1) return;
  if (!s.seed) {
    let stamp = retired.get(s);
    if (!stamp) {
      const r = Math.ceil(s.reach + 45);
      const x = Math.floor(s.x) - r, y = Math.floor(s.y) - r;
      const ctx = layer(2 * r, 2 * r);
      ctx.translate(-x, -y);
      drawRoot(ctx, s, etch(s));
      stamp = { x, y, canvas: ctx.canvas };
      retired.set(s, stamp);
    }
    g.globalAlpha = s.remains ** 0.74;
    g.drawImage(stamp.canvas, stamp.x, stamp.y);
    g.globalAlpha = 1;
    return;
  }
  let fibers = paths.get(s);
  if (!fibers || fibers.reach !== s.reach) paths.set(s, fibers = etch(s));
  drawRoot(g, s, fibers);
}

function drawRoot(g, s, fibers) {
  const { thread, hairs, tips } = fibers;
  const alive = s.seed !== null;
  ink(g, alive ? '#619fa238' : '#c8986339', 3.3, thread);
  g.lineCap = 'butt';
  g.lineJoin = 'bevel';
  ink(g, alive ? '#82c3c68b' : '#d6a4629a', 0.67, hairs);
  g.lineCap = g.lineJoin = 'round';
  ink(g, alive ? '#b1ece3c9' : '#f2c48cca', 0.98, thread);
  g.fillStyle = alive ? '#b1f6e5cd' : '#ebbb78a0';
  g.fill(tips);
  if (!alive) {
    bead(g, s.x, s.y, 4.2, '#080f13');
    ink(g, '#f6b868bd', 0.95);
  }
  g.globalAlpha = 1;
}

function grain(g, p, size, angle) {
  g.save();
  g.rotate(angle);
  glow(g, 0, 0, size * 2.6, '#6eeaba69');
  g.beginPath();
  g.moveTo(-size, 0);
  g.bezierCurveTo(-size * 0.28, -size * 0.8, size * 0.8, -size * 0.88, size, 0);
  g.bezierCurveTo(size * 0.8, size * 0.86, -size * 0.23, size * 0.85, -size, 0);
  g.fillStyle = '#71cdb3';
  g.fill();
  ink(g, '#e2ffdf', 1);
  g.beginPath();
  g.moveTo(-size * 0.8, 0);
  g.quadraticCurveTo(0, -0.38 * size, size * 0.77, 0);
  ink(g, '#274f45', 0.83);
  bead(g, size * 0.47, -0.18 * size, size * 0.23, '#fdffea');
  bead(g, -size * 0.8, size * 0.17, size * 0.38 * p.coat, '#ffcb74');
  g.restore();
}

// One petal in local coordinates. Its base stays folded as its sides splay.
// Each individual vein shares the outline's bend and the curl at the rim.
function petal(g, r, w, bend, open, old, back) {
  g.beginPath();
  g.moveTo(0, 0);
  g.bezierCurveTo(r * 0.4, -w - bend, r * 0.94, -w * 1.36 + bend, r, bend);
  g.bezierCurveTo(r * 0.84, w * 1.26 + bend, r * 0.28, w - bend, 0, 0);
  g.fillStyle = old ? '#704c243f' : back ? '#0e665f91' : '#258d7962';
  g.fill();
  ink(g, old ? '#d7a267af' : back ? '#7ccec2ab' : '#b2f4dacf', back ? 0.62 : 0.88);
  g.beginPath();
  for (let i = -4; i <= 4; i++) {
    const f = i / 5, y = w * f;
    g.moveTo(1, 0);
    g.bezierCurveTo(r * 0.4, y * 0.96 - bend, r * 0.83, y * 1.31 + bend, r * (1 - 0.057 * Math.abs(f)), bend + 0.17 * y);
  }
  ink(g, old ? '#d7ae7045' : back ? '#93efcc40' : '#b0ffda66', 0.46);
  if (!back) bead(g, 0.976 * r, bend, 0.54 + 0.82 * open, old ? '#f2c991' : '#e8ffce');
}

function flower(g, p, s) {
  const old = !s.seed;
  const size = p.size, aperture = p.open;
  const disk = 4.5 + p.crown * 4.6;
  const radius = disk + size * (0.28 * p.crown + 0.88 * aperture);
  const angle = TAU / p.petals;
  g.save();
  g.translate(p.x, p.y);
  g.rotate(p.phase);
  const tint = old ? s.remains * p.crown : 1;
  g.globalAlpha = tint * (0.23 + 0.77 * p.crown);
  const tremor = 1 + s.tremor * 0.081;
  g.scale(tremor, tremor);
  glow(g, 0, 0, radius * 2.15, old ? '#f4af4822' : '#19ba9370');
  g.globalAlpha = tint * (1 - (1 - p.crown) ** 4);
  for (const back of [true, false]) {
    g.save();
    if (back) g.rotate(angle * 0.5);
    for (let j = 0; j < p.petals; j++) {
      const asymmetry = sin(15.1 * j + p.phase);
      const r = radius * (1 + asymmetry * 0.096) * (back ? 0.78 : 1);
      const w = r * angle * (0.21 + 0.38 * aperture + 0.105 * p.crown + 0.063 * sin(p.phase));
      const curl = (1 - aperture + 0.27 * asymmetry) * w * 0.86;
      petal(g, r, w, curl, aperture, old, back);
      g.rotate(angle);
    }
    g.restore();
  }
  bead(g, 0, 0, disk, old ? '#382b20' : '#08282a');
  ink(g, old ? '#d0a377' : '#88d7b6', 0.78);
  for (let j = 0; j < p.petals * 2; j++) {
    const a = angle * j / 2, d = disk * (0.82 + (j % 2) * 0.2);
    bead(g, d * cos(a), d * sin(a), 0.43 + 0.69 * p.nectar, old ? '#d7ae76' : '#f6da89');
  }
  if (!old) {
    g.globalAlpha = 1;
    grain(g, p, 5.85 * (1 - p.crown) + 1.2 + p.fruit * 6.7, 0);
    if (s.tremor > 0.015) {
      g.globalAlpha = s.tremor;
      glow(g, 0, 0, radius * 1.29, '#e0ffabca');
    }
  }
  g.restore();
}

// Same alternating tripod gait as the original forest, phase-locked to the feet.
function worker(g, a) {
  g.save();
  g.translate(a.x, a.y);
  g.rotate(a.theta);
  g.scale(a.size, a.size);
  glow(g, 0, 0, 18, '#020809e8');
  g.beginPath();
  for (const side of [-1, 1]) {
    for (let j = -1; j <= 1; j++) {
      const phase = a.stride * PI / 5 + (j === 0 ? PI : 0) + side * PI / 2;
      const swing = 2.3 * sin(phase), lift = Math.max(0, cos(phase));
      g.moveTo(j * 1.6, 0);
      g.lineTo(j * 3.7 + swing, side * (4.4 - lift));
      g.lineTo(j * 8.5 - 1.5 + swing, side * (8 - lift * 1.8 - Math.abs(j)));
    }
    g.moveTo(6, side);
    g.lineTo(10, side * (3 + sin(a.stride * 0.21 + side)));
    g.lineTo(13, side * (a.cargo ? 6 : 4.6));
  }
  ink(g, '#271410', 2);
  ink(g, '#ffbb65', 1.05);
  for (const [x, rx, ry] of [[-6.2, 4.7, 3.3], [0.45, 2.9, 1.94], [5.4, 2.97, 2.64]]) {
    g.beginPath();
    g.ellipse(x, 0, rx, ry, 0, 0, TAU);
    g.fillStyle = x > 0 ? '#ffae57' : '#fa702e';
    g.fill();
    ink(g, '#4f1e0e', 1);
    g.beginPath();
    g.ellipse(x + 0.3, -ry * 0.33, rx * 0.69, ry * 0.37, 0, 0, TAU);
    g.fillStyle = '#ffe69c';
    g.fill();
  }
  for (const side of [-1, 1]) bead(g, 6.1, side * 1.75, 0.62, '#29170f');
  g.restore();
}

function pulse(g, p, now) {
  const s = p.s * clamp((p.end - now) / (p.end - p.at || 1));
  const a = onRoot(p.arm, s);
  g.globalAlpha = clamp(p.amp * 1.6) * p.site.remains;
  g.beginPath();
  g.moveTo(a.x, a.y);
  for (let i = 1; i <= 5; i++) {
    const b = onRoot(p.arm, Math.min(p.s, s + 3 * i));
    g.lineTo(b.x, b.y);
  }
  ink(g, '#fff191c4', 1.8);
  glow(g, a.x, a.y, 16, '#fcbd54bd');
  bead(g, a.x, a.y, 2.08, '#fff3a6');
  g.globalAlpha = 1;
}

function hit(g, h, now) {
  const t = now - h.at;
  const size = h.kind === 'fibre' ? 10 : h.kind === 'root' && !h.empty ? 39 : 21;
  const age = t / ((h.damp ?? 0.01) + 0.25);
  if (age > 2) return;
  g.globalAlpha = clamp(h.amp * 2) * Math.exp(-age * 1.95);
  const r = 3 + size * (1 - Math.exp(-age * 1.75));
  g.beginPath();
  g.arc(h.x, h.y, r, 0, TAU);
  ink(g, h.empty || h.kind === 'tear' ? '#ffad61' : h.kind === 'root' ? '#9bffe3' : '#ffe292', 1.1);
  g.globalAlpha = 1;
}

export function painter(canvas, world, lens) {
  const g = canvas.getContext('2d', { alpha: false });
  const scale = lens || Math.max(canvas.width, canvas.height) >= 1800 ? 2 : 1;
  const drawBed = bed(world, scale), cache = new WeakMap(), retiredRoots = new WeakMap();
  const soil = layer(WIDTH * scale, HEIGHT * scale);
  soil.scale(scale, scale);
  soil.lineCap = soil.lineJoin = 'round';
  let revision = -1, removals = -1;
  return function paint(portrait = false) {
    g.resetTransform();
    if (lens) {
      const [x, y, w, h] = lens(world.time);
      g.scale(canvas.width / w, canvas.height / h);
      g.translate(-x, -y);
    } else g.scale(canvas.width / (portrait ? HEIGHT : WIDTH), canvas.height / (portrait ? WIDTH : HEIGHT));
    if (portrait) {
      g.translate(HEIGHT, 0);
      g.rotate(PI / 2);
    }
    // The underground drawing changes only on a soil step or a pickup.
    const retired = world.siteId - world.sites.reduce((n, s) => n + (s.seed ? 1 : 0), 0);
    if (Math.floor(world.tick / 12) !== revision || retired !== removals) {
      revision = Math.floor(world.tick / 12);
      removals = retired;
      drawBed(soil);
      for (const s of world.sites) root(soil, s, cache, retiredRoots);
      for (const s of world.sites) if (s.mark && s.remains * s.mark.crown > 0.02) flower(soil, s.mark, s);
    }
    g.drawImage(soil.canvas, 0, 0, WIDTH, HEIGHT);
    g.lineCap = g.lineJoin = 'round';
    for (const s of world.sites) if (s.seed) flower(g, s.seed, s);
    for (const p of world.pulses) pulse(g, p, world.time);
    for (const h of world.hits) hit(g, h, world.time);
    for (const a of world.ants) {
      if (a.cargo) flower(g, a.cargo, { seed: a.cargo, tremor: 0 });
      worker(g, a);
    }
  };
}

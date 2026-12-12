import { WIDTH, HEIGHT, clamp, randomStream } from '../silk/world.js';
import { cell } from './soil.js';

const TAU = Math.PI * 2;
const STEP = 10;
export const atTip = (arm, point = arm.points.at(-1)) => ({
  x: point.x + arm.dx * arm.part, y: point.y + arm.dy * arm.part
});

export function onRoot(arm, s) {
  const j = Math.floor(s / STEP);
  const a = arm.points[j], b = arm.points[j + 1];
  const t = s - STEP * j;
  if (!b) return { x: a.x + arm.dx * t, y: a.y + arm.dy * t };
  return { x: a.x + (b.x - a.x) * t / STEP, y: a.y + (b.y - a.y) * t / STEP };
}

export function settle(seed, id, at, salt) {
  const rand = randomStream(salt ^ Math.imul(id, 519337));
  const { x, y } = seed;
  const arms = [];
  const n = 5 + Math.floor(rand() * 4);
  for (let j = 0; j < n; j++) {
    const theta = seed.phase + TAU * (j + 0.52 * rand()) / n;
    arms.push({ points: [{ x, y }], theta, dx: Math.cos(theta), dy: Math.sin(theta),
      part: 0, length: 0, limit: 78 + rand() * 94, speed: 0.75 + 0.8 * rand() });
  }
  return { id, seed, x, y, arms, rand, at, reach: 0, anchor: 0, remains: 1,
    last: -100, tremor: 0, retired: null, mark: null };
}

// Choose the next 10 units of direction only when a growing tip reaches a fork.
// The arm left behind is never recomputed when the moisture gradient changes.
function steer(arm, site, soil) {
  const { x, y } = arm.points.at(-1);
  let best = -Infinity, next = arm.theta;
  for (let j = -2; j <= 2; j++) {
    const theta = arm.theta + 0.33 * j;
    const u = x + 17 * Math.cos(theta), v = y + 17 * Math.sin(theta);
    const i = cell(u, v);
    const inside = Math.min(u, v, WIDTH - u, HEIGHT - v);
    const score = soil.water[i] + 0.52 * soil.food[i] + 0.17 * soil.pores[i]
      + 0.17 * site.rand() - 0.022 * j * j + Math.min(0, inside - 6) * 0.1;
    if (score > best) { best = score; next = theta; }
  }
  arm.theta = next;
  arm.dx = Math.cos(next);
  arm.dy = Math.sin(next);
}

export function grow(site, soil, dt) {
  const p = site.seed, core = cell(p.x, p.y), n = site.arms.length;
  let moisture = 0, nutrient = 0, root = 0;
  for (const a of site.arms) {
    const tip = atTip(a), i = cell(tip.x, tip.y);
    const w = soil.water[i], food = soil.food[i];
    moisture += w / n;
    nutrient += food / n;
    const intake = (0.2 + 0.8 * p.crown) * (0.6 + p.open);
    soil.water[i] *= 1 - dt * 0.036 * intake;
    soil.food[i] *= 1 - dt * 0.028 * intake;
    const speed = a.speed * (0.53 + 4.9 * w + food) * (0.26 + 1.72 * p.water);
    const change = dt * speed * (1 - a.length / a.limit);
    a.length += change;
    a.part += change;
    if (a.part >= STEP) {
      a.part -= STEP;
      const pt = a.points.at(-1);
      a.points.push({ x: pt.x + STEP * a.dx, y: pt.y + STEP * a.dy });
      steer(a, site, soil);
    }
    site.reach = Math.max(site.reach, a.length);
    root += a.length / a.limit / n;
  }
  site.anchor = root;
  const w = (1 - root) * soil.water[core] + root * moisture;
  const mineral = (1 - root) * soil.food[core] + root * nutrient;
  const uptake = (0.132 + 0.17 * root) * w * (1 - p.water);
  p.water = clamp(p.water + dt * (uptake - p.water * (0.041 + 0.105 * p.open + 0.032 * p.crown)));
  soil.water[core] = clamp(soil.water[core] - dt * (1 - root) * uptake * 0.37);
  p.coat *= 1 - dt * 0.038;
  // Slow investment in tissue and fast changes of aperture are independent.
  const supply = p.water * (0.4 + 1.36 * mineral) * (0.11 + 1.82 * root);
  p.crown = clamp(p.crown + dt * (0.085 * supply * (1 - p.crown) - 0.027 * p.crown * (1 - p.water) ** 6));
  const pressure = 1 / (1 + Math.exp(18 * (0.437 - p.water)));
  p.open += dt * (p.crown * pressure - p.open) / 3.6;
  p.nectar = clamp(p.nectar + dt * (0.19 * p.open * (1 - p.nectar) - 0.018 * p.nectar));
  p.fruit = clamp(p.fruit + dt * 0.054 * p.crown * p.open * (1 - p.fruit));
  soil.shade[core] += p.open;
  for (const side of [-1, 1]) {
    soil.shade[cell(p.x + 12 * side, p.y)] += p.open * 0.65;
    soil.shade[cell(p.x, p.y + 12 * side)] += p.open * 0.65;
  }
}

export function retire(site, at, fruit) {
  site.retired = at;
  // A seed taken a second time leaves a root. A daughter leaves its parent too.
  site.mark = fruit ? { ...site.seed, fruit: 0 } : null;
  site.seed = null;
}

export function decay(site, soil, dt, feed) {
  const loss = site.remains * dt * (0.036 - 0.015 * site.anchor);
  site.remains -= loss;
  if (site.mark) {
    site.mark.open *= 1 - dt * 0.12;
    site.mark.water *= 1 - dt * 0.072;
    site.mark.crown *= 1 - dt * 0.048;
  }
  if (!feed) return;
  const release = loss * site.anchor;
  const core = cell(site.x, site.y);
  soil.food[core] = clamp(soil.food[core] + release * 0.68);
  for (const arm of site.arms) {
    const p = atTip(arm), i = cell(p.x, p.y);
    soil.food[i] = clamp(soil.food[i] + release * 0.31);
  }
}

// Only the actual grown part of each primary root is excitable, including dead roots.
export function touched(site, x, y, radius = 5) {
  const r = site.reach + radius;
  if ((site.x - x) ** 2 + (site.y - y) ** 2 > r * r) return;
  let best = radius * radius, hit;
  for (const arm of site.arms) {
    for (let j = 0; j < arm.points.length; j++) {
      const a = arm.points[j], b = arm.points[j + 1];
      const len = b ? STEP : arm.part;
      const dx = b ? (b.x - a.x) / STEP : arm.dx;
      const dy = b ? (b.y - a.y) / STEP : arm.dy;
      const u = x - a.x, v = y - a.y;
      const d = clamp(u * dx + v * dy, 0, len);
      const gap = (u - d * dx) ** 2 + (v - d * dy) ** 2;
      if (gap < best) {
        best = gap;
        hit = { arm, s: STEP * j + d, distance2: gap, contact: 1 - gap / (radius * radius) };
      }
    }
  }
  return hit;
}

import { clamp, dot, layer, randomStream, stroke } from './ink.js';
import { onRoot } from '../loam/root.js';

const { sin, cos } = Math;

// The branch points of an arm do not move as its tip grows. Side hairs
// describe the surface only. The main axes are the ones the feet can touch.
function tissue(arm, seed) {
  const rand = randomStream(seed);
  const hairs = [];
  const phase = rand() * 19;
  for (let d = 3; d < arm.limit; d += 0.82 + rand() * 3.3) {
    const c = rand(), side = rand() < 0.5 ? -1 : 1;
    const len = 1.5 + rand() * 3.7 + 37 * c ** 8;
    const curve = rand() - 0.5;
    const q = len > 9 ? 5 + Math.ceil(len / 4) : 2;
    const edges = [];
    let x = 0, y = 0, a = side * (0.42 + rand() * 1.23);
    for (let j = 0; j < q; j++) {
      a += (rand() - 0.5) * 0.84 + curve * 0.3;
      x += len / q * cos(a);
      y += len / q * sin(a);
      const twig = rand() < 0.62 && q > 2;
      const f = rand() < 0.5 ? -1 : 1, r = (2 + rand() ** 3 * 10) * Math.sqrt(len / 40);
      const dx = r * cos(a + f * 1.07), dy = r * sin(a + f * 1.07);
      edges.push({ x, y, twig, dx, dy });
    }
    hairs.push({ d, len, edges });
  }
  return { phase, hairs };
}

// A passing pulse displaces only the neighbourhood of its current position.
// Keep the centre pinned and bend nearby lateral roots with their attachment.
function axis(paths, arm, profile, pulse, now) {
  const { limb, hair, lateral, sheath } = paths;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  function extend(x, y) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  const { phase } = profile;
  const front = pulse && pulse.s * (pulse.end - now) / (pulse.end - pulse.at);
  function bend(t) {
    if (!pulse || !Number.isFinite(front)) return 0;
    const q = (t - front) / 8.2;
    return Math.exp(-0.6 * q * q) * sin(1.94 * q) * 5.4 * pulse.amp * clamp(t / 6);
  }
  function point(t) {
    const p = onRoot(arm, t);
    const a = onRoot(arm, Math.max(0, t - 0.48));
    const b = onRoot(arm, Math.min(t + 0.48, arm.length));
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const offset = (0.67 * sin(t * 0.47 + phase) + 0.24 * sin(t * 1.87 + phase * 2)
      + 0.41 * sin(t * 0.21)) * clamp(t / 14) + bend(t);
    return [p.x - sin(angle) * offset, p.y + cos(angle) * offset, angle];
  }
  let last = point(0);
  extend(last[0], last[1]);
  limb.moveTo(last[0], last[1]);
  sheath.moveTo(last[0], last[1]);
  for (let t = 1.9; t < arm.length + 1.9; t += 1.9) {
    const pt = point(Math.min(t, arm.length));
    limb.quadraticCurveTo(last[0], last[1], (last[0] + pt[0]) / 2, (last[1] + pt[1]) / 2);
    sheath.lineTo(pt[0] + 0.41 * sin(pt[2]), pt[1] - 0.45 * cos(pt[2]));
    extend(pt[0], pt[1]);
    last = pt;
  }
  limb.lineTo(last[0], last[1]);
  for (const { d, len, edges } of profile.hairs) {
    if (d > arm.length) break;
    const q = clamp((arm.length - d) / (5 + len * 0.78)) * clamp(d / 9);
    const [x, y, angle] = point(d);
    const a = cos(angle) * q, b = sin(angle) * q;
    const path = len < 8 ? hair : lateral;
    path.moveTo(x, y);
    for (const e of edges) {
      const u = x + e.x * a - e.y * b, v = y + e.y * a + e.x * b;
      extend(u, v);
      path.lineTo(u, v);
      if (e.twig) {
        const dx = e.dx * a - e.dy * b, dy = e.dy * a + e.dx * b;
        extend(u + dx, v + dy);
        hair.moveTo(u, v);
        hair.quadraticCurveTo(u + 0.28 * dx - 0.15 * dy, v + 0.28 * dy + 0.15 * dx, u + dx, v + dy);
      }
    }
  }
  return { x: Math.floor(x0) - 4, y: Math.floor(y0) - 4, w: Math.ceil(x1 - x0) + 9, h: Math.ceil(y1 - y0) + 9 };
}

function paths() {
  return { limb: new Path2D(), lateral: new Path2D(), hair: new Path2D(), sheath: new Path2D() };
}

function lines(g, set, strength, old) {
  const { limb, lateral, hair, sheath } = set;
  const tone = old ? '#724c2e' : '#412b1b';
  g.globalAlpha = strength;
  stroke(g, tone + '1d', 2.51, limb);
  stroke(g, tone + 'a8', 0.53, lateral);
  stroke(g, tone + '9b', 0.31, hair);
  stroke(g, tone + 'bf', old ? 0.81 : 1.03, limb);
  stroke(g, '#ffedc6aa', 0.34, sheath);
  g.globalAlpha = 1;
}

// Rasterise only an arm which grew, detached or is currently flexing.
// Pigment fades independently of the underlying shape. Each small tile can
// be collected along with its arm after decomposition.
export function roots(world, density) {
  const tiles = new WeakMap();
  function branch(g, site, arm, index, pulse) {
    const key = arm.origin ?? arm;
    let tile = tiles.get(key);
    if (!tile) {
      tile = { profile: tissue(arm, site.id * 17971 + index * 4523) };
      tiles.set(key, tile);
    }
    const old = !site.seed;
    if (pulse || tile.bent || tile.old !== old || tile.length !== arm.length) {
      const set = paths();
      const box = axis(set, arm, tile.profile, pulse, world.time);
      const { x, y, w, h } = box;
      let ctx = tile.ctx;
      if (!ctx || ctx.canvas.width < w * density || ctx.canvas.height < h * density) {
        tile.ctx = ctx = layer((w + 12) * density, (h + 12) * density);
        ctx.lineCap = ctx.lineJoin = 'round';
      } else {
        ctx.resetTransform();
        ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      }
      ctx.setTransform(density, 0, 0, density, -x * density, -y * density);
      lines(ctx, set, 1, old);
      tile.old = old;
      tile.bent = !!pulse;
      tile.length = arm.length;
      tile.box = box;
    }
    const { x, y, w, h } = tile.box;
    g.drawImage(tile.ctx.canvas, 0, 0, w * density, h * density, x, y, w, h);
  }
  return (g, view) => {
    const active = new Map(world.pulses.map(p => [p.arm, p]));
    for (const s of world.sites) {
      if (s.reach < 0.12) continue;
      const margin = s.reach + 60;
      if (view && (s.x < view[0] - margin || s.y < view[1] - margin ||
        s.x > view[0] + view[2] + margin || s.y > view[1] + view[3] + margin)) continue;
      g.globalAlpha = s.seed ? 0.88 : s.remains ** 0.66;
      for (const [i, arm] of s.arms.entries()) branch(g, s, arm, i, active.get(arm.origin ?? arm));
      if (!s.seed) dot(g, s.x, s.y, 2.81, '#61361663', 1.91, s.id);
    }
    g.globalAlpha = 1;
  };
}

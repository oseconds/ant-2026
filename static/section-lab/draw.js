// Authentic 박편 visual renderer reusing static/section/{ground,root,flower,ant,ink}.js
// directly, adding only ultra-restrained hanji/ink accents for the new relational states:
//   - Warm backlit paper halo beneath actively bowed/dwelling blooms
//   - Pressed-herbarium paper veil over dormant dry-dusk blooms (lifts on wake)
//   - Hair-thin sepia filament briefly linking tandem walking ant pairs
//   - Fleeting water-stain ink rings on seed handoff, wake, burst, and landing

import { WIDTH, HEIGHT } from '../loam/world.js';
import { section } from '../section/ground.js';
import { roots } from '../section/root.js';
import { herbarium } from '../section/flower.js';
import { prepareAnt } from '../section/ant.js';
import { clamp, shade, stroke } from '../section/ink.js';

const full = [0, 0, WIDTH, HEIGHT];

export function painter(canvas, world) {
  const g = canvas.getContext('2d', { alpha: false });
  const density = Math.max(canvas.width, canvas.height) > 1300 ? 2 : 1;
  const soil = section(world, density);
  const root = roots(world, density);
  const flower = herbarium(world.seed);
  const ant = prepareAnt();

  return function draw(portrait = false) {
    g.resetTransform();
    const [x, y, width, height] = full;
    if (portrait) {
      g.scale(canvas.width / height, canvas.height / width);
      g.translate(height, 0);
      g.rotate(Math.PI / 2);
    } else {
      g.scale(canvas.width / width, canvas.height / height);
    }
    g.translate(-x, -y);
    g.lineCap = g.lineJoin = 'round';

    // 1. Original backlit translucent hanji soil & stirred grain prints
    g.drawImage(soil(), 0, 0, WIDTH, HEIGHT);

    // 2. Subtle backlit resonance warmth under bowed/dwelling flowers (looks like wet paper catching light)
    for (const s of world.sites) {
      if (!s.seed || (s.bow || 0) < 0.16) continue;
      const r = (18 + s.seed.size * (0.65 + 0.95 * s.seed.open)) * (0.95 + 0.25 * s.bow);
      g.save();
      g.globalAlpha = clamp((s.bow - 0.14) * 0.26, 0, 0.22);
      shade(g, s.x, s.y, r, r * 0.94, s.overheat > 0.45 ? '#b96935' : '#d8b26e');
      g.restore();
    }

    // 3. Fleeting moisture rings on handoff / wake / burst / land
    const now = world.time;
    for (const f of world.flashes) {
      const u = (now - f.at) / 2.2;
      if (u < 0 || u >= 1) continue;
      const ease = 1 - (1 - u) * (1 - u);
      const rad = 5 + f.r * (0.4 + 1.15 * ease);
      g.save();
      g.globalAlpha = (1 - u) * (1 - u) * (f.kind === 'wake' || f.kind === 'burst' ? 0.26 : 0.17);
      g.beginPath();
      g.ellipse(f.x, f.y, rad, rad * 0.92, f.at * 1.7, 0, Math.PI * 2);
      stroke(g, f.kind === 'wake' ? '#7a5228' : '#57371d', f.kind === 'burst' ? 1.15 : 0.72);
      g.restore();
    }

    // 4. Original dendritic roots (sympathetic neighbor waves physically flex real arms!)
    root(g, null);

    // 5. Original botanical flowers & spent ghost marks
    const scale = canvas.width / (portrait ? height : width);
    for (const s of world.sites) {
      if (s.mark && s.remains * s.mark.crown > 0.01) {
        flower(g, s.mark, s, now, scale);
      }
    }
    for (const s of world.sites) {
      if (!s.seed) continue;
      flower(g, s.seed, s, now, scale);
      // Dormant dry-dusk specimen: lightly pressed deeper into the pale hanji sheet
      if (s.dormant) {
        const r = 12 + s.seed.size * (0.55 + 1.05 * s.seed.open);
        g.save();
        g.globalAlpha = 0.46;
        shade(g, s.x, s.y, r * 1.15, r * 1.1, '#ebe2cf');
        g.restore();
      }
    }

    // 6. Hair-thin sepia silk filament linking tandem walking pairs
    if (world.bonds.length) {
      g.save();
      for (const b of world.bonds) {
        const mx = 0.5 * (b.ax + b.bx);
        const my = 0.5 * (b.ay + b.by);
        const dx = b.bx - b.ax, dy = b.by - b.ay;
        const cx = mx - dy * 0.12;
        const cy = my + dx * 0.12;
        g.globalAlpha = 0.18 * (b.alpha ?? 1);
        g.beginPath();
        g.moveTo(b.ax, b.ay);
        g.quadraticCurveTo(cx, cy, b.bx, b.by);
        stroke(g, '#4f331c', 0.55);
      }
      g.restore();
    }

    // 7. Original crisp articulated ants & striped seeds
    for (const a of world.ants) {
      if (a.cargo) flower(g, a.cargo, null, now, scale, a);
      ant(g, a, now, scale);
    }
  };
}

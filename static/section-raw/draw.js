// Authentic 박편 visual renderer reusing static/section/{ground,root,flower,ant,ink}.js
// directly, adding only raw physical paper-mechanics cues:
//   - Hairline backlit interference ripples when two nearby flowers acoustically couple
//   - Crisp short paper-shock rings on root tear / high feedback surge
//   - Micro-tremor shiver on stridulating ants & mandible tug-of-war

import { WIDTH, HEIGHT } from '../loam/world.js';
import { section } from '../section/ground.js';
import { roots } from '../section/root.js';
import { herbarium } from '../section/flower.js';
import { prepareAnt } from '../section/ant.js';
import { clamp, stroke } from '../section/ink.js';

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

    // 1. Original backlit translucent hanji soil (naturally shows wet/dry patches!)
    g.drawImage(soil(), 0, 0, WIDTH, HEIGHT);

    const now = world.time;

    // 2. Hairline acoustic interference arcs ONLY when two flowers actively enter feedback!
    for (const c of world.couplings) {
      const sa = world.sites.find(s => s.id === c.a);
      const sb = world.sites.find(s => s.id === c.b);
      const fb = Math.max(sa?.feedback || 0, sb?.feedback || 0);
      if (fb < 0.28) continue;
      const mx = 0.5 * (c.ax + c.bx), my = 0.5 * (c.ay + c.by);
      const ang = Math.atan2(c.by - c.ay, c.bx - c.ax);
      g.save();
      g.globalAlpha = clamp((fb - 0.25) * 0.24, 0, 0.24);
      for (let k = -2; k <= 2; k++) {
        const shift = ((now * 58 + k * 24) % 120) - 60;
        const px = mx + Math.cos(ang) * shift;
        const py = my + Math.sin(ang) * shift;
        g.beginPath();
        g.arc(px, py, 16 + Math.abs(shift) * 0.35, ang - 0.55, ang + 0.55);
        stroke(g, '#52341c', 0.55);
      }
      g.restore();
    }

    // 3. Physical slide-shock / tear ripples
    for (const r of world.ripples) {
      const u = (now - r.at) / 1.5;
      if (u < 0 || u >= 1) continue;
      const rad = 6 + (34 + 38 * r.amp) * (1 - (1 - u) * (1 - u));
      g.save();
      g.globalAlpha = (1 - u) * (1 - u) * 0.24;
      g.beginPath();
      g.ellipse(r.x, r.y, rad, rad * 0.94, r.at * 2.1, 0, Math.PI * 2);
      stroke(g, r.kind === 'tear' ? '#492b15' : '#6f4824', r.kind === 'tear' ? 0.95 : 0.65);
      g.restore();
    }

    // 4. Original dendritic roots (physically bend on plucks!)
    root(g, null);

    // 5. Original botanical flowers & fading spent marks (tremble physically on feedback & stick-slip!)
    const scale = canvas.width / (portrait ? height : width);
    for (const s of world.sites) {
      if (s.mark && s.remains * s.mark.crown > 0.01) flower(g, s.mark, s, now, scale);
    }
    for (const s of world.sites) {
      if (s.seed) flower(g, s.seed, s, now, scale);
    }

    // 6. Original crisp ants (+ raw physical shiver when stridulating!)
    for (const a of world.ants) {
      if (a.cargo) flower(g, a.cargo, null, now, scale, a);
      if (a.stridTimer > 0) {
        g.save();
        g.translate((Math.sin(now * 240 + a.id) * 0.9), (Math.cos(now * 210 + a.id) * 0.9));
        ant(g, a, now, scale);
        g.restore();
      } else {
        ant(g, a, now, scale);
      }
    }
  };
}

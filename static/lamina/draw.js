// Thin-section painter — preserves the exact microscope-slide aesthetic of
// static/section/draw.js while gently revealing capillary acoustic ripples
// and translucent sympathetic filaments between harmonically coupled flowers.
import { WIDTH, HEIGHT } from './world.js';
import { section } from '../section/ground.js';
import { roots } from '../section/root.js';
import { prepareAnt } from '../section/ant.js';
import { clamp, stroke, dot, TAU } from '../section/ink.js';
import { herbarium } from './flower.js';

const full = [0, 0, WIDTH, HEIGHT];

// Soft mineral pigment tints for acoustic meniscus ripples (never neon).
const RING_COLOR = ['#7d331d', '#545038', '#683b32', '#8f5e24'];

function drawSympatheticArcs(g, arcs, now) {
  if (!arcs?.length) return;
  for (const arc of arcs) {
    const age = now - arc.at;
    if (age < 0 || age > arc.life) continue;
    const travel = Math.max(0.05, arc.end - arc.at);
    const p = clamp(age / travel);
    const fadeOut = age <= travel ? 1 : clamp(1 - (age - travel) / Math.max(0.1, arc.life - travel));
    const alpha = (0.12 + 0.34 * arc.amp) * fadeOut * (0.4 + 0.6 * Math.sin(Math.min(1, p) * Math.PI * 0.5));
    if (alpha < 0.008) continue;

    const dx = arc.x2 - arc.x1, dy = arc.y2 - arc.y1;
    const dist = Math.hypot(dx, dy) || 1;
    // Gentle organic arch perpendicular to the chord.
    const bend = Math.min(28, dist * 0.14) * ((arc.species & 1) ? 1 : -1);
    const cx = (arc.x1 + arc.x2) * 0.5 - (dy / dist) * bend;
    const cy = (arc.y1 + arc.y2) * 0.5 + (dx / dist) * bend;

    g.save();
    g.globalAlpha = alpha;
    g.beginPath();
    g.moveTo(arc.x1, arc.y1);
    g.quadraticCurveTo(cx, cy, arc.x2, arc.y2);
    stroke(g, RING_COLOR[arc.species % 4], 0.72);

    g.globalAlpha = alpha * 0.9;
    g.beginPath();
    g.moveTo(arc.x1 + 0.45, arc.y1 - 0.55);
    g.quadraticCurveTo(cx + 0.45, cy - 0.55, arc.x2 + 0.45, arc.y2 - 0.55);
    stroke(g, '#fffdf3', 0.55);

    // Subtle refracting meniscus bead gliding along the filament while in flight.
    if (age <= travel) {
      const q = 1 - p;
      const bx = q * q * arc.x1 + 2 * q * p * cx + p * p * arc.x2;
      const by = q * q * arc.y1 + 2 * q * p * cy + p * p * arc.y2;
      g.globalAlpha = Math.min(0.92, alpha * 2.1);
      dot(g, bx, by, 1.8 + arc.amp * 1.2, '#fff9e6', 1.8 + arc.amp * 1.2);
      g.globalAlpha = Math.min(0.85, alpha * 1.5);
      g.beginPath();
      g.arc(bx, by, 2.8 + arc.amp * 1.8, 0, TAU);
      stroke(g, RING_COLOR[arc.species % 4], 0.55);
    }
    g.restore();
  }
}

function drawRipples(g, ripples, now) {
  if (!ripples?.length) return;
  for (const r of ripples) {
    const age = now - r.at;
    if (age < 0 || age > r.life) continue;
    const t = age / r.life;
    const ease = 1 - (1 - t) ** 2.4;
    const rad = 3 + r.maxR * ease;
    const fade = (1 - t) ** 1.55;
    const baseAlpha = (r.kind === 'sympathy' ? 0.36 : r.kind === 'dew' ? 0.40 : 0.28) * r.amp * fade;
    if (baseAlpha < 0.008) continue;

    g.save();
    // Subtle dark botanical pigment ring + delicate backlit ivory meniscus rim.
    g.globalAlpha = baseAlpha;
    g.beginPath();
    g.arc(r.x, r.y, rad, 0, TAU);
    stroke(g, RING_COLOR[r.species % 4], r.kind === 'dew' ? 0.6 : 0.78);

    g.globalAlpha = baseAlpha * 1.15;
    g.beginPath();
    g.arc(r.x - 0.35, r.y - 0.45, Math.max(1, rad - 0.9), 0, TAU);
    stroke(g, '#fffcf0', 0.55);

    if (r.kind === 'sympathy' || r.kind === 'dew') {
      const inner = Math.max(1.5, rad * 0.62);
      g.globalAlpha = baseAlpha * 0.55;
      g.beginPath();
      g.arc(r.x, r.y, inner, 0, TAU);
      stroke(g, RING_COLOR[r.species % 4], 0.4);
    }
    g.restore();
  }
}

export function painter(canvas, world, getView) {
  const g = canvas.getContext('2d', { alpha: false });
  const density = getView || Math.max(canvas.width, canvas.height) > 1300 ? 2 : 1;
  const soil = section(world, density);
  const root = roots(world, Math.max(2, density));
  const flower = herbarium(world.seed);
  const ant = prepareAnt();

  return function draw(portrait = false) {
    g.resetTransform();
    const view = getView?.(world.time) ?? full;
    const [x, y, width, height] = view;
    if (portrait) {
      g.scale(canvas.width / height, canvas.height / width);
      g.translate(height, 0);
      g.rotate(Math.PI / 2);
    } else {
      g.scale(canvas.width / width, canvas.height / height);
    }
    g.translate(-x, -y);
    g.lineCap = g.lineJoin = 'round';

    g.drawImage(soil(), 0, 0, WIDTH, HEIGHT);
    drawSympatheticArcs(g, world.arcs, world.time);
    drawRipples(g, world.ripples, world.time);
    root(g, view);

    const scale = canvas.width / (portrait ? height : width);
    for (const s of world.sites) {
      if (s.mark && s.remains * s.mark.crown > 0.01) flower(g, s.mark, s, world.time, scale);
    }
    for (const s of world.sites) {
      if (s.seed) flower(g, s.seed, s, world.time, scale);
    }
    for (const a of world.ants) {
      if (a.cargo) flower(g, a.cargo, null, world.time, scale, a);
      ant(g, a, world.time, scale);
    }
  };
}

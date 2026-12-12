import { WIDTH, HEIGHT } from '../loam/world.js';
import { clamp } from '../silk/world.js';

// This window stays put even after both occupants have gone.
export const PATCH = [630, 296, 280, 168];
export const START = 120;

export function listenAt(pickup, n, view, portrait = false, follow) {
  if (!view && !portrait) return pickup.contact(n);
  let u = n.x / WIDTH, v = n.y / HEIGHT, weight = 1;
  if (view) {
    const [x, y, w, h] = view;
    u = (n.x - x) / w;
    v = (n.y - y) / h;
    const dx = u - clamp(u), dy = v - clamp(v);
    // The travelling camera keeps the six sites from the first film in
    // focus. A fixed patch hears every inhabitant with the same falloff.
    weight = follow
      ? 1.45 * (follow.includes(n.site) ? 1 : 0.16 + 0.21 / (1 + 8 * Math.max(Math.abs(dx), Math.abs(dy))))
      : 1.4 / (1 + 24 * (dx * dx + dy * dy));
    u = clamp(u);
    v = clamp(v);
  }
  const x = WIDTH * (portrait ? 1 - v : u), y = HEIGHT * (portrait ? u : v);
  pickup.contact({ ...n, x, y }, weight);
}

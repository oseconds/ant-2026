// This experimental intervention lives outside the simulation and the app.
// Only what a particular ant feels changes. No waveform is injected.
import { Verso } from '../../static/verso/world.js';
import { bend } from '../../static/verso/skin.js';

export const seed = 81, coat = 71, tick = 30738;

export function replay({ change = 0, only, except, relay, capture } = {}) {
  const v = new Verso(seed);
  const w = v.world, sense = w.sense;
  w.sense = (a, s) => {
    const bare = sense(a, s);
    if (w.tick > tick && w.tick <= tick + 2 && change && s.seed?.id === coat &&
        (!only || a.id === only) && a.id !== except) {
      const skin = v.skins.get(coat);
      const { front, depth, strain } = v.sites.get(s.id).film;
      const test = bend(front, skin.past(skin.gap + change), depth);
      return bare + (Math.abs(test.strain) - Math.abs(strain));
    }
    // Isolate the first signal from the abandoned root, up to the next
    // soil update. This is for measuring the early path, not for filming.
    if (s.id === 125 && a.id !== 7 && w.tick >= 30773 && w.tick <= 30780) {
      const key = w.tick * 100 + a.id;
      if (capture) capture.set(key, bare);
      if (relay?.has(key)) return relay.get(key);
    }
    return bare;
  };
  return v;
}

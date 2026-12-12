import { Loam } from '../loam/world.js';

// Keep a short run of unpainted frames. One simulation produces both the
// points of contact and the pictures; a slow paint need not interrupt sound.
export function timeline(seed, start = 0) {
  let notes = [];
  const world = new Loam(seed);
  while (world.time < start) world.step();
  world.onSound = n => notes.push(n);
  const queue = [];
  const arms = new WeakMap();
  function branch(arm) {
    // A growing tip appends points. Old frames must keep their last tip.
    let copy = arms.get(arm);
    if (copy?.length !== arm.length) {
      copy = { ...arm, points: arm.points.slice(), origin: arm };
      arms.set(arm, copy);
    }
    return copy;
  }
  function image() {
    const { seed, tick, time, soil, ants, sites, prints, pulses } = world;
    return {
      seed, tick, time, pulses, prints: prints.slice(),
      soil: { grain: soil.grain, water: soil.water.slice(), food: soil.food.slice(), pores: soil.pores.slice() },
      ants: ants.map(a => ({ ...a, cargo: a.cargo && { ...a.cargo } })),
      sites: sites.map(s => ({ ...s, arms: s.arms.map(branch), seed: s.seed && { ...s.seed },
        mark: s.mark && { ...s.mark } }))
    };
  }
  const view = image();
  function ahead(ticks) {
    while (world.tick < view.tick + ticks) {
      world.step();
      world.step();
      queue.push({ image: image(), notes });
      notes = [];
    }
    return queue;
  }
  function advance(ticks) {
    const frames = ahead(ticks);
    Object.assign(view, frames[ticks / 2 - 1].image);
    frames.splice(0, ticks / 2);
  }
  return { view, advance, ahead };
}

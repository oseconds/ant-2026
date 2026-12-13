// Use the same picture snapshots as section/timeline.js. A sound frame
// also needs every receiver's pressure, including seeds that nobody touched.
export function timeline(bed) {
  const world = bed.world;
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
      const sound = bed.step();
      queue.push({ image: image(), sound });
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

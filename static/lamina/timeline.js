import { LaminaWorld } from './world.js';

// One simulation produces both the visual snapshots and the 30 Hz audio frames.
// Keeps a small ahead buffer so heavy canvas repaints never interrupt sound,
// while supporting low-latency interactive touches on the slide.
export function createTimeline(seed = 2026, start = 0) {
  let pendingNotes = [];
  const world = new LaminaWorld(seed);
  while (world.time < start) world.step();
  world.onSound = n => pendingNotes.push(n);

  const queue = [];
  const arms = new WeakMap();

  function snapshotArm(arm) {
    let copy = arms.get(arm);
    if (copy?.length !== arm.length) {
      copy = { ...arm, points: arm.points.slice(), origin: arm };
      arms.set(arm, copy);
    }
    return copy;
  }

  function snapshotImage() {
    const { seed: s, tick, time, soil, ants, sites, prints, pulses, ripples, arcs, totalBloom, moistureFlux } = world;
    return {
      seed: s, tick, time,
      pulses: pulses.slice(),
      prints: prints.slice(),
      ripples: ripples.slice(),
      arcs: arcs.slice(),
      totalBloom,
      moistureFlux,
      soil: {
        grain: soil.grain,
        water: soil.water.slice(),
        food: soil.food.slice(),
        pores: soil.pores.slice()
      },
      ants: ants.map(a => ({ ...a, cargo: a.cargo && { ...a.cargo } })),
      sites: sites.map(site => ({
        ...site,
        arms: site.arms.map(snapshotArm),
        seed: site.seed && { ...site.seed },
        mark: site.mark && { ...site.mark }
      }))
    };
  }

  const view = snapshotImage();

  function ahead(ticks) {
    while (world.tick < view.tick + ticks) {
      world.step();
      world.step();
      const notes = pendingNotes;
      pendingNotes = [];
      queue.push({
        image: snapshotImage(),
        audio: world.audioSnapshot(notes)
      });
    }
    return queue;
  }

  function advance(ticks) {
    const frames = ahead(ticks);
    const count = Math.floor(ticks / 2);
    if (count <= 0) return null;
    const target = frames[Math.min(count - 1, frames.length - 1)];
    Object.assign(view, target.image);
    frames.splice(0, count);
    return target;
  }

  function touch(x, y, strength = 0.85) {
    world.touch(x, y, strength);
  }

  return { world, view, ahead, advance, touch };
}

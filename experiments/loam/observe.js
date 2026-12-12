// Collect counts across complete runs. No measurement threshold controls a plant.
import { Loam, HZ } from '../../static/loam/world.js';
import { strength } from '../../static/loam/sound.js';

const seeds = [2026, 317, 1304, 52, 1789, 7, 665, 4211];

function run(seed, seconds) {
  const vacant = new Map();
  const counts = { seed, seconds, placements: 0, lifts: 0, lifts_open_over_half: 0,
    daughters: 0, max_generation: 0, old_responses: 0, old_other_after_10s: 0 };
  const world = new Loam(seed, n => {
    if (n.kind !== 'root' || !n.empty || strength(n) < 0.00065) return;
    counts.old_responses++;
    const past = vacant.get(n.site);
    if (past.ant !== n.ant && n.at - past.time >= 10) counts.old_other_after_10s++;
  }, (kind, w, ant, site, seed) => {
    if (kind === 'land') {
      counts.placements++;
      return;
    }
    vacant.set(site.id, { time: w.time, ant: ant.id });
    if (kind === 'lift') {
      counts.lifts++;
      if (seed.open > 0.5) counts.lifts_open_over_half++;
    } else {
      counts.daughters++;
      counts.max_generation = Math.max(counts.max_generation, seed.generation);
    }
  });
  while (world.tick < seconds * HZ) world.step();
  return counts;
}

for (const seed of seeds) {
  const counts = run(seed, 600);
  if (seed === seeds[0]) console.log(Object.keys(counts).join(','));
  console.log(Object.values(counts).join(','));
}

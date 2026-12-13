// Paired initial worlds. Count each carried or planted seed once, even
// in the middle of a tangle. Vacant roots do not count as seeds.
import { Bed, REACH, response } from '../../static/understory/bed.js';
import { HZ } from '../../static/loam/world.js';

const runs = [2026, 317, 1304, 52, 1789, 7, 665, 4211];
// In the average control preserve the amount of extra attraction in this
// world, but erase its location. Average planted and vacant sites separately.
function equalize(bed) {
  const levels = [0, 0], counts = [0, 0];
  let last = null;
  bed.world.sense = (_, site) => {
    if (bed.sites !== last) {
      counts.fill(0);
      levels.fill(0);
      last = bed.sites;
      for (const n of last.values()) {
        const j = +(n.key > 0);
        levels[j] += response(n.shared);
        counts[j]++;
      }
    }
    const n = last.get(site.id);
    if (!n) return site.tremor;
    const j = +(n.key > 0);
    return site.tremor + levels[j] / counts[j];
  };
}

const options = {
  passive: {}, local: { feedback: true }, average: {},
  roots: { feedback: true, reach: 0 }, seeds: { feedback: true, soil: false },
  grounded: { feedback: true, cut: (a, b) => !!(a.carrier || b.carrier) }
};
const modes = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(options);
console.log('seed,mode,seconds,snapshots,seed_frames,alone,one_neighbour,two_or_more,planted_with_two_or_more,planted_frames,daughters,lifts');
for (const seed of runs) for (const mode of modes) {
  if (!Object.hasOwn(options, mode)) throw Error('Unknown condition');
  const bed = new Bed(seed, options[mode]);
  if (mode === 'average') equalize(bed);
  let snapshots = 0, planted = 0, group = 0, daughters = 0, lifts = 0;
  const count = [0, 0, 0];
  bed.world.onChange = kind => {
    if (kind === 'daughter') daughters++;
    if (kind === 'lift') lifts++;
  };
  while (bed.world.time < 300) {
    const f = bed.step();
    if (f.time <= 60 || f.tick % (HZ / 2)) continue;
    snapshots++;
    const seeds = [...f.bodies.values()].filter(a => a.key > 0);
    for (const a of seeds) {
      const neighbours = seeds.filter(b => b !== a && (a.x - b.x) ** 2 + (a.y - b.y) ** 2 < REACH ** 2).length;
      count[Math.min(neighbours, 2)]++;
      if (a.site) {
        planted++;
        if (neighbours >= 2) group++;
      }
    }
  }
  console.log([seed, mode, bed.world.time, snapshots, count.reduce((a, b) => a + b), ...count,
    group, planted, daughters, lifts].join(','));
}

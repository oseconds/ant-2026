// Reproduce the observations without rendering or audio hardware.
// node experiments/silk-forest/observe.js [seed ...] > runs.csv
import { Forest, HZ } from '../../static/silk/world.js';

const seeds = process.argv.slice(2).map(Number);
if (!seeds.length) seeds.push(2026, 317, 1304, 52, 1789, 7, 665, 4211);
console.log('seed,condition,seconds,threads,occupied_pods,largest_group,new_threads,plucks,responses,second_or_later,distinct_sounding_pods');
for (const seed of seeds) {
  for (const condition of ['off', 'on', 'off_then_on', 'no_sensing', 'no_relay']) {
    const notes = [];
    const forest = new Forest(seed, n => notes.push(n));
    forest.fatigue = condition !== 'off' && condition !== 'off_then_on';
    forest.listening = condition !== 'no_sensing';
    forest.relay = condition !== 'no_relay';
    for (let minute = 1; minute <= 10; minute++) {
      if (minute === 6 && condition === 'off_then_on') forest.fatigue = true;
      const born = forest.serial;
      for (let i = 0; i < HZ * 60; i++) forest.step();
      const counts = forest.pods.map(p => forest.ants.filter(a => a.last === p).length);
      const responses = notes.filter(n => n.kind === 'pod');
      console.log([seed, condition, forest.time, forest.threads.length, counts.filter(Boolean).length,
        Math.max(...counts), forest.serial - born, notes.length - responses.length, responses.length,
        responses.filter(n => n.hop > 1).length, new Set(responses.map(n => n.x)).size].join(','));
      notes.length = 0;
    }
  }
}

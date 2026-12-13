// Follow the long take. A negative key identifies a vacated site, a positive
// key follows a seed even as it changes location. The two numbering systems
// are independent.
import { Bed, REACH } from '../../static/understory/bed.js';
import { HZ } from '../../static/loam/world.js';

const bed = new Bed(2026, { feedback: true });
const interval = [1020, 1034];
let fromVacancies = 0, incoming = 0, total = 0, grouped = 0;
while (bed.world.time < 1800) {
  const frame = bed.step();
  const { time, bodies, notes } = frame;
  if (time > 990 && time < 1035) {
    const a = bodies.get(128), b = bodies.get(134);
    for (const n of notes) {
      if (n.kind !== 'fibre' || ![a?.site, b?.site].includes(n.site)) continue;
      console.log('touch', n.at.toFixed(4), 'ant', n.ant, 'seed', a?.site === n.site ? 128 : 134, 'site', n.site);
    }
    if (time > interval[0] && time <= interval[1]) {
      for (const e of bed.edges) {
        const sender = e.flux > 0 ? e.a : e.b;
        const receiver = e.flux > 0 ? e.b : e.a;
        if (receiver !== b) continue;
        incoming += Math.abs(e.flux);
        if (sender.key < 0) fromVacancies += Math.abs(e.flux);
        if (time === 1025) console.log(time, 'from', sender.key, 'to', b.key, 'per second', Math.abs(e.flux) * HZ / 2);
      }
    }
    if (time === 1020 || time === 1025 || time === 1030) {
      console.log(time, 'seed 134', 'total', b.energy, 'received', b.shared);
    }
    if (time === 1034) console.log('incoming via vacant sites', fromVacancies, 'of', incoming);
  }
  if (frame.tick % (HZ / 2)) continue;
  const seeds = [...bodies.values()].filter(n => n.key > 0);
  for (const a of seeds) {
    const neighbours = seeds.filter(b => b !== a && (a.x - b.x) ** 2 + (a.y - b.y) ** 2 < REACH ** 2);
    if (neighbours.length >= 2) grouped++;
    total++;
  }
  if (time % 60 === 0) {
    console.log('minute', time / 60, 'two or more neighbours', grouped, 'of', total);
    grouped = total = 0;
  }
}

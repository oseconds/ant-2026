// Does a response still matter after the ant that set it off has gone
// beyond sensory range? Hold only the rear pressure out of the sense term.
import assert from 'node:assert/strict';
import { Verso } from '../../static/verso/world.js';

const start = 40190, length = 14; // ticks 40191..40204
const round = x => Number(x.toFixed(10));
function trace({ frames = 7, only, except, skip = false } = {}) {
  const v = new Verso(5009), w = v.world, sense = w.sense;
  const visited = new Set(), path = [], marks = [];
  let source, closest = Infinity, firstPress, altered = 0;
  w.sense = (ant, site) => {
    const raw = sense(ant, site);
    if (w.tick <= start || w.tick > start + length || site.seed?.id !== 81) return raw;
    visited.add(ant.id);
    if (skip || w.tick > start + 2 * frames || (only && ant.id !== only) || ant.id === except) return raw;
    const { front, depth, strain } = v.sites.get(site.id).film;
    altered++;
    return raw + (0.5 * depth * front - Math.abs(strain));
  };
  while (w.time < 686) {
    const f = v.step();
    if (f.time < 665) continue;
    const n = f.bodies.get(81);
    if (f.tick === start - 214) firstPress = n.front;
    if (f.tick === start) {
      const { load } = v.skins.get(81);
      assert.equal(load.answer.id, 794);
      assert.equal(load.answer.ant, 10);
      assert.equal(load.ticks, 214);
      assert.equal(load.ant, 5);
      assert.equal(n.film.back, firstPress);
      source = n.film;
    }
    for (const q of f.notes) if (q.site === 198 && q.kind === 'fibre') marks.push([q.at, q.ant]);
    if (f.tick < start) continue;
    if (f.tick <= start + length) {
      const a = f.ants[9];
      closest = Math.min(closest, Math.hypot(a.x - n.x, a.y - n.y));
    }
    path.push(f.ants);
  }
  assert.ok(!visited.has(10));
  assert.ok(closest > 230);
  return { path, source, marks, closest, visited, altered };
}

const ref = trace({ skip: true });
const cases = [
  ['original', ref], ['only10', trace({ only: 10 })],
  ['oneFrame', trace({ frames: 1 })], ['sevenFrames', trace()],
  ['only4', trace({ only: 4 })], ['except4', trace({ except: 4 })]
];
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
console.log('condition,readsChanged,minDistance10,d4_1frame,d10_1frame,d10_1sec,nextTime,nextAnt,otherTouchesThrough686');
for (const [label, run] of cases) {
  assert.deepEqual(run.path[0], ref.path[0]);
  if (label === 'only10') assert.deepEqual(run.path, ref.path);
  const diff = (i, a) => distance(ref.path[i][a - 1], run.path[i][a - 1]);
  const after = run.marks.filter(m => m[0] > start / 60);
  const [time, ant] = after[0];
  const row = [label, run.altered, run.closest, diff(1, 4), diff(1, 10), diff(30, 10), time, ant, after.length - 1];
  console.log(row.map(x => typeof x === 'number' ? round(x) : x).join(','));
}
console.error('Pressures', ref.source, 'in range', [...ref.visited], 'original touches', ref.marks);

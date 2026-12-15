// Hold the yellow flower unchanged. Exchange only the position of 4 that
// 10 sees during avoidance. No other walker sees the substitute position.
import assert from 'node:assert/strict';
import { checkpoint } from './checkpoint.js';
import { restore } from '../../static/verso/resume.js';

const start = 40190, ticks = 14;
const snapshot = checkpoint(5009, 669);
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const xy = a => ({ x: a.x, y: a.y });

function run({ removeForFour = false, neighbour } = {}) {
  const v = restore(snapshot);
  const w = v.world, sense = w.sense, walk = w.walk.bind(w);
  const observing = () => w.tick > start && w.tick <= start + ticks;
  const seen = [], path = [], near = [], range = [], touches = [];
  let readings = 0, firstDistance10;
  w.sense = (a, site) => {
    const pressure = sense(a, site);
    if (!observing() || site.seed?.id !== 81) return pressure;
    assert.notEqual(a.id, 10);
    if (a.id !== 4) return pressure;
    range.push(distance(a, site));
    if (!removeForFour) return pressure;
    readings++;
    const { front, depth, strain } = v.sites.get(site.id).film;
    return pressure + (0.5 * depth * front - Math.abs(strain));
  };
  w.walk = a => {
    if (a.id !== 10 || w.tick <= start) return walk(a);
    const four = w.ants[3];
    if (observing()) {
      firstDistance10 ??= distance(a, w.sites.find(s => s.seed?.id === 81));
      near.push(distance(a, four));
      seen.push(xy(four));
      if (neighbour) w.ants[3] = { ...four, ...neighbour[seen.length - 1] };
    }
    try { walk(a); }
    finally { w.ants[3] = four; }
    path.push(xy(a));
  };
  while (w.time < 686) {
    const f = v.step();
    if (f.tick === start) assert.equal(f.bodies.get(81).film.felt, 0.2927920725847774);
    if (f.tick <= start) continue;
    for (const p of f.notes) if (p.kind === 'fibre' && p.site === 198) touches.push([p.at, p.ant]);
  }
  assert.equal(seen.length, ticks);
  assert.equal(range.length, ticks);
  return { seen, path, near, range, touches, readings, firstDistance10 };
}

const actual = run(), muted = run({ removeForFour: true });
const restored = run({ removeForFour: true, neighbour: actual.seen });
const copied = run({ neighbour: muted.seen });
const r = x => +x.toFixed(10);
console.log('condition,reads4,firstDistance4toFlower,firstDistance10toFlower,firstDistance4to10,ticksWithin34,d10_1tick,d10_2ticks,d10_14ticks,d10_1sec,nextTime,nextAnt');
for (const [key, x] of Object.entries({ actual, muted, restored, copied })) {
  const diff = n => distance(x.path[n - 1], actual.path[n - 1]);
  console.log([key, x.readings, ...[x.range[0], x.firstDistance10, x.near[0], x.near.filter(n => n < 34).length,
    diff(1), diff(2), diff(14), diff(60), ...x.touches[0]].map(r)].join(','));
}
assert.ok(distance(actual.path[0], muted.path[0]) > 0);
assert.deepEqual(actual.path.slice(0, 2), restored.path.slice(0, 2));
assert.deepEqual(muted.path.slice(0, 2), copied.path.slice(0, 2));

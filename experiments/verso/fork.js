// Change one read, by one listener, for two ticks. Probe a second path
// by transplanting only the later signal from a seedless root.
import assert from 'node:assert/strict';
import { replay, tick, coat } from './window.js';
import { HZ } from '../../static/loam/world.js';

const round = n => +n.toFixed(9);
const start = tick / HZ;
const until = 554;
const pass = { change: 12, only: 7 };
const oldPath = new Map(), newPath = new Map();

function trial(options) {
  const v = replay(options), w = v.world;
  const frames = new Map(), picks = [], pulses = [];
  w.onChange = (kind, world, ant, site, p) => {
    if (w.tick > tick && kind === 'daughter') picks.push([w.time, ant.id, p.parent]);
  };
  while (w.time < until) {
    const f = v.step();
    if (f.tick < tick) continue;
    if (f.tick === tick) {
      const skin = v.skins.get(coat);
      assert.equal(skin.load.answer.id, 180);
      assert.equal(skin.gap, 51);
      const m = f.bodies.get(coat).film;
      assert.equal(m.front, 0.9035406553463757);
      assert.equal(m.back, 0.9182278243941742);
    }
    frames.set(f.tick, f.ants);
    for (const q of f.notes) {
      if (q.ant === 7 && q.kind === 'root' && q.site === 125) {
        assert.equal(f.sites.get(q.site).empty, true);
        pulses.push(q);
      }
    }
  }
  return { frames, picks, pulses };
}

const reference = trial({ capture: oldPath });
const seven = trial({ ...pass, capture: newPath });
assert.equal(oldPath.size, newPath.size);
assert.ok(oldPath.size && [...oldPath].every(([k]) => newPath.has(k)));

function compare(label, run) {
  const differences = new Map();
  let firstFour, firstCell;
  for (const [t, a] of reference.frames) {
    const b = run.frames.get(t);
    const distances = a.map(({ x, y }, i) => Math.hypot(x - b[i].x, y - b[i].y));
    if (t === tick) assert.equal(Math.max(...distances), 0);
    if (!firstFour && distances[3]) firstFour = t;
    if (!firstCell && Math.max(...distances) >= 12) firstCell = t;
    differences.set(t, distances);
  }
  const at = dt => differences.get(tick + dt);
  const others = at(36).filter((d, j) => j !== 6 && d).length;
  const pulse = run.pulses[0];
  const picked = run.picks.find(p => p[2] === coat);
  const fields = [label, at(2)[6], at(30)[6], at(60)[6], at(120)[6],
    pulse?.at ?? '', pulse?.amp ?? '', others, firstFour ? firstFour / HZ : '',
    firstCell ? firstCell / HZ : '', ...picked?.slice(0, 2) ?? ['', '']];
  console.log(fields.map(n => typeof n === 'number' ? round(n) : n).join(','));
  return { others, firstFour, firstCell, picked };
}

console.log('condition,d7_1frame,d7_halfSec,d7_1sec,d7_2sec,root125time,root125amp,othersAt512.9,first4,firstCell,pick71,ant');
assert.equal(compare('unchanged', reference).picked[1], 4);
const changed = compare('only7', seven);
assert.equal(changed.others, 11);
assert.deepEqual(changed.picked, [548.35, 13, coat]);
assert.equal(compare('only4', trial({ change: 12, only: 4 })).firstFour, undefined);
assert.equal(compare('restore125', trial({ ...pass, relay: oldPath })).others, 1);
assert.equal(compare('copy125', trial({ relay: newPath })).others, 11);
compare('all', trial({ change: 12 }));
compare('allMinusTick', trial({ change: -1 }));
compare('allPlusTick', trial({ change: 1 }));
console.error('Reads per relay', oldPath.size, 'through', round(until - start), 'seconds after the intervention');

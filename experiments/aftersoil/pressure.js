// A close look at the single arrival in fork.mp4. All values are pressure
// retained in the shared state. None of these trims acts on playback volume.
import assert from 'node:assert/strict';
import { Earth } from '../../static/aftersoil/earth.js';
import { HZ } from '../../static/loam/world.js';
import { omit } from './score.js';

console.log('retained,firstPickupAt,source,elapsed');
for (const retained of [1, 0.999, 0.75, 0.5, 0.25, 0]) {
  let start, first;
  const earth = new Earth(2026, { omit(r) {
    if (!omit(r)) return false;
    assert.equal(start, undefined);
    start = earth.world.tick;
    r.amount *= retained;
    return retained === 0;
  } });
  const w = earth.world;
  w.onChange = (kind, world, ant, site, p) => {
    if (!start || first || ant.id !== 13 || kind === 'land') return;
    first = { tick: world.tick, source: kind === 'daughter' ? p.parent : p.id };
  };
  while (w.tick < (start ? start + 15 * HZ : 610 * HZ)) earth.step();
  assert.equal(start, 35726);
  const seconds = tick => Number((tick / HZ).toFixed(6));
  console.log(first ? [retained, seconds(first.tick), first.source, seconds(first.tick - start)].join(',') :
    retained + ',,,');
}

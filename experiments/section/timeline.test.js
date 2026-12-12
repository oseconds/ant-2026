import test from 'node:test';
import assert from 'node:assert/strict';
import { Loam } from '../../static/loam/world.js';
import { timeline } from '../../static/section/timeline.js';

function visible(w) {
  const { tick, time, soil, prints } = w;
  return {
    tick, time, prints,
    soil: [soil.water, soil.food, soil.grain, soil.pores],
    ants: w.ants.map(a => [a.id, a.x, a.y, a.theta, a.turn, a.stride, a.cargo]),
    sites: w.sites.map(s => [s.id, s.seed, s.mark, s.tremor, s.remains, s.reach,
      s.arms.map(a => [a.length, a.points, a.dx, a.dy])]),
    pulses: w.pulses.map(p => [p.at, p.end, p.s, p.amp, p.site.id])
  };
}

test('buffered pictures and contacts stay together across a lift, transport and replanting', () => {
  const notes = [];
  const direct = new Loam(2026, n => notes.push(n));
  const tape = timeline(2026);
  for (let i = 0; direct.time < 46; i++) {
    // Change the draw rate. Stop precomputing on mute and then listen again.
    const ticks = [2, 4, 2, 2, 6, 12][i % 6];
    const frames = tape.ahead(i % 100 < 65 ? 36 : ticks);
    assert.ok(frames.length <= 18);
    const next = frames.slice(0, ticks / 2).flatMap(f => f.notes);
    notes.length = 0;
    for (let j = 0; j < ticks; j++) direct.step();
    tape.advance(ticks);
    assert.deepEqual(next, notes);
    if (i % 17 === 0 || (direct.time > 17 && direct.time < 18)) {
      assert.deepEqual(visible(tape.view), visible(direct));
      for (const pulse of tape.view.pulses) {
        assert.ok(tape.view.sites.some(s => s.arms.some(a => a.origin === pulse.arm)));
      }
    }
  }
});

test('the fixed view catches up from the same empty forest', () => {
  const w = new Loam(2026), tape = timeline(2026, 120);
  while (w.time < 120) w.step();
  tape.ahead(36);
  assert.deepEqual(visible(tape.view), visible(w));
});

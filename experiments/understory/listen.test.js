import assert from 'node:assert/strict';
import test from 'node:test';
import { Bed, FPS } from '../../static/understory/bed.js';
import { Air } from '../../static/understory/air.js';
import { Fibre } from '../../static/understory/fibre.js';
import { Instrument, BLOCK, RATE } from '../../static/understory/instrument.js';
import { timeline } from '../../static/understory/timeline.js';

const peak = samples => samples.reduce((p, x) => Math.max(p, Math.abs(x)), 0);

test('the room starts at rest, disperses a pulse, then returns to rest', () => {
  const room = new Air(4.7);
  const l = new Float32Array(RATE * 9), r = new Float32Array(l.length);
  l[100] = 1;
  room.mix(l, r, 0.4);
  assert.equal(peak(l.subarray(0, 100)), 0);
  assert.equal(l[100], 1);
  assert.ok(peak(r.subarray(101, RATE)) > 1e-4);
  for (const a of [l, r]) assert.ok(peak(a.subarray(7 * RATE)) < 0.00001);
});

test('touches at different distances excite the same root differently', () => {
  function touch(s) {
    const n = { at: 1, ant: 7, site: 8, amp: 0.6, wet: 0.4, hz: 12300 / 112, s };
    const string = new Fibre(n, { near: 1, left: 1, right: 0.3 }, 1);
    const l = new Float32Array(RATE), r = new Float32Array(RATE);
    string.render(l, r, 331);
    assert.equal(peak(l.subarray(0, 331)), 0);
    assert.ok(peak(l) > 0 && peak(l) > peak(r));
    return l;
  }
  assert.deepEqual(touch(27), touch(27));
  assert.notDeepEqual(touch(27), touch(45));
});

test('a neighbour without a local strike can sound and its tail can die away', () => {
  const mic = new Instrument();
  const frame = { tick: 0, bodies: new Map(), ants: [], notes: [] };
  const node = { key: 17, site: 9, x: 320, y: 150, open: 0.2, damp: 0.5, hz: 170, energy: 0, shared: 0 };
  const sample = () => {
    frame.tick += 2;
    const [l, r] = mic.render(frame);
    assert.equal(l.length, BLOCK);
    assert.ok(peak(l) < 0.93 && peak(r) < 0.93);
    return peak(l) + peak(r);
  };
  frame.bodies.set(17, node);
  assert.equal(sample(), 0);
  frame.bodies.set(17, { ...node, energy: 0.12, shared: 0.12 });
  for (let k = 0; k < FPS; k++) sample();
  assert.ok(sample() > 0.003);
  frame.bodies.clear();
  assert.ok(sample() > 0.001);
  for (let k = 0; k < 9 * FPS; k++) sample();
  assert.ok(sample() < 1e-6);
});

test('mute, a different microphone and drawing ahead leave the same world', () => {
  const tape = timeline(new Bed(2026, { feedback: true }));
  const direct = new Bed(2026, { feedback: true });
  const mic = new Instrument('string');
  for (let i = 0; i < 32 * FPS; i++) {
    const ahead = tape.ahead(i % 60 < 37 ? 36 : 2);
    const f = direct.step();
    if (i % 30 < 3) mic.render(ahead[0].sound, undefined, true);
    if (i % 11 === 0) {
      assert.deepEqual(ahead[0].sound, f);
      assert.equal(ahead[0].image.tick, f.tick);
      assert.deepEqual(ahead[0].image.soil.water, direct.world.soil.water);
    }
    tape.advance(2);
  }
});

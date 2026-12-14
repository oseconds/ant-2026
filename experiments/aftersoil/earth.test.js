import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Earth } from '../../static/aftersoil/earth.js';
import { Bed } from '../../static/understory/bed.js';
import { omit } from './score.js';

const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-7, x + ' != ' + y);

test('a worn imprint has two ends, is inaccessible under a living root and decays with use', () => {
  const b = new Earth();
  const foot = { ant: 1, at: 0, x: 100, y: 52, site: 77, amp: 0.6, hz: 123, s: 60 };
  const body = { key: 29, hz: 118 };
  b.write(foot, body);
  b.write({ ...foot, at: 1.5, x: 160 }, body);
  assert.equal(b.records.size, 0);
  b.write({ ...foot, ant: 2, at: 2.5 }, body);
  const [link] = b.records;
  assert.equal(b.index.size, 2);
  const f = { ants: b.world.ants.map(() => ({ load: 0, hard: 0.5 })),
    sites: new Map([[77, body]]), calls: [] };
  const p = { ...link.b, ant: 5, at: 100 };
  b.read(p, f, b.world.soil);
  assert.equal(f.calls.length, 0);
  f.sites.clear();
  const before = link.strength;
  b.read(p, f, b.world.soil);
  assert.ok(link.strength < before);
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].at, 101);
  assert.equal(f.calls[0].to.x, 160);
  b.read({ ...p, at: 101.1 }, f, b.world.soil);
  assert.equal(f.calls.length, 1);
  b.forget(link);
  assert.equal(b.index.size, 0);
});

test('a muted return leaves the prior shared-pressure simulation intact', () => {
  const old = new Bed(317, { feedback: true });
  const now = new Earth(317, { returnGain: 0 });
  let calls = 0;
  while (now.world.time < 120) {
    const a = old.step(), b = now.step();
    calls += b.answers.length;
    if (b.tick % 60 === 0) {
      assert.deepEqual(a.ants, b.ants);
      assert.deepEqual(a.sites, b.sites);
    }
  }
  assert.ok(calls > 0);
});

function observe(control) {
  const actions = [], links = [], pulses = [];
  const bed = new Earth(2026, { omit: control ? omit : undefined });
  const w = bed.world;
  w.onChange = (kind, w, a, site, seed) => {
    if (kind === 'daughter' || seed.id === 120) actions.push([w.time, a.id, seed.id, seed.parent]);
  };
  let signature;
  while (w.time < (control ? 610 : 950)) {
    const f = bed.step();
    if (f.time === 595.4) signature = f.ants;
    for (const a of f.answers) {
      if (a.id === 17 || a.id === 297) links.push(a);
    }
    for (const r of f.transfers) if (omit(r)) pulses.push(r);
    if (f.tick % 60 === 0) {
      for (const [i, slot] of bed.index) {
        assert.ok(slot.size > 0 && slot.size <= 2);
        for (const record of slot) {
          assert.ok(bed.records.has(record));
          assert.ok(record.a.i === i || record.b.i === i);
        }
      }
      for (const n of f.bodies.values()) {
        assert.ok(n.shared >= 0 && n.energy >= n.shared - 1e-9);
      }
    }
  }
  return { actions, links, pulses, signature };
}

test('two observed intervals and the single blocked arrival replay at their measured times', () => {
  const live = observe(false), muted = observe(true);
  const far = live.links.find(c => c.id === 17);
  assert.equal(far.gone, true);
  assert.deepEqual([far.from.ant, far.to.ant, far.ant, far.use], [4, 5, 14, 1]);
  close(far.age, 893.05);
  close(far.at - far.start, 1);
  assert.deepEqual(far.receivers, []);
  assert.ok(live.actions.some(([t, a, , p]) => a === 14 && t < 64 && p === far.seed));
  const echo = live.links.find(c => c.id === 297 && c.use === 2);
  assert.equal(echo.gone, true);
  assert.deepEqual([echo.from.ant, echo.to.ant, echo.ant], [4, 7, 3]);
  close(echo.age, 395 + 28 / 60);
  close(echo.at - echo.start, 86 / 60);
  close(echo.from.at - echo.to.at, 86 / 60);
  assert.equal(live.pulses.length, 1);
  close(live.pulses[0].at, 595.41564032);
  close(live.pulses[0].amount, 0.024374828);
  assert.equal(live.pulses[0].seed, 75);
  let id = 75;
  for (const parent of [65, 52, 40, 26]) {
    id = live.actions.find(a => a[2] === id)[3];
    assert.equal(id, parent);
  }
  assert.deepEqual(live.signature, muted.signature);
  assert.deepEqual(echo, muted.links.find(c => c.id === 297 && c.use === 2));
  assert.equal(muted.pulses.length, 0);
  const pick = a => a.actions.find(([t, ant]) => t > 600 && ant === 13);
  assert.deepEqual(pick(live), [603.4, 13, 85, 75]);
  assert.equal(pick(muted)[3], 72);
  close(pick(muted)[0], 605 + 52 / 60);
});

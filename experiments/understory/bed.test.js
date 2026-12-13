import assert from 'node:assert/strict';
import test from 'node:test';
import { Loam } from '../../static/loam/world.js';
import { Bed, exchange } from '../../static/understory/bed.js';
import { takes, takeBed } from './takes.js';

test('a dense tangle redistributes pressure in parallel without minting energy', () => {
  const node = (energy, shared) => ({ energy, shared, degree: 0, sent: 0, got: 0 });
  const centre = node(1, 0.5);
  const rim = Array.from({ length: 60 }, () => node(0, 0));
  const far = node(0, 0);
  const edges = rim.flatMap(n => [{ a: centre, b: n, k: 3.1 }, { a: n, b: far, k: 2 }]);
  const all = [centre, ...rim, far];
  exchange(edges, all);
  assert.equal(far.energy, 0);
  assert.ok(rim.every(n => n.energy > 0 && n.energy === n.shared));
  assert.ok(all.every(n => n.energy >= n.shared && n.shared >= 0));
  assert.ok(Math.abs(all.reduce((sum, n) => sum + n.energy, 0) - 1) < 1e-12);
});

function paths(world) {
  return world.ants.map(a => [a.x, a.y, a.turn, a.cargo?.id]);
}

test('with no return to the ants, the same ant carries vibration across a gap', () => {
  const original = new Loam(2026);
  const open = takeBed(Bed, takes.relay);
  const missing = takeBed(Bed, takes.quiet);
  const upstream = takeBed(Bed, { ...takes.relay, omit: [6, 21, 98, 103.7] });
  let relay = 0, firstTouch;
  while (open.world.time < 106) {
    original.step();
    original.step();
    const f = open.step(), g = missing.step(), h = upstream.step();
    if (f.tick % 60 === 0) {
      for (const bed of [open, missing, upstream]) assert.deepEqual(paths(bed.world), paths(original));
    }
    if (f.time < 98) continue;
    const receiver = f.bodies.get(17);
    firstTouch ??= f.notes.find(n => n.kind === 'fibre' && n.site === receiver.site)?.at;
    if (f.time >= 102 && f.time <= 103.6) {
      const outward = (x, y) => open.edges.some(({ a, b, flux }) =>
        (flux > 0 && a.key === x && b.key === y) || (flux < 0 && a.key === y && b.key === x));
      assert.equal(f.bodies.get(21).carrier, 8);
      assert.ok(!outward(6, 17) && !outward(17, 6));
      if (outward(6, 21) && outward(21, 17)) relay++;
    }
    if (f.time === 103.6) {
      assert.ok(receiver.energy > 0.052 && receiver.energy < 0.054);
      assert.ok(g.bodies.get(17).energy < 0.0033);
      assert.ok(h.bodies.get(17).energy < 0.007);
      assert.ok(receiver.shared > 0.05);
    }
  }
  assert.ok(relay >= 45);
  assert.ok(firstTouch > 105.5 && firstTouch < 105.6);
  assert.deepEqual(open.world.soil.water, original.soil.water);
});

test('a temporary break between two loads changes who takes a seed after reconnection', () => {
  const run = take => {
    const bed = takeBed(Bed, take);
    const rows = [];
    let before;
    bed.world.onChange = (kind, w, a, s, p) => {
      if (a.id === 7 && w.time > 254.5) rows.push([kind, p.id, w.time.toFixed(2)]);
    };
    while (bed.world.time < 264) {
      const f = bed.step();
      if (f.time === 252) before = paths(bed.world);
      if (f.time === 253) {
        assert.equal(f.bodies.get(36).carrier, 7);
        assert.equal(f.bodies.get(43).carrier, 14);
        const linked = bed.edges.some(e => e.a.key === 36 && e.b.key === 43 && e.flux > 0);
        assert.equal(linked, !take.omit);
      }
    }
    return { rows, before };
  };
  const natural = run(takes.pair), cut = run(takes.apart);
  assert.deepEqual(natural.before, cut.before);
  assert.deepEqual(natural.rows, [['land', 36, '256.82'], ['lift', 36, '259.78']]);
  assert.deepEqual(cut.rows, [['land', 36, '256.82'], ['daughter', 46, '262.98']]);
});

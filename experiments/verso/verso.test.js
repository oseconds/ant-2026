import test from 'node:test';
import assert from 'node:assert/strict';
import { Earth } from '../../static/aftersoil/earth.js';
import { Skin, bend, MAX_GAP } from '../../static/verso/skin.js';
import { Verso } from '../../static/verso/world.js';
import { Ear, faces, BLOCK } from '../../static/verso/ear.js';
import { residue } from '../../static/verso/print.js';
import { cuts, lens } from './score.js';
import { checkpoint } from './checkpoint.js';
import { restore } from '../../static/verso/resume.js';

test('a new coat starts empty and resolves half frames, including across wrap', () => {
  for (const gap of [50, 51, 213, 214, MAX_GAP - 1, MAX_GAP]) {
    const coating = new Skin({ ticks: gap });
    const values = [];
    for (let i = 0; i < 500; i++) {
      const front = (i * 17 % 123) / 128, { back } = coating.press(front);
      values.push(front);
      const a = i - Math.floor(gap / 2), b = i - Math.ceil(gap / 2);
      assert.equal(back, ((values[a] ?? 0) + (values[b] ?? 0)) / 2);
      assert.equal(coating.past(), back);
    }
  }
  assert.throws(() => new Skin({ ticks: MAX_GAP + 1 }), RangeError);
});

test('equal pressures still the covered area. The two pickups sum to what the ants feel', () => {
  assert.equal(bend(0.7, 0.7, 1).felt, 0);
  assert.equal(bend(0.7, 0.7, 0).felt, 0.7);
  assert.equal(bend(0, 0.7, 1).strain, -0.35);
  assert.equal(bend(0.7, 0, 1).strain, 0.35);
  for (const a of [0, 0.12, 1, 1.6]) for (const b of [0, 0.3, 1]) {
    for (const d of [0, 0.25, 0.9, 1]) {
      const film = bend(a, b, d);
      const [out, inside] = faces({ film });
      assert.equal(out + inside, film.felt);
      assert.ok(out >= 0 && inside >= 0 && film.felt <= Math.max(a, b));
    }
  }
});

test('no wet deposit at a living receiver. What leaves the vacant pore is on the coat', () => {
  const v = new Verso(81);
  const empty = { amp: 0.28, from: { at: 1 }, to: { x: 20, y: 40, i: 301, at: 2.25 }, receivers: [] };
  v.settle({ tick: 2, answers: [{ ...empty, receivers: [{ seed: 19 }] }] });
  assert.equal(v.pores.size, 0);
  v.settle({ tick: 4, answers: [empty, { ...empty, amp: 0.17 }] });
  assert.equal(v.pores.get(301).answer, empty);
  const f = { tick: 4, loads: [] };
  v.brush({ key: 2, carrier: 4, x: 28, y: 40 }, f);
  assert.equal(f.loads.length, 0);
  for (let j = 0; j < 5; j++) v.brush({ key: 2, carrier: 4, x: 20, y: 40 }, f);
  assert.equal(f.loads.length, 1);
  const skin = v.skins.get(2);
  assert.equal(skin.gap, 75);
  assert.ok(Math.abs(skin.mass + v.pores.get(301).mass - empty.amp) < 1e-12);
});

test('when feedback is bypassed, even a moving observer and a changed gap leave the old walk intact', () => {
  const earth = new Earth(81), observer = new Verso(81, { listen: false, retime: () => 127 });
  const ear = new Ear();
  let acquired = 0;
  while (earth.world.time < 155) {
    const a = earth.step(), b = observer.step();
    acquired += b.loads.length;
    if (b.tick % 22 === 0) {
      residue(observer);
      ear.render(b, [80 + b.time, 315, 190, 114], b.tick % 44 === 0);
    }
    for (const ant of a.ants) {
      const other = b.ants[ant.id - 1];
      assert.equal(ant.x, other.x);
      assert.equal(ant.y, other.y);
    }
  }
  assert.ok(acquired > 0);
});

test('a silent surface is silent. A reversed pressure excites bounded deterministic stereo', () => {
  const a = new Ear({ solo: 1 }), b = new Ear({ solo: 1 });
  const n = { key: 1, x: 320, y: 400, wet: 0.5, open: 0.3, hz: 182, front: 0 };
  const f = { bodies: new Map([[1, n]]) };
  let peak = 0, difference = 0;
  for (let i = 0; i < 45; i++) {
    n.film = bend(0, i < 5 ? 0 : Math.exp(-(i - 5) / 11), 1);
    const [l, r] = a.render(f);
    assert.deepEqual([l, r], b.render(f));
    assert.equal(l.length, BLOCK);
    for (let j = 0; j < BLOCK; j++) {
      peak = Math.max(peak, Math.abs(l[j]), Math.abs(r[j]));
      difference += Math.abs(l[j] - r[j]);
    }
    if (i < 5) assert.equal(peak, 0);
  }
  assert.ok(peak > 0.01 && peak < 0.951 && difference > 1);
});

test('the imprint stays on the lifted seed, and the daughter starts without it', () => {
  const v = new Verso(81);
  const seen = [], events = [];
  const saved = restore(checkpoint(81, 493)), microphone = new Ear();
  v.world.onChange = (kind, w, a, site, p) => {
    if (p.id === 71 || p.parent === 71) events.push([kind, a.id, p.id]);
  };
  while (v.world.time < 519) {
    const f = v.step(), n = f.bodies.get(71);
    if (f.time > 493) {
      const resumed = saved.step();
      if (resumed.time > 505 && resumed.time < 515) microphone.render(resumed, [209, 341, 190, 114]);
      assert.deepEqual(f.ants, resumed.ants);
      assert.deepEqual(n?.film, resumed.bodies.get(71)?.film);
    }
    if (f.tick === 26664) {
      const { load } = v.skins.get(71);
      const a = load.answer;
      assert.deepEqual([a.from.ant, a.to.ant, a.ant, load.ant, load.ticks], [13, 15, 3, 9, 51]);
      assert.ok(a.gone && !a.receivers.length && !n.film.back);
    }
    if (f.tick >= 26664 && n) {
      const current = n.carrier ?? -n.site;
      if (current !== seen.at(-1)) seen.push(current);
      assert.equal(v.skins.get(71).load.answer.id, 180);
    }
    if (f.tick === 30738) {
      assert.ok(Math.abs(n.film.felt - 0.09692412754) < 1e-7);
      assert.ok(Math.abs(v.skins.get(71).past(63) - 0.25879713) < 1e-7);
    }
  }
  assert.deepEqual(seen, [9, -136, 13, -138]);
  assert.deepEqual(events, [['daughter', 9, 71], ['land', 9, 71], ['lift', 13, 71],
    ['land', 13, 71], ['daughter', 4, 78]]);
  assert.ok(!v.skins.has(71) && !v.skins.has(78));
});

test('all published camera paths stay on the paper', () => {
  for (const [name, spans] of Object.entries(cuts)) for (const [lo, hi] of spans) {
    for (let t = lo * 30; t <= hi * 30; t++) {
      const [x, y, w, h] = lens(t / 30, name);
      assert.ok(w > 0 && h > 0 && x >= 0 && x + w <= 1200 && y >= 0 && y + h <= 720);
    }
  }
});

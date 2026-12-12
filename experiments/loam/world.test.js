import test from 'node:test';
import assert from 'node:assert/strict';
import { Loam, HZ, WIDTH, HEIGHT, resonance } from '../../static/loam/world.js';
import { cell, Soil } from '../../static/loam/soil.js';
import { atTip, onRoot, touched } from '../../static/loam/root.js';

const near = (a, b, epsilon = 1e-6) => assert.ok(Math.abs(a - b) <= epsilon, a + ' != ' + b);
const unit = n => assert.ok(n >= 0 && n <= 1);
function advance(w, time) { while (w.tick < Math.round(time * HZ)) w.step(); }

test('initial seeds enter in jaws, nobody starts on a planted site', () => {
  const a = new Loam(), b = new Loam(317);
  assert.equal(a.sites.length, 0);
  assert.equal(a.ants.length, 15);
  assert.ok(a.ants.every(p => p.cargo && p.cargo.open === 0));
  advance(a, 15);
  advance(b, 15);
  assert.ok(a.sites.length > 0);
  assert.notEqual(a.sites[0].x, b.sites[0].x);
});

test('a disturbed patch takes on more water in rain and loses more in dry weather', () => {
  const i = cell(310, 202);
  for (const rain of [1, -1]) {
    const a = new Soil(73), b = new Soil(73);
    for (const soil of [a, b]) {
      soil.water.fill(0.25);
      soil.front.fill(rain * Math.PI / 2);
      soil.back.fill(rain === 1 ? 0 : Math.PI);
    }
    a.stepOn(i, 0.75);
    a.advance(0, 0.2);
    b.advance(0, 0.2);
    assert.ok(rain * (a.water[i] - b.water[i]) > 0);
  }
});

test('a re-lift leaves grown geometry, keeps its original identity and creates no duplicate food', () => {
  const w = new Loam();
  advance(w, 17.1);
  const s = w.sites.find(site => site.id === 2), p = s.seed;
  while (s.seed && w.time < 18) w.step();
  const tips = s.arms.map(arm => atTip(arm));
  advance(w, 18);
  assert.equal(w.ants[5].cargo, p);
  assert.equal(w.ants[11].cargo.id, 6);
  assert.equal(s.seed, null);
  assert.ok(s.remains < 1);
  assert.deepEqual(s.arms.map(arm => atTip(arm)), tips);
  assert.ok(touched(s, tips[1].x, tips[1].y));
  const a = w.ants[5], available = a.crumbs + 0.33 * p.coat;
  advance(w, 22.3);
  assert.ok(a.crumbs > 0);
  near(a.crumbs + 0.33 * p.coat, available);
  advance(w, 22.4);
  assert.equal(a.crumbs, 0);
  assert.equal(w.sites.find(s => s.id === 22).seed, p);
});

test('root contact has nonzero travel time and can sound after a departure', () => {
  const notes = [];
  const w = new Loam(2026, n => { if (n.site === 2) notes.push(n); });
  advance(w, 61);
  const old = notes.find(n => n.kind === 'root' && n.empty && n.ant === 4);
  const attack = notes.find(n => n.kind === 'fibre' && n.ant === old.ant && n.s === old.s);
  assert.ok(old.at > 58 && old.at < 59);
  assert.ok(old.at - attack.at > 0.1);
  const p = w.sites.find(site => site.id === 2);
  assert.equal(p.seed, null);
  assert.ok(w.sites.some(s => s.seed?.id === 12 && s !== p));
});

test('similar opening on the same plant can have two different histories and responses', () => {
  const notes = [];
  const w = new Loam(2026, n => {
    if (n.site === 23 && n.kind === 'root' && Math.abs(n.open - 0.212) < 0.005) notes.push(n);
  });
  advance(w, 94);
  assert.equal(notes.length, 2);
  near(notes[0].hz, 197.89, 0.1);
  near(notes[1].hz, 133.55, 0.1);
  assert.ok(notes[0].anchor < notes[1].anchor);
  const s = w.sites.find(s => s.id === 23);
  assert.equal(s.seed.id, 6);
  assert.ok(resonance(s, 0.3).hz > resonance(s, 0.6).hz);
});

test('releasing nutrients at one vacated site affects a later root in the same soil cell', () => {
  const a = new Loam(), b = new Loam();
  b.returnFood = s => s.id !== 11;
  const get = (w, id) => w.sites.find(s => s.id === id);
  const tip = (w, id, j) => atTip(get(w, id).arms[j]);
  advance(a, 70.6);
  advance(b, 70.6);
  const old = tip(a, 11, 0), fresh = tip(a, 18, 4), i = cell(old.x, old.y);
  assert.equal(i, cell(fresh.x, fresh.y));
  assert.ok(a.soil.food[i] > b.soil.food[i]);
  assert.equal(get(a, 18).seed.crown, get(b, 18).seed.crown);
  advance(a, 77.6);
  advance(b, 77.6);
  near(get(a, 18).arms[4].theta - get(b, 18).arms[4].theta, 0.66);
});

test('a long take is bounded and count-preserving across transport and new generations', () => {
  let inherited = false, carried = false;
  const w = new Loam(2026, n => {
    assert.ok([n.amp, n.hz, n.at, n.x, n.y].every(Number.isFinite));
  }, (kind, w, ant, s, seed) => {
    if (kind === 'daughter' && seed.parent === 6 && seed.id === 26) inherited = true;
    if (kind === 'lift' && seed.id === 26 && seed.open > 0.5) carried = true;
  });
  for (let t = 1; t <= 260; t++) {
    advance(w, t);
    const live = [...w.sites.map(s => s.seed), ...w.ants.map(a => a.cargo)].filter(Boolean);
    assert.equal(live.length, 15);
    assert.equal(new Set(live.map(p => p.id)).size, 15);
    for (const a of w.ants) {
      assert.ok(a.x >= 0 && a.x <= WIDTH);
      assert.ok(a.y >= 0 && a.y <= HEIGHT);
    }
    for (const p of live) [p.open, p.water, p.crown, p.fruit, p.coat, p.nectar].forEach(unit);
    for (const s of w.sites) {
      unit(s.anchor);
      unit(s.remains);
      for (const a of s.arms) {
        const tip = atTip(a), along = onRoot(a, a.length);
        near(tip.x, along.x);
        near(tip.y, along.y);
      }
    }
    if (t % 10 === 0) for (const field of [w.soil.water, w.soil.pores, w.soil.food]) field.forEach(unit);
  }
  assert.ok(inherited && carried);
});

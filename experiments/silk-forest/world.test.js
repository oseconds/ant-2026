import test from 'node:test';
import assert from 'node:assert/strict';
import { Forest, HZ } from '../../static/silk/world.js';

function advance(forest, seconds) {
  for (let i = 0; i < seconds * HZ; i++) forest.step();
}

test('the same initial walk can settle, then spread when tired seeds repel ants', () => {
  const f = new Forest(2026);
  f.fatigue = false;
  advance(f, 300);
  assert.equal(f.threads.length, 4);
  const before = f.serial;
  f.fatigue = true;
  advance(f, 20);
  assert.equal(f.threads.length, 20);
  assert.ok(f.serial > before);
});

test('sleep stops the ants but leaves a resonant forest. Cutting the last path isolates a seed', () => {
  const events = [];
  const f = new Forest(2026, n => events.push(n));
  f.fatigue = false;
  advance(f, 300);
  f.fatigue = true;
  advance(f, 43);
  f.awake = false;
  const ants = f.ants.map(a => [a.x, a.y]);
  assert.ok(f.waves.length > 0);
  advance(f, 6);
  assert.equal(f.waves.length, 0);
  const pod = f.pods[11];
  events.length = 0;
  f.brush(pod);
  advance(f, 5);
  const first = events[0];
  assert.equal(first.kind, 'pod');
  assert.ok(events.some(e => e.hop > 1 && e.at > first.at));
  for (const [x, y] of [[1014, 465], [1100, 495], [943, 361]]) {
    f.brush({ x, y }, null, true);
    advance(f, 1);
  }
  assert.equal(events.filter(e => e.kind === 'cut').length, 3);
  advance(f, 2);
  events.length = 0;
  f.brush(pod);
  advance(f, 4);
  assert.equal(events.length, 1);
  assert.ok(events[0].hz > first.hz);
  assert.deepEqual(f.ants.map(a => [a.x, a.y]), ants);
});

test('turning off relays preserves direct notes and removes all higher hops', () => {
  const notes = [];
  const f = new Forest(317, n => notes.push(n));
  f.relay = false;
  advance(f, 60);
  assert.ok(notes.some(n => n.kind === 'silk'));
  assert.ok(notes.some(n => n.hop === 1));
  assert.ok(notes.every(n => n.hop <= 1 && n.hz > 0 && Number.isFinite(n.hz)));
});

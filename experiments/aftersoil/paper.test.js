import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Patch, Sheet, LIFE } from '../../static/aftersoil/paper.js';
import { Microphone, BLOCK, RATE } from '../../static/aftersoil/voice.js';
import { FPS } from '../../static/understory/bed.js';

test('water precedes carbon and the fibres can only retain or lose pigment', () => {
  const dry = new Patch(48, 82, 0), wet = new Patch(48, 82, 1);
  const total = p => p.bound + p.mobile;
  for (const patch of [dry, wet]) {
    let previous = patch.read();
    assert.ok(Math.abs(total(previous) - 1) < 1e-6);
    for (let i = 0; i < LIFE * FPS; i++) {
      patch.step();
      const image = patch.read();
      assert.ok(image.liquid <= previous.liquid);
      assert.ok(total(image) <= total(previous) + 1e-6);
      assert.ok(image.reach > image.radius);
      if (i === 2 * FPS) assert.ok(image.bound > 0.12);
      if (i % FPS === 0) {
        for (const field of [patch.free, patch.fixed, patch.water]) assert.ok(field.every(v => v >= 0));
      }
      previous = image;
    }
    assert.ok(total(previous) < 0.2);
  }
  assert.ok(wet.read().radius > dry.read().radius);
});

function eventFrame(i) {
  const note = { kind: 'fibre', x: 100, y: 60, ant: 7, amp: 0.78, site: 3,
    at: 1 / 60, hz: 126, wet: 0.54, s: 46 };
  return { time: (i + 1) / FPS, tick: 2 * i + 2, bodies: new Map(), ants: [],
    sites: new Map([[3, { hz: 151 }]]), calls: [], answers: [], notes: i === 0 ? [note] : [] };
}

test('an earlier picture is immutable and silence alone deposits no carbon', () => {
  const sheet = new Sheet();
  const first = sheet.advance(eventFrame(0));
  const mask = first[0].mask.slice();
  for (let i = 1; i <= LIFE * FPS; i++) sheet.advance(eventFrame(i));
  assert.deepEqual(first[0].mask, mask);
  assert.equal(first[0].age, 0);
  assert.deepEqual(sheet.drops, []);
});

test('the same excitation leaves a reproducible, widening stereo tail on paper', () => {
  const sheet = new Sheet(), a = new Microphone(), b = new Microphone();
  const dry = new Microphone();
  dry.mix.ink = 0;
  const view = [0, 0, 200, 120];
  let wetTail = 0, dryTail = 0, side = 0;
  assert.equal(RATE, 48000);
  assert.equal(BLOCK * FPS, RATE);
  for (let i = 0; i < 6 * FPS; i++) {
    const f = eventFrame(i);
    const drops = sheet.advance(f);
    const [l, r] = a.render(f, drops, view);
    const [dl, dr] = dry.render(f, drops, view);
    assert.deepEqual([l, r], b.render(f, drops, view));
    if (i === 0) {
      assert.equal(l.slice(0, BLOCK / 2).every(x => x === 0), true);
      assert.deepEqual([l, r], [dl, dr]);
    }
    for (let j = 0; j < BLOCK; j++) {
      assert.ok(Math.abs(l[j]) < 0.94 && Math.abs(r[j]) < 0.94);
      if (i < 2 * FPS) continue;
      wetTail += l[j] ** 2 + r[j] ** 2;
      dryTail += dl[j] ** 2 + dr[j] ** 2;
      side += (l[j] - r[j]) ** 2;
    }
  }
  assert.ok(wetTail > 4 * dryTail);
  assert.ok(side > wetTail * 0.02);
});

test('no soundtrack runs independently of events', () => {
  const mic = new Microphone();
  for (let i = 1; i < FPS; i++) {
    for (const channel of mic.render(eventFrame(i), [])) assert.ok(channel.every(x => x === 0));
  }
});

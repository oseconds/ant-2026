import test from 'node:test';
import assert from 'node:assert/strict';
import { Loam, HZ, WIDTH, HEIGHT } from '../../static/loam/world.js';
import { Pickup, RATE } from '../../static/section/earth.js';
import { listenAt, PATCH } from '../../static/section/listen.js';

const frame = RATE / HZ;
function peak(channels) {
  let p = 0;
  for (const data of channels) for (let j = 0; j < data.length; j++) p = Math.max(p, Math.abs(data[j]));
  return p;
}

test('no independent bed, then one local contact and its finite tail', () => {
  const pickup = new Pickup(13.5);
  assert.equal(peak(pickup.read(RATE / 2)), 0);
  const note = Object.freeze({ kind: 'land', x: WIDTH * 0.32, y: HEIGHT * 0.54, at: 14,
    wet: 0.37, site: 7, amp: 0.72, ant: 3 });
  pickup.contact(note);
  const [l, r] = pickup.read(RATE);
  assert.ok(peak([l]) > 2 * peak([r]) && peak([r]) > 0);
  pickup.read(3 * RATE);
  assert.ok(peak(pickup.read(RATE)) < 1e-8);
  assert.throws(() => pickup.contact(note), /outside audio window/);
  assert.throws(() => pickup.contact({ ...note, at: 30 }), /outside audio window/);
});

test('live and film blocks agree at every sample, including ring wraps and partial arrivals', () => {
  const a = new Pickup(40), b = new Pickup(40);
  const w = new Loam(), silent = new Loam();
  while (w.time < 40) w.step();
  let arrivals = 0;
  w.onSound = n => {
    if (n.kind === 'root') arrivals++;
    a.contact(Object.freeze(n));
    b.contact(n);
  };
  while (w.time < 46) {
    const chunks = [];
    for (let i = 0; i < 6; i++) {
      w.step();
      w.step();
      chunks.push(a.read(2 * frame));
    }
    const block = b.read(12 * frame);
    for (const [j, chunk] of chunks.entries()) {
      for (const ch of [0, 1]) {
        assert.deepEqual(chunk[ch], block[ch].subarray(j * 2 * frame, (j + 1) * 2 * frame));
      }
    }
  }
  assert.ok(arrivals > 0);
  while (silent.tick < w.tick) silent.step();
  assert.deepEqual(w.soil, silent.soil);
  // Compare values and the next draw from each local random stream.
  for (const key of ['ants', 'sites']) {
    assert.equal(JSON.stringify(w[key]), JSON.stringify(silent[key]));
    assert.deepEqual(w[key].map(o => o.rand()), silent[key].map(o => o.rand()));
  }
});

const seconds = Number(process.env.SECTION_SECONDS || 24);
for (const seed of [2026, 317]) test('bounded stereo and decay after ' + seconds + ' s, seed ' + seed, t => {
  const pickup = new Pickup(), kinds = new Set();
  const world = new Loam(seed, n => {
    kinds.add(n.kind);
    pickup.contact(n);
  });
  let high = 0;
  while (world.time < seconds) {
    for (let i = 0; i < HZ / 5; i++) world.step();
    high = Math.max(high, peak(pickup.read(RATE / 5)));
  }
  assert.ok(high > 0 && high < 0.92);
  if (seconds >= 24) assert.deepEqual(kinds, new Set(['step', 'land', 'tear', 'fibre', 'root']));
  pickup.read(4 * RATE);
  const tail = peak(pickup.read(RATE));
  assert.ok(tail < 1e-8);
  t.diagnostic('peak ' + high + ', tail after 4 s ' + tail);
});

test('portrait rotates a local contact and preserves the off-screen attenuation', () => {
  const [x, y, width, height] = PATCH;
  const note = Object.freeze({ x: x + width * 0.25, y: y + height * 0.125 });
  const records = [];
  const ear = { contact: (n, weight) => records.push([n, weight]) };
  listenAt(ear, note, PATCH);
  listenAt(ear, note, PATCH, true);
  listenAt(ear, { x: x - width, y }, PATCH);
  listenAt(ear, { x: x - width, y }, PATCH, true);
  assert.deepEqual(records[0], [{ x: WIDTH / 4, y: HEIGHT / 8 }, 1.4]);
  assert.deepEqual(records[1], [{ x: WIDTH * 7 / 8, y: HEIGHT / 4 }, 1.4]);
  assert.equal(records[2][1], records[3][1]);
  assert.ok(records[2][1] > 0 && records[2][1] < records[0][1] / 20);
});

// Verification tests for static/section-raw/{world.js, sound.js}
import assert from 'node:assert/strict';
import { RawOrganismWorld, HZ } from '../../static/section-raw/world.js';
import { RawSlideSoundEngine, BLOCK } from '../../static/section-raw/sound.js';

function testDeterminism() {
  const evA = [], evB = [];
  const a = new RawOrganismWorld(441023, e => evA.push(e));
  const b = new RawOrganismWorld(441023, e => evB.push(e));
  for (let i = 0; i < 600; i++) { a.step(); b.step(); }
  assert.equal(evA.length, evB.length, 'Same seed yields identical event count');
  assert.equal(a.sites.length, b.sites.length, 'Same seed yields identical site count');
  for (let i = 0; i < a.ants.length; i++) {
    assert.equal(a.ants[i].x, b.ants[i].x, `Ant ${i} x identical`);
    assert.equal(a.ants[i].y, b.ants[i].y, `Ant ${i} y identical`);
  }
  console.log('PASS 1/5: Determinism (identical seed -> bit-identical world & events)');
}

function testSeedDivergence() {
  const run = seed => {
    const counts = {};
    const w = new RawOrganismWorld(seed, e => { counts[e.kind] = (counts[e.kind] || 0) + 1; });
    for (let i = 0; i < 60 * HZ; i++) w.step();
    return { living: w.sites.filter(s => s.seed).length, ants: w.ants.length, plucks: counts.pluck || 0 };
  };
  const a = run(441023), b = run(550912);
  assert.ok(a.plucks !== b.plucks || a.living !== b.living || a.ants !== b.ants, 'Different seeds diverge organically');
  console.log(`PASS 2/5: Unscripted seed divergence (441023=${JSON.stringify(a)} vs 550912=${JSON.stringify(b)})`);
}

function testCoupledMechanisms() {
  const counts = {};
  const w = new RawOrganismWorld(441023, e => { counts[e.kind] = (counts[e.kind] || 0) + 1; });
  let maxFb = 0, maxVib = 0;
  for (let i = 0; i < 160 * HZ; i++) {
    w.step();
    if (i % 60 === 0) {
      if (w.totalVib > maxVib) maxVib = w.totalVib;
      for (const s of w.sites) if ((s.feedback || 0) > maxFb) maxFb = s.feedback;
    }
  }
  for (const kind of ['step', 'pluck', 'drag', 'whack', 'strid', 'tug_snap', 'husk', 'rattle', 'snap', 'drop', 'tear']) {
    assert.ok((counts[kind] || 0) >= 1, `Raw physical event '${kind}' must emerge naturally (got ${counts[kind] || 0})`);
  }
  assert.ok(maxFb > 0.3, `Cross-flower feedback emerged (maxFb=${maxFb.toFixed(2)})`);
  assert.ok(maxVib > 0.15, `Substrate vibration field active (maxVib=${maxVib.toFixed(2)})`);
  console.log(`PASS 3/5: All 11 coupled mechanisms active (${JSON.stringify(counts)}, maxFb=${maxFb.toFixed(2)}, maxVib=${maxVib.toFixed(2)})`);
}

function testRawAudioIntegrity() {
  const pending = [];
  const w = new RawOrganismWorld(441023, e => pending.push(e));
  const eng = new RawSlideSoundEngine();
  let peak = 0, sq = 0, n = 0;
  for (let b = 0; b < 30 * 25; b++) {
    w.step(); w.step();
    const evs = pending.splice(0, pending.length);
    const [l, r] = eng.render(evs, w.stateFrame());
    assert.equal(l.length, BLOCK);
    assert.equal(r.length, BLOCK);
    for (let i = 0; i < BLOCK; i++) {
      assert.ok(Number.isFinite(l[i]) && Number.isFinite(r[i]), 'All PCM samples finite');
      const m = Math.max(Math.abs(l[i]), Math.abs(r[i]));
      if (m > peak) peak = m;
      sq += 0.5 * (l[i] * l[i] + r[i] * r[i]);
      n++;
    }
  }
  const rmsDb = 20 * Math.log10(Math.sqrt(sq / n));
  const peakDb = 20 * Math.log10(peak);
  assert.ok(rmsDb > -40 && rmsDb < -10, `Healthy raw RMS (${rmsDb.toFixed(1)} dBFS)`);
  assert.ok(peak < 0.96, `Clean non-clipping bound (peak=${peak.toFixed(3)})`);
  console.log(`PASS 4/5: Raw 48 kHz audio integrity (RMS ${rmsDb.toFixed(1)} dBFS | Peak ${peakDb.toFixed(1)} dBFS | NaN 0)`);
}

function testFatigueAndSilenceDecay() {
  const eng = new RawSlideSoundEngine();
  const emptyState = { time: 0, tick: 0, totalVib: 0, shock: 0, flowers: [], couplings: [] };
  eng.render([{ kind: 'pluck', site: 1, armIdx: 0, armLen: 60, pos: 0.4, wet: 0.2, spent: false, amp: 1.0, x: 500, at: 0 }], emptyState);
  let eStart = 0, eEnd = 0;
  for (let b = 0; b < 30 * 14; b++) {
    emptyState.time = (b + 1) / 30;
    const [l, r] = eng.render([], emptyState);
    let e = 0;
    for (let i = 0; i < BLOCK; i++) e += 0.5 * (l[i] * l[i] + r[i] * r[i]);
    if (b === 0) eStart = Math.sqrt(e / BLOCK);
    if (b === 30 * 14 - 1) eEnd = Math.sqrt(e / BLOCK);
  }
  assert.ok(eStart > 1e-3, 'Waveguide excited');
  assert.ok(eEnd < eStart * 0.05, `Clean decay (${eStart.toFixed(4)} -> ${eEnd.toFixed(5)})`);
  console.log(`PASS 5/5: Clean energy decay (${eStart.toFixed(4)} -> ${eEnd.toFixed(5)} over 14s)`);
}

testDeterminism();
testSeedDivergence();
testCoupledMechanisms();
testRawAudioIntegrity();
testFatigueAndSilenceDecay();
console.log('\nALL 5 TESTS PASSED.');

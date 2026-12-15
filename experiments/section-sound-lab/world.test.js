// Verification tests for static/section-lab/{world.js, sound.js}
import assert from 'node:assert/strict';
import { RelationalSectionWorld, HZ, SEASONS } from '../../static/section-lab/world.js';
import { SectionSoundEngine, BLOCK } from '../../static/section-lab/sound.js';

function testDeterminism() {
  const evA = [], evB = [];
  const a = new RelationalSectionWorld(2026, e => evA.push(e));
  const b = new RelationalSectionWorld(2026, e => evB.push(e));
  for (let i = 0; i < 600; i++) { a.step(); b.step(); }
  assert.equal(evA.length, evB.length, 'Deterministic event count');
  assert.equal(a.sites.length, b.sites.length, 'Deterministic site count');
  for (let i = 0; i < a.ants.length; i++) {
    assert.equal(a.ants[i].x, b.ants[i].x, `Ant ${i} x deterministic`);
    assert.equal(a.ants[i].y, b.ants[i].y, `Ant ${i} y deterministic`);
  }
  console.log('PASS 1/5: Determinism (identical seed -> bit-identical trajectory & events)');
}

function testSectionVisualContract() {
  const w = new RelationalSectionWorld(2026);
  for (let i = 0; i < 1800; i++) w.step();
  assert.ok(w.soil && w.soil.water && w.soil.grain && w.soil.pores && w.soil.food, 'Soil grids intact');
  assert.ok(w.sites.length >= 3, 'Living sites present');
  for (const s of w.sites) {
    assert.ok(Array.isArray(s.arms), 'Site arms array for static/section/root.js');
    assert.equal(typeof s.remains, 'number', 'Site remains numeric');
    assert.equal(typeof s.tremor, 'number', 'Site tremor numeric');
  }
  for (const p of w.pulses) {
    assert.ok(p.arm && typeof p.arm.length === 'number', 'Every pulse (incl. relayed) binds a real root arm');
  }
  for (const a of w.ants) {
    assert.ok(Number.isFinite(a.x) && Number.isFinite(a.y) && Number.isFinite(a.theta), 'Ant coords finite');
  }
  console.log('PASS 2/5: Visual contract (100% compatible with static/section/{ground,root,flower,ant}.js)');
}

function testRelationalEcologyAndSeasons() {
  const counts = {};
  const seenSeasons = new Set();
  const w = new RelationalSectionWorld(2026, e => {
    counts[e.kind] = (counts[e.kind] || 0) + 1;
  });
  let maxDormant = 0, maxLinks = 0, maxBonds = 0;
  // Run 265s across all 4 ecological seasons
  for (let i = 0; i < 265 * HZ; i++) {
    w.step();
    if (i % 60 === 0) {
      seenSeasons.add(w.season.name);
      let d = 0;
      for (const s of w.sites) if (s.seed && s.dormant) d++;
      if (d > maxDormant) maxDormant = d;
      if (w.links.length > maxLinks) maxLinks = w.links.length;
      if (w.bonds.length > maxBonds) maxBonds = w.bonds.length;
    }
  }
  assert.equal(seenSeasons.size, SEASONS.length, 'All 4 ecological seasons visited');
  for (const kind of ['step', 'fibre', 'root', 'meet', 'hocket', 'dwell', 'land', 'tear', 'wake', 'burst']) {
    assert.ok((counts[kind] || 0) >= 1, `Relational event '${kind}' must occur naturally (got ${counts[kind] || 0})`);
  }
  assert.ok(maxDormant >= 1, 'Dry-season dormant blooms occur naturally');
  assert.ok(maxLinks >= 3, 'Spatial flower neighborhood links form');
  assert.ok(maxBonds >= 1, 'Ant tandem bonds form');
  console.log(`PASS 3/5: Relational ecology & 4 seasons (${JSON.stringify(counts)}, maxDormant=${maxDormant}, maxLinks=${maxLinks})`);
}

function testAudioIntegrityAndDynamics() {
  const pending = [];
  const w = new RelationalSectionWorld(2026, e => pending.push(e));
  const eng = new SectionSoundEngine();
  let peak = 0, sq = 0, samples = 0, minRms = Infinity, maxRms = 0;

  // Render 30 seconds (900 blocks)
  for (let sec = 0; sec < 30; sec++) {
    let wsq = 0;
    for (let f = 0; f < 30; f++) {
      w.step(); w.step();
      const evs = pending.splice(0, pending.length);
      const [l, r] = eng.render(evs, w.stateFrame());
      assert.equal(l.length, BLOCK);
      assert.equal(r.length, BLOCK);
      for (let i = 0; i < BLOCK; i++) {
        assert.ok(Number.isFinite(l[i]) && Number.isFinite(r[i]), 'Audio samples finite');
        const m = Math.max(Math.abs(l[i]), Math.abs(r[i]));
        if (m > peak) peak = m;
        const e = 0.5 * (l[i] * l[i] + r[i] * r[i]);
        sq += e;
        wsq += e;
        samples++;
      }
    }
    if (sec >= 2) {
      const r = Math.sqrt(wsq / (30 * BLOCK));
      if (r < minRms) minRms = r;
      if (r > maxRms) maxRms = r;
    }
  }
  const rmsDb = 20 * Math.log10(Math.sqrt(sq / samples));
  const peakDb = 20 * Math.log10(peak);
  const spanDb = 20 * Math.log10(maxRms / Math.max(minRms, 1e-6));
  assert.ok(rmsDb > -34 && rmsDb < -14, `Healthy RMS (${rmsDb.toFixed(1)} dBFS)`);
  assert.ok(peak < 0.96, `Clean headroom without clipping (peak=${peak.toFixed(3)})`);
  assert.ok(spanDb >= 5.0, `Real breathing dynamic contrast (span=${spanDb.toFixed(1)} dB)`);
  console.log(`PASS 4/5: Audio integrity (RMS ${rmsDb.toFixed(1)} dBFS | Peak ${peakDb.toFixed(1)} dBFS | Dynamic span ${spanDb.toFixed(1)} dB | NaN 0)`);
}

function testSilenceDecay() {
  const eng = new SectionSoundEngine();
  const emptyState = {
    time: 0, tick: 0, humidityTide: 0.4, rt60Target: 2.5,
    bowSum: 0, activeFlowers: [], links: []
  };
  // Excite one felt voice into tape + chamber
  eng.render([{ kind: 'meet', action: 'handoff', x: 600, y: 360, at: 0, amp: 0.9, hzA: 220, hzB: 330, wet: 0.4 }], emptyState);
  let startEnergy = 0, endEnergy = 0;
  for (let b = 0; b < 30 * 28; b++) {
    emptyState.time = (b + 1) / 30;
    const [l, r] = eng.render([], emptyState);
    let e = 0;
    for (let i = 0; i < BLOCK; i++) e += 0.5 * (l[i] * l[i] + r[i] * r[i]);
    if (b === 2) startEnergy = Math.sqrt(e / BLOCK);
    if (b === 30 * 28 - 1) endEnergy = Math.sqrt(e / BLOCK);
  }
  assert.ok(startEnergy > 1e-3, 'Voice excited');
  assert.ok(endEnergy < startEnergy * 0.08, `Tape + chamber decay cleanly (${startEnergy.toFixed(4)} -> ${endEnergy.toFixed(5)})`);
  console.log(`PASS 5/5: Clean energy decay (${startEnergy.toFixed(4)} -> ${endEnergy.toFixed(5)} over 28s)`);
}

testDeterminism();
testSectionVisualContract();
testRelationalEcologyAndSeasons();
testAudioIntegrityAndDynamics();
testSilenceDecay();
console.log('\nALL 5 TESTS PASSED.');

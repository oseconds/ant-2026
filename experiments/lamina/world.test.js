import test from 'node:test';
import assert from 'node:assert/strict';
import { LaminaWorld, FPS, HZ } from '../../static/lamina/world.js';
import { LaminaSynth, MODES, BLOCK } from '../../static/lamina/sound.js';

test('LaminaWorld is deterministic across identical seeds', () => {
  const run = () => {
    const events = [];
    const w = new LaminaWorld(2026, n => events.push(`${n.kind}:${Math.round(n.at * 100)}:${Math.round(n.hz)}`));
    for (let i = 0; i < HZ * 30; i++) w.step();
    return { sites: w.sites.length, bloom: w.totalBloom, events: events.slice(0, 80) };
  };
  assert.deepEqual(run(), run());
});

test('LaminaWorld produces all 4 species, bounded entrainment, sympathy, dew, and cracks', () => {
  const counts = {};
  const speciesSeen = new Set();
  const w = new LaminaWorld(2026, n => {
    counts[n.kind] = (counts[n.kind] || 0) + 1;
    if (n.species !== undefined) speciesSeen.add(n.species);
  });
  for (let i = 0; i < HZ * 180; i++) w.step();

  assert.equal(speciesSeen.size, 4, 'All 4 material species should sound');
  assert.ok((counts.land ?? 0) > 5, 'Seeds must land');
  assert.ok((counts.fibre ?? 0) > 40, 'Root fibres must be plucked');
  assert.ok((counts.root ?? 0) > 40, 'Flower bodies must resonate');
  assert.ok((counts.sympathy ?? 0) > 5, 'Sympathetic cascades must travel between flowers');
  assert.ok((counts.dew ?? 0) > 3, 'Spontaneous dew droplets must emerge');
  assert.ok((counts.crack ?? 0) > 3, 'Spontaneous drying micro-fractures must emerge');

  for (const s of w.sites) {
    assert.ok(s.entrain >= 0.919 && s.entrain <= 1.081, `Entrainment ${s.entrain} out of ±8% physical bound`);
  }
});

test('LaminaWorld touch() wakes immediate ripple and sound even on fresh slide', () => {
  const emitted = [];
  const w = new LaminaWorld(2026, n => emitted.push(n));
  w.touch(500, 300, 0.9);
  assert.ok(w.ripples.length >= 1, 'touch must create visual ripple');
  assert.ok(emitted.some(n => n.kind === 'dew' || n.kind === 'fibre' || n.kind === 'root'), 'touch must emit sound');
});

test('LaminaSynth produces finite bounded stereo PCM across all 4 modes and decays cleanly to silence', () => {
  const w = new LaminaWorld(317);
  let pending = [];
  w.onSound = n => pending.push(n);
  // Advance to active blooming stage.
  for (let i = 0; i < HZ * 100; i++) w.step();
  pending = [];

  const synth = new LaminaSynth('lamina');
  const modes = Object.keys(MODES);
  let peak = 0, energy = 0;

  // Render 16 seconds switching modes every 4 seconds.
  for (let f = 0; f < FPS * 16; f++) {
    if (f % (FPS * 4) === 0) synth.setMode(modes[(f / (FPS * 4)) % modes.length]);
    w.step();
    w.step();
    const notes = pending;
    pending = [];
    const [l, r] = synth.render(w.audioSnapshot(notes));
    assert.equal(l.length, BLOCK);
    assert.equal(r.length, BLOCK);
    for (let i = 0; i < BLOCK; i++) {
      assert.ok(Number.isFinite(l[i]) && Number.isFinite(r[i]), 'PCM must never produce NaN/Infinity');
      assert.ok(Math.abs(l[i]) <= 1.0 && Math.abs(r[i]) <= 1.0, 'PCM must stay within [-1, 1]');
      peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
      energy += l[i] * l[i] + r[i] * r[i];
    }
  }
  assert.ok(peak > 0.05, `Audio should be clearly audible (peak=${peak})`);
  assert.ok(energy > 1, 'Audio should carry sustained signal energy');

  // Feed 14 seconds of empty silent frames (weather air off via 0 flux + checking decay floor).
  synth.setMode('subsoil');
  synth.targetCfg = { ...MODES.subsoil, weather: 0 };
  let tailPeak = 0;
  for (let f = 0; f < FPS * 14; f++) {
    const [l, r] = synth.render({ tick: f, time: 200 + f / FPS, notes: [], glowing: [], moistureFlux: 0, totalBloom: 0, wetCentroidX: 0.5 });
    if (f > FPS * 12) {
      for (let i = 0; i < BLOCK; i++) tailPeak = Math.max(tailPeak, Math.abs(l[i]), Math.abs(r[i]));
    }
  }
  assert.ok(tailPeak < 1e-3, `Reverb/voice tail should decay cleanly (tailPeak=${tailPeak})`);
});

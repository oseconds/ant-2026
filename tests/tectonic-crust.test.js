import test from 'node:test';
import assert from 'node:assert/strict';
import { TectonicCrustField } from '../src/lib/agents/ant/TectonicCrustField.js';
import { TectonicSolver } from '../src/lib/audio/TectonicSolver.js';
import { TectonicController } from '../src/lib/agents/ant/TectonicController.js';

function makeRng(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 0x100000000; };
}

test('TectonicCrustField stick-slip avalanche cascades release strain, fracture crust, and stay bounded', () => {
  const f = new TectonicCrustField({ avalancheTransfer: 0.72 });
  // Sinter a small patch and pump elastic strain until it yields and cascades
  const W = f.width;
  for (let y = 36; y <= 44; y++) {
    for (let x = 36; x <= 44; x++) {
      f.mineral[y * W + x] = 0.65;
      f.quench[y * W + x] = 0.70;
      f.strain[y * W + x] = 0.45;
    }
  }
  f.strain[40 * W + 40] = 0.90; // trigger nucleus
  const quakes = f.advanceTectonics(1000);
  assert.ok(quakes.length >= 2, `Expected multi-cell avalanche cascade, got ${quakes.length}`);
  assert.ok(f.totalQuakeSlips >= 2);
  assert.ok(f.damage[40 * W + 40] > 0.05);
});

test('TectonicSolver velocity readout yields crisp mid-high resonant spectrum without clipping or NaN', () => {
  const measurePatch = (x0, x1) => {
    const f = new TectonicCrustField();
    const W = f.width;
    for (let y = x0; y <= x1; y++) {
      for (let x = x0; x <= x1; x++) {
        f.mineral[y * W + x] = 0.65;
        f.quench[y * W + x] = 0.60;
        f.compaction[y * W + x] = 0.68;
      }
    }
    const solver = new TectonicSolver();
    solver.updateMaterial(f.deriveMaterialGrid40());
    solver.applyFootStrike({ position: { x: 0.45, y: 0.50 }, strength: 0.045, footprintRadius: 0.011, hardness: 0.7 });
    solver.applyQuakeDipole({ x: 0.52, y: 0.50, slip: 0.25, angle: 0, brittle: 0.8 });

    const n = 48000;
    const L = new Float32Array(n), R = new Float32Array(n);
    for (let off = 0; off < n; off += 128) {
      const c = Math.min(128, n - off);
      solver.processAudioFrames(48000, L.subarray(off, off + c), R.subarray(off, off + c));
    }
    let rms = 0;
    for (let i = 0; i < n; i++) {
      assert.ok(Number.isFinite(L[i]) && Number.isFinite(R[i]));
      assert.ok(Math.abs(L[i]) < 1 && Math.abs(R[i]) < 1);
      rms += L[i] * L[i];
    }
    rms = Math.sqrt(rms / n);
    // Exact DFT centroid on first 4096 samples (85 ms)
    const M = 4096;
    let eAll = 0, wfAll = 0, eAbove120 = 0;
    for (let k = 1; k < M / 2; k++) {
      const freq = (k * 48000) / M;
      if (freq > 4500) break;
      let re = 0, im = 0;
      const w = (2 * Math.PI * k) / M;
      for (let t = 0; t < M; t++) {
        re += L[t] * Math.cos(w * t);
        im -= L[t] * Math.sin(w * t);
      }
      const p = re * re + im * im;
      eAll += p;
      wfAll += p * freq;
      if (freq >= 120) eAbove120 += p;
    }
    return {
      rms,
      centroidHz: wfAll / (eAll + 1e-18),
      above120Share: eAbove120 / (eAll + 1e-18)
    };
  };

  const sintered = measurePatch(24, 56);
  assert.ok(sintered.rms > 1e-4, `Expected strong resonant signal, rms=${sintered.rms}`);
  assert.ok(sintered.centroidHz > 350, `Expected crisp DFT centroid > 350 Hz, got ${sintered.centroidHz.toFixed(1)} Hz`);
  assert.ok(sintered.above120Share > 0.90, `Expected >90% energy above 120 Hz, got ${(sintered.above120Share * 100).toFixed(1)}%`);
});

test('TectonicController runs reflective bounded colony with zero boundary disappearance and deterministic state', async () => {
  const c1 = new TectonicController({ random: makeRng(77) });
  const c2 = new TectonicController({ random: makeRng(77) });
  await c1.init();
  await c2.init();
  for (let t = 0; t < 1800; t++) { // 30 s
    c1.tick(1 / 60);
    c2.tick(1 / 60);
  }
  const s1 = c1.getSnapshot(), s2 = c2.getSnapshot();
  assert.equal(s1.agents.length, s2.agents.length);
  assert.ok(s1.agents.length >= 16, `Expected colony growth inside reflective basin, got ${s1.agents.length}`);
  assert.ok(s1.agents.every((a) => a.x >= 0.01 && a.x <= 0.99 && a.y >= 0.01 && a.y <= 0.99));
  assert.deepEqual(s1.analysis.tectonicStats, s2.analysis.tectonicStats);
  assert.equal(s1.vibration.nonFinite, 0);
  await c1.destroy();
  await c2.destroy();
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { TectonicCrustField } from '../src/lib/agents/ant/TectonicCrustField.js';
import { TectonicSolver } from '../src/lib/audio/TectonicSolver.js';
import { TectonicAudioBridge } from '../src/lib/audio/TectonicAudioBridge.js';
import { TectonicController } from '../src/lib/agents/ant/TectonicController.js';
import { TectonicRenderer } from '../src/lib/renderers/TectonicRenderer.js';

const tectonicWorkletSource = readFileSync(new URL('../static/worklets/tectonic-crust.worklet.js', import.meta.url), 'utf8');

function instantiateTectonicWorklet(sampleRate = 48000) {
  let Processor;
  const messages = [];
  class AudioWorkletProcessor {
    constructor() {
      this.port = { onmessage: null, postMessage: (m) => messages.push(m) };
    }
  }
  vm.runInNewContext(tectonicWorkletSource, {
    AudioWorkletProcessor,
    sampleRate,
    Float32Array,
    Float64Array,
    Uint8Array,
    Uint16Array,
    Uint32Array,
    Int8Array,
    Int16Array,
    Int32Array,
    Array,
    Math,
    Number,
    Object,
    Map,
    registerProcessor: (_n, proc) => { Processor = proc; }
  });
  return { processor: new Processor(), messages };
}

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

test('TectonicSolver and tectonic-crust.worklet produce sample-identical stereo audio', () => {
  const f = new TectonicCrustField();
  const W = f.width;
  for (let y = 24; y < 56; y += 1) {
    for (let x = 24; x < 56; x += 1) {
      f.mineral[y * W + x] = 0.60;
      f.quench[y * W + x] = 0.55;
      f.compaction[y * W + x] = 0.65;
    }
  }
  const grid = f.deriveMaterialGrid40();
  const strike = { position: { x: 0.42, y: 0.50 }, strength: 0.042, footprintRadius: 0.012, hardness: 0.72 };
  const quake = { x: 0.55, y: 0.46, slip: 0.35, angle: 0.5, brittle: 0.8 };

  const solver = new TectonicSolver();
  solver.updateMaterial(grid);
  solver.applyFootStrike(strike);
  solver.applyQuakeDipole(quake);

  const { processor } = instantiateTectonicWorklet(48000);
  processor.handleMessage({ type: 'material', payload: grid });
  processor.handleMessage({ type: 'strike', payload: strike });
  processor.handleMessage({ type: 'quake', payload: quake });

  const n = 2048;
  const sL = new Float32Array(n), sR = new Float32Array(n);
  const wL = new Float32Array(n), wR = new Float32Array(n);
  for (let off = 0; off < n; off += 128) {
    solver.processAudioFrames(48000, sL.subarray(off, off + 128), sR.subarray(off, off + 128));
    processor.process([], [[wL.subarray(off, off + 128), wR.subarray(off, off + 128)]]);
  }

  let maxDiff = 0, eL = 0, eR = 0;
  for (let i = 0; i < n; i += 1) {
    maxDiff = Math.max(maxDiff, Math.abs(sL[i] - wL[i]), Math.abs(sR[i] - wR[i]));
    eL += wL[i] * wL[i];
    eR += wR[i] * wR[i];
  }
  assert.ok(maxDiff < 1e-6, `Expected identical solver and worklet PCM, maxDiff=${maxDiff}`);
  assert.ok(eL > 0 && eR > 0 && eL !== eR);
  assert.equal(processor.telemetry.nonFinite, 0);
});

test('TectonicAudioBridge routes normalized strikes and quake dipoles cleanly', async () => {
  const posted = [];
  const bridge = new TectonicAudioBridge({
    audioEngine: { context: { currentTime: 0 } },
    workletFactory: async () => ({
      node: { port: { postMessage: (msg) => posted.push(msg) } },
      gainNode: { gain: { value: 0.78, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} } },
      disconnect() {}
    })
  });
  const grid = new TectonicCrustField().deriveMaterialGrid40();
  bridge.syncMaterial(grid, 1);
  assert.equal(await bridge.setEnabled(true), true);
  bridge.handleFootContact({
    type: 'FOOT_CONTACT',
    strength: 0.04,
    contacts: [{ legId: 'FL', position: { x: 0.4, y: 0.5 } }]
  }, {
    responses: [{ legId: 'FL', position: { x: 0.4, y: 0.5 }, strengthTransfer: 1.1, footprintRadius: 0.013, hardness: 0.5 }]
  });
  bridge.handleQuake({ x: 0.52, y: 0.49, slip: 0.4, angle: 0.3, brittle: 0.7 });
  assert.ok(posted.some((m) => m.type === 'material'));
  assert.ok(posted.some((m) => m.type === 'strike' && Number.isFinite(m.payload.hardness)));
  assert.ok(posted.some((m) => m.type === 'quake' && m.payload.slip === 0.4));
  await bridge.destroy();
});

test('TectonicRenderer draws snapshots without mutating frozen state', async () => {
  const calls = [];
  const makeImage = (w, h) => ({ width: w, height: h, pixels: new Uint8ClampedArray(w * h * 4), loadPixels() {}, updatePixels() {} });
  function p5(sketch) {
    const p = {
      width: 200, height: 200, P2D: 'p2d', ROUND: 'round',
      drawingContext: {},
      pixelDensity() {}, createCanvas() {}, noLoop() {}, redraw() { p.draw(); },
      background() {}, createImage: makeImage, image(img) { calls.push(['image', img]); },
      noStroke() {}, stroke() {}, strokeWeight() {}, strokeCap() {}, strokeJoin() {},
      noFill() {}, fill() {}, circle() {}, ellipse() {}, line() { calls.push(['line']); }, push() {}, pop() {},
      translate() {}, rotate() {}, remove() {}
    };
    sketch(p);
    queueMicrotask(() => p.setup());
    return p;
  }
  const canvas = { getBoundingClientRect: () => ({ width: 200, height: 200 }), attributes: [], parentElement: null };
  const renderer = new TectonicRenderer(canvas, { loadP5: async () => ({ default: p5 }) });
  await renderer.init({ width: 200, height: 200 });
  const f = new TectonicCrustField();
  f.mineral[120] = 0.65;
  f.strain[120] = 0.35;
  f.recentQuakes = [{ x: 0.5, y: 0.5, slip: 0.3, angle: 0.4 }];
  const snap = { agents: [], tectonic: f.getSnapshot(), pheromone: { width: 2, height: 2, values: new Float32Array(4) } };
  const before = structuredClone(snap.tectonic.stats);
  renderer.render(snap);
  assert.ok(calls.some(([k]) => k === 'image'));
  assert.ok(calls.some(([k]) => k === 'line'));
  assert.deepEqual(snap.tectonic.stats, before);
  await renderer.destroy();
});

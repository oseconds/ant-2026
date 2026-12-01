import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { AcousticCrustField } from '../src/lib/agents/ant/AcousticCrustField.js';
import { AcousticCrustController } from '../src/lib/agents/ant/AcousticCrustController.js';
import { AcousticCrustSolver } from '../src/lib/audio/AcousticCrustSolver.js';
import { AcousticCrustAudioBridge } from '../src/lib/audio/AcousticCrustAudioBridge.js';
import { AcousticCrustRenderer } from '../src/lib/renderers/AcousticCrustRenderer.js';

const workletSource = readFileSync(new URL('../static/worklets/acoustic-crust.worklet.js', import.meta.url), 'utf8');

function makeRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function instantiateWorklet(sampleRate = 48000) {
  let Processor;
  const messages = [];
  class AudioWorkletProcessor {
    constructor() {
      this.port = { onmessage: null, postMessage: (m) => messages.push(m) };
    }
  }
  vm.runInNewContext(workletSource, {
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

test('AcousticCrustSolver and acoustic-crust.worklet produce sample-identical stereo audio', () => {
  const field = new AcousticCrustField();
  for (let i = 0; i < 60; i += 1) {
    field.applyFootContact({
      type: 'FOOT_CONTACT',
      contacts: [{ legId: 'FL', position: { x: 0.35 + (i % 10) * 0.03, y: 0.50 } }]
    }, { heading: 0, speed: 0.08, pheromoneSampler: () => 0.12 });
  }
  const grid = field.deriveMaterialGrid48();

  const solver = new AcousticCrustSolver();
  solver.updateMaterial(grid);
  solver.applyStrike({ position: { x: 0.42, y: 0.50 }, strength: 0.04, footprintRadius: 0.012 });

  const { processor } = instantiateWorklet(48000);
  processor.handleMessage({ type: 'material', payload: grid });
  processor.handleMessage({ type: 'strike', payload: { position: { x: 0.42, y: 0.50 }, strength: 0.04, footprintRadius: 0.012 } });

  const n = 2048;
  const sL = new Float32Array(n), sR = new Float32Array(n);
  for (let off = 0; off < n; off += 128) {
    solver.processAudioFrames(48000, sL.subarray(off, off + 128), sR.subarray(off, off + 128));
  }

  const wL = new Float32Array(n), wR = new Float32Array(n);
  for (let off = 0; off < n; off += 128) {
    processor.process([], [[wL.subarray(off, off + 128), wR.subarray(off, off + 128)]]);
  }

  let maxDiff = 0, energyL = 0, energyR = 0;
  for (let i = 0; i < n; i += 1) {
    maxDiff = Math.max(maxDiff, Math.abs(sL[i] - wL[i]), Math.abs(sR[i] - wR[i]));
    energyL += wL[i] * wL[i];
    energyR += wR[i] * wR[i];
  }
  assert.ok(maxDiff < 1e-6, `Expected identical solver and worklet PCM, maxDiff=${maxDiff}`);
  assert.ok(energyL > 0 && energyR > 0 && energyL !== energyR, 'Expected stereo asymmetrical response');
  assert.equal(processor.telemetry.nonFinite, 0);
});

test('AcousticCrustField cross-shear fractures established anisotropic grain while aligned travel sinters', () => {
  const field = new AcousticCrustField();
  for (let step = 0; step < 80; step += 1) {
    field.applyFootContact({
      type: 'FOOT_CONTACT',
      contacts: [{ legId: 'FL', position: { x: 0.5, y: 0.5 } }]
    }, { heading: 0, speed: 0.09, pheromoneSampler: () => 0.15 });
  }
  const beforeCross = field.sampleMaterialAt(0.5, 0.5);
  assert.ok(beforeCross.mineral > 0.35, `Expected sintered crust, got ${beforeCross.mineral}`);
  assert.ok(beforeCross.damage < 0.01, `Aligned traffic should stay intact, got ${beforeCross.damage}`);

  for (let step = 0; step < 30; step += 1) {
    field.applyFootContact({
      type: 'FOOT_CONTACT',
      contacts: [{ legId: 'MR', position: { x: 0.5, y: 0.5 } }]
    }, { heading: Math.PI / 2, speed: 0.09, pheromoneSampler: () => 0.15 });
  }
  const afterCross = field.sampleMaterialAt(0.5, 0.5);
  assert.ok(afterCross.damage > 0.10, `Cross-axis traffic should fracture grain, got ${afterCross.damage}`);
});

test('AcousticCrustController keeps Audio Off vs Audio On simulation state strictly invariant', async () => {
  const makeMockEngine = () => ({
    context: { currentTime: 0 },
    init: async () => {},
    async createWorklet() {
      return {
        node: { port: { postMessage() {} } },
        gainNode: { gain: { value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} } },
        disconnect() {}
      };
    }
  });

  const cOff = new AcousticCrustController({ random: makeRng(42), state: { crust: { climateToAntGain: 0.5 } } });
  const cOn = new AcousticCrustController({
    random: makeRng(42),
    state: { crust: { climateToAntGain: 0.5 } },
    audioBridge: new AcousticCrustAudioBridge({ audioEngine: makeMockEngine() })
  });

  await cOff.init();
  await cOn.init();
  await cOn.setAudioEnabled(true);

  for (let tick = 0; tick < 600; tick += 1) {
    cOff.tick(1 / 60);
    cOn.tick(1 / 60);
  }
  const sOff = cOff.getSnapshot();
  const sOn = cOn.getSnapshot();
  assert.deepEqual(sOff.agents.map((a) => [a.id, a.x, a.y, a.heading]),
    sOn.agents.map((a) => [a.id, a.x, a.y, a.heading]));
  assert.deepEqual(sOff.crust.stats, sOn.crust.stats);

  await cOff.destroy();
  await cOn.destroy();
});

test('AcousticCrustRenderer draws crust without mutating frozen snapshots', async () => {
  const calls = [];
  const makeImage = (w, h) => ({ width: w, height: h, pixels: new Uint8ClampedArray(w * h * 4), loadPixels() {}, updatePixels() {} });
  function p5(sketch) {
    const p = {
      width: 200, height: 200, P2D: 'p2d', ROUND: 'round',
      drawingContext: {},
      pixelDensity() {}, createCanvas() {}, noLoop() {}, redraw() { p.draw(); },
      background() {}, createImage: makeImage, image(img) { calls.push(['image', img]); },
      noStroke() {}, stroke() {}, strokeWeight() {}, strokeCap() {}, strokeJoin() {},
      noFill() {}, fill() {}, circle() {}, ellipse() {}, line() {}, push() {}, pop() {},
      translate() {}, rotate() {}, remove() {}
    };
    sketch(p);
    queueMicrotask(() => p.setup());
    return p;
  }
  const canvas = { getBoundingClientRect: () => ({ width: 200, height: 200 }), attributes: [], parentElement: null };
  const renderer = new AcousticCrustRenderer(canvas, { loadP5: async () => ({ default: p5 }) });
  await renderer.init({ width: 200, height: 200 });
  const field = new AcousticCrustField();
  field.mineral[100] = 0.7;
  const snap = { agents: [], crust: field.getSnapshot(), pheromone: { width: 2, height: 2, values: new Float32Array(4) } };
  const before = structuredClone(snap.crust.stats);
  renderer.render(snap);
  assert.ok(calls.some(([k]) => k === 'image'));
  assert.deepEqual(snap.crust.stats, before);
  await renderer.destroy();
});

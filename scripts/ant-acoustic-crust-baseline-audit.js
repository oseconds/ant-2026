import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { AntController } from '../src/lib/agents/ant/AntController.js';
import { AntEnvironmentAudioBridge } from '../src/lib/audio/AntEnvironmentAudioBridge.js';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const SEEDS = [20261005, 20261006, 20261007];
const SECONDS = 600;
const DT = 1 / 60;
const SAMPLE_RATE = 48000;
const OUT_DIR = resolve(ROOT, 'docs/ant/evidence/2026-12-01-acoustic-crust-exploration');
const WORKLET_PATH = resolve(ROOT, 'static/worklets/surface-plate.worklet.js');

function makeRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function instantiateWorklet(source, sampleRate = SAMPLE_RATE) {
  let Processor;
  const messages = [];
  class AudioWorkletProcessor {
    constructor() {
      this.port = { onmessage: null, postMessage: (msg) => messages.push(msg) };
    }
  }
  // Compile via Function in current V8 realm (no vm cross-realm overhead) for fair JS throughput check
  const wrapped = new Function(
    'AudioWorkletProcessor', 'sampleRate', 'registerProcessor', 'performance',
    `${source}\nreturn SurfacePlateProcessor;`
  );
  wrapped(AudioWorkletProcessor, sampleRate, (_name, proc) => { Processor = proc; }, performance);
  return { processor: new Processor(), messages };
}

function measureWorkletWindow(workletSource, topology, recentStrikes, windowSec = 0.5) {
  const { processor } = instantiateWorklet(workletSource, SAMPLE_RATE);
  processor.handleMessage({ type: 'topology', payload: topology });
  for (const strike of recentStrikes) {
    processor.handleMessage({ type: 'strike', payload: strike });
  }
  const totalSamples = Math.round(SAMPLE_RATE * windowSec);
  const left = new Float32Array(128);
  const right = new Float32Array(128);
  const t0 = performance.now();
  for (let s = 0; s < totalSamples; s += 128) {
    const count = Math.min(128, totalSamples - s);
    processor.process([], [[left.subarray(0, count), right.subarray(0, count)]]);
  }
  const wallMs = performance.now() - t0;
  const diag = processor.getDiagnostics();
  return {
    windowSec,
    wallMs: Number(wallMs.toFixed(2)),
    audioOverWall: Number(((windowSec * 1000) / Math.max(wallMs, 1e-6)).toFixed(2)),
    totalNodes: processor.current.length,
    activeNodes: diag.activeNodes,
    awakeLayers: diag.awakeLayers,
    sleepingLayers: diag.sleepingLayers,
    couplingLinks: diag.couplingLinks,
    nodules: diag.noduleCount
  };
}

async function auditSeed(seed, workletSource, profileAudio = false) {
  const random = makeRng(seed);
  let lastTopology = null;
  let recentStrikes = [];

  const audioEngine = {
    context: { currentTime: 0 },
    init: async () => {},
    async createWorklet(_name, _url, _config, _onMessage, _onError, output) {
      return {
        node: {
          port: {
            postMessage: (message) => {
              if (message?.type === 'topology') lastTopology = message.payload;
              else if (message?.type === 'strike') {
                recentStrikes.push(message.payload);
                if (recentStrikes.length > 24) recentStrikes.shift();
              }
            }
          }
        },
        gainNode: {
          gain: {
            value: output?.gain ?? 1,
            cancelScheduledValues() {},
            setValueAtTime(v) { this.value = v; },
            linearRampToValueAtTime(v) { this.value = v; }
          }
        },
        disconnect() {}
      };
    }
  };

  const audioBridge = new AntEnvironmentAudioBridge({ audioEngine });
  const controller = new AntController({ random, audioBridge });
  await controller.init();
  await controller.setAudioEnabled(true);

  let firstPlateAtSec = null;
  let firstNoduleAtSec = null;
  let firstAudioStrikeAtSec = null;
  let footEvents = 0;
  let footContacts = 0;
  let unroutedPreBirthContacts = 0;
  const plateMaterialStats = [];

  controller.subscribe(({ type, payload }) => {
    if (type === 'foot-contact') {
      footEvents += 1;
      footContacts += payload.contacts?.length || 0;
      if (firstPlateAtSec === null) unroutedPreBirthContacts += 1;
    } else if (type === 'plate-birth') {
      if (firstPlateAtSec === null) firstPlateAtSec = payload.bornAtSimulationTimeMs / 1000;
      plateMaterialStats.push({
        id: payload.id,
        bornSec: payload.bornAtSimulationTimeMs / 1000,
        stiffness: payload.material?.stiffness,
        density: payload.material?.density,
        damping: payload.material?.damping,
        geodesicLength: payload.metrics?.geodesicLength,
        meanHalfWidth: payload.metrics?.meanHalfWidth
      });
    } else if (type === 'sphere-birth') {
      if (firstNoduleAtSec === null) firstNoduleAtSec = payload.bornAtSimulationTimeMs / 1000;
    }
  });

  const milestones = [];
  const audioStepBenchmarks = [];
  const totalTicks = SECONDS * 60;
  const simStartWall = performance.now();

  for (let tick = 0; tick < totalTicks; tick += 1) {
    controller.tick(DT);
    if (firstAudioStrikeAtSec === null && audioBridge.surface?.diagnostics?.directExposedStrikes > 0) {
      firstAudioStrikeAtSec = controller.simulationTimeMs / 1000;
    }

    if ((tick + 1) % 3600 === 0) {
      const snap = controller.getSnapshot();
      const top = snap.stratigraphy.stratigraphy.topLayerByCell;
      const counts = snap.stratigraphy.stratigraphy.layerCountByCell;
      let covered = 0;
      let maxDepth = 0;
      for (let i = 0; i < top.length; i += 1) {
        if (top[i] >= 0) covered += 1;
        if (counts[i] > maxDepth) maxDepth = counts[i];
      }
      milestones.push({
        simSec: (tick + 1) / 60,
        population: snap.analysis.population,
        plates: snap.stratigraphy.layers.plateCount,
        nodules: snap.stratigraphy.layers.noduleCount,
        coveragePct: Number((100 * covered / top.length).toFixed(2)),
        maxColumnLayers: maxDepth,
        surfaceMax: Number(snap.surface.maxValue.toFixed(4))
      });

      if (profileAudio && lastTopology) {
        const bench = measureWorkletWindow(workletSource, lastTopology, recentStrikes, 0.5);
        audioStepBenchmarks.push({ simSec: (tick + 1) / 60, plates: snap.stratigraphy.layers.plateCount, ...bench });
      }
    }
  }

  const wallMs = performance.now() - simStartWall;
  const finalSnap = controller.getSnapshot();
  const stiffnessValues = plateMaterialStats.map(p => p.stiffness);
  const densityValues = plateMaterialStats.map(p => p.density);
  const dampingValues = plateMaterialStats.map(p => p.damping);
  const ratioValues = plateMaterialStats.map(p => p.stiffness / p.density);

  const rangeOf = (arr) => arr.length
    ? { min: Number(Math.min(...arr).toFixed(4)), max: Number(Math.max(...arr).toFixed(4)) }
    : null;

  const summary = {
    seed,
    seconds: SECONDS,
    wallMs: Number(wallMs.toFixed(1)),
    firstPlateAtSec: firstPlateAtSec === null ? null : Number(firstPlateAtSec.toFixed(3)),
    firstNoduleAtSec: firstNoduleAtSec === null ? null : Number(firstNoduleAtSec.toFixed(3)),
    firstAudioStrikeAtSec: firstAudioStrikeAtSec === null ? null : Number(firstAudioStrikeAtSec.toFixed(3)),
    footEvents,
    footContacts,
    unroutedPreBirthContacts,
    bridgeDiagnostics: audioBridge.surface.diagnostics,
    finalPlates: finalSnap.stratigraphy.layers.plateCount,
    finalNodules: finalSnap.stratigraphy.layers.noduleCount,
    materialRanges: {
      stiffness: rangeOf(stiffnessValues),
      density: rangeOf(densityValues),
      damping: rangeOf(dampingValues),
      stiffnessOverDensity: rangeOf(ratioValues)
    },
    milestones,
    audioStepBenchmarks
  };

  await controller.destroy();
  return summary;
}

await mkdir(OUT_DIR, { recursive: true });
const workletSource = await readFile(WORKLET_PATH, 'utf8');
const results = [];
for (let i = 0; i < SEEDS.length; i += 1) {
  results.push(await auditSeed(SEEDS[i], workletSource, i === 0));
}

const outPath = resolve(OUT_DIR, 'baseline-audit.json');
await writeFile(outPath, JSON.stringify({
  generatedAt: new Date().toISOString(),
  workletSha256: createHash('sha256').update(workletSource).digest('hex'),
  seeds: results
}, null, 2) + '\n');

console.log(JSON.stringify(results.map(r => ({
  seed: r.seed,
  wallMs: r.wallMs,
  firstPlateAtSec: r.firstPlateAtSec,
  firstAudioStrikeAtSec: r.firstAudioStrikeAtSec,
  firstNoduleAtSec: r.firstNoduleAtSec,
  finalPlates: r.finalPlates,
  finalNodules: r.finalNodules,
  unroutedPreBirthContacts: r.unroutedPreBirthContacts,
  directExposedStrikes: r.bridgeDiagnostics.directExposedStrikes,
  unsupportedFeet: r.bridgeDiagnostics.unsupportedFeet,
  materialRanges: r.materialRanges,
  audioStepBenchmarks: r.audioStepBenchmarks
})), null, 2));

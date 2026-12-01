import { mkdir, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AcousticCrustController } from '../src/lib/agents/ant/AcousticCrustController.js';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUT_DIR = resolve(ROOT, 'docs/ant/evidence/2026-12-01-acoustic-crust-exploration');
const DATA_DIR = resolve(OUT_DIR, 'data');

const SEEDS = [20261005, 20261006, 20261007];
const SECONDS = 180;
const DT = 1 / 60;

function makeRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

async function runCoupledArm(seed, armName, crustConfig) {
  const controller = new AcousticCrustController({
    random: makeRng(seed),
    simulatePhysicsClimate: true,
    state: { crust: crustConfig }
  });
  await controller.init();

  const totalTicks = SECONDS * 60;
  const occGrid = new Float64Array(64); // 8x8 spatial occupancy over 60..180s
  let occSamples = 0;
  const perSecondAudioEnergy = [];
  const perSecondClimate = [];
  let secEnergySum = 0;
  let secSamples = 0;

  const t0 = performance.now();
  for (let tick = 0; tick < totalTicks; tick++) {
    controller.tick(DT);
    const outL = controller.worldSolver.outputL;
    const outR = controller.worldSolver.outputR;
    secEnergySum += 0.5 * (outL * outL + outR * outR);
    secSamples += 1;

    if (tick >= 3600 && (tick + 1) % 60 === 0) {
      for (const a of controller.agents) {
        const bx = Math.min(7, Math.max(0, Math.floor(a.x * 8)));
        const by = Math.min(7, Math.max(0, Math.floor(a.y * 8)));
        occGrid[by * 8 + bx] += 1;
        occSamples += 1;
      }
    }

    if ((tick + 1) % 60 === 0) {
      perSecondAudioEnergy.push(Math.sqrt(secEnergySum / Math.max(1, secSamples)));
      secEnergySum = 0;
      secSamples = 0;
      const stats = controller.crustField.getSummaryStats();
      perSecondClimate.push(stats.meanClimate);
    }
  }
  const wallMs = Number((performance.now() - t0).toFixed(1));
  const snap = controller.getSnapshot();

  // Compute spatial occupancy distribution and entropy
  const occProb = Array.from(occGrid, (v) => (occSamples ? v / occSamples : 0));
  let occEntropy = 0;
  for (const p of occProb) if (p > 0) occEntropy -= p * Math.log2(p);

  // Audio temporal envelope burstiness (60..180s)
  const lateAudio = perSecondAudioEnergy.slice(60);
  const meanEnv = lateAudio.reduce((s, v) => s + v, 0) / Math.max(1, lateAudio.length);
  const stdEnv = Math.sqrt(lateAudio.reduce((s, v) => s + (v - meanEnv) ** 2, 0) / Math.max(1, lateAudio.length));
  const sortedEnv = [...lateAudio].sort((a, b) => a - b);
  const p10Env = sortedEnv[Math.floor(sortedEnv.length * 0.10)] || 1e-9;
  const p95Env = sortedEnv[Math.min(sortedEnv.length - 1, Math.floor(sortedEnv.length * 0.95))] || 1e-9;

  const result = {
    seed,
    armName,
    crustConfig,
    wallMs,
    nonFinitePhysics: controller.worldSolver.nonFinite,
    maxOutputAbs: Number(controller.worldSolver.maxOutputAbs.toFixed(5)),
    analysis: {
      population: snap.analysis.population,
      totalSpawned: snap.analysis.totalSpawned,
      totalRetired: snap.analysis.totalRetired,
      totalTravel: Number(snap.analysis.totalTravel.toFixed(4)),
      blockedFrames: snap.analysis.blockedFrames,
      hesitationTicks: snap.analysis.hesitationTicks,
      occupancyEntropyBits: Number(occEntropy.toFixed(4))
    },
    crustStats: snap.crust.stats,
    acousticEnvelopeLate: {
      meanRmsProxy: Number(meanEnv.toExponential(3)),
      cv: Number((meanEnv > 0 ? stdEnv / meanEnv : 0).toFixed(4)),
      dynamicRangeP95P10Db: Number((20 * Math.log10(Math.max(p95Env, 1e-9) / Math.max(p10Env, 1e-9))).toFixed(2))
    },
    occProb,
    perSecondAudioEnergy: perSecondAudioEnergy.map(v => Number(v.toExponential(3))),
    perSecondClimate: perSecondClimate.map(v => Number(v.toFixed(4)))
  };

  await controller.destroy();
  return result;
}

await mkdir(DATA_DIR, { recursive: true });

// Primary 3-seed paired arms
const PRIMARY_ARMS = [
  { name: 'open-loop-control', config: { anisotropic: true, fatigueGain: 1.0, climateToAntGain: 0.0, climateToCrustGain: 0.0 } },
  { name: 'climate-caution-pos0.8', config: { anisotropic: true, fatigueGain: 1.0, climateToAntGain: 0.8, climateToCrustGain: 0.0 } },
  { name: 'climate-agitation-neg0.8', config: { anisotropic: true, fatigueGain: 1.0, climateToAntGain: -0.8, climateToCrustGain: 0.0 } }
];

// Single-seed (20261005) mechanistic & counterexample probes
const EXTRA_PROBES = [
  { name: 'climate-to-crust-pos1.5', config: { anisotropic: true, fatigueGain: 1.0, climateToAntGain: 0.0, climateToCrustGain: 1.5 } },
  { name: 'counterexample-over-caution-pos3.5', config: { anisotropic: true, fatigueGain: 1.0, climateToAntGain: 3.5, climateToCrustGain: 0.0 } },
  { name: 'counterexample-over-agitation-neg3.5', config: { anisotropic: true, fatigueGain: 1.0, climateToAntGain: -3.5, climateToCrustGain: 0.0 } }
];

const runs = [];
for (const arm of PRIMARY_ARMS) {
  for (const seed of SEEDS) {
    const r = await runCoupledArm(seed, arm.name, arm.config);
    runs.push(r);
    console.error('[stage2]', r.armName, r.seed, `wall=${r.wallMs}ms`, `travel=${r.analysis.totalTravel}`, `blocked=${r.analysis.blockedFrames}`, `hes=${r.analysis.hesitationTicks}`, `min=${r.crustStats.mineralizedPct}%`, `frac=${r.crustStats.fracturedPct}%`, `clim=${r.crustStats.meanClimate}`);
  }
}
for (const probe of EXTRA_PROBES) {
  const r = await runCoupledArm(20261005, probe.name, probe.config);
  runs.push(r);
  console.error('[stage2-extra]', r.armName, r.seed, `wall=${r.wallMs}ms`, `travel=${r.analysis.totalTravel}`, `blocked=${r.analysis.blockedFrames}`, `hes=${r.analysis.hesitationTicks}`, `min=${r.crustStats.mineralizedPct}%`, `frac=${r.crustStats.fracturedPct}%`, `clim=${r.crustStats.meanClimate}`);
}

// Compute paired L1 spatial occupancy divergence vs open-loop-control per seed
const controlsBySeed = new Map(runs.filter(r => r.armName === 'open-loop-control').map(r => [r.seed, r]));
for (const r of runs) {
  const ctrl = controlsBySeed.get(r.seed);
  if (!ctrl || r.armName === 'open-loop-control') {
    r.occupancyL1VsControl = 0;
    continue;
  }
  let l1 = 0;
  for (let i = 0; i < 64; i++) l1 += Math.abs(r.occProb[i] - ctrl.occProb[i]);
  r.occupancyL1VsControl = Number(l1.toFixed(4));
}

const summary = {
  generatedAt: new Date().toISOString(),
  seconds: SECONDS,
  seeds: SEEDS,
  runs: runs.map(({ occProb, ...rest }) => rest)
};

await writeFile(resolve(OUT_DIR, 'stage2-climate-ablation.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary.runs.map(r => ({
  armName: r.armName,
  seed: r.seed,
  nonFinitePhysics: r.nonFinitePhysics,
  analysis: r.analysis,
  occupancyL1VsControl: r.occupancyL1VsControl,
  crustStats: r.crustStats,
  acousticEnvelopeLate: r.acousticEnvelopeLate
})), null, 2));

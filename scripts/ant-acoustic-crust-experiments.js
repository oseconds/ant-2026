import { mkdir, writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AcousticCrustField } from '../src/lib/agents/ant/AcousticCrustField.js';
import { AcousticCrustController } from '../src/lib/agents/ant/AcousticCrustController.js';
import { AcousticCrustSolver } from '../src/lib/audio/AcousticCrustSolver.js';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUT_DIR = resolve(ROOT, 'docs/ant/evidence/2026-12-01-acoustic-crust-exploration');
const AUDIO_DIR = resolve(OUT_DIR, 'audio');
const DATA_DIR = resolve(OUT_DIR, 'data');

const SEEDS = [20261005, 20261006, 20261007];
const SECONDS = 600;
const DT = 1 / 60;
const SAMPLE_RATE = 48000;

function makeRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function encodeWavFloat32(left, right, sampleRate = SAMPLE_RATE) {
  const bytes = new Uint8Array(44 + left.length * 8);
  const view = new DataView(bytes.buffer);
  const ascii = (offset, s) => { for (let i = 0; i < s.length; i++) bytes[offset + i] = s.charCodeAt(i); };
  ascii(0, 'RIFF');
  view.setUint32(4, bytes.length - 8, true);
  ascii(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 3, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 8, true);
  view.setUint16(32, 8, true);
  view.setUint16(34, 32, true);
  ascii(36, 'data');
  view.setUint32(40, left.length * 8, true);
  for (let i = 0, o = 44; i < left.length; i++, o += 8) {
    view.setFloat32(o, left[i], true);
    view.setFloat32(o + 4, right[i], true);
  }
  return bytes;
}

function measureSpatialMorphology(crustSnapshot) {
  const W = crustSnapshot.width;
  const { mineral, damage, quench } = crustSnapshot;
  const mask = new Uint8Array(W * W);
  const intactMask = new Uint8Array(W * W);
  let activeCount = 0;
  let highMineralCount = 0;
  const activeMinerals = [];
  const activeQuenches = [];
  const activeDamages = [];
  for (let i = 0; i < W * W; i++) {
    if (mineral[i] >= 0.15) {
      mask[i] = 1;
      activeCount++;
      activeMinerals.push(mineral[i]);
      activeQuenches.push(quench[i]);
      activeDamages.push(damage[i]);
    }
    if (mineral[i] >= 0.55) highMineralCount++;
    if (mineral[i] >= 0.20 && damage[i] < 0.20) intactMask[i] = 1;
  }

  const componentsOf = (bin) => {
    const seen = new Uint8Array(W * W);
    const sizes = [];
    for (let i = 0; i < W * W; i++) {
      if (!bin[i] || seen[i]) continue;
      const q = [i];
      seen[i] = 1;
      let head = 0;
      while (head < q.length) {
        const c = q[head++];
        const x = c % W, y = (c - x) / W;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || nx >= W || ny < 0 || ny >= W) continue;
          const ni = ny * W + nx;
          if (bin[ni] && !seen[ni]) { seen[ni] = 1; q.push(ni); }
        }
      }
      sizes.push(q.length);
    }
    sizes.sort((a, b) => b - a);
    return sizes;
  };

  const mineralComps = componentsOf(mask);
  const intactComps = componentsOf(intactMask);
  const largestMineralShare = activeCount ? mineralComps[0] / activeCount : 0;
  const intactTotal = intactComps.reduce((s, v) => s + v, 0);
  const largestIntactShare = intactTotal ? intactComps[0] / intactTotal : 0;

  const quantile = (sorted, q) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] : 0;
  activeMinerals.sort((a, b) => a - b);
  activeQuenches.sort((a, b) => a - b);
  activeDamages.sort((a, b) => a - b);

  const bins = new Array(10).fill(0);
  for (const v of activeMinerals) bins[Math.min(9, Math.floor(v * 10))]++;
  let entropy = 0;
  if (activeMinerals.length) {
    for (const c of bins) {
      if (c > 0) {
        const p = c / activeMinerals.length;
        entropy -= p * Math.log2(p);
      }
    }
  }

  return {
    mineralCoveragePct: Number((100 * activeCount / (W * W)).toFixed(2)),
    denseMineralPct: Number((100 * highMineralCount / (W * W)).toFixed(2)),
    mineralComponentCount: mineralComps.length,
    largestMineralShare: Number(largestMineralShare.toFixed(4)),
    intactComponentCount: intactComps.length,
    largestIntactShare: Number(largestIntactShare.toFixed(4)),
    mineralQuantiles: {
      p10: Number(quantile(activeMinerals, 0.1).toFixed(4)),
      p50: Number(quantile(activeMinerals, 0.5).toFixed(4)),
      p90: Number(quantile(activeMinerals, 0.9).toFixed(4))
    },
    quenchQuantiles: {
      p10: Number(quantile(activeQuenches, 0.1).toFixed(4)),
      p50: Number(quantile(activeQuenches, 0.5).toFixed(4)),
      p90: Number(quantile(activeQuenches, 0.9).toFixed(4))
    },
    damageQuantiles: {
      p10: Number(quantile(activeDamages, 0.1).toFixed(4)),
      p50: Number(quantile(activeDamages, 0.5).toFixed(4)),
      p90: Number(quantile(activeDamages, 0.9).toFixed(4))
    },
    mineralHistogramEntropyBits: Number(entropy.toFixed(4))
  };
}

async function runOpenLoopArm(seed, armName, crustConfig) {
  const controller = new AcousticCrustController({
    random: makeRng(seed),
    simulatePhysicsClimate: false,
    state: { crust: crustConfig }
  });
  await controller.init();
  const snapshots = {};
  const timeline = [];
  const totalTicks = SECONDS * 60;
  const captureSet = new Set([60, 120, 300, 600]);

  const t0 = performance.now();
  for (let tick = 0; tick < totalTicks; tick++) {
    controller.tick(DT);
    if ((tick + 1) % 3600 === 0) {
      const sec = (tick + 1) / 60;
      const snap = controller.getSnapshot();
      const morph = measureSpatialMorphology(snap.crust);
      timeline.push({ sec, population: snap.analysis.population, ...snap.crust.stats, ...morph });
      if (captureSet.has(sec)) snapshots[sec] = snap;
    }
  }
  const wallMs = Number((performance.now() - t0).toFixed(1));
  await controller.destroy();
  return { seed, armName, crustConfig, wallMs, timeline, snapshots };
}

function analyzeAudioBuffer(left, right, sampleRate = SAMPLE_RATE) {
  let sumL = 0, sumR = 0, peakL = 0, peakR = 0, nonFinite = 0, clip = 0, zcL = 0;
  let earlyE = 0, midE = 0, lateE = 0;
  const earlyN = Math.round(0.05 * sampleRate);
  const midStart = Math.round(0.05 * sampleRate), midEnd = Math.round(0.20 * sampleRate);
  const lateStart = Math.round(0.20 * sampleRate), lateEnd = Math.round(0.50 * sampleRate);

  for (let i = 0; i < left.length; i++) {
    const l = left[i], r = right[i];
    if (!Number.isFinite(l) || !Number.isFinite(r)) { nonFinite++; continue; }
    peakL = Math.max(peakL, Math.abs(l));
    peakR = Math.max(peakR, Math.abs(r));
    if (Math.abs(l) >= 1 || Math.abs(r) >= 1) clip++;
    sumL += l * l; sumR += r * r;
    const e = 0.5 * (l * l + r * r);
    if (i < earlyN) earlyE += e;
    else if (i < midEnd) midE += e;
    else if (i < lateEnd) lateE += e;
    if (i > 0 && ((l >= 0 && left[i - 1] < 0) || (l < 0 && left[i - 1] >= 0))) zcL++;
  }
  const rmsL = Math.sqrt(sumL / left.length);
  const rmsR = Math.sqrt(sumR / right.length);
  const earlyRms = Math.sqrt(earlyE / Math.max(1, earlyN));
  const midRms = Math.sqrt(midE / Math.max(1, midEnd - midStart));
  const lateRms = Math.sqrt(lateE / Math.max(1, lateEnd - lateStart));

  // Compute multi-frame averaged power spectrum across active frames (N = 2048)
  const N = 2048;
  const hop = Math.max(1024, Math.floor((left.length - N) / 12));
  const maxBin = Math.min(N / 2 - 1, Math.ceil(3200 * N / sampleRate));
  const avgPower = new Float64Array(maxBin + 1);
  let activeFrames = 0;
  const hann = new Float64Array(N);
  for (let n = 0; n < N; n++) hann[n] = 0.5 * (1 - Math.cos(2 * Math.PI * n / (N - 1)));

  for (let start = 0; start + N <= left.length; start += hop) {
    let frameE = 0;
    for (let n = 0; n < N; n++) {
      const m = 0.5 * (left[start + n] + right[start + n]);
      frameE += m * m;
    }
    if (frameE < 1e-12) continue;
    activeFrames++;
    for (let k = 1; k <= maxBin; k++) {
      let sr = 0, si = 0;
      const w = 2 * Math.PI * k / N;
      for (let n = 0; n < N; n++) {
        const x = 0.5 * (left[start + n] + right[start + n]) * hann[n];
        sr += x * Math.cos(w * n);
        si -= x * Math.sin(w * n);
      }
      avgPower[k] += (sr * sr + si * si);
    }
  }
  let magSum = 0, freqMagSum = 0, highMagSum = 0, highFreqSum = 0;
  let peakBin = 1, peakVal = -1;
  for (let k = 1; k <= maxBin; k++) {
    const p = activeFrames ? avgPower[k] / activeFrames : 0;
    const freq = k * sampleRate / N;
    magSum += p;
    freqMagSum += freq * p;
    if (freq >= 100) {
      highMagSum += p;
      highFreqSum += freq * p;
      if (p > peakVal) { peakVal = p; peakBin = k; }
    }
  }

  return {
    durationSec: Number((left.length / sampleRate).toFixed(3)),
    rmsL: Number(rmsL.toExponential(3)),
    rmsR: Number(rmsR.toExponential(3)),
    peakL: Number(peakL.toFixed(5)),
    peakR: Number(peakR.toFixed(5)),
    earlyToMidDb: earlyRms > 0 && midRms > 0 ? Number((20 * Math.log10(earlyRms / midRms)).toFixed(2)) : null,
    earlyToLateDb: earlyRms > 0 && lateRms > 0 ? Number((20 * Math.log10(earlyRms / lateRms)).toFixed(2)) : null,
    centroidAllHz: magSum > 0 ? Number((freqMagSum / magSum).toFixed(1)) : 0,
    centroidAbove100Hz: highMagSum > 0 ? Number((highFreqSum / highMagSum).toFixed(1)) : 0,
    dominantPeakAbove100Hz: highMagSum > 0 ? Number((peakBin * sampleRate / N).toFixed(1)) : 0,
    highBandEnergyShare: magSum > 0 ? Number((highMagSum / magSum).toFixed(4)) : 0,
    zeroCrossingEstHz: Number((zcL / (2 * (left.length / sampleRate))).toFixed(1)),
    nonFinite,
    clip
  };
}

function renderIsolatedProbe(materialGrid48, position, strength = 0.045, footprintRadius = 0.012, durationSec = 1.0) {
  const solver = new AcousticCrustSolver();
  solver.updateMaterial(materialGrid48);
  solver.applyStrike({ position, strength, footprintRadius });
  const n = Math.round(SAMPLE_RATE * durationSec);
  const L = new Float32Array(n), R = new Float32Array(n);
  const t0 = performance.now();
  for (let off = 0; off < n; off += 128) {
    const c = Math.min(128, n - off);
    solver.processAudioFrames(SAMPLE_RATE, L.subarray(off, off + c), R.subarray(off, off + c));
  }
  const wallMs = performance.now() - t0;
  return { left: L, right: R, wallMs, nonFinite: solver.nonFinite };
}

function measureWaveguideAnisotropy(snap, fieldAniso, fieldIso) {
  // Find a straight crystallized cell away from spawn center (0.5, 0.72) with strong alignment
  const W = snap.crust.width;
  const { mineral, damage, jxx, jyy, jxy } = snap.crust;
  let best = null, bestScore = -1;
  for (let y = 12; y < W - 12; y++) {
    for (let x = 12; x < W - 12; x++) {
      const i = y * W + x;
      const nx = x / (W - 1), ny = y / (W - 1);
      if (Math.hypot(nx - 0.5, ny - 0.72) < 0.16) continue;
      if (mineral[i] < 0.35 || damage[i] > 0.15) continue;
      const trace = jxx[i] + jyy[i];
      const dev = Math.hypot(jxx[i] - jyy[i], 2 * jxy[i]);
      const alpha = dev / (trace + 0.05);
      const phi = 0.5 * Math.atan2(2 * jxy[i], jxx[i] - jyy[i]);
      const score = mineral[i] * alpha;
      if (score > bestScore) { bestScore = score; best = { nx, ny, alpha, phi, mineral: mineral[i] }; }
    }
  }
  if (!best) return null;

  const dist = 0.12;
  const clampPt = (px, py) => ({
    x: Math.max(0.05, Math.min(0.95, px)),
    y: Math.max(0.05, Math.min(0.95, py))
  });
  const alongPt = clampPt(best.nx + Math.cos(best.phi) * dist, best.ny + Math.sin(best.phi) * dist);
  const crossPt = clampPt(best.nx - Math.sin(best.phi) * dist, best.ny + Math.cos(best.phi) * dist);

  const measureFieldPropagation = (grid) => {
    const solver = new AcousticCrustSolver();
    solver.updateMaterial(grid);
    solver.applyStrike({ position: { x: best.nx, y: best.ny }, strength: 0.045, footprintRadius: 0.012 });
    const idxAlong = Math.round(alongPt.y * 47) * 48 + Math.round(alongPt.x * 47);
    const idxCross = Math.round(crossPt.y * 47) * 48 + Math.round(crossPt.x * 47);
    let eAlong = 0, eCross = 0;
    const steps = 1800; // 0.3 s at 6000 Hz
    for (let s = 0; s < steps; s++) {
      solver.advancePhysicsStep();
      eAlong += solver.cur[idxAlong] ** 2;
      eCross += solver.cur[idxCross] ** 2;
    }
    const rmsAlong = Math.sqrt(eAlong / steps);
    const rmsCross = Math.sqrt(eCross / steps);
    return {
      rmsAlong: Number(rmsAlong.toExponential(3)),
      rmsCross: Number(rmsCross.toExponential(3)),
      anisotropyRatioDb: rmsAlong > 0 && rmsCross > 0 ? Number((20 * Math.log10(rmsAlong / rmsCross)).toFixed(2)) : null
    };
  };

  return {
    origin: { x: Number(best.nx.toFixed(3)), y: Number(best.ny.toFixed(3)), mineral: Number(best.mineral.toFixed(3)), alpha: Number(best.alpha.toFixed(3)), phiDeg: Number((best.phi * 180 / Math.PI).toFixed(1)) },
    anisotropicModel: measureFieldPropagation(fieldAniso.deriveMaterialGrid48()),
    isotropicAblation: measureFieldPropagation(fieldIso.deriveMaterialGrid48())
  };
}

async function renderLiveCrustWindow(seed, crustConfig, startSec, durationSec, wavName) {
  const controller = new AcousticCrustController({
    random: makeRng(seed),
    simulatePhysicsClimate: false,
    state: { crust: crustConfig }
  });
  await controller.init();
  const solver = new AcousticCrustSolver();
  const totalTicks = Math.round((startSec + durationSec) * 60);
  const startTick = Math.round(startSec * 60);
  const totalSamples = Math.round(durationSec * SAMPLE_RATE);
  const L = new Float32Array(totalSamples);
  const R = new Float32Array(totalSamples);
  let sampleCursor = 0;
  let audioWallMs = 0;

  controller.subscribe(({ type, payload }) => {
    if (type === 'foot-contact' && controller.tickCount >= startTick) {
      const contacts = payload.contacts || [];
      if (!contacts.length) return;
      const str = Math.min(0.055, payload.strength || 0.035) / Math.sqrt(contacts.length);
      for (const c of contacts) {
        const local = controller.crustField.sampleMaterialAt(c.position.x, c.position.y);
        const integrity = local.mineral * (1 - 0.78 * local.damage);
        const hardness = Math.max(0, Math.min(1, 0.15 * local.compaction + 0.85 * integrity));
        solver.applyStrike({
          position: c.position,
          strength: str * (0.78 + 0.36 * hardness),
          footprintRadius: 0.020 - 0.010 * hardness
        });
      }
    }
  });

  for (let tick = 0; tick < totalTicks; tick++) {
    controller.tick(DT);
    if (tick === startTick || (tick > startTick && tick % 15 === 0)) {
      solver.updateMaterial(controller.crustField.deriveMaterialGrid48());
    }
    if (tick >= startTick) {
      const targetEnd = Math.min(totalSamples, Math.round(((tick - startTick + 1) / 60) * SAMPLE_RATE));
      const t0 = performance.now();
      while (sampleCursor < targetEnd) {
        const count = Math.min(128, targetEnd - sampleCursor);
        solver.processAudioFrames(SAMPLE_RATE,
          L.subarray(sampleCursor, sampleCursor + count),
          R.subarray(sampleCursor, sampleCursor + count));
        sampleCursor += count;
      }
      audioWallMs += performance.now() - t0;
    }
  }
  await controller.destroy();
  const wav = encodeWavFloat32(L, R, SAMPLE_RATE);
  await writeFile(resolve(AUDIO_DIR, wavName), wav);
  return {
    wavName,
    startSec,
    durationSec,
    audioWallMs: Number(audioWallMs.toFixed(1)),
    audioOverWall: Number(((durationSec * 1000) / Math.max(audioWallMs, 1e-6)).toFixed(2)),
    ...analyzeAudioBuffer(L, R, SAMPLE_RATE)
  };
}

await mkdir(AUDIO_DIR, { recursive: true });
await mkdir(DATA_DIR, { recursive: true });

const ARMS = [
  { name: 'full-aniso', config: { anisotropic: true, fatigueGain: 1.0, climateToAntGain: 0, climateToCrustGain: 0 } },
  { name: 'no-fatigue-counterexample', config: { anisotropic: true, fatigueGain: 0.0, climateToAntGain: 0, climateToCrustGain: 0 } },
  { name: 'over-fatigue-counterexample', config: { anisotropic: true, fatigueGain: 4.5, climateToAntGain: 0, climateToCrustGain: 0 } }
];

const armSummaries = [];
let primarySnap300 = null;
let primarySnap600 = null;

for (const arm of ARMS) {
  const seedRuns = [];
  for (const seed of SEEDS) {
    const res = await runOpenLoopArm(seed, arm.name, arm.config);
    seedRuns.push({ seed: res.seed, wallMs: res.wallMs, timeline: res.timeline });
    if (seed === 20261005 && arm.name === 'full-aniso') {
      primarySnap300 = res.snapshots[300];
      primarySnap600 = res.snapshots[600];
      for (const sec of [60, 120, 300, 600]) {
        const s = res.snapshots[sec];
        await writeFile(resolve(DATA_DIR, `full-aniso-20261005-${sec}s.json`), JSON.stringify({
          sec, stats: s.crust.stats, width: s.crust.width,
          mineral: Array.from(s.crust.mineral), quench: Array.from(s.crust.quench),
          damage: Array.from(s.crust.damage), compaction: Array.from(s.crust.compaction),
          agents: s.agents.map(a => ({ x: a.x, y: a.y, heading: a.heading }))
        }));
      }
    } else if (seed === 20261005) {
      const s = res.snapshots[600];
      await writeFile(resolve(DATA_DIR, `${arm.name}-20261005-600s.json`), JSON.stringify({
        sec: 600, stats: s.crust.stats, width: s.crust.width,
        mineral: Array.from(s.crust.mineral), quench: Array.from(s.crust.quench),
        damage: Array.from(s.crust.damage), compaction: Array.from(s.crust.compaction),
        agents: s.agents.map(a => ({ x: a.x, y: a.y, heading: a.heading }))
      }));
    }
  }
  armSummaries.push({ armName: arm.name, config: arm.config, seeds: seedRuns });
}

function findProbePoints(snap) {
  const { width: W, mineral, quench, damage } = snap.crust;
  let loose = null, highQuench = null, annealed = null, fractured = null;
  let bestQ = -1, bestA = -1, bestF = -1;
  for (let y = 8; y < W - 8; y++) {
    for (let x = 8; x < W - 8; x++) {
      const i = y * W + x;
      const nx = x / (W - 1), ny = y / (W - 1);
      const m = mineral[i], q = quench[i], d = damage[i];
      if (!loose && m < 0.02 && Math.hypot(nx - 0.5, ny - 0.5) < 0.25) loose = { x: nx, y: ny, m, q, d };
      if (m > 0.35 && d < 0.12) {
        if (m * q > bestQ) { bestQ = m * q; highQuench = { x: nx, y: ny, m, q, d }; }
        if (m * (1 - q) > bestA) { bestA = m * (1 - q); annealed = { x: nx, y: ny, m, q, d }; }
      }
      if (m > 0.20 && d > 0.12) {
        if (m * d > bestF) { bestF = m * d; fractured = { x: nx, y: ny, m, q, d }; }
      }
    }
  }
  return { loose, highQuench, annealed, fractured };
}

function snapshotToField(snap, aniso = true) {
  const f = new AcousticCrustField({ anisotropic: aniso });
  f.compaction.set(snap.crust.compaction);
  f.mineral.set(snap.crust.mineral);
  f.quench.set(snap.crust.quench);
  f.damage.set(snap.crust.damage);
  f.jxx.set(snap.crust.jxx);
  f.jyy.set(snap.crust.jyy);
  f.jxy.set(snap.crust.jxy);
  return f;
}

const probes = findProbePoints(primarySnap300);
const fieldAniso300 = snapshotToField(primarySnap300, true);
const fieldIso300 = snapshotToField(primarySnap300, false);
const gridAniso300 = fieldAniso300.deriveMaterialGrid48();

const isolatedAudioResults = [];
for (const [label, pt] of Object.entries(probes)) {
  if (!pt) continue;
  const { left, right, wallMs } = renderIsolatedProbe(gridAniso300, { x: pt.x, y: pt.y }, 0.045, 0.012, 1.0);
  const wavName = `probe-20261005-300s-${label}.wav`;
  await writeFile(resolve(AUDIO_DIR, wavName), encodeWavFloat32(left, right, SAMPLE_RATE));
  isolatedAudioResults.push({
    label,
    point: { x: Number(pt.x.toFixed(3)), y: Number(pt.y.toFixed(3)) },
    localState: { mineral: Number(pt.m.toFixed(3)), quench: Number(pt.q.toFixed(3)), damage: Number(pt.d.toFixed(3)) },
    wavName,
    wallMs: Number(wallMs.toFixed(1)),
    ...analyzeAudioBuffer(left, right, SAMPLE_RATE)
  });
}

const waveguideAnisotropy = measureWaveguideAnisotropy(primarySnap300, fieldAniso300, fieldIso300);

const liveWindows = [
  await renderLiveCrustWindow(20261005, { anisotropic: true, fatigueGain: 1.0 }, 0, 15, 'live-aniso-20261005-000-015s.wav'),
  await renderLiveCrustWindow(20261005, { anisotropic: true, fatigueGain: 1.0 }, 285, 15, 'live-aniso-20261005-285-300s.wav'),
  await renderLiveCrustWindow(20261005, { anisotropic: true, fatigueGain: 1.0 }, 585, 15, 'live-aniso-20261005-585-600s.wav'),
  await renderLiveCrustWindow(20261005, { anisotropic: false, fatigueGain: 1.0 }, 285, 15, 'live-iso-20261005-285-300s.wav')
];

const report = {
  generatedAt: new Date().toISOString(),
  seeds: SEEDS,
  seconds: SECONDS,
  openLoopArms: armSummaries.map(a => ({
    armName: a.armName,
    config: a.config,
    seeds: a.seeds.map(s => ({
      seed: s.seed,
      wallMs: s.wallMs,
      final600s: s.timeline.at(-1),
      at60s: s.timeline[0],
      at300s: s.timeline[4]
    }))
  })),
  isolatedProbesAt300s: isolatedAudioResults,
  waveguideAnisotropy,
  liveAudioWindows: liveWindows
};

await writeFile(resolve(OUT_DIR, 'stage1-open-loop-results.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({
  arm600sSummary: report.openLoopArms.map(a => ({
    arm: a.armName,
    seeds: a.seeds.map(s => ({
      seed: s.seed,
      mineralPct: s.final600s.mineralizedPct,
      fracturedPct: s.final600s.fracturedPct,
      maxDamage: s.final600s.maxDamage,
      quenchP10P90: [s.final600s.quenchQuantiles.p10, s.final600s.quenchQuantiles.p90],
      largestIntactShare: s.final600s.largestIntactShare
    }))
  })),
  isolatedProbesAt300s: report.isolatedProbesAt300s,
  waveguideAnisotropy: report.waveguideAnisotropy,
  liveAudioWindows: report.liveAudioWindows
}, null, 2));

import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { TectonicCrustField } from '../src/lib/agents/ant/TectonicCrustField.js';
import { TectonicSolver, TECTONIC_PDE_RATE_HZ } from '../src/lib/audio/TectonicSolver.js';
import { TectonicController } from '../src/lib/agents/ant/TectonicController.js';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'docs/ant/evidence/2026-12-02-cleavage-shards-exploration');
const AUDIO_DIR = path.join(OUT_DIR, 'audio');
const DATA_DIR = path.join(OUT_DIR, 'data');

function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

class RecordingTectonicSolver extends TectonicSolver {
  constructor(totalSeconds) {
    super();
    const maxSteps = Math.ceil(totalSeconds * TECTONIC_PDE_RATE_HZ) + 512;
    this.recL = new Float32Array(maxSteps);
    this.recR = new Float32Array(maxSteps);
    this.recCursor = 0;
  }

  advancePhysicsStep() {
    super.advancePhysicsStep();
    if (this.recCursor < this.recL.length) {
      this.recL[this.recCursor] = this.outputL;
      this.recR[this.recCursor] = this.outputR;
      this.recCursor += 1;
    }
  }
}

function writeStereoWav48kFrom9k(filePath, seg9kL, seg9kR, outRate = 48000) {
  const inLen = seg9kL.length;
  const durationS = inLen / TECTONIC_PDE_RATE_HZ;
  const outLen = Math.floor(durationS * outRate);
  const dataBytes = outLen * 4;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(outRate, 24);
  buf.writeUInt32LE(outRate * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  let pos = 44;
  const ratio = TECTONIC_PDE_RATE_HZ / outRate;
  for (let i = 0; i < outLen; i += 1) {
    const fIdx = i * ratio;
    const i0 = Math.min(inLen - 1, Math.floor(fIdx));
    const i1 = Math.min(inLen - 1, i0 + 1);
    const frac = fIdx - i0;
    const l = Math.max(-0.9999, Math.min(0.9999, seg9kL[i0] + (seg9kL[i1] - seg9kL[i0]) * frac));
    const r = Math.max(-0.9999, Math.min(0.9999, seg9kR[i0] + (seg9kR[i1] - seg9kR[i0]) * frac));
    buf.writeInt16LE(Math.round(l * 32767), pos);
    buf.writeInt16LE(Math.round(r * 32767), pos + 2);
    pos += 4;
  }
  return fs.writeFile(filePath, buf);
}

function writeStereoWav48kDirect(filePath, bufL, bufR, rate = 48000) {
  const outLen = bufL.length;
  const dataBytes = outLen * 4;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);
  let pos = 44;
  for (let i = 0; i < outLen; i += 1) {
    const l = Math.max(-0.9999, Math.min(0.9999, bufL[i]));
    const r = Math.max(-0.9999, Math.min(0.9999, bufR[i]));
    buf.writeInt16LE(Math.round(l * 32767), pos);
    buf.writeInt16LE(Math.round(r * 32767), pos + 2);
    pos += 4;
  }
  return fs.writeFile(filePath, buf);
}

function downsamplePheromone80(fieldSnapshot) {
  const FW = fieldSnapshot.width;
  const FH = fieldSnapshot.height;
  const vals = fieldSnapshot.values;
  const out = new Float32Array(80 * 80);
  for (let y = 0; y < 80; y += 1) {
    const fy0 = Math.floor((y * FH) / 80);
    const fy1 = Math.max(fy0 + 1, Math.floor(((y + 1) * FH) / 80));
    for (let x = 0; x < 80; x += 1) {
      const fx0 = Math.floor((x * FW) / 80);
      const fx1 = Math.max(fx0 + 1, Math.floor(((x + 1) * FW) / 80));
      let sum = 0, count = 0;
      for (let fy = fy0; fy < fy1; fy += 1) {
        const row = fy * FW;
        for (let fx = fx0; fx < fx1; fx += 1) {
          sum += vals[row + fx];
          count += 1;
        }
      }
      out[y * 80 + x] = count ? sum / count : 0;
    }
  }
  return out;
}

function analyzeTrailDynamics(a, b, threshold = 0.025) {
  const N = a.length;
  let inter = 0, union = 0, dot = 0, na = 0, nb = 0;
  let activeA = 0, activeB = 0, newlyColonized = 0, abandoned = 0;
  let sumB = 0;
  for (let i = 0; i < N; i += 1) {
    const va = a[i], vb = b[i];
    const ba = va >= threshold, bb = vb >= threshold;
    if (ba) activeA += 1;
    if (bb) activeB += 1;
    if (ba && bb) inter += 1;
    if (ba || bb) union += 1;
    if (!ba && bb) newlyColonized += 1;
    if (ba && !bb) abandoned += 1;
    dot += va * vb;
    na += va * va;
    nb += vb * vb;
    sumB += vb;
  }
  // Spatial coherence of map B: normalized Shannon entropy & top-10% mass concentration
  let entropy = 0;
  if (sumB > 1e-12) {
    for (let i = 0; i < N; i += 1) {
      const p = b[i] / sumB;
      if (p > 1e-12) entropy -= p * Math.log(p);
    }
    entropy /= Math.log(N);
  }
  const sortedB = Array.from(b).sort((x, y) => y - x);
  const top10Count = Math.floor(N * 0.10);
  let top10Sum = 0;
  for (let i = 0; i < top10Count; i += 1) top10Sum += sortedB[i];
  const topDecileShareEnd = sumB > 1e-12 ? top10Sum / sumB : 0;

  return {
    jaccard: union ? Number((inter / union).toFixed(4)) : 0,
    cosine: na > 1e-12 && nb > 1e-12 ? Number((dot / Math.sqrt(na * nb)).toFixed(4)) : 0,
    activePctStart: Number(((100 * activeA) / N).toFixed(2)),
    activePctEnd: Number(((100 * activeB) / N).toFixed(2)),
    newlyColonizedPct: Number(((100 * newlyColonized) / N).toFixed(2)),
    abandonedPct: Number(((100 * abandoned) / N).toFixed(2)),
    normalizedEntropyEnd: Number(entropy.toFixed(4)),
    topDecileShareEnd: Number(topDecileShareEnd.toFixed(4))
  };
}

function analyzeAudio9k(recL, recR, totalSteps, startEnvSec = 60, endEnvSec = 180) {
  const rate = TECTONIC_PDE_RATE_HZ;
  const windowStats = (startS, endS) => {
    const i0 = Math.max(0, Math.floor(startS * rate));
    const i1 = Math.min(totalSteps, Math.floor(endS * rate));
    let sumSq = 0, diffSq = 0, peak = 0;
    for (let i = i0; i < i1; i += 1) {
      const l = recL[i], r = recR[i];
      sumSq += 0.5 * (l * l + r * r);
      diffSq += (l - r) * (l - r);
      const m = Math.max(Math.abs(l), Math.abs(r));
      if (m > peak) peak = m;
    }
    const n = Math.max(1, i1 - i0);
    const rms = Math.sqrt(sumSq / n);
    return {
      rms,
      rmsDb: Number((20 * Math.log10(Math.max(rms, 1e-9))).toFixed(2)),
      peak: Number(peak.toFixed(4)),
      stereoDiffRatio: Number(Math.sqrt(diffSq / (sumSq * 2 + 1e-18)).toFixed(4))
    };
  };

  const chunkSamples = Math.round(rate * 0.1);
  const startEnv = Math.min(totalSteps, Math.round(startEnvSec * rate));
  const stopEnv = Math.min(totalSteps, Math.round(endEnvSec * rate));
  const envRms = [];
  for (let off = startEnv; off + chunkSamples <= stopEnv; off += chunkSamples) {
    let s2 = 0;
    for (let j = 0; j < chunkSamples; j += 1) {
      const m = 0.5 * (recL[off + j] + recR[off + j]);
      s2 += m * m;
    }
    envRms.push(Math.sqrt(s2 / chunkSamples));
  }
  const sorted = [...envRms].sort((a, b) => a - b);
  const meanEnv = envRms.reduce((s, v) => s + v, 0) / Math.max(1, envRms.length);
  const stdEnv = Math.sqrt(envRms.reduce((s, v) => s + (v - meanEnv) ** 2, 0) / Math.max(1, envRms.length));
  const p10 = sorted[Math.floor(sorted.length * 0.10)] ?? 1e-9;
  const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 1e-9;
  const dynDb = 20 * Math.log10(Math.max(p95, 1e-9) / Math.max(p10, 1e-9));

  // Averaged Hann-windowed DFT spectrum over last 30s (Nyquist = 4500 Hz)
  const N = 2048;
  const hann = new Float64Array(N);
  for (let i = 0; i < N; i += 1) hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));
  const power = new Float64Array(N / 2);
  const specStart = Math.max(0, Math.min(totalSteps, Math.round(endEnvSec * rate)) - Math.round(30 * rate));
  const specEnd = Math.min(totalSteps, Math.round(endEnvSec * rate));
  let frames = 0;
  for (let off = specStart; off + N <= specEnd; off += 4096) {
    for (let k = 1; k < N / 2; k += 1) {
      let re = 0, im = 0;
      const w = (2 * Math.PI * k) / N;
      for (let t = 0; t < N; t += 1) {
        const s = 0.5 * (recL[off + t] + recR[off + t]) * hann[t];
        re += s * Math.cos(w * t);
        im -= s * Math.sin(w * t);
      }
      power[k] += re * re + im * im;
    }
    frames += 1;
  }
  let eAll = 0, wfAll = 0, eAbove120 = 0, eAbove400 = 0, eAbove800 = 0;
  for (let k = 1; k < N / 2; k += 1) {
    const p = power[k] / Math.max(1, frames);
    const freq = (k * rate) / N;
    eAll += p;
    wfAll += p * freq;
    if (freq >= 120) eAbove120 += p;
    if (freq >= 400) eAbove400 += p;
    if (freq >= 800) eAbove800 += p;
  }

  return {
    early_0_30s: windowStats(0, 30),
    mid_60_120s: windowStats(60, 120),
    late_120_180s: windowStats(120, Math.min(180, totalSteps / rate)),
    deltaLateMinusEarlyDb: Number((windowStats(120, Math.min(180, totalSteps / rate)).rmsDb - windowStats(0, 30).rmsDb).toFixed(2)),
    envCv100ms_60_180s: Number((stdEnv / Math.max(meanEnv, 1e-12)).toFixed(4)),
    dynamicRangeP95P10Db: Number(dynDb.toFixed(2)),
    centroidHz_last30s: Math.round(wfAll / (eAll + 1e-18)),
    energyAbove120HzPct: Number(((100 * eAbove120) / (eAll + 1e-18)).toFixed(2)),
    energyAbove400HzPct: Number(((100 * eAbove400) / (eAll + 1e-18)).toFixed(2)),
    energyAbove800HzPct: Number(((100 * eAbove800) / (eAll + 1e-18)).toFixed(2))
  };
}

function summarizeStereo48k(L, R) {
  const n = L.length;
  let sumSqL = 0, sumSqR = 0, peak = 0, activeMsL = 0, diffSq = 0;
  for (let i = 0; i < n; i += 1) {
    sumSqL += L[i] * L[i];
    sumSqR += R[i] * R[i];
    diffSq += (L[i] - R[i]) * (L[i] - R[i]);
    const m = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    if (m > peak) peak = m;
    if (Math.abs(L[i]) > 1e-5) activeMsL += 1;
  }
  const spec = (arr) => {
    const M = 8192;
    let eAll = 0, wfAll = 0, e400 = 0, e1000 = 0, maxP = 0, peakHz = 0;
    for (let k = 1; k < M / 2; k += 1) {
      const freq = (k * 48000) / M;
      if (freq > 4500) break;
      let re = 0, im = 0;
      const w = (2 * Math.PI * k) / M;
      for (let t = 0; t < M; t += 1) { re += arr[t] * Math.cos(w * t); im -= arr[t] * Math.sin(w * t); }
      const p = re * re + im * im;
      eAll += p;
      wfAll += p * freq;
      if (freq >= 400) e400 += p;
      if (freq >= 1000) e1000 += p;
      if (p > maxP) { maxP = p; peakHz = freq; }
    }
    return {
      centroidHz: Math.round(wfAll / (eAll + 1e-18)),
      peakHz: Math.round(peakHz),
      above400HzPct: Number(((100 * e400) / (eAll + 1e-18)).toFixed(2)),
      above1000HzPct: Number(((100 * e1000) / (eAll + 1e-18)).toFixed(2))
    };
  };
  const rmsL = Math.sqrt(sumSqL / n);
  const rmsR = Math.sqrt(sumSqR / n);
  return {
    rmsL: Number(rmsL.toExponential(3)),
    rmsR: Number(rmsR.toExponential(3)),
    stereoRatioRtoL: Number((rmsR / Math.max(rmsL, 1e-18)).toFixed(4)),
    peak: Number(peak.toFixed(4)),
    activeMsL: Number((activeMsL / 48).toFixed(1)),
    left: spec(L),
    right: spec(R),
    stereoDiffRatio: Number(Math.sqrt(diffSq / (sumSqL + sumSqR + 1e-18)).toFixed(4))
  };
}

/** Strict identical-impulse probe holding strike position/radius/hardness/strength constant across crust histories. */
async function runIsolatedFixedProbes() {
  const FIXED_IMPULSE = { strength: 0.048, footprintRadius: 0.013, hardness: 0.55 };
  const fillSlab = (f) => {
    const W = f.width;
    for (let y = 6; y < 74; y += 1) {
      for (let x = 6; x < 74; x += 1) {
        f.mineral[y * W + x] = 0.65;
        f.quench[y * W + x] = 0.72;
        f.compaction[y * W + x] = 0.70;
      }
    }
  };
  const cases = [
    {
      name: 'probe-virgin-low-mineral',
      strikePos: { x: 0.28, y: 0.34 },
      fn: () => new TectonicCrustField({ cleavageCutEnabled: true })
    },
    {
      name: 'probe-uncut-sintered',
      strikePos: { x: 0.28, y: 0.34 },
      fn: () => {
        const f = new TectonicCrustField({ cleavageCutEnabled: true });
        fillSlab(f);
        return f;
      }
    },
    {
      name: 'probe-pass2-isotropic-mush',
      strikePos: { x: 0.28, y: 0.34 },
      fn: () => {
        const f = new TectonicCrustField({ cleavageCutEnabled: false });
        fillSlab(f);
        f.damage.fill(0.75);
        return f;
      }
    },
    {
      name: 'probe-cleaved-shard',
      strikePos: { x: 0.28, y: 0.34 },
      fn: () => {
        const f = new TectonicCrustField({ cleavageCutEnabled: true });
        const W = f.width;
        fillSlab(f);
        for (let k = 14; k <= 28; k += 1) {
          f.depositCleavage(18 * W + k, 0.95, 1, 0);
          f.depositCleavage(32 * W + k, 0.95, 1, 0);
        }
        for (let k = 18; k <= 32; k += 1) {
          f.depositCleavage(k * W + 14, 0.95, 0, 1);
          f.depositCleavage(k * W + 28, 0.95, 0, 1);
        }
        return f;
      }
    },
    {
      name: 'probe-crack-wall-stereo',
      strikePos: { x: 0.30, y: 0.45 },
      fn: () => {
        const f = new TectonicCrustField({ cleavageCutEnabled: true });
        const W = f.width;
        fillSlab(f);
        for (let k = 6; k < 74; k += 1) f.depositCleavage(k * W + 40, 0.95, 0, 1);
        return f;
      }
    }
  ];

  const out = { fixedImpulse: FIXED_IMPULSE, results: {} };
  for (const c of cases) {
    const f = c.fn();
    const sv = new TectonicSolver();
    sv.updateMaterial(f.deriveMaterialGrid40());
    sv.applyFootStrike({ position: c.strikePos, ...FIXED_IMPULSE });
    const n = 96000;
    const L = new Float32Array(n), R = new Float32Array(n);
    sv.processAudioFrames(48000, L, R);
    await writeStereoWav48kDirect(path.join(AUDIO_DIR, `${c.name}.wav`), L, R, 48000);
    out.results[c.name] = { ...summarizeStereo48k(L, R), clipped: sv.clipped, nonFinite: sv.nonFinite };
  }
  return out;
}

async function runSingleSimulation(spec) {
  const { name, arm, seed, durationS, tectonicPatch, saveWavs, saveSnapshots, antCutoutSec = null } = spec;
  const solver = new RecordingTectonicSolver(durationS);
  const controller = new TectonicController({
    random: makeRng(seed),
    state: { tectonic: tectonicPatch },
    worldSolver: solver
  });
  await controller.init();

  const totalTicks = Math.round(durationS * 60);
  const timeline = [];
  const quietHoldTimeline = [];
  let restAccum = 0, restSamples = 0;
  let pher60 = null, pher120 = null, pher180 = null;
  const snapshots = {};
  let cutoutTriggered = false;

  for (let tick = 1; tick <= totalTicks; tick += 1) {
    if (antCutoutSec !== null && !cutoutTriggered && tick >= Math.round(antCutoutSec * 60)) {
      cutoutTriggered = true;
      for (const a of controller.agents) {
        controller.applyDeposits(controller.gasterDeposition.retire(a.id,
          controller.bodyPoseController.getSnapshot(a)?.gasterRear || { x: a.x, y: a.y }));
      }
      controller.totalRetired += controller.agents.length;
      controller.agents = [];
      controller.gaitController.retain?.([]);
      controller.bodyPoseController.retain([]);
      controller.gasterDeposition.retain([]);
      controller.state.population.count = 0;
      controller.nextSpawnTimeMs = null;
    }

    const slipsBefore = controller.tectonicField.totalQuakeSlips;
    controller.tick(1 / 60);
    const slipsStep = controller.tectonicField.totalQuakeSlips - slipsBefore;

    if (tick >= 3600 && tick <= 10800 && controller.agents.length > 0) {
      let restingCount = 0;
      for (const a of controller.agents) if (a.resting) restingCount += 1;
      restAccum += restingCount / controller.agents.length;
      restSamples += 1;
    }

    if (tick === 3600) pher60 = downsamplePheromone80(controller.field.getSnapshot());
    if (tick === 7200) pher120 = downsamplePheromone80(controller.field.getSnapshot());
    if (tick === 10800) pher180 = downsamplePheromone80(controller.field.getSnapshot());

    if (antCutoutSec !== null && tick >= Math.round(antCutoutSec * 60) && tick % 60 === 0) {
      const sCount = solver.recCursor;
      const wStart = Math.max(0, sCount - TECTONIC_PDE_RATE_HZ);
      let s2 = 0;
      for (let i = wStart; i < sCount; i += 1) {
        const m = 0.5 * (solver.recL[i] + solver.recR[i]);
        s2 += m * m;
      }
      const secRms = Math.sqrt(s2 / Math.max(1, sCount - wStart));
      const st = controller.tectonicField.getSummaryStats();
      quietHoldTimeline.push({
        tSec: Number((tick / 60).toFixed(1)),
        afterCutoutSec: Number(((tick / 60) - antCutoutSec).toFixed(1)),
        totalQuakeSlips: st.totalQuakeSlips,
        meanStrain: st.meanStrain,
        maxStrain: st.maxStrain,
        meanVibSlow: st.meanVibSlow,
        window1sRmsDb: Number((20 * Math.log10(Math.max(secRms, 1e-9))).toFixed(2)),
        slipsThisTick: slipsStep
      });
    }

    if (tick % 600 === 0) {
      const st = controller.tectonicField.getSummaryStats();
      const sCount = solver.recCursor;
      const wStart = Math.max(0, sCount - 5 * TECTONIC_PDE_RATE_HZ);
      let s2 = 0;
      for (let i = wStart; i < sCount; i += 1) {
        const m = 0.5 * (solver.recL[i] + solver.recR[i]);
        s2 += m * m;
      }
      const winRms = Math.sqrt(s2 / Math.max(1, sCount - wStart));
      let arousalSum = 0, vitSum = 0;
      for (const a of controller.agents) {
        arousalSum += a.arousal ?? 0;
        vitSum += a.vitality ?? 1;
      }
      const nA = Math.max(1, controller.agents.length);
      timeline.push({
        tSec: tick / 60,
        population: controller.agents.length,
        exitedEdges: controller.totalExitedEdges,
        mineralizedPct: st.mineralizedPct,
        fracturedPct: st.fracturedPct,
        meanMineral: st.meanMineral,
        meanDamage: st.meanDamage,
        meanStrain: st.meanStrain,
        totalQuakeSlips: st.totalQuakeSlips,
        totalAvalanches: st.totalAvalanches,
        maxCascadeSize: st.maxCascadeSize,
        meanVibFast: st.meanVibFast,
        meanVibSlow: st.meanVibSlow,
        meanArousal: controller.agents.length ? Number((arousalSum / nA).toFixed(4)) : 0,
        meanVitality: controller.agents.length ? Number((vitSum / nA).toFixed(4)) : 1,
        arousalTriggeredJumps: controller.arousalTriggeredJumps,
        windowRmsDb: Number((20 * Math.log10(Math.max(winRms, 1e-9))).toFixed(2))
      });
    }

    if (saveSnapshots && [30, 90, 180, 300].includes(tick / 60)) {
      const sec = tick / 60;
      const snap = controller.getSnapshot();
      snapshots[`t${sec}s`] = {
        timeSec: sec,
        stats: snap.analysis.tectonicStats,
        mineral: Array.from(snap.tectonic.mineral),
        damage: Array.from(snap.tectonic.damage),
        cxx: Array.from(snap.tectonic.cxx),
        cyy: Array.from(snap.tectonic.cyy),
        cxy: Array.from(snap.tectonic.cxy),
        strain: Array.from(snap.tectonic.strain),
        quench: Array.from(snap.tectonic.quench),
        vibFast: Array.from(snap.tectonic.vibFast),
        vibSlow: Array.from(snap.tectonic.vibSlow),
        pheromone80: Array.from(downsamplePheromone80(snap.pheromone)),
        agents: snap.agents.map((a) => ({
          x: Number(a.x.toFixed(4)),
          y: Number(a.y.toFixed(4)),
          heading: Number(a.heading.toFixed(4)),
          arousal: Number(a.arousal.toFixed(3)),
          resting: Boolean(a.resting)
        }))
      };
    }
  }

  const finalStats = controller.tectonicField.getSummaryStats();
  const hist = { c1: 0, c2_3: 0, c4_7: 0, c8_15: 0, c16p: 0 };
  for (const ev of controller.tectonicField.avalancheHistory) {
    const sz = ev.cascadeSize;
    if (sz === 1) hist.c1 += 1;
    else if (sz <= 3) hist.c2_3 += 1;
    else if (sz <= 7) hist.c4_7 += 1;
    else if (sz <= 15) hist.c8_15 += 1;
    else hist.c16p += 1;
  }
  const totalAval = Math.max(1, controller.tectonicField.avalancheHistory.length);
  const multiCellCascadePct = Number((100 * (totalAval - hist.c1) / totalAval).toFixed(2));

  const turnover60_120 = pher60 && pher120 ? analyzeTrailDynamics(pher60, pher120) : null;
  const turnover120_180 = pher120 && pher180 ? analyzeTrailDynamics(pher120, pher180) : null;
  const audioMetrics = analyzeAudio9k(solver.recL, solver.recR, solver.recCursor, 60, Math.min(180, durationS));

  if (saveWavs) {
    const saveSeg = async (label, startS, endS) => {
      const i0 = Math.max(0, Math.round(startS * TECTONIC_PDE_RATE_HZ));
      const i1 = Math.min(solver.recCursor, Math.round(endS * TECTONIC_PDE_RATE_HZ));
      await writeStereoWav48kFrom9k(
        path.join(AUDIO_DIR, `${name}-${label}.wav`),
        solver.recL.subarray(i0, i1),
        solver.recR.subarray(i0, i1)
      );
    };
    await saveSeg('000-015s', 0, 15);
    await saveSeg('085-100s', 85, 100);
    await saveSeg('165-180s', 165, 180);
    if (durationS >= 300) await saveSeg('285-300s', 285, 300);
    if (antCutoutSec !== null) await saveSeg('cutout-transition', antCutoutSec - 3, antCutoutSec + 12);
  }

  let envSeries100ms = null;
  if (seed === 20261005) {
    const chunk = Math.round(TECTONIC_PDE_RATE_HZ * 0.1);
    envSeries100ms = [];
    for (let off = 0; off + chunk <= solver.recCursor; off += chunk) {
      let s2 = 0;
      for (let j = 0; j < chunk; j += 1) {
        const m = 0.5 * (solver.recL[off + j] + solver.recR[off + j]);
        s2 += m * m;
      }
      envSeries100ms.push(Number(Math.sqrt(s2 / chunk).toExponential(3)));
    }
  }

  const finalSnap = controller.getSnapshot();
  await controller.destroy();

  return {
    name,
    arm,
    seed,
    durationS,
    tectonicPatch,
    antCutoutSec,
    final: {
      population: finalSnap.analysis.population,
      totalRetired: finalSnap.analysis.totalRetired,
      totalExitedEdges: finalSnap.analysis.totalExitedEdges,
      blockedFrames: finalSnap.analysis.blockedFrames,
      meanSpeed: Number(finalSnap.analysis.meanSpeed.toFixed(5)),
      meanArousal: Number(finalSnap.analysis.meanArousal.toFixed(4)),
      meanVitality: Number(finalSnap.analysis.meanVitality.toFixed(4)),
      restingFraction_60_180: Number((restAccum / Math.max(1, restSamples)).toFixed(4)),
      arousalTriggeredJumps: finalSnap.analysis.arousalTriggeredJumps,
      ...finalStats,
      multiCellCascadePct: controller.tectonicField.avalancheHistory.length ? multiCellCascadePct : 0,
      cascadeSizeHist: hist,
      clippedSteps: solver.clipped,
      nonFiniteSteps: solver.nonFinite,
      maxOutputAbs: Number(solver.maxOutputAbs.toFixed(4)),
      turnover60_120,
      turnover120_180,
      audio: audioMetrics
    },
    timeline,
    quietHoldTimeline: antCutoutSec !== null ? quietHoldTimeline : null,
    envSeries100ms,
    snapshots: saveSnapshots ? snapshots : null
  };
}

if (!isMainThread) {
  runSingleSimulation(workerData).then((res) => parentPort.postMessage(res));
} else {
  await fs.mkdir(AUDIO_DIR, { recursive: true });
  await fs.mkdir(DATA_DIR, { recursive: true });

  console.log('1) Running strict identical-impulse fixed probes...');
  const isolated = await runIsolatedFixedProbes();
  console.log('Isolated fixed probes:', JSON.stringify(isolated, null, 2));

  const SEEDS = [20261005, 20261006, 20261007];
  const BASE_PATCH = {
    boundaryMode: 'open',
    cleavageCutEnabled: true,
    scarChannelGain: 1.0,
    quakeAudioEnabled: false,
    avalancheTransfer: 0.72,
    strainGain: 1.0,
    fatigueGain: 1.0,
    vibToAntGain: 1.0,
    piezoDesorptionGain: 1.6,
    vitalityFatigueEnabled: true
  };

  const ARMS = [
    { arm: 'cleavage-full', patch: { ...BASE_PATCH } },
    { arm: 'no-cleavage-cut', patch: { ...BASE_PATCH, cleavageCutEnabled: false, scarChannelGain: 0 } },
    { arm: 'no-propagation', patch: { ...BASE_PATCH, avalancheTransfer: 0, strainGain: 1.0 } },
    { arm: 'no-strain', patch: { ...BASE_PATCH, avalancheTransfer: 0, strainGain: 0 } },
    { arm: 'reflective-basin', patch: { ...BASE_PATCH, boundaryMode: 'reflective' } },
    { arm: 'no-scar-guidance', patch: { ...BASE_PATCH, scarChannelGain: 0 } },
    { arm: 'no-piezo', patch: { ...BASE_PATCH, piezoDesorptionGain: 0 } },
    { arm: 'with-quake-audio', patch: { ...BASE_PATCH, quakeAudioEnabled: true } }
  ];

  const jobs = [];
  for (const a of ARMS) {
    for (const seed of SEEDS) {
      jobs.push({
        name: `${a.arm}-s${seed}`,
        arm: a.arm,
        seed,
        durationS: 180,
        tectonicPatch: a.patch,
        saveWavs: seed === 20261005,
        saveSnapshots: seed === 20261005
      });
    }
  }
  jobs.push({
    name: 'cleavage-full-300s-s20261005',
    arm: 'cleavage-full-300s',
    seed: 20261005,
    durationS: 300,
    tectonicPatch: BASE_PATCH,
    saveWavs: true,
    saveSnapshots: true
  });
  jobs.push({
    name: 'reflective-basin-300s-s20261005',
    arm: 'reflective-basin-300s',
    seed: 20261005,
    durationS: 300,
    tectonicPatch: { ...BASE_PATCH, boundaryMode: 'reflective' },
    saveWavs: false,
    saveSnapshots: true
  });
  jobs.push({
    name: 'post-240s-quiet-hold-s20261005',
    arm: 'post-240s-quiet-hold',
    seed: 20261005,
    durationS: 300,
    tectonicPatch: BASE_PATCH,
    antCutoutSec: 240,
    saveWavs: true,
    saveSnapshots: true
  });

  const concurrency = Math.max(2, Math.min(4, os.cpus().length - 1));
  console.log(`2) Running ${jobs.length} Pass-3 simulation jobs across ${concurrency} worker threads...`);
  const results = [];
  let cursor = 0;

  async function runNext() {
    while (cursor < jobs.length) {
      const idx = cursor++;
      const job = jobs[idx];
      const res = await new Promise((resolve, reject) => {
        const w = new Worker(new URL(import.meta.url), { workerData: job });
        w.once('message', resolve);
        w.once('error', reject);
      });
      console.log(`  done [${idx + 1}/${jobs.length}] ${res.name}: min=${res.final.mineralizedPct}% frac=${res.final.fracturedPct}% quakes=${res.final.totalQuakeSlips} cascMax=${res.final.maxCascadeSize} jac=${res.final.turnover120_180?.jaccard} newCol=${res.final.turnover120_180?.newlyColonizedPct}% cent=${res.final.audio.centroidHz_last30s}Hz`);
      results.push(res);
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => runNext()));

  const summaryByArm = {};
  for (const a of ARMS) {
    const rows = results.filter((r) => r.arm === a.arm);
    const meanOf = (fn) => Number((rows.reduce((s, r) => s + fn(r), 0) / rows.length).toFixed(4));
    summaryByArm[a.arm] = {
      seeds: rows.map((r) => r.seed),
      meanMineralizedPct: meanOf((r) => r.final.mineralizedPct),
      meanFracturedPct: meanOf((r) => r.final.fracturedPct),
      meanQuakeSlips: meanOf((r) => r.final.totalQuakeSlips),
      meanAvalanches: meanOf((r) => r.final.totalAvalanches),
      meanMaxCascade: meanOf((r) => r.final.maxCascadeSize),
      meanMultiCellCascadePct: meanOf((r) => r.final.multiCellCascadePct),
      meanExitedEdges: meanOf((r) => r.final.totalExitedEdges),
      meanArousal: meanOf((r) => r.final.meanArousal),
      meanArousalJumps: meanOf((r) => r.final.arousalTriggeredJumps),
      meanRestingFrac: meanOf((r) => r.final.restingFraction_60_180),
      meanJaccard120_180: meanOf((r) => r.final.turnover120_180?.jaccard ?? 0),
      meanActiveEndPct: meanOf((r) => r.final.turnover120_180?.activePctEnd ?? 0),
      meanNewlyColonizedPct: meanOf((r) => r.final.turnover120_180?.newlyColonizedPct ?? 0),
      meanEntropyEnd: meanOf((r) => r.final.turnover120_180?.normalizedEntropyEnd ?? 0),
      meanTopDecileShareEnd: meanOf((r) => r.final.turnover120_180?.topDecileShareEnd ?? 0),
      meanDeltaRmsDb: meanOf((r) => r.final.audio.deltaLateMinusEarlyDb),
      meanEnvCv100ms: meanOf((r) => r.final.audio.envCv100ms_60_180s),
      meanDynRangeDb: meanOf((r) => r.final.audio.dynamicRangeP95P10Db),
      meanCentroidHz: Math.round(meanOf((r) => r.final.audio.centroidHz_last30s)),
      meanAbove120HzPct: meanOf((r) => r.final.audio.energyAbove120HzPct),
      meanAbove400HzPct: meanOf((r) => r.final.audio.energyAbove400HzPct),
      meanAbove800HzPct: meanOf((r) => r.final.audio.energyAbove800HzPct)
    };
  }

  const snapshotPack = {};
  const runsSummary = results.map((r) => {
    if (r.snapshots) snapshotPack[r.name] = r.snapshots;
    return { ...r, snapshots: undefined };
  });

  await fs.writeFile(
    path.join(DATA_DIR, 'cleavage-experiments.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), isolated, summaryByArm, runs: runsSummary }, null, 2)
  );
  await fs.writeFile(
    path.join(DATA_DIR, 'cleavage-snapshots.json'),
    JSON.stringify(snapshotPack)
  );
  console.log('Saved cleavage-experiments.json & cleavage-snapshots.json');
  console.log('Summary by arm:', JSON.stringify(summaryByArm, null, 2));
}

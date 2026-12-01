import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { TectonicCrustField } from '../src/lib/agents/ant/TectonicCrustField.js';
import { TectonicSolver, TECTONIC_PDE_RATE_HZ } from '../src/lib/audio/TectonicSolver.js';
import { TectonicController } from '../src/lib/agents/ant/TectonicController.js';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'docs/ant/evidence/2026-12-01-tectonic-crust-exploration');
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
      let sum = 0;
      let count = 0;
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

function compareMaps(a, b, threshold = 0.025) {
  let inter = 0;
  let union = 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    const va = a[i];
    const vb = b[i];
    const ba = va >= threshold;
    const bb = vb >= threshold;
    if (ba && bb) inter += 1;
    if (ba || bb) union += 1;
    dot += va * vb;
    na += va * va;
    nb += vb * vb;
  }
  return {
    jaccard: union ? Number((inter / union).toFixed(4)) : 0,
    cosine: na > 1e-12 && nb > 1e-12 ? Number((dot / Math.sqrt(na * nb)).toFixed(4)) : 0
  };
}

function analyzeAudio9k(recL, recR, totalSteps) {
  const rate = TECTONIC_PDE_RATE_HZ;
  const windowStats = (startS, endS) => {
    const i0 = Math.max(0, Math.floor(startS * rate));
    const i1 = Math.min(totalSteps, Math.floor(endS * rate));
    let sumSq = 0;
    let diffSq = 0;
    let peak = 0;
    for (let i = i0; i < i1; i += 1) {
      const l = recL[i];
      const r = recR[i];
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

  // 100ms RMS envelope over 60-180s (or full run after 30s)
  const chunkSamples = Math.round(rate * 0.1);
  const startEnv = Math.min(totalSteps, Math.round(60 * rate));
  const envRms = [];
  for (let off = startEnv; off + chunkSamples <= totalSteps; off += chunkSamples) {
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

  // Averaged Hann-windowed DFT spectrum over last 30s (at 9kHz, Nyquist=4500Hz)
  const N = 2048;
  const hann = new Float64Array(N);
  for (let i = 0; i < N; i += 1) hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));
  const power = new Float64Array(N / 2);
  const specStart = Math.max(0, totalSteps - Math.round(30 * rate));
  let frames = 0;
  for (let off = specStart; off + N <= totalSteps; off += 4096) {
    for (let k = 1; k < N / 2; k += 1) {
      let re = 0;
      let im = 0;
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
  let eAll = 0;
  let wfAll = 0;
  let eAbove120 = 0;
  let eAbove400 = 0;
  for (let k = 1; k < N / 2; k += 1) {
    const p = power[k] / Math.max(1, frames);
    const freq = (k * rate) / N;
    eAll += p;
    wfAll += p * freq;
    if (freq >= 120) eAbove120 += p;
    if (freq >= 400) eAbove400 += p;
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
    energyAbove400HzPct: Number(((100 * eAbove400) / (eAll + 1e-18)).toFixed(2))
  };
}

async function runSingleSimulation(spec) {
  const { name, arm, seed, durationS, tectonicPatch, saveWavs, saveSnapshots } = spec;
  const solver = new RecordingTectonicSolver(durationS);
  const controller = new TectonicController({
    random: makeRng(seed),
    state: { tectonic: tectonicPatch },
    worldSolver: solver
  });
  await controller.init();

  const totalTicks = Math.round(durationS * 60);
  const timeline = [];
  let restAccum = 0;
  let restSamples = 0;
  let pher60 = null;
  let pher120 = null;
  let pher180 = null;
  const snapshots = {};

  for (let tick = 1; tick <= totalTicks; tick += 1) {
    controller.tick(1 / 60);
    if (tick >= 3600 && tick <= 10800) {
      let restingCount = 0;
      for (const a of controller.agents) if (a.resting) restingCount += 1;
      restAccum += restingCount / Math.max(1, controller.agents.length);
      restSamples += 1;
    }

    if (tick === 3600) pher60 = downsamplePheromone80(controller.field.getSnapshot());
    if (tick === 7200) pher120 = downsamplePheromone80(controller.field.getSnapshot());
    if (tick === 10800) pher180 = downsamplePheromone80(controller.field.getSnapshot());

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
      let arousalSum = 0;
      let vitSum = 0;
      for (const a of controller.agents) {
        arousalSum += a.arousal ?? 0;
        vitSum += a.vitality ?? 1;
      }
      const nA = Math.max(1, controller.agents.length);
      timeline.push({
        tSec: tick / 60,
        mineralizedPct: st.mineralizedPct,
        fracturedPct: st.fracturedPct,
        meanMineral: st.meanMineral,
        meanStrain: st.meanStrain,
        totalQuakeSlips: st.totalQuakeSlips,
        totalAvalanches: st.totalAvalanches,
        maxCascadeSize: st.maxCascadeSize,
        meanVibFast: st.meanVibFast,
        meanVibSlow: st.meanVibSlow,
        meanArousal: Number((arousalSum / nA).toFixed(4)),
        meanVitality: Number((vitSum / nA).toFixed(4)),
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
    const sz = ev.cells;
    if (sz === 1) hist.c1 += 1;
    else if (sz <= 3) hist.c2_3 += 1;
    else if (sz <= 7) hist.c4_7 += 1;
    else if (sz <= 15) hist.c8_15 += 1;
    else hist.c16p += 1;
  }
  const totalAval = Math.max(1, controller.tectonicField.avalancheHistory.length);
  const multiCellCascadePct = Number((100 * (totalAval - hist.c1) / totalAval).toFixed(2));

  const turnover60_120 = pher60 && pher120 ? compareMaps(pher60, pher120) : null;
  const turnover120_180 = pher120 && pher180 ? compareMaps(pher120, pher180) : null;
  const audioMetrics = analyzeAudio9k(solver.recL, solver.recR, solver.recCursor);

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
  }

  // Save 100ms RMS envelope for seed 20261005 runs for waveform/envelope comparison figures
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
    final: {
      population: finalSnap.analysis.population,
      totalRetired: finalSnap.analysis.totalRetired,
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
    envSeries100ms,
    snapshots: saveSnapshots ? snapshots : null
  };
}

function summarizeSpectrum48k(L, R) {
  const n = L.length;
  let rms = 0;
  let peak = 0;
  let activeMs = 0;
  let diffSq = 0;
  for (let i = 0; i < n; i += 1) {
    rms += 0.5 * (L[i] * L[i] + R[i] * R[i]);
    diffSq += (L[i] - R[i]) * (L[i] - R[i]);
    const m = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    if (m > peak) peak = m;
    if (m > 1e-5) activeMs += 1;
  }
  const M = 8192;
  let eAll = 0;
  let wfAll = 0;
  let e120 = 0;
  let e400 = 0;
  for (let k = 1; k < M / 2; k += 1) {
    const freq = (k * 48000) / M;
    if (freq > 4500) break;
    let re = 0;
    let im = 0;
    const w = (2 * Math.PI * k) / M;
    for (let t = 0; t < M; t += 1) {
      re += L[t] * Math.cos(w * t);
      im -= L[t] * Math.sin(w * t);
    }
    const p = re * re + im * im;
    eAll += p;
    wfAll += p * freq;
    if (freq >= 120) e120 += p;
    if (freq >= 400) e400 += p;
  }
  return {
    rms: Number(Math.sqrt(rms / n).toExponential(3)),
    peak: Number(peak.toFixed(4)),
    activeMs: Number((activeMs / 48).toFixed(1)),
    centroidHz: Math.round(wfAll / (eAll + 1e-18)),
    above120HzPct: Number(((100 * e120) / (eAll + 1e-18)).toFixed(2)),
    above400HzPct: Number(((100 * e400) / (eAll + 1e-18)).toFixed(2)),
    stereoDiffRatio: Number(Math.sqrt(diffSq / (rms * 2 + 1e-18)).toFixed(4))
  };
}

async function runIsolatedCalibration() {
  const cases = [
    {
      name: 'isolated-foot-low-mineral',
      fn: (f, sv) => {
        sv.updateMaterial(f.deriveMaterialGrid40());
        sv.applyFootStrike({ position: { x: 0.44, y: 0.50 }, strength: 0.048, footprintRadius: 0.015, hardness: 0.15 });
      }
    },
    {
      name: 'isolated-foot-sintered',
      fn: (f, sv) => {
        const W = f.width;
        for (let y = 24; y < 56; y += 1) for (let x = 24; x < 56; x += 1) {
          f.mineral[y * W + x] = 0.65; f.quench[y * W + x] = 0.60; f.compaction[y * W + x] = 0.70;
        }
        sv.updateMaterial(f.deriveMaterialGrid40());
        sv.applyFootStrike({ position: { x: 0.44, y: 0.50 }, strength: 0.048, footprintRadius: 0.012, hardness: 0.75 });
      }
    },
    {
      name: 'isolated-quake-dipole',
      fn: (f, sv) => {
        const W = f.width;
        for (let y = 24; y < 56; y += 1) for (let x = 24; x < 56; x += 1) {
          f.mineral[y * W + x] = 0.65; f.quench[y * W + x] = 0.75; f.compaction[y * W + x] = 0.70;
        }
        sv.updateMaterial(f.deriveMaterialGrid40());
        sv.applyQuakeDipole({ x: 0.46, y: 0.48, slip: 0.45, angle: 0.6, brittle: 0.85 });
      }
    }
  ];

  const out = {};
  for (const c of cases) {
    const f = new TectonicCrustField();
    const sv = new TectonicSolver();
    c.fn(f, sv);
    const n = 96000;
    const L = new Float32Array(n);
    const R = new Float32Array(n);
    sv.processAudioFrames(48000, L, R);
    await writeStereoWav48kDirect(path.join(AUDIO_DIR, `${c.name}.wav`), L, R, 48000);
    out[c.name] = { ...summarizeSpectrum48k(L, R), clipped: sv.clipped, nonFinite: sv.nonFinite };
  }
  return out;
}

if (!isMainThread) {
  runSingleSimulation(workerData).then((res) => parentPort.postMessage(res));
} else {
  await fs.mkdir(AUDIO_DIR, { recursive: true });
  await fs.mkdir(DATA_DIR, { recursive: true });

  console.log('1) Running isolated acoustic impulse calibration...');
  const isolated = await runIsolatedCalibration();
  console.log('Isolated:', JSON.stringify(isolated, null, 2));

  const SEEDS = [20261005, 20261006, 20261007];
  const ARMS = [
    {
      arm: 'tectonic-full',
      patch: { avalancheTransfer: 0.72, strainGain: 1.0, vibToAntGain: 1.0, piezoDesorptionGain: 1.6, vitalityFatigueEnabled: true }
    },
    {
      arm: 'no-avalanche',
      patch: { avalancheTransfer: 0, strainGain: 0, vibToAntGain: 1.0, piezoDesorptionGain: 1.6, vitalityFatigueEnabled: true }
    },
    {
      arm: 'deaf-ants',
      patch: { avalancheTransfer: 0.72, strainGain: 1.0, vibToAntGain: 0, piezoDesorptionGain: 1.6, vitalityFatigueEnabled: true }
    },
    {
      arm: 'no-piezo',
      patch: { avalancheTransfer: 0.72, strainGain: 1.0, vibToAntGain: 1.0, piezoDesorptionGain: 0, vitalityFatigueEnabled: true }
    }
  ];

  const COUNTEREXAMPLES = [
    {
      arm: 'counter-supercritical',
      seed: 20261005,
      patch: { avalancheTransfer: 1.15, strainGain: 1.0, vibToAntGain: 1.0, piezoDesorptionGain: 1.6, vitalityFatigueEnabled: true }
    },
    {
      arm: 'counter-hyper-contagion',
      seed: 20261005,
      patch: { avalancheTransfer: 0.72, strainGain: 1.0, vibToAntGain: 4.5, piezoDesorptionGain: 1.6, vitalityFatigueEnabled: false }
    },
    {
      arm: 'counter-sterile-piezo',
      seed: 20261005,
      patch: { avalancheTransfer: 0.72, strainGain: 1.0, vibToAntGain: 1.0, piezoDesorptionGain: 9.0, vitalityFatigueEnabled: true }
    }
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
        saveSnapshots: false
      });
    }
  }
  for (const ce of COUNTEREXAMPLES) {
    jobs.push({
      name: `${ce.arm}-s${ce.seed}`,
      arm: ce.arm,
      seed: ce.seed,
      durationS: 180,
      tectonicPatch: ce.patch,
      saveWavs: true,
      saveSnapshots: true
    });
  }
  jobs.push({
    name: 'tectonic-full-300s-s20261005',
    arm: 'tectonic-full-300s',
    seed: 20261005,
    durationS: 300,
    tectonicPatch: ARMS[0].patch,
    saveWavs: true,
    saveSnapshots: true
  });

  const concurrency = Math.max(2, Math.min(4, os.cpus().length - 1));
  console.log(`2) Running ${jobs.length} simulation jobs across ${concurrency} worker threads...`);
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
      console.log(`  done [${idx + 1}/${jobs.length}] ${res.name}: min=${res.final.mineralizedPct}% frac=${res.final.fracturedPct}% quakes=${res.final.totalQuakeSlips} cascMax=${res.final.maxCascadeSize} cv=${res.final.audio.envCv100ms_60_180s} jumps=${res.final.arousalTriggeredJumps}`);
      results.push(res);
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => runNext()));

  // Aggregate multi-seed means for 4 core arms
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
      meanArousal: meanOf((r) => r.final.meanArousal),
      meanArousalJumps: meanOf((r) => r.final.arousalTriggeredJumps),
      meanRestingFrac: meanOf((r) => r.final.restingFraction_60_180),
      meanTurnoverJaccard60_120: meanOf((r) => r.final.turnover60_120?.jaccard ?? 0),
      meanTurnoverJaccard120_180: meanOf((r) => r.final.turnover120_180?.jaccard ?? 0),
      meanDeltaRmsDb: meanOf((r) => r.final.audio.deltaLateMinusEarlyDb),
      meanEnvCv100ms: meanOf((r) => r.final.audio.envCv100ms_60_180s),
      meanDynRangeDb: meanOf((r) => r.final.audio.dynamicRangeP95P10Db),
      meanCentroidHz: Math.round(meanOf((r) => r.final.audio.centroidHz_last30s)),
      meanAbove120HzPct: meanOf((r) => r.final.audio.energyAbove120HzPct)
    };
  }

  const snapshotPack = {};
  const runsSummary = results.map((r) => {
    if (r.snapshots) snapshotPack[r.name] = r.snapshots;
    return { ...r, snapshots: undefined };
  });

  await fs.writeFile(
    path.join(DATA_DIR, 'tectonic-experiments.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), isolated, summaryByArm, runs: runsSummary }, null, 2)
  );
  await fs.writeFile(
    path.join(DATA_DIR, 'tectonic-snapshots.json'),
    JSON.stringify(snapshotPack)
  );
  console.log('Saved tectonic-experiments.json & tectonic-snapshots.json');
  console.log('Summary by arm:', JSON.stringify(summaryByArm, null, 2));
}

// Deterministic offline audio audition & diagnostic script for Lamina.
import fs from 'node:fs';
import path from 'node:path';
import { LaminaWorld, FPS, HZ } from '../../static/lamina/world.js';
import { LaminaSynth, RATE, BLOCK } from '../../static/lamina/sound.js';

function writeWav(filePath, L, R) {
  const n = L.length;
  const buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 4, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(RATE, 24);
  buf.writeUInt32LE(RATE * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(L[i] * 32767))), 44 + i * 4);
    buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(R[i] * 32767))), 46 + i * 4);
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, buf);
}

function renderClip({ outPath, seed = 2026, startSec = 0, durationSec = 24, mode = 'lamina', warmupSec = 6, view = undefined }) {
  const world = new LaminaWorld(seed);
  const synth = new LaminaSynth(mode);
  let pending = [];
  const counts = {};
  const pitches = [];
  world.onSound = n => pending.push(n);

  const synthStart = Math.max(0, startSec - warmupSec);
  const targetStartFrames = Math.round(startSec * FPS);
  const synthStartFrames = Math.round(synthStart * FPS);
  const recordFrames = Math.round(durationSec * FPS);

  const L = new Float32Array(recordFrames * BLOCK);
  const R = new Float32Array(recordFrames * BLOCK);

  for (let f = 0; f < targetStartFrames + recordFrames; f++) {
    world.step();
    world.step();
    const notes = pending;
    pending = [];
    if (f < synthStartFrames) continue;

    const snap = world.audioSnapshot(notes);
    const [bl, br] = synth.render(snap, view);
    if (f >= targetStartFrames) {
      const idx = (f - targetStartFrames) * BLOCK;
      L.set(bl, idx);
      R.set(br, idx);
      for (const n of notes) {
        counts[n.kind] = (counts[n.kind] || 0) + 1;
        if (n.kind === 'root' || n.kind === 'sympathy') pitches.push(Math.round(n.hz));
      }
    }
  }

  let peak = 0, sumSq = 0, nanCount = 0;
  for (let i = 0; i < L.length; i++) {
    const a = L[i], b = R[i];
    if (!Number.isFinite(a) || !Number.isFinite(b)) { nanCount++; continue; }
    peak = Math.max(peak, Math.abs(a), Math.abs(b));
    sumSq += 0.5 * (a * a + b * b);
  }
  const rms = Math.sqrt(sumSq / L.length);
  const rmsDb = (20 * Math.log10(rms + 1e-9)).toFixed(1);
  const peakDb = (20 * Math.log10(peak + 1e-9)).toFixed(1);
  pitches.sort((a, b) => a - b);
  const pMin = pitches[0] ?? 0, pMed = pitches[Math.floor(pitches.length / 2)] ?? 0, pMax = pitches.at(-1) ?? 0;

  writeWav(outPath, L, R);
  console.log(`${path.basename(outPath)} [${mode} ${startSec}-${startSec + durationSec}s] | RMS ${rmsDb} dBFS | Peak ${peakDb} dBFS | NaN ${nanCount} | bloom=${world.totalBloom.toFixed(2)} | pitch=${pMin}/${pMed}/${pMax} Hz | events=${JSON.stringify(counts)}`);
}

const outDir = process.argv[2] || 'C:/Users/5dudt/.gemini/antigravity/brain/bbf8f1ca-d4a1-4a3e-aec8-9cac7d1b568d/scratch/audition_v2';
renderClip({ outPath: path.join(outDir, '01_opening_lamina.wav'), startSec: 0, durationSec: 22, mode: 'lamina' });
renderClip({ outPath: path.join(outDir, '02_blooming_lamina.wav'), startSec: 95, durationSec: 22, mode: 'lamina' });
renderClip({ outPath: path.join(outDir, '03_mature_lamina.wav'), startSec: 195, durationSec: 24, mode: 'lamina' });
renderClip({ outPath: path.join(outDir, '04_mature_vitreous.wav'), startSec: 195, durationSec: 22, mode: 'vitreous' });
renderClip({ outPath: path.join(outDir, '05_mature_subsoil.wav'), startSec: 195, durationSec: 22, mode: 'subsoil' });
renderClip({ outPath: path.join(outDir, '06_mature_micro_zoom.wav'), startSec: 195, durationSec: 22, mode: 'micro', view: [260, 140, 480, 288] });
renderClip({ outPath: path.join(outDir, '07_seed317_blooming.wav'), seed: 317, startSec: 110, durationSec: 22, mode: 'lamina' });

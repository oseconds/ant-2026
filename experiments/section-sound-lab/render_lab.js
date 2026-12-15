// Multi-epoch 48 kHz audition renderer for SectionSoundEngine (v2).
// Runs ONE continuous 215-second RelationalSectionWorld (seed=2026) and exports
// 3 distinct 32-second ecological epochs so we can directly listen to genuine
// long-form evolution across seasons, breathing valleys, and aging tape memory!

import fs from 'node:fs';
import path from 'node:path';
import { RelationalSectionWorld, HZ } from '../../static/section-lab/world.js';
import { SectionSoundEngine, RATE, BLOCK } from '../../static/section-lab/sound.js';

const OUT_DIR = process.argv[2] || 'C:\\Users\\5dudt\\.gemini\\antigravity\\brain\\bbf8f1ca-d4a1-4a3e-aec8-9cac7d1b568d\\scratch\\sound_lab_v2';
fs.mkdirSync(OUT_DIR, { recursive: true });

function writeWav(filePath, L, R) {
  const n = L.length;
  const dataBytes = n * 4;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(RATE, 24);
  buf.writeUInt32LE(RATE * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);
  let peak = 0, sq = 0, nanCount = 0;
  for (let i = 0; i < n; i++) {
    const a = L[i], b = R[i];
    if (!Number.isFinite(a) || !Number.isFinite(b)) nanCount++;
    const ca = Math.max(-1, Math.min(1, a || 0));
    const cb = Math.max(-1, Math.min(1, b || 0));
    const m = Math.max(Math.abs(ca), Math.abs(cb));
    if (m > peak) peak = m;
    sq += 0.5 * (ca * ca + cb * cb);
    buf.writeInt16LE(Math.round(ca * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(cb * 32767), 44 + i * 4 + 2);
  }
  fs.writeFileSync(filePath, buf);

  // Measure 1-second rolling RMS min & max to verify genuine breathing dynamic contrast!
  let minWin = Infinity, maxWin = 0;
  for (let off = RATE; off + RATE <= n; off += RATE) {
    let wsq = 0;
    for (let i = off; i < off + RATE; i++) wsq += 0.5 * (L[i] * L[i] + R[i] * R[i]);
    const r = Math.sqrt(wsq / RATE);
    if (r < minWin) minWin = r;
    if (r > maxWin) maxWin = r;
  }
  const db = v => (20 * Math.log10(Math.max(v, 1e-6))).toFixed(1);
  return {
    rmsDb: db(Math.sqrt(sq / n)),
    peakDb: db(peak),
    valleyDb: db(minWin),
    swellDb: db(maxWin),
    dynSpanDb: (20 * Math.log10(Math.max(maxWin, 1e-6) / Math.max(minWin, 1e-6))).toFixed(1),
    nanCount,
  };
}

const EPOCHS = [
  { file: '01_epoch1_morning_intimacy.wav', startSec: 2,   durSec: 32 },
  { file: '02_epoch2_bloom_palimpsest.wav', startSec: 88,  durSec: 32 },
  { file: '03_epoch3_dry_ghosts_dusk.wav',  startSec: 175, durSec: 32 },
  { file: '04_epoch4_late_rain.wav',        startSec: 252, durSec: 32 },
];

const totalSec = Math.max(...EPOCHS.map(e => e.startSec + e.durSec)) + 1;
const totalFrames = totalSec * 30;
const stepsPerFrame = HZ / 30; // 2 ticks per 30 Hz audio block

const captures = EPOCHS.map(e => ({
  ...e,
  startFrame: e.startSec * 30,
  endFrame: (e.startSec + e.durSec) * 30,
  L: new Float32Array(e.durSec * RATE),
  R: new Float32Array(e.durSec * RATE),
  counts: {},
  seasons: new Set(),
  maxDormant: 0,
  maxLiving: 0,
  maxLinks: 0,
}));

const pending = [];
const world = new RelationalSectionWorld(2026, ev => pending.push(ev));
const engine = new SectionSoundEngine();

for (let f = 0; f < totalFrames; f++) {
  for (let s = 0; s < stepsPerFrame; s++) world.step();
  const evs = pending.splice(0, pending.length);
  const state = world.stateFrame();
  const [bl, br] = engine.render(evs, state);

  for (const c of captures) {
    if (f >= c.startFrame && f < c.endFrame) {
      const off = (f - c.startFrame) * BLOCK;
      c.L.set(bl, off);
      c.R.set(br, off);
      c.seasons.add(state.seasonName);
      let dorm = 0;
      for (const fl of state.activeFlowers) if (fl.dormant) dorm++;
      if (dorm > c.maxDormant) c.maxDormant = dorm;
      if (state.activeFlowers.length > c.maxLiving) c.maxLiving = state.activeFlowers.length;
      if (state.links.length > c.maxLinks) c.maxLinks = state.links.length;
      for (const ev of evs) c.counts[ev.kind] = (c.counts[ev.kind] || 0) + 1;
    }
  }
}

for (const c of captures) {
  // Smooth 0.4s fade-in/out on extracted excerpt edges so audition playback never clicks
  const fade = Math.round(0.4 * RATE);
  for (let i = 0; i < fade; i++) {
    const g = i / fade;
    c.L[i] *= g; c.R[i] *= g;
    const j = c.L.length - 1 - i;
    c.L[j] *= g; c.R[j] *= g;
  }
  const outPath = path.join(OUT_DIR, c.file);
  const st = writeWav(outPath, c.L, c.R);
  console.log(`\n=== ${c.file} (${c.startSec}s..${c.startSec + c.durSec}s) ===`);
  console.log(`Season: ${[...c.seasons].join(' -> ')} | MaxLiving: ${c.maxLiving} | MaxDormant: ${c.maxDormant} | MaxLinks: ${c.maxLinks}`);
  console.log(`Events: ${JSON.stringify(c.counts)}`);
  console.log(`RMS ${st.rmsDb} dBFS | Valley ${st.valleyDb} -> Swell ${st.swellDb} (Span ${st.dynSpanDb} dB) | Peak ${st.peakDb} dBFS | NaN ${st.nanCount}`);
}

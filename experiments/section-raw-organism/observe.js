// Unscripted Exploratory Observer for RawOrganismWorld + RawSlideSoundEngine.
// 1. Scouts 3 unseen seeds across 180 seconds each, logging genuinely emergent
//    phenomena (feedback peaks, stridulation clusters, mandible tugs, dry snaps,
//    quiet deserts vs sudden surges).
// 2. Records REAL synchronized 15 fps canvas video + exact 48 kHz WAV audio
//    via headless Chromium + FFmpeg into MP4 clips so we can ACTUALLY WATCH
//    the live motion & LISTEN to the exact coupled audio!

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { RawOrganismWorld, HZ } from '../../static/section-raw/world.js';
import { RawSlideSoundEngine, RATE, BLOCK } from '../../static/section-raw/sound.js';
import { createServer } from './serve.js';

const PW_PATH = 'C:/Users/5dudt/Documents/Github/ant-2026/node_modules/playwright/index.mjs';
const OUT_DIR = process.argv[2] || 'C:\\Users\\5dudt\\.gemini\\antigravity\\brain\\5589b301-71d9-422d-bc34-81137498c13f\\scratch\\raw_v1';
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
  const db = v => (20 * Math.log10(Math.max(v, 1e-6))).toFixed(1);
  return { rmsDb: db(Math.sqrt(sq / n)), peakDb: db(peak), nanCount };
}

function scoutSeed(seed, totalSec = 180) {
  const counts = {};
  const pending = [];
  const w = new RawOrganismWorld(seed, ev => {
    counts[ev.kind] = (counts[ev.kind] || 0) + 1;
    pending.push(ev);
  });

  // Track 1-second rolling activity windows to discover surprising moments automatically!
  const windows = [];
  let bestFeedback = { sec: 20, val: 0 };
  let bestChaos = { sec: 20, val: 0 };
  let quietest = { sec: 20, val: Infinity };

  for (let sec = 0; sec < totalSec; sec++) {
    let maxFb = 0, maxVib = 0, maxTug = 0, maxScrape = 0, maxCouples = 0;
    const secCounts = {};
    for (let f = 0; f < 30; f++) {
      w.step(); w.step();
      for (const s of w.sites) if ((s.feedback || 0) > maxFb) maxFb = s.feedback;
      if (w.totalVib > maxVib) maxVib = w.totalVib;
      if (w.couplings.length > maxCouples) maxCouples = w.couplings.length;
      let tugs = 0, scrapes = 0;
      for (const a of w.ants) {
        if (a.state === 'tug') tugs++;
        if (a.state === 'scrape') scrapes++;
      }
      if (tugs > maxTug) maxTug = tugs;
      if (scrapes > maxScrape) maxScrape = scrapes;
      for (const ev of pending) secCounts[ev.kind] = (secCounts[ev.kind] || 0) + 1;
      pending.length = 0;
    }
    const strids = secCounts.strid || 0;
    const plucks = (secCounts.pluck || 0) + (secCounts.drag || 0);
    const tears = secCounts.tear || 0;
    const snaps = secCounts.snap || 0;
    const chaosScore = strids * 2 + maxTug * 3 + tears * 5 + snaps * 4 + maxFb * 6 + plucks * 0.5;
    windows.push({ sec, maxFb, maxVib, maxTug, maxScrape, maxCouples, strids, plucks, tears, snaps, chaosScore });

    if (sec >= 12 && sec <= totalSec - 22) {
      if (maxFb > bestFeedback.val) bestFeedback = { sec, val: maxFb };
      if (chaosScore > bestChaos.val) bestChaos = { sec, val: chaosScore };
      if (chaosScore < quietest.val) quietest = { sec, val: chaosScore };
    }
  }
  console.log(`\n[SCOUT seed=${seed}] livingEnd=${w.sites.filter(s => s.seed).length} | counts=${JSON.stringify(counts)}`);
  console.log(`  peakFeedback=${bestFeedback.val.toFixed(2)} @ ${bestFeedback.sec}s | peakChaos=${bestChaos.val.toFixed(1)} @ ${bestChaos.sec}s | quietest=${quietest.val.toFixed(1)} @ ${quietest.sec}s`);
  return { seed, counts, bestFeedback, bestChaos, quietest, windows };
}

function renderAudioClip(seed, startSec, durSec, wavPath) {
  const pending = [];
  const w = new RawOrganismWorld(seed, ev => pending.push(ev));
  const eng = new RawSlideSoundEngine();
  const totalBlocks = (startSec + durSec) * 30;
  const startBlock = startSec * 30;
  const L = new Float32Array(durSec * RATE);
  const R = new Float32Array(durSec * RATE);
  const clipCounts = {};

  for (let b = 0; b < totalBlocks; b++) {
    w.step(); w.step();
    const evs = pending.splice(0, pending.length);
    // Warm up engine for 6 seconds before capture so feedback & strip memory are authentic!
    if (b >= Math.max(0, startBlock - 180)) {
      const [bl, br] = eng.render(evs, w.stateFrame());
      if (b >= startBlock) {
        const off = (b - startBlock) * BLOCK;
        L.set(bl, off);
        R.set(br, off);
        for (const ev of evs) clipCounts[ev.kind] = (clipCounts[ev.kind] || 0) + 1;
      }
    }
  }
  const fade = Math.round(0.25 * RATE);
  for (let i = 0; i < fade; i++) {
    const g = i / fade;
    L[i] *= g; R[i] *= g;
    L[L.length - 1 - i] *= g; R[R.length - 1 - i] *= g;
  }
  const st = writeWav(wavPath, L, R);
  return { ...st, clipCounts };
}

async function recordSyncedClip(browser, baseUrl, { label, seed, startSec, durSec = 16 }) {
  const fps = 15; // 2 audio blocks (30 Hz / 15 fps) per video frame -> exact lockstep!
  const totalFrames = durSec * fps;
  const frameDir = path.join(OUT_DIR, `${label}_frames`);
  fs.rmSync(frameDir, { recursive: true, force: true });
  fs.mkdirSync(frameDir, { recursive: true });

  const wavPath = path.join(OUT_DIR, `${label}.wav`);
  const mp4Path = path.join(OUT_DIR, `${label}.mp4`);

  // 1. Exact synchronized 48 kHz WAV
  const audioStat = renderAudioClip(seed, startSec, durSec, wavPath);

  // 2. Exact synchronized Chromium canvas frames
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(e.message));

  await page.goto(`${baseUrl}?seed=${seed}&start=${startSec}&manual=1`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(250);
  const canvas = page.locator('#forest');

  for (let f = 0; f < totalFrames; f++) {
    const jpgPath = path.join(frameDir, `f_${String(f).padStart(4, '0')}.jpg`);
    await canvas.screenshot({ path: jpgPath, type: 'jpeg', quality: 88 });
    await page.evaluate(() => window.__RAW_SLIDE__.stepAndPaint(2)); // 2 blocks = 1/15 sec
  }
  const endState = await page.evaluate(() => window.__RAW_SLIDE__.state);
  await ctx.close();

  if (errors.length) throw new Error(`Errors during ${label}: ${errors.join('; ')}`);

  // 3. Mux synchronized MP4 (H.264 yuv420p + AAC 192k)
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-framerate', String(fps),
    '-i', path.join(frameDir, 'f_%04d.jpg'),
    '-i', wavPath,
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20',
    '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
    '-c:a', 'aac', '-b:a', '192k',
    '-shortest',
    mp4Path
  ], { stdio: 'inherit' });

  // Clean temporary JPEG frames
  fs.rmSync(frameDir, { recursive: true, force: true });

  console.log(`\n[CLIP ${label}] seed=${seed} (${startSec}s..${startSec + durSec}s)`);
  console.log(`  Audio: RMS ${audioStat.rmsDb} dBFS | Peak ${audioStat.peakDb} dBFS | NaN ${audioStat.nanCount}`);
  console.log(`  Events: ${JSON.stringify(audioStat.clipCounts)}`);
  console.log(`  EndState: ${JSON.stringify(endState)}`);
  console.log(`  Saved: ${mp4Path} & ${wavPath}`);
}

const SEEDS = process.argv[3]
  ? process.argv[3].split(',').map(Number)
  : [441023, 819205, 550912];
const scouts = SEEDS.map(s => scoutSeed(s, 180));

// Pick 2 contrasting unscripted moments discovered across our scouted seeds!
const fbPick = scouts.slice().sort((a, b) => b.bestFeedback.val - a.bestFeedback.val)[0];
const otherSeed = scouts.find(s => s.seed !== fbPick.seed);
const thirdSeed = scouts.find(s => s.seed !== fbPick.seed && s.seed !== otherSeed.seed) || otherSeed;

const clips = [
  { label: '01_feedback_surge', seed: fbPick.seed, startSec: Math.max(4, fbPick.bestFeedback.sec - 6), durSec: 16 },
  { label: '02_unscripted_chaos', seed: otherSeed.seed, startSec: Math.max(4, otherSeed.bestChaos.sec - 6), durSec: 16 },
  { label: '03_sparse_edge', seed: thirdSeed.seed, startSec: Math.max(4, thirdSeed.quietest.sec - 4), durSec: 14 },
];

const { chromium } = await import(pathToFileURL(PW_PATH).href);
const srv = createServer();
await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
const { port } = srv.address();
const baseUrl = `http://127.0.0.1:${port}/section-raw/`;

const browser = await chromium.launch({ headless: true });
try {
  for (const clip of clips) {
    await recordSyncedClip(browser, baseUrl, clip);
  }
} finally {
  await browser.close();
  srv.close();
}
console.log('\nOBSERVATION RECORDING COMPLETE.');

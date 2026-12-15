// Exploratory Scout & Synchronized Video+Audio Observer for Petal-Wind World (꽃잎바람)
// 1. Scouts unseen seeds across 120s to discover genuinely emergent phenomena
//    (gust-swept pollen clouds, cross-pollination ring-mod sparks, seed swell+crack,
//     quiet negative-space calms, and deep canopy-shade passages).
// 2. Renders bit-exact 48 kHz stereo WAV + quantitative spectral/stereo diagnostics
//    (Sub <110 Hz, Mid 110-1500 Hz, High >1500 Hz, Side %, Stereo Corr, Peak/RMS/Crest).
// 3. Captures synchronized 15 fps Chromium canvas video + muxes exact WAV via FFmpeg into MP4
//    so we can ACTUALLY WATCH and LISTEN directly!

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { PetalWindWorld, HZ } from '../../static/petal-wind/world.js';
import { PetalWindSoundEngine, RATE, BLOCK } from '../../static/petal-wind/sound.js';
import { createServer } from './serve.js';

const PW_PATH = 'C:/Users/5dudt/Documents/Github/ant-2026/node_modules/playwright/index.mjs';
const OUT_DIR = process.argv[2] || 'C:\\Users\\5dudt\\.gemini\\antigravity\\brain\\5589b301-71d9-422d-bc34-81137498c13f\\scratch\\petal_wind_v1';
const MODE = process.argv[3] || 'blend';
fs.mkdirSync(OUT_DIR, { recursive: true });

// Zero-phase forward-backward 2-pole Butterworth LP for clean power-conserving band splits
function filtfiltLP(arr, fc) {
  const n = arr.length;
  const tmp = new Float32Array(n);
  const out = new Float32Array(n);
  const w0 = 2 * Math.PI * fc / RATE;
  const cosw = Math.cos(w0), alpha = Math.sin(w0) / Math.SQRT2;
  const a0 = 1 + alpha;
  const b0 = ((1 - cosw) * 0.5) / a0, b1 = (1 - cosw) / a0, b2 = b0;
  const a1 = (-2 * cosw) / a0, a2 = (1 - alpha) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < n; i++) {
    const x = arr[i];
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    tmp[i] = y;
  }
  x1 = x2 = y1 = y2 = 0;
  for (let i = n - 1; i >= 0; i--) {
    const x = tmp[i];
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    out[i] = y;
  }
  return out;
}

function analyzeAudio(L, R) {
  const n = L.length;
  const mono = new Float32Array(n);
  let pk = 0, sqL = 0, sqR = 0, lr = 0, sqSide = 0, sqTot = 0, nanCount = 0;
  for (let i = 0; i < n; i++) {
    const l = L[i], r = R[i];
    if (!Number.isFinite(l) || !Number.isFinite(r)) nanCount++;
    const a = Math.max(Math.abs(l), Math.abs(r));
    if (a > pk) pk = a;
    sqL += l * l; sqR += r * r; lr += l * r;
    const m = 0.5 * (l + r), s = 0.5 * (l - r);
    mono[i] = m;
    sqSide += s * s;
    sqTot += 0.5 * (l * l + r * r);
  }
  const sub = filtfiltLP(mono, 110);
  const loMid = filtfiltLP(mono, 1500);
  let eSub = 0, eMid = 0, eHi = 0;
  for (let i = 0; i < n; i++) {
    const s = sub[i], mid = loMid[i] - s, hi = mono[i] - loMid[i];
    eSub += s * s; eMid += mid * mid; eHi += hi * hi;
  }
  const eSum = eSub + eMid + eHi + 1e-12;
  const db = v => 20 * Math.log10(Math.max(v, 1e-12));
  const rmsDb = db(Math.sqrt(sqTot / n));
  const peakDb = db(pk);
  const corr = lr / (Math.sqrt(sqL * sqR) + 1e-12);

  // Measure 3-second dynamic breathing range (quietest vs loudest window)
  const winN = RATE * 3;
  let minWin = Infinity, maxWin = -Infinity;
  for (let i = 0; i + winN <= n; i += Math.round(RATE * 1.5)) {
    let wSq = 0;
    for (let j = i; j < i + winN; j++) wSq += 0.5 * (L[j] * L[j] + R[j] * R[j]);
    const wDb = db(Math.sqrt(wSq / winN));
    if (wDb < minWin) minWin = wDb;
    if (wDb > maxWin) maxWin = wDb;
  }

  const subL = filtfiltLP(L, 110);
  const subR = filtfiltLP(R, 110);
  let subSide = 0, subTot = 0;
  for (let i = 0; i < n; i++) {
    const s = 0.5 * (subL[i] - subR[i]);
    subSide += s * s;
    subTot += 0.5 * (subL[i] * subL[i] + subR[i] * subR[i]);
  }
  return {
    peakDb: +peakDb.toFixed(2),
    rmsDb: +rmsDb.toFixed(2),
    crestDb: +(peakDb - rmsDb).toFixed(1),
    dynRangeDb: +(maxWin - minWin).toFixed(1),
    corr: +corr.toFixed(3),
    subPct: +(100 * eSub / eSum).toFixed(1),
    midPct: +(100 * eMid / eSum).toFixed(1),
    hiPct: +(100 * eHi / eSum).toFixed(1),
    sidePct: +(100 * sqSide / (sqTot + 1e-12)).toFixed(1),
    subSidePct: +(100 * subSide / (subTot + 1e-12)).toFixed(2),
    nanCount,
  };
}

function writeWav16(filePath, L, R) {
  const n = L.length;
  const buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0, 4, 'ascii');
  buf.writeUInt32LE(36 + n * 4, 4);
  buf.write('WAVE', 8, 4, 'ascii');
  buf.write('fmt ', 12, 4, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(RATE, 24);
  buf.writeUInt32LE(RATE * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 4, 'ascii');
  buf.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    const a = Math.max(-1, Math.min(1, L[i] || 0));
    const b = Math.max(-1, Math.min(1, R[i] || 0));
    buf.writeInt16LE(Math.round(a * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(b * 32767), 44 + i * 4 + 2);
  }
  fs.writeFileSync(filePath, buf);
}

function scoutSeed(seed, totalSec = 110) {
  const counts = {};
  const secEvents = [];
  let pending = [];
  const w = new PetalWindWorld(seed, ev => {
    counts[ev.kind] = (counts[ev.kind] || 0) + 1;
    pending.push(ev);
  });

  for (let sec = 0; sec < totalSec; sec++) {
    let maxWind = 0, maxSway = 0, maxShade = 0, maxProx = 0, maxPollen = 0;
    const sc = {};
    for (let t = 0; t < HZ; t++) {
      w.step();
      if (w.globalWind > maxWind) maxWind = w.globalWind;
      for (const f of w.flowers) {
        const sw = Math.hypot(f.swayX, f.swayY);
        if (sw > maxSway) maxSway = sw;
      }
      if (w.listener.shade > maxShade) maxShade = w.listener.shade;
      if (w.listener.seedProx > maxProx) maxProx = w.listener.seedProx;
      if (w.pollens.length > maxPollen) maxPollen = w.pollens.length;
      for (const ev of pending) sc[ev.kind] = (sc[ev.kind] || 0) + 1;
      pending.length = 0;
    }
    secEvents.push({ sec, maxWind, maxSway, maxShade, maxProx, maxPollen, sc });
  }

  // Score 18-second windows to find contrasting emergent chapters!
  let bestGustPollen = { start: 8, score: -1 };
  let bestCrossOrCrack = { start: 25, score: -1 };
  let bestShadeLens = { start: 12, score: -1 };

  for (let s = 2; s <= totalSec - 20; s++) {
    let gust = 0, cross = 0, crack = 0, bloom = 0, root = 0, shade = 0, prox = 0, calm = 0, burst = 0;
    for (let k = s; k < s + 18; k++) {
      const e = secEvents[k];
      gust += e.maxWind + e.maxPollen * 0.16 + (e.sc.pollen_drift || 0) * 3.0;
      cross += (e.sc.cross_pollinate || 0) * 8 + (e.sc.ant_greet || 0) * 1.8;
      crack += (e.sc.seed_crack || 0) * 16 + (e.sc.seed_swell || 0) * 10 + (e.sc.seed_drop || 0) * 2.5;
      bloom += (e.sc.flower_bloom || 0) * 7;
      root += (e.sc.root_pluck || 0) * 1.2;
      shade += e.maxShade * 2.5 + (e.sc.shade_enter || 0) * 3.0;
      prox += e.maxProx;
      if (e.maxWind < 0.48) calm += 1;
      if (e.maxWind > 0.80) burst += 1;
    }
    const gScore = gust + root * 0.5 + cross * 0.5;
    if (gScore > bestGustPollen.score) bestGustPollen = { start: s, score: gScore };
    const cScore = crack + bloom + cross + root * 0.6 + prox * 0.5;
    if (cScore > bestCrossOrCrack.score) bestCrossOrCrack = { start: s, score: cScore };
    const sScore = shade * 2.0 + Math.min(calm, 8) * Math.min(burst, 6) + prox * 1.2 + root * 0.6;
    if (sScore > bestShadeLens.score) bestShadeLens = { start: s, score: sScore };
  }

  return { seed, counts, bestGustPollen, bestCrossOrCrack, bestStillContrast: bestShadeLens };
}

function renderAudioWindow(seed, startSec, durSec, mode = 'blend') {
  const events = [];
  const w = new PetalWindWorld(seed, ev => events.push(ev));
  const eng = new PetalWindSoundEngine(seed);
  eng.setMode(mode);

  const totalTicks = Math.round((startSec + durSec) * HZ);
  const startSample = Math.round(startSec * RATE);
  const outSamples = Math.round(durSec * RATE);
  const outL = new Float32Array(outSamples);
  const outR = new Float32Array(outSamples);
  const blkL = new Float32Array(BLOCK);
  const blkR = new Float32Array(BLOCK);

  const windowCounts = {};
  let samplePos = 0;
  let sampleCarry = 0;

  for (let tick = 0; tick < totalTicks; tick++) {
    w.step();
    const inWin = w.time >= startSec && w.time <= startSec + durSec;
    if ((tick & 1) === 0) eng.updateState(w.audioState());
    for (const ev of events) {
      eng.handleEvent(ev);
      if (inWin) windowCounts[ev.kind] = (windowCounts[ev.kind] || 0) + 1;
    }
    events.length = 0;

    sampleCarry += RATE / HZ;
    while (sampleCarry >= BLOCK) {
      eng.renderBlock(blkL, blkR);
      for (let i = 0; i < BLOCK; i++) {
        const idx = samplePos - startSample;
        if (idx >= 0 && idx < outSamples) {
          outL[idx] = blkL[i];
          outR[idx] = blkR[i];
        }
        samplePos++;
      }
      sampleCarry -= BLOCK;
    }
  }

  // Gentle 60 ms edge fades so clip boundaries never pop
  const fade = Math.round(0.06 * RATE);
  for (let i = 0; i < fade; i++) {
    const f = 0.5 * (1 - Math.cos(Math.PI * i / fade));
    outL[i] *= f; outR[i] *= f;
    outL[outSamples - 1 - i] *= f; outR[outSamples - 1 - i] *= f;
  }

  return { L: outL, R: outR, windowCounts, stats: analyzeAudio(outL, outR) };
}

async function recordClip(page, baseUrl, name, seed, startSec, durSec, mode = 'blend') {
  console.log(`\n--- Recording ${name} (seed=${seed}, ${startSec}s..${startSec + durSec}s, mode=${mode}) ---`);
  const { L, R, windowCounts, stats } = renderAudioWindow(seed, startSec, durSec, mode);
  const wavPath = path.join(OUT_DIR, `${name}.wav`);
  writeWav16(wavPath, L, R);
  console.log('Audio stats:', stats);
  console.log('Window events:', windowCounts);

  // Sync Chromium canvas at 15 fps (exact 4 simulation ticks per frame!)
  const fps = 15;
  const ticksPerFrame = HZ / fps; // 4
  const totalFrames = Math.round(durSec * fps);
  const framesDir = path.join(OUT_DIR, `${name}_frames`);
  fs.mkdirSync(framesDir, { recursive: true });

  await page.goto(`${baseUrl}?headless=1&seed=${seed}`, { waitUntil: 'networkidle' });
  await page.evaluate(({ s, m }) => window.__petalWind.init(s, m), { s: seed, m: mode });
  if (startSec > 0) {
    await page.evaluate(n => window.__petalWind.advance(n), Math.round(startSec * HZ));
  }

  for (let f = 0; f < totalFrames; f++) {
    if (f > 0) await page.evaluate(n => window.__petalWind.advance(n), ticksPerFrame);
    const framePath = path.join(framesDir, `f_${String(f).padStart(4, '0')}.jpg`);
    await page.screenshot({ path: framePath, type: 'jpeg', quality: 88 });
  }

  const mp4Path = path.join(OUT_DIR, `${name}.mp4`);
  execFileSync('ffmpeg', [
    '-y',
    '-framerate', String(fps),
    '-i', path.join(framesDir, 'f_%04d.jpg'),
    '-i', wavPath,
    '-c:v', 'libx264',
    '-pix_fmt', 'yuv420p',
    '-crf', '22',
    '-preset', 'medium',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-shortest',
    '-movflags', '+faststart',
    mp4Path,
  ], { stdio: 'pipe' });

  // Clean temporary JPG frames after muxing
  fs.rmSync(framesDir, { recursive: true, force: true });
  const sizeMb = (fs.statSync(mp4Path).size / (1024 * 1024)).toFixed(2);
  console.log(`Saved ${mp4Path} (${sizeMb} MB)`);
  return { name, seed, startSec, durSec, mode, stats, windowCounts, mp4Path, wavPath };
}

async function main() {
  const seeds = [318409, 642817, 905311];
  console.log('=== Scouting 3 unseen seeds (110s each) ===');
  const scouts = seeds.map(s => {
    const r = scoutSeed(s, 110);
    console.log(`Seed ${s}:`, r.counts,
      `| gustPollen@${r.bestGustPollen.start}s`,
      `| cross/crack@${r.bestCrossOrCrack.start}s`,
      `| stillContrast@${r.bestStillContrast.start}s`);
    return r;
  });

  const { server, url } = await createServer(0);
  const pw = await import(pathToFileURL(PW_PATH).href);
  const browser = await pw.chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1200, height: 720 } });

  try {
    const results = [];
    // Clip 1: Gust-swept swaying petals + granular pollen cloud (blend mode)
    const s0 = scouts[0];
    results.push(await recordClip(
      page, url, `01_seed${s0.seed}_${s0.bestGustPollen.start}s_gust_pollen`,
      s0.seed, s0.bestGustPollen.start, 18, MODE
    ));

    // Clip 2: Cross-pollination ring-mod + seed swell/crack + bloom (blend mode)
    const s1 = scouts[1];
    results.push(await recordClip(
      page, url, `02_seed${s1.seed}_${s1.bestCrossOrCrack.start}s_pollination_crack`,
      s1.seed, s1.bestCrossOrCrack.start, 18, MODE
    ));

    // Clip 3: Ant's-Ear Lens deep perspective (calm -> breeze contrast + shade entry + seed gravity)
    const s2 = scouts[2];
    results.push(await recordClip(
      page, url, `03_seed${s2.seed}_${s2.bestStillContrast.start}s_ants_ear_shade`,
      s2.seed, s2.bestStillContrast.start, 18, 'ant'
    ));

    fs.writeFileSync(path.join(OUT_DIR, 'summary.json'), JSON.stringify(results, null, 2));
    console.log('\nAll observation clips complete:', OUT_DIR);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});

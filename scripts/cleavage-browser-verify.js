import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { chromium } from 'playwright';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUT_DIR = resolve(ROOT, 'docs/ant/evidence/2026-12-02-cleavage-shards-exploration');
const VISUAL_DIR = resolve(OUT_DIR, 'visual');
const DATA_DIR = resolve(OUT_DIR, 'data');
const CHROME = process.env.BROWSER_EXECUTABLE_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

await mkdir(VISUAL_DIR, { recursive: true });
await mkdir(DATA_DIR, { recursive: true });

const server = await preview({
  root: ROOT,
  preview: { host: '127.0.0.1', port: 0, strictPort: true },
  logLevel: 'error'
});

let browser;
const pageErrors = [];
const consoleErrors = [];

try {
  const addr = server.httpServer.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  browser = await chromium.launch({
    headless: true,
    executablePath: CHROME,
    args: ['--autoplay-policy=no-user-gesture-required']
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 1020 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });

  await page.addInitScript(() => {
    const probe = window.__cleavageAudioProbe = { contexts: [], worklets: [], processorErrors: [] };
    const NativeAC = window.AudioContext;
    window.AudioContext = class extends NativeAC {
      constructor(...args) {
        super(...args);
        probe.contexts.push(this);
      }
    };
    const NativeWorklet = window.AudioWorkletNode;
    window.AudioWorkletNode = class extends NativeWorklet {
      constructor(ctx, name, options) {
        super(ctx, name, options);
        const rec = { name, samplesL: [], samplesR: [], latestRmsL: 0, latestRmsR: 0 };
        this.addEventListener('processorerror', (e) => probe.processorErrors.push(String(e?.message || 'processorerror')));

        const splitter = ctx.createChannelSplitter(2);
        const anL = ctx.createAnalyser(), anR = ctx.createAnalyser();
        anL.fftSize = 2048; anR.fftSize = 2048;
        const bufL = new Float32Array(2048), bufR = new Float32Array(2048);
        this.connect(splitter);
        splitter.connect(anL, 0);
        splitter.connect(anR, 1);
        const silent = ctx.createGain();
        silent.gain.value = 0;
        anL.connect(silent);
        anR.connect(silent);
        silent.connect(ctx.destination);

        rec.sampleNow = () => {
          anL.getFloatTimeDomainData(bufL);
          anR.getFloatTimeDomainData(bufR);
          let eL = 0, eR = 0;
          for (let i = 0; i < bufL.length; i += 1) { eL += bufL[i] * bufL[i]; eR += bufR[i] * bufR[i]; }
          rec.latestRmsL = Math.sqrt(eL / bufL.length);
          rec.latestRmsR = Math.sqrt(eR / bufR.length);
          rec.samplesL.push(rec.latestRmsL);
          rec.samplesR.push(rec.latestRmsR);
        };
        probe.worklets.push(rec);
      }
    };
  });

  await page.route('**/assets/index-*.js', async (route) => {
    const resp = await route.fetch();
    let body = await resp.text();
    const m = body.match(/([\w$]+)\(document\.getElementById\(["']app["']\)\)/);
    if (m) {
      body = body.replace(m[0], `globalThis.__cleavageApp=${m[0]}`);
    }
    await route.fulfill({ response: resp, body });
  });

  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__cleavageApp));
  await page.evaluate(() => window.__cleavageApp.ready);

  await page.click('[data-model="antTectonic"]');
  await page.waitForFunction(() => window.__cleavageApp?.lab?.modelName === 'antTectonic');
  await page.waitForSelector('#simulation-canvas');
  assert.equal(await page.locator('[data-model="antTectonic"]').getAttribute('aria-pressed'), 'true');

  // Seed deterministic RNG
  await page.evaluate(() => {
    let s = 20261005 >>> 0;
    window.__cleavageApp.lab.model.random = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 0x100000000;
    };
  });

  await page.click('[data-action="ant-audio"]');
  await page.waitForFunction(() => window.__cleavageApp?.lab?.model?.audioBridge?.enabled === true
    && !window.__cleavageApp?.lab?.model?.audioBridge?.loading, null, { timeout: 10000 });
  await page.click('#ant-plate-debug summary');

  // Fast-forward cleanly to 90s and capture canvas
  for (let sec = 0; sec < 90; sec += 10) {
    await page.evaluate(() => {
      const m = window.__cleavageApp.lab.model;
      for (let i = 0; i < 600; i += 1) m.tick(1 / 60);
      m.emit('update');
    });
  }
  await page.waitForTimeout(800);
  const canvas = page.locator('#simulation-canvas');
  await canvas.screenshot({ path: resolve(VISUAL_DIR, 'browser-cleavage-90s.png') });

  // Advance to 180s
  for (let sec = 90; sec < 180; sec += 10) {
    await page.evaluate(() => {
      const m = window.__cleavageApp.lab.model;
      for (let i = 0; i < 600; i += 1) m.tick(1 / 60);
      m.emit('update');
    });
  }
  await page.evaluate(() => window.__cleavageApp.lab.model.requestAudioDiagnostics());
  await page.waitForTimeout(250);
  const diagBefore = await page.evaluate(() => window.__cleavageApp.lab.model.audioBridge.getDiagnostics());

  // Measure sustained continuous AudioWorklet real-time parity over 15 real-time seconds at mature 180s+ crust
  const analyserSamples = [];
  for (let w = 0; w < 5; w += 1) {
    await page.waitForTimeout(3000);
    const sample = await page.evaluate(() => {
      const wrk = window.__cleavageAudioProbe.worklets.at(-1);
      wrk?.sampleNow();
      return { rmsL: wrk?.latestRmsL ?? 0, rmsR: wrk?.latestRmsR ?? 0 };
    });
    analyserSamples.push(sample);
  }
  await page.evaluate(() => window.__cleavageApp.lab.model.requestAudioDiagnostics());
  await page.waitForTimeout(300);

  await canvas.screenshot({ path: resolve(VISUAL_DIR, 'browser-cleavage-180s.png') });
  await page.screenshot({ path: resolve(VISUAL_DIR, 'browser-cleavage-fullpage-180s.png'), fullPage: true });

  const stats180 = await page.evaluate(() => {
    const m = window.__cleavageApp.lab.model;
    const w = window.__cleavageAudioProbe.worklets.at(-1);
    return {
      simSec: Number((m.simulationTimeMs / 1000).toFixed(2)),
      tectonicStats: m.tectonicField.getSummaryStats(),
      analyserSamplesCount: w?.samplesL?.length ?? 0,
      latestRmsL: w?.latestRmsL ?? 0,
      latestRmsR: w?.latestRmsR ?? 0,
      audioDiag: m.audioBridge.getDiagnostics(),
      processorErrors: window.__cleavageAudioProbe.processorErrors,
      diagText: document.querySelector('#ant-diagnostics')?.textContent || ''
    };
  });

  const deltaSteps = (stats180.audioDiag.processor?.physicsSteps ?? 0) - (diagBefore.processor?.physicsSteps ?? 0);
  const deltaWall = (stats180.audioDiag.wallSeconds ?? 0) - (diagBefore.wallSeconds ?? 0);
  const sustainedWindowAudioOverWall = deltaWall > 0 && stats180.audioDiag.processor?.physicsRate
    ? (deltaSteps / stats180.audioDiag.processor.physicsRate) / deltaWall
    : null;

  const browserReport = {
    verifiedAt: new Date().toISOString(),
    pageErrors,
    consoleErrors,
    sustainedMeasureWallSec: Number(deltaWall.toFixed(2)),
    sustainedWindowAudioOverWall: sustainedWindowAudioOverWall !== null ? Number(sustainedWindowAudioOverWall.toFixed(4)) : null,
    analyserSamples,
    at180s: stats180
  };

  await writeFile(resolve(DATA_DIR, 'browser-verification.json'), JSON.stringify(browserReport, null, 2) + '\n');

  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(stats180.processorErrors.length, 0, 'Zero AudioWorklet processor errors');
  assert.ok(analyserSamples.some((s) => s.rmsL > 0 || s.rmsR > 0), 'Expected live nonzero footstep audio over 15s window');
  assert.equal(stats180.audioDiag.processor?.nonFinite, 0, 'Expected zero non-finite worklet samples');
  assert.ok(stats180.tectonicStats.fracturedPct > 0, 'Expected localized cleavage cracks at 180s');
  assert.ok(sustainedWindowAudioOverWall >= 0.90, `Expected sustained >=0.90x realtime over 15s, got ${sustainedWindowAudioOverWall}`);

  console.log(JSON.stringify({
    sustainedMeasureWallSec: browserReport.sustainedMeasureWallSec,
    sustainedWindowAudioOverWall: browserReport.sustainedWindowAudioOverWall,
    at180s: {
      simSec: stats180.simSec,
      tectonicStats: stats180.tectonicStats,
      analyserSamples,
      processor: stats180.audioDiag.processor,
      diagText: stats180.diagText
    }
  }, null, 2));
} finally {
  await browser?.close();
  await server.close();
}

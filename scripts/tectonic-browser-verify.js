import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { chromium } from 'playwright';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUT_DIR = resolve(ROOT, 'docs/ant/evidence/2026-12-01-tectonic-crust-exploration');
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
    const probe = window.__tectonicAudioProbe = { contexts: [], worklets: [], processorErrors: [] };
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
      body = body.replace(m[0], `globalThis.__tectonicApp=${m[0]}`);
    }
    await route.fulfill({ response: resp, body });
  });

  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__tectonicApp));
  await page.evaluate(() => window.__tectonicApp.ready);

  // Switch to ANT Tectonic tab
  await page.click('[data-model="antTectonic"]');
  await page.waitForFunction(() => window.__tectonicApp?.lab?.modelName === 'antTectonic');
  await page.waitForSelector('#simulation-canvas');
  assert.equal(await page.locator('[data-model="antTectonic"]').getAttribute('aria-pressed'), 'true');

  // Seed RNG deterministically
  await page.evaluate(() => {
    let s = 20261005 >>> 0;
    window.__tectonicApp.lab.model.random = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 0x100000000;
    };
  });

  // Enable Audio On via UI button and open debug telemetry panel
  await page.click('[data-action="ant-audio"]');
  await page.waitForFunction(() => window.__tectonicApp?.lab?.model?.audioBridge?.enabled === true
    && !window.__tectonicApp?.lab?.model?.audioBridge?.loading, null, { timeout: 10000 });
  await page.click('#ant-plate-debug summary');

  // Step smoothly in chunks to 60s
  for (let sec = 0; sec < 60; sec += 10) {
    await page.evaluate(() => {
      const m = window.__tectonicApp.lab.model;
      for (let i = 0; i < 600; i += 1) m.tick(1 / 60);
      m.emit('update');
    });
  }
  await page.waitForTimeout(1800);
  await page.evaluate(() => {
    window.__tectonicAudioProbe.worklets.at(-1)?.sampleNow();
    window.__tectonicApp.lab.model.requestAudioDiagnostics();
  });
  await page.waitForTimeout(300);

  const canvas = page.locator('#simulation-canvas');
  await canvas.screenshot({ path: resolve(VISUAL_DIR, 'browser-tectonic-60s.png') });

  const stats60 = await page.evaluate(() => {
    const m = window.__tectonicApp.lab.model;
    const w = window.__tectonicAudioProbe.worklets.at(-1);
    return {
      simSec: m.simulationTimeMs / 1000,
      tectonicStats: m.tectonicField.getSummaryStats(),
      analyserRmsL: w?.latestRmsL ?? 0,
      analyserRmsR: w?.latestRmsR ?? 0,
      audioDiag: m.audioBridge.getDiagnostics()
    };
  });

  // Advance in chunks to 180s (mature active stick-slip fault regime)
  for (let sec = 60; sec < 180; sec += 10) {
    await page.evaluate(() => {
      const m = window.__tectonicApp.lab.model;
      for (let i = 0; i < 600; i += 1) m.tick(1 / 60);
      m.emit('update');
    });
  }

  // Measure live AudioWorklet audioWallRatio over 3 real-time seconds at mature 180s crust
  await page.evaluate(() => window.__tectonicApp.lab.model.requestAudioDiagnostics());
  await page.waitForTimeout(250);
  const diagBefore = await page.evaluate(() => window.__tectonicApp.lab.model.audioBridge.getDiagnostics());
  await page.waitForTimeout(3000);
  await page.evaluate(() => {
    window.__tectonicAudioProbe.worklets.at(-1)?.sampleNow();
    window.__tectonicApp.lab.model.requestAudioDiagnostics();
  });
  await page.waitForTimeout(300);

  await canvas.screenshot({ path: resolve(VISUAL_DIR, 'browser-tectonic-180s.png') });
  await page.screenshot({ path: resolve(VISUAL_DIR, 'browser-tectonic-fullpage-180s.png'), fullPage: true });

  const stats180 = await page.evaluate(() => {
    const m = window.__tectonicApp.lab.model;
    const w = window.__tectonicAudioProbe.worklets.at(-1);
    return {
      simSec: m.simulationTimeMs / 1000,
      tectonicStats: m.tectonicField.getSummaryStats(),
      analyserRmsL: w?.latestRmsL ?? 0,
      analyserRmsR: w?.latestRmsR ?? 0,
      audioDiag: m.audioBridge.getDiagnostics(),
      processorErrors: window.__tectonicAudioProbe.processorErrors,
      diagText: document.querySelector('#ant-diagnostics')?.textContent || ''
    };
  });

  const deltaSteps = (stats180.audioDiag.processor?.physicsSteps ?? 0) - (diagBefore.processor?.physicsSteps ?? 0);
  const deltaWall = (stats180.audioDiag.wallSeconds ?? 0) - (diagBefore.wallSeconds ?? 0);
  const matureWindowAudioOverWall = deltaWall > 0 && stats180.audioDiag.processor?.physicsRate
    ? (deltaSteps / stats180.audioDiag.processor.physicsRate) / deltaWall
    : null;

  const browserReport = {
    verifiedAt: new Date().toISOString(),
    pageErrors,
    consoleErrors,
    at60s: stats60,
    at180s: stats180,
    matureWindowAudioOverWall: matureWindowAudioOverWall !== null ? Number(matureWindowAudioOverWall.toFixed(3)) : null
  };

  await writeFile(resolve(DATA_DIR, 'browser-verification.json'), JSON.stringify(browserReport, null, 2) + '\n');

  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(stats180.processorErrors.length, 0, 'Zero AudioWorklet processor errors');
  assert.ok(stats60.analyserRmsL > 0 || stats60.analyserRmsR > 0, 'Expected live nonzero audio by 60s');
  assert.ok(stats180.analyserRmsL > 0 || stats180.analyserRmsR > 0, 'Expected live nonzero audio at 180s');
  assert.equal(stats180.audioDiag.processor?.nonFinite, 0, 'Expected zero non-finite worklet samples');
  assert.ok((stats180.audioDiag.processor?.quakes ?? 0) > 0, 'Expected quake dipole events routed to AudioWorklet');
  assert.ok(matureWindowAudioOverWall >= 0.90, `Expected realtime worklet at 180s, got ${matureWindowAudioOverWall}`);

  console.log(JSON.stringify({
    matureWindowAudioOverWall: browserReport.matureWindowAudioOverWall,
    at180s: {
      simSec: stats180.simSec,
      tectonicStats: stats180.tectonicStats,
      analyserRmsL: Number(stats180.analyserRmsL.toExponential(3)),
      analyserRmsR: Number(stats180.analyserRmsR.toExponential(3)),
      processor: stats180.audioDiag.processor,
      diagText: stats180.diagText
    }
  }, null, 2));
} finally {
  await browser?.close();
  await server.close();
}

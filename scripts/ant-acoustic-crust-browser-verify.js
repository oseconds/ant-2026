import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { chromium } from 'playwright';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const OUT_DIR = resolve(ROOT, 'docs/ant/evidence/2026-12-01-acoustic-crust-exploration');
const VISUAL_DIR = resolve(OUT_DIR, 'visual');
const CHROME = process.env.BROWSER_EXECUTABLE_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

await mkdir(VISUAL_DIR, { recursive: true });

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
  const context = await browser.newContext({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('pageerror', (err) => pageErrors.push(String(err)));
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });

  // Probe Web Audio contexts, AudioWorklet nodes, and live stereo AnalyserNode RMS
  await page.addInitScript(() => {
    const probe = window.__crustAudioProbe = { contexts: [], worklets: [], processorErrors: [] };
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
        const rec = { name, samplesL: [], samplesR: [], latestRmsL: 0, latestRmsR: 0, messages: [] };
        this.addEventListener('processorerror', (e) => probe.processorErrors.push(String(e?.message || 'processorerror')));
        this.port.addEventListener('message', (e) => {
          rec.messages.push({ at: performance.now(), data: e.data });
        });
        this.port.start();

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
          for (let i = 0; i < bufL.length; i++) { eL += bufL[i] * bufL[i]; eR += bufR[i] * bufR[i]; }
          rec.latestRmsL = Math.sqrt(eL / bufL.length);
          rec.latestRmsR = Math.sqrt(eR / bufR.length);
          rec.samplesL.push(rec.latestRmsL);
          rec.samplesR.push(rec.latestRmsR);
        };
        probe.worklets.push(rec);
      }
    };
  });

  // Intercept bundle entry to expose app handle cleanly without modifying source
  await page.route('**/assets/index-*.js', async (route) => {
    const resp = await route.fetch();
    let body = await resp.text();
    const m = body.match(/([\w$]+)\(document\.getElementById\("app"\)\)/);
    if (m) {
      body = body.replace(m[0], `globalThis.__antApp=${m[0]}`);
    }
    await route.fulfill({ response: resp, body });
  });

  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => Boolean(window.__antApp));
  await page.evaluate(() => window.__antApp.ready);

  // Confirm existing ANT tab works
  assert.equal(await page.locator('[data-model="ant"]').getAttribute('aria-pressed'), 'true');
  await page.waitForSelector('#simulation-canvas');

  // Switch to ANT Crust tab
  await page.click('[data-model="antCrust"]');
  await page.waitForFunction(() => window.__antApp?.lab?.modelName === 'antCrust');
  await page.waitForSelector('#simulation-canvas');
  assert.equal(await page.locator('[data-model="antCrust"]').getAttribute('aria-pressed'), 'true');

  // Seed RNG deterministically for reproducible browser verification
  await page.evaluate(() => {
    let s = 20261005 >>> 0;
    window.__antApp.lab.model.random = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 0x100000000;
    };
  });

  // Enable Audio On via real UI button click
  await page.click('[data-action="ant-audio"]');
  await page.waitForFunction(() => window.__antApp?.lab?.model?.audioBridge?.enabled === true
    && !window.__antApp?.lab?.model?.audioBridge?.loading, null, { timeout: 10000 });

  // Advance model to t = 60 s via deterministic ticks while live AudioWorklet runs, then let live RAF run 4 seconds!
  await page.evaluate(async () => {
    const m = window.__antApp.lab.model;
    for (let i = 0; i < 60 * 60; i++) m.tick(1 / 60);
    m.emit('update');
  });
  await page.waitForTimeout(2500);
  await page.evaluate(() => {
    window.__crustAudioProbe.worklets.at(-1)?.sampleNow();
    window.__antApp.lab.model.requestAudioDiagnostics();
  });
  await page.waitForTimeout(300);

  const canvas60 = page.locator('#simulation-canvas');
  await canvas60.screenshot({ path: resolve(VISUAL_DIR, 'browser-crust-60s.png') });

  const stats60 = await page.evaluate(() => {
    const m = window.__antApp.lab.model;
    const w = window.__crustAudioProbe.worklets.at(-1);
    return {
      simSec: m.simulationTimeMs / 1000,
      crustStats: m.crustField.getSummaryStats(),
      analyserRmsL: w?.latestRmsL ?? 0,
      analyserRmsR: w?.latestRmsR ?? 0,
      audioDiag: m.audioBridge.getDiagnostics()
    };
  });

  // Advance to mature 300 s crust and run real-time AudioWorklet benchmark in Chrome!
  await page.evaluate(() => {
    const m = window.__antApp.lab.model;
    for (let i = 0; i < 240 * 60; i++) m.tick(1 / 60);
    m.emit('update');
  });
  // Measure live audioWallRatio over 3 seconds of real-time Chrome AudioWorklet execution at mature 300s crust
  await page.evaluate(() => window.__antApp.lab.model.requestAudioDiagnostics());
  await page.waitForTimeout(200);
  const diagBefore = await page.evaluate(() => window.__antApp.lab.model.audioBridge.getDiagnostics());
  await page.waitForTimeout(3000);
  await page.evaluate(() => {
    window.__crustAudioProbe.worklets.at(-1)?.sampleNow();
    window.__antApp.lab.model.requestAudioDiagnostics();
  });
  await page.waitForTimeout(250);

  await canvas60.screenshot({ path: resolve(VISUAL_DIR, 'browser-crust-300s.png') });
  await page.screenshot({ path: resolve(VISUAL_DIR, 'browser-crust-fullpage-300s.png'), fullPage: true });

  const stats300 = await page.evaluate(() => {
    const m = window.__antApp.lab.model;
    const w = window.__crustAudioProbe.worklets.at(-1);
    return {
      simSec: m.simulationTimeMs / 1000,
      crustStats: m.crustField.getSummaryStats(),
      analyserRmsL: w?.latestRmsL ?? 0,
      analyserRmsR: w?.latestRmsR ?? 0,
      audioDiag: m.audioBridge.getDiagnostics(),
      processorErrors: window.__crustAudioProbe.processorErrors
    };
  });

  const deltaSteps = (stats300.audioDiag.processor?.physicsSteps ?? 0) - (diagBefore.processor?.physicsSteps ?? 0);
  const deltaWall = (stats300.audioDiag.wallSeconds ?? 0) - (diagBefore.wallSeconds ?? 0);
  const matureWindowAudioOverWall = deltaWall > 0 && stats300.audioDiag.processor?.physicsRate
    ? (deltaSteps / stats300.audioDiag.processor.physicsRate) / deltaWall
    : null;

  const browserReport = {
    verifiedAt: new Date().toISOString(),
    pageErrors,
    consoleErrors,
    at60s: stats60,
    at300s: stats300,
    matureWindowAudioOverWall: matureWindowAudioOverWall !== null ? Number(matureWindowAudioOverWall.toFixed(3)) : null
  };

  await writeFile(resolve(OUT_DIR, 'browser-verification.json'), JSON.stringify(browserReport, null, 2) + '\n');

  assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
  assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
  assert.equal(stats300.processorErrors.length, 0, 'Zero AudioWorklet processor errors');
  assert.ok(stats60.analyserRmsL > 0 || stats60.analyserRmsR > 0, 'Expected live nonzero audio by 60s');
  assert.ok(stats300.analyserRmsL > 0 || stats300.analyserRmsR > 0, 'Expected live nonzero audio at 300s');
  assert.equal(stats300.audioDiag.processor?.nonFinite, 0, 'Expected zero non-finite audio samples');
  assert.ok(matureWindowAudioOverWall >= 0.90, `Expected realtime worklet at 300s, got ${matureWindowAudioOverWall}`);

  console.log(JSON.stringify(browserReport, null, 2));
} finally {
  await browser?.close();
  await server.close();
}

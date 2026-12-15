// Live Chromium runtime & Web Worker audio verification for static/section-raw/
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from './serve.js';

const PW_PATH = 'C:/Users/5dudt/Documents/Github/ant-2026/node_modules/playwright/index.mjs';
const OUT_DIR = process.argv[2] || 'C:\\Users\\5dudt\\.gemini\\antigravity\\brain\\5589b301-71d9-422d-bc34-81137498c13f\\scratch\\raw_v3';
fs.mkdirSync(OUT_DIR, { recursive: true });

const { chromium } = await import(pathToFileURL(PW_PATH).href);
const srv = createServer();
await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
const { port } = srv.address();
const baseUrl = `http://127.0.0.1:${port}/section-raw/`;

const browser = await chromium.launch({
  headless: true,
  args: ['--autoplay-policy=no-user-gesture-required'],
});

const errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));

  // Verify default random seed behavior (no ?seed param!) + live Web Worker audio + mute + reseed button!
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  const firstSeed = await page.evaluate(() => window.__RAW_SLIDE__.seed);

  await page.click('#audio');
  await page.waitForTimeout(1600);
  const st = await page.evaluate(() => window.__RAW_SLIDE__.state);
  console.log('Live audio check:', JSON.stringify(st));
  if (st.ctxState !== 'running') throw new Error(`Expected AudioContext running, got ${st.ctxState}`);
  if (st.scheduledBlocks < 20) throw new Error(`Expected >=20 PCM blocks, got ${st.scheduledBlocks}`);
  if (st.lastAudioError) throw new Error(`Audio worker error: ${st.lastAudioError}`);

  await page.screenshot({ path: path.join(OUT_DIR, '00_live_fullpage.png') });

  // Verify mute toggle cleanly stops audio
  await page.click('#audio');
  await page.waitForTimeout(250);
  const muted = await page.evaluate(() => window.__RAW_SLIDE__.state);
  if (muted.audible !== false) throw new Error('Mute toggle failed');

  // Verify '새 시드' button rolls a genuinely different seed!
  await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle' }), page.click('#reseed')]);
  const secondSeed = await page.evaluate(() => window.__RAW_SLIDE__.seed);
  if (secondSeed === firstSeed) throw new Error('Reseed button did not change seed');
  console.log(`Reseed check PASS: #${firstSeed} -> #${secondSeed}`);

  if (errors.length) throw new Error('Browser errors:\n' + errors.join('\n'));
  console.log('LIVE CHROMIUM CHECK PASSED (0 errors, Web Worker PCM active, random seed & reseed verified).');
} finally {
  await browser.close();
  srv.close();
}

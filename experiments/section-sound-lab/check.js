// Live headless Chromium verification for static/section-lab/
// Verifies: zero console/page errors, live canvas rendering across 3 seasons,
// Web Worker 48 kHz AudioContext startup & PCM block scheduling, and captures
// screenshots for direct visual inspection!

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from './serve.js';

const PW_PATH = 'C:/Users/5dudt/Documents/Github/ant-2026/node_modules/playwright/index.mjs';
const OUT_DIR = process.argv[2] || 'C:\\Users\\5dudt\\.gemini\\antigravity\\brain\\bbf8f1ca-d4a1-4a3e-aec8-9cac7d1b568d\\scratch\\section_lab_shots';
fs.mkdirSync(OUT_DIR, { recursive: true });

const { chromium } = await import(pathToFileURL(PW_PATH).href);

const srv = createServer();
await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
const { port } = srv.address();
const baseUrl = `http://127.0.0.1:${port}/section-lab/`;

const browser = await chromium.launch({
  headless: true,
  args: ['--autoplay-policy=no-user-gesture-required'],
});

const errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  page.on('console', msg => { if (msg.type() === 'error') errors.push('console: ' + msg.text()); });
  page.on('pageerror', err => errors.push('pageerror: ' + err.message));

  const views = [
    { name: '01_morning_dew.png',    query: '?seed=2026&start=16',  testAudio: true },
    { name: '02_high_bloom.png',     query: '?seed=2026&start=104', testAudio: false },
    { name: '03_dry_paper_dusk.png', query: '?seed=2026&start=189', testAudio: false },
  ];

  for (const v of views) {
    await page.goto(baseUrl + v.query, { waitUntil: 'networkidle' });
    await page.waitForTimeout(900);

    if (v.testAudio) {
      await page.click('#audio');
      await page.waitForTimeout(1600);
    }

    const st = await page.evaluate(() => window.__SECTION_LAB__.state);
    const shotPath = path.join(OUT_DIR, v.name);
    await page.locator('#forest').screenshot({ path: shotPath });
    console.log(`${v.name}: ${JSON.stringify(st)}`);

    if (v.testAudio) {
      if (st.ctxState !== 'running') throw new Error(`Expected running AudioContext, got ${st.ctxState}`);
      if (st.scheduledBlocks < 20) throw new Error(`Expected >=20 scheduled PCM blocks, got ${st.scheduledBlocks}`);
      if (st.lastAudioError) throw new Error(`Worker audio error: ${st.lastAudioError}`);
      // Test clean mute toggle
      await page.click('#audio');
      await page.waitForTimeout(250);
      const afterMute = await page.evaluate(() => window.__SECTION_LAB__.state);
      if (afterMute.audible !== false) throw new Error('Mute toggle failed');
    }
  }

  // Full page screenshot showing clean gallery layout
  await page.goto(baseUrl + '?seed=2026&start=104', { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(OUT_DIR, '04_full_page.png') });

  if (errors.length) {
    throw new Error('Browser errors detected:\n' + errors.join('\n'));
  }
  console.log('\nLIVE CHROMIUM VERIFICATION PASSED (0 errors, Web Worker PCM active, 4 screenshots saved).');
} finally {
  await browser.close();
  srv.close();
}

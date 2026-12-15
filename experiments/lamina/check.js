// Live Chromium verification & visual screenshot capture for static/lamina/index.html.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createStaticServer } from './serve.js';

async function loadPlaywright() {
  const candidates = [
    'playwright',
    pathToFileURL('C:/Users/5dudt/Documents/Github/ant-2026/node_modules/playwright/index.mjs').href
  ];
  for (const spec of candidates) {
    try { return await import(spec); } catch { /* try next */ }
  }
  throw new Error('Playwright not found. Run npm install or set Playwright path.');
}

const outDir = process.argv[2] || 'C:/Users/5dudt/.gemini/antigravity/brain/bbf8f1ca-d4a1-4a3e-aec8-9cac7d1b568d/scratch/browser_check';
fs.mkdirSync(outDir, { recursive: true });

const { chromium } = await loadPlaywright();
const server = createStaticServer();
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const URL_BASE = `http://127.0.0.1:${port}/lamina/index.html`;

const errors = [];
let browser;

try {
  browser = await chromium.launch({
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required']
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 940 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  page.on('console', msg => { if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`); });
  page.on('pageerror', err => errors.push(`pageerror: ${err.message}`));

  // 1. Mature blooming slide at t=135s
  await page.goto(`${URL_BASE}?seed=2026&start=135`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(700);

  // Turn audio on and verify Web Worker schedules live PCM blocks onto Web Audio!
  await page.click('#audio');
  await page.waitForTimeout(1300);

  // Trigger an interactive click near center of canvas to test touch -> dewdrop/root cascade.
  const box = await page.locator('#forest').boundingBox();
  await page.mouse.click(box.x + box.width * 0.52, box.y + box.height * 0.48);
  await page.waitForTimeout(450);

  const fullState = await page.evaluate(() => window.__lamina.state);
  await page.screenshot({ path: path.join(outDir, '01_lamina_full.png'), fullPage: false });
  console.log('Full slide state:', JSON.stringify(fullState));

  // Verify canvas is genuinely rendered (rich pixel variation, non-blank).
  const canvasStats = await page.evaluate(() => {
    const c = document.querySelector('#forest');
    const ctx = c.getContext('2d');
    const data = ctx.getImageData(0, 0, Math.min(300, c.width), Math.min(180, c.height)).data;
    let min = 255, max = 0;
    for (let i = 0; i < data.length; i += 16) {
      const v = data[i];
      if (v < min) min = v;
      if (v > max) max = v;
    }
    return { width: c.width, height: c.height, minR: min, maxR: max };
  });
  console.log('Canvas stats:', JSON.stringify(canvasStats));

  // 2. Test live mode transitions: vitreous -> subsoil -> micro (auto zoom!)
  await page.click('button[data-mode="vitreous"]');
  await page.waitForTimeout(450);
  await page.click('button[data-mode="subsoil"]');
  await page.waitForTimeout(450);
  await page.click('button[data-mode="micro"]');
  await page.waitForTimeout(1500);

  const microState = await page.evaluate(() => window.__lamina.state);
  await page.screenshot({ path: path.join(outDir, '02_lamina_micro.png'), fullPage: false });
  console.log('Micro zoom state:', JSON.stringify(microState));

  // 3. Test seed switching & opening state (seed 317 at t=22s)
  await page.goto(`${URL_BASE}?seed=317&start=22&mode=lamina`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(outDir, '03_seed317_opening.png'), fullPage: false });

  if (errors.length) {
    console.error('BROWSER ERRORS:', errors);
    process.exitCode = 1;
  } else if (!fullState.audible || fullState.scheduledBlocks < 15) {
    console.error('AUDIO SCHEDULER CHECK FAILED:', fullState);
    process.exitCode = 1;
  } else if (canvasStats.maxR - canvasStats.minR < 40) {
    console.error('CANVAS APPEARS BLANK:', canvasStats);
    process.exitCode = 1;
  } else {
    console.log('LIVE BROWSER CHECK PASSED (0 errors, worker audio active, screenshots saved).');
  }
} finally {
  if (browser) await browser.close();
  server.close();
}

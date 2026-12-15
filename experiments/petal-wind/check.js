// Interactive browser smoke check for Petal-Wind World (canvas + AudioWorklet + controls)
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { createServer } from './serve.js';

const PW_PATH = 'C:/Users/5dudt/Documents/Github/ant-2026/node_modules/playwright/index.mjs';

const { server, url } = await createServer(0);
const pw = await import(pathToFileURL(PW_PATH).href);
const browser = await pw.chromium.launch({
  headless: true,
  args: ['--autoplay-policy=no-user-gesture-required'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });

const errors = [];
page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
page.on('pageerror', err => errors.push(String(err)));

try {
  await page.goto(`${url}?seed=318409`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(450);

  // Verify canvas renders non-uniform hanji pixels
  const pixelStats = await page.evaluate(() => {
    const c = document.getElementById('stage');
    const ctx = c.getContext('2d');
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let sum = 0, minV = 255, maxV = 0;
    for (let i = 0; i < d.length; i += 400) {
      const v = d[i];
      sum += v;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    return { width: c.width, height: c.height, minV, maxV, mean: sum / (d.length / 400) };
  });
  assert.equal(pixelStats.width, 1200);
  assert.equal(pixelStats.height, 720);
  assert.ok(pixelStats.maxV - pixelStats.minV > 40, 'canvas must draw textured hanji & flowers');

  // Verify AudioWorklet startup via Sound button
  await page.click('#btn-sound');
  await page.waitForTimeout(550);
  const soundText = await page.textContent('#btn-sound');
  assert.equal(soundText, '소리 끄기', 'AudioWorklet should start cleanly');

  // Cycle listening perspective lens
  const lens0 = await page.textContent('#btn-lens');
  await page.click('#btn-lens');
  const lens1 = await page.textContent('#btn-lens');
  await page.click('#btn-lens');
  const lens2 = await page.textContent('#btn-lens');
  assert.notEqual(lens0, lens1);
  assert.notEqual(lens1, lens2);

  // Reseed button
  const seed0 = await page.textContent('#seed-label');
  await page.click('#btn-seed');
  await page.waitForTimeout(250);
  const seed1 = await page.textContent('#seed-label');
  assert.notEqual(seed0, seed1);

  assert.equal(errors.length, 0, `unexpected browser/worklet errors: ${errors.join('; ')}`);
  console.log('Browser + AudioWorklet smoke check PASSED:', { pixelStats, lensCycle: [lens0, lens1, lens2], seed0, seed1 });
} finally {
  await browser.close();
  server.close();
}

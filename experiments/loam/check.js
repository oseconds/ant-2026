import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { readFile } from 'node:fs/promises';

const offline = await readFile(process.argv[2] || 'dist/silk-loam.html', 'utf8');
const server = await createServer({ server: { host: '127.0.0.1', port: 5178 }, logLevel: 'error' });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH });
  const cases = [
    { width: 1365, height: 910, bundled: false },
    { width: 390, height: 844, bundled: true },
    { width: 1000, height: 720, bundled: true }
  ];
  for (const { width, height, bundled } of cases) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: width < 540 ? 2 : 1 });
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('requestfailed', req => errors.push(req.url()));
    page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
    const trace = () => {
      window.played = 0;
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        window.played++;
        return start.apply(this, args);
      };
    };
    if (bundled) {
      await page.context().setOffline(true);
      await page.evaluate(trace);
      await page.setContent(offline);
    } else {
      await page.addInitScript(trace);
      await page.goto(server.resolvedUrls.local[0] + 'loam/index.html?seed=317');
    }
    const button = page.getByRole('button');
    assert.equal(await button.count(), 1);
    await button.click();
    assert.equal(await button.textContent(), '소리 끄기');
    await page.waitForFunction(() => window.played > 0 && document.querySelector('time').textContent >= '00:04');
    const rect = await page.locator('canvas').boundingBox();
    assert.ok(Math.abs(rect.width / rect.height - (width < 540 ? 3 / 5 : 5 / 3)) < 0.005);
    assert.ok(rect.x >= 0 && rect.x + rect.width <= width + 1);
    assert.ok((await button.boundingBox()).y < height);
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/lab-' + width + '.png' });
    await button.click();
    assert.equal(await button.textContent(), '소리 켜기');
    const muted = await page.evaluate(() => window.played);
    await page.setViewportSize({ width: 790, height: 480 });
    await page.waitForFunction(() => document.querySelector('time').textContent >= '00:05');
    assert.equal(await page.evaluate(() => window.played), muted);
    assert.deepEqual(errors, []);
    console.log(width, height, bundled ? 'offline' : 'vite', 'scheduled sources', muted);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}

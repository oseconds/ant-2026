import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { parse, join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { views } from '../../static/verso/views.js';

const path = process.argv[2] || 'dist/silk-verso.html';
const { dir, name } = parse(path);
const seconds = Number(process.env.LISTEN_SECONDS || 6);
const server = await createServer({ server: { host: '127.0.0.1', port: 5186 }, logLevel: 'error' });
let browser;

function trace() {
  const a = window.stats = { sources: 0, peak: 0, gaps: 0, end: 0 };
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (data, ...args) {
    if (data.frame?.tick === 30738) a.felt = data.frame.bodies.get(71)?.film?.felt;
    if (data.frame?.tick === 40190) a.felt = data.frame.bodies.get(81)?.film?.felt;
    return post.call(this, data, ...args);
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (at, ...args) {
    const b = this.buffer;
    if (b.sampleRate !== 48000 || b.numberOfChannels !== 2) throw Error('Unexpected audio format');
    for (let j = 0; j < 2; j++) {
      const data = b.getChannelData(j);
      for (const x of data) a.peak = Math.max(a.peak, Math.abs(x));
    }
    if (a.end && Math.abs(a.end - at) > 1 / b.sampleRate) a.gaps++;
    a.end = at + b.duration;
    a.sources++;
    return start.call(this, at, ...args);
  };
}

try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH });
  const cases = [
    [390, 844, true, 'forest'], [1365, 910, false, 'forest'],
    [1190, 865, false, 'near'], [412, 890, true, 'near'],
    [1190, 865, false, 'across'], [393, 852, true, 'across']
  ];
  for (const [width, height, bundled, view] of cases) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: width < 540 ? 2 : 1 });
    if (process.env.VIEW && process.env.VIEW !== view) { await page.close(); continue; }
    page.setDefaultTimeout(125000 + seconds * 1000);
    const errors = [], requests = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('request', req => { if (!req.url().startsWith('blob:')) requests.push(req.url()); });
    page.on('console', m => { if (m.type() === 'error') console.log('console', m.text()); });
    page.on('requestfailed', req => errors.push(req.url()));
    page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
    const before = Date.now();
    if (bundled) {
      await page.context().setOffline(true);
      await page.evaluate(trace);
      const file = view === 'forest' ? path : join(dir, name + '-' + view + '.html');
      await page.setContent(await readFile(file, 'utf8'));
    } else {
      await page.addInitScript(trace);
      await page.goto(server.resolvedUrls.local[0] + 'verso/index.html?view=' + view + (view === 'forest' ? '&seed=317' : ''));
    }
    assert.equal(await page.title(), '실의 숲 · 뒷면');
    await page.waitForSelector('#audio:enabled');
    const opened = Date.now() - before;
    const offset = views[view].start;
    const clock = () => page.evaluate(() => Number(document.querySelector('time').dateTime.slice(2, -1)));
    assert.ok(Math.abs(await clock() - offset) <= 2);
    const button = page.getByRole('button');
    assert.equal(await button.count(), 1);
    assert.equal(await page.evaluate(() => window.stats.sources), 0);
    await button.click();
    await page.waitForFunction(target => document.querySelector('#note').textContent ||
      window.stats.sources && Number(document.querySelector('time').dateTime.slice(2, -1)) >= target, offset + seconds);
    assert.equal(await button.textContent(), '소리 끄기');
    const data = await page.evaluate(() => window.stats);
    if (view === 'near' && seconds >= 9) assert.equal(data.felt, 0.09692412754013378);
    if (view === 'across' && seconds >= 10) assert.equal(data.felt, 0.2927920725847774);
    assert.ok(data.peak > 0 && data.peak <= 0.951);
    const rect = await page.locator('canvas').boundingBox();
    assert.ok(Math.abs(rect.width / rect.height - (width < 540 ? 3 / 5 : 5 / 3)) < 0.005);
    assert.ok(rect.x >= 0 && rect.x + rect.width <= width + 1);
    assert.ok((await button.boundingBox()).y < height);
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/lab-' + width + '.png' });
    await button.click();
    assert.equal(await button.textContent(), '소리 켜기');
    const muted = await page.evaluate(() => window.stats.sources);
    assert.equal(await page.locator('#note').textContent(), '');
    await page.setViewportSize({ width: 844, height: 390 });
    for (const element of [page.locator('canvas'), button]) {
      const box = await element.boundingBox();
      assert.ok(box.y >= 0 && box.y + box.height <= 391);
      assert.ok(box.x >= 0 && box.x + box.width <= 845);
    }
    await page.waitForFunction(t => Number(document.querySelector('time').dateTime.slice(2, -1)) >= t, offset + seconds + 2);
    assert.equal(await page.evaluate(() => window.stats.sources), muted);
    await button.click();
    await page.waitForFunction(m => window.stats.sources > m + 5, muted);
    assert.equal(await button.getAttribute('aria-pressed'), 'true');
    assert.deepEqual(errors, []);
    assert.equal(data.gaps, 0, 'Late audio packets');
    if (bundled) assert.deepEqual(requests, []);
    console.log(width, height, bundled ? 'offline' : 'vite', view, opened, 'ms', data);
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}

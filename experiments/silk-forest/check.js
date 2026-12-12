import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { Forest, HZ, along } from '../../static/silk/world.js';

const target = process.argv[2] || 'dist/silk-forest.html';
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('requestfailed', r => errors.push(r.url()));
  if (target.startsWith('http')) await page.goto(target);
  else {
    await page.context().setOffline(true);
    await page.setContent(await readFile(target, 'utf8'));
  }
  await page.evaluate(() => {
    // Tap the final output in parallel. Checking actual PCM catches silent graphs.
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest, ...args) {
      if (dest === this.context.destination) {
        window.probe = this.context.createAnalyser();
        connect.call(this, window.probe);
      }
      return connect.call(this, dest, ...args);
    };
    window.peak = () => {
      const data = new Float32Array(2048);
      window.probe?.getFloatTimeDomainData(data);
      return Math.max(...data.map(Math.abs));
    };
  });
  const click = id => page.locator('#' + id).click();
  const value = id => page.locator('#' + id).textContent();
  const wait = id => page.waitForFunction(id => Number(document.getElementById(id).textContent) > 0, id);
  const hit = async p => {
    const { x, y, width: w, height: h } = await page.locator('#forest').boundingBox();
    if (w > h) await page.mouse.click(x + w * p.x / 1200, y + h * p.y / 720);
    else await page.mouse.click(x + w * (1 - p.y / 720), y + h * p.x / 1200);
  };
  await click('audio');
  await wait('threads');
  await page.waitForFunction(() => window.peak() > 0.002);
  await click('running');
  const before = await value('time');
  await page.waitForTimeout(1300);
  assert.equal(await value('time'), before);
  assert.equal(await page.evaluate(() => window.peak()), 0);
  await click('running');
  await click('trap');
  await page.waitForFunction(() => !document.body.inert && document.querySelector('#time').textContent.startsWith('05:'));
  assert.equal(await value('threads'), '4');
  assert.equal(await page.isChecked('#fatigue'), false);
  await click('sleep');
  await page.waitForFunction(() => document.querySelector('#waves').textContent === '0');
  const model = new Forest(2026);
  model.fatigue = false;
  while (model.tick < 300 * HZ) model.step();
  const t = model.threads[0];
  const midpoint = along(t, t.length / 2);
  await hit(midpoint);
  await wait('waves');
  await page.waitForFunction(() => window.peak() > 0.01);
  await click('scissors');
  await hit(midpoint);
  await page.waitForFunction(() => document.querySelector('#threads').textContent === '3');
  await click('release');
  await page.waitForFunction(() => !document.body.inert && document.querySelector('#time').textContent.startsWith('05:'));
  assert.equal(await value('threads'), '32');
  assert.equal(await page.isChecked('#fatigue'), true);
  await click('listening');
  assert.equal(await page.isDisabled('#fatigue'), true);
  await click('audio');
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => window.peak()), 0);
  await click('reset');
  await click('sleep');
  await page.setViewportSize({ width: 390, height: 844 });
  await click('focus');
  await page.waitForFunction(() => document.querySelector('#forest').height > document.querySelector('#forest').width);
  await hit(model.pods[0]);
  await page.keyboard.press('Escape');
  assert.equal(await page.isVisible('#exit'), false);
  assert.equal(await page.evaluate(() => document.body.scrollWidth), 390);
  await click('speed');
  assert.equal(await value('speed'), '2×');
  await click('seed');
  assert.notEqual(await value('number'), '2026');
  assert.deepEqual(errors, []);
  console.log('Passed: live PCM, pause, sleep, 5-minute comparisons, pluck, cut, mute, reset, portrait, focus, speed, seed');
} finally {
  await browser.close();
}

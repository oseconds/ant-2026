// Check offline play, seeking, completing the last second, and byte-exact
// saving through each generated HTML file in a phone-sized browser.
import { chromium } from 'playwright';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const [folder = 'dist/verso', destination = folder, ...names] = process.argv.slice(2);
const lengths = { portrait: 80, inside: 33, fork: 25, hollow: 44, audio: 33 };
const hash = async file => createHash('sha256').update(await readFile(file)).digest('hex');
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH });
try {
  for (const name of names.length ? names : Object.keys(lengths)) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if (!r.url().startsWith('blob:')) errors.push(r.url()); });
    await page.context().setOffline(true);
    const html = await readFile(join(destination, 'silk-verso-' + name + '.html'), 'utf8');
    assert.ok(Buffer.byteLength(html) < 15000000);
    page.setDefaultTimeout(90000);
    await page.setContent(html);
    await page.waitForFunction(() => document.querySelector('video,audio')?.readyState >= 1);
    const info = await page.evaluate(async () => {
      const media = document.querySelector('video,audio');
      await media.play();
      if (media.videoWidth) await new Promise(done => media.requestVideoFrameCallback(done));
      const end = media.duration;
      media.currentTime = end - 0.7;
      await new Promise(done => media.addEventListener('seeked', done, { once: true }));
      await new Promise(done => media.addEventListener('ended', done, { once: true }));
      return { w: media.videoWidth, h: media.videoHeight, seconds: end,
        width: document.documentElement.scrollWidth, error: media.error?.message };
    });
    assert.equal(info.error, undefined);
    assert.ok(Math.abs(info.seconds - lengths[name]) < 0.06);
    assert.equal(info.width, 390);
    if (name === 'hollow') assert.equal(info.w / info.h, 5 / 3);
    if (name === 'fork') assert.equal(info.w / info.h, 4 / 5);
    if (name === 'portrait' || name === 'inside') assert.equal(info.w / info.h, 9 / 16);
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('a').click()]);
    const source = name === 'audio' ? 'archive/inside.flac' :
      'mobile/' + (name === 'portrait' ? 'verso' : name) + '.mp4';
    assert.equal(await hash(await download.path()), await hash(join(folder, source)));
    assert.deepEqual(errors, []);
    console.log(name, info, 'download OK');
    await page.close();
  }
} finally { await browser.close(); }

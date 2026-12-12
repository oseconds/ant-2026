// Capture a deterministic take from the same painter and instrument as the page.
// Run in the repository root. The close view uses only the two sites of seed 26.
import { frameAt } from './lens.js';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { appendFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const takes = {
  forest: { start: 0, end: 260 },
  lineage: { start: 0, end: 360, follow: [9, 23, 42, 51, 71, 119] },
  journey: { start: 190, end: 222, sites: [51, 71], view: [410, 225, 600, 360] },
  return: { start: 208, end: 216, masks: [0, 24, 30], sites: [51, 71], view: [400, 238, 600, 360] },
  pair: { start: 0, end: 8, pair: true },
  twins: { start: 74, end: 102, sites: [3, 18, 28], twins: true }
};
const name = process.argv[2] || 'forest';
if (!Object.hasOwn(takes, name)) throw Error('Choose ' + Object.keys(takes).join(', '));
const take = takes[name];
if (take.follow) take.frames = Array.from({ length: take.end * 30 + 1 }, (_, i) => frameAt(i / 30));
const trials = (take.masks ?? [0]).map(mask => ({ ...take, mask }));
const dest = resolve(process.argv[3] || 'dist/loam');
await mkdir(dest, { recursive: true });
const out = join(dest, name + (take.pair ? '.wav' : '.mp4'));
const folder = await mkdtemp(join(tmpdir(), 'loam-'));
const file = join(folder, 'take.s16le');
const server = await createServer({ server: { host: '127.0.0.1', port: 5176 }, logLevel: 'error' });
let browser, encoder;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH });
  const page = await browser.newPage();
  page.on('console', m => console.log(m.text()));
  await page.route('**/loam/take', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><link rel="icon" href="data:,">'
  }));
  await page.goto(server.resolvedUrls.local[0] + 'loam/take');
  await page.exposeFunction('pcm', async data => appendFile(file, Buffer.from(data, 'base64')));
  for (const trial of trials) await page.evaluate(async options => {
    const { start, end, sites, pair, twins, follow, frames, mask, masks, view: crop } = options;
    const { maskOneReturn } = mask ? await import('../experiments/loam/sense.js') : {};
    const { Loam, WIDTH } = await import('./world.js');
    const { instrument } = await import('./sound.js');
    const rate = 48000, events = [];
    function replay(side) {
      const w = new Loam(2026, n => {
        if (pair) {
          if (n.kind === 'root' && n.site === 23 && Math.abs(n.open - 0.212) < 0.005) events.push(n);
        } else if (follow) {
          // The six addresses keep the same input level even when deserted.
          // Retain distant events at low level. Only the mix sees this lens.
          const [x, y, width, height] = frames[Math.round(n.at * 30)];
          const u = (n.x - x) / width, v = (n.y - y) / height;
          const off = Math.max(0, -u, u - 1, -v, v - 1);
          const factor = follow.includes(n.site) ? 1 : 0.16 + 0.21 / (1 + 8 * off);
          events.push({ ...n, x: WIDTH * Math.min(1, Math.max(0, u)), amp: n.amp * factor });
        } else if (n.at >= start - 7 && (!sites || sites.includes(n.site))) {
          if (masks) events.push({ ...n, x: WIDTH * Math.min(1, Math.max(0, (n.x - crop[0]) / crop[2])) });
          else events.push(twins ? { ...n, side } : n);
        }
      });
      if (mask) maskOneReturn(w, mask);
      if (side) w.returnFood = s => s.id !== 11;
      while (w.time < (pair ? 94 : end)) w.step();
    }
    replay(0);
    if (twins) replay(1);
    if (pair) {
      if (events.length !== 2) throw Error('Unexpected pair');
      console.log(JSON.stringify(events));
    }
    // Seven seconds of overlap cover both the longest mode and the reverb.
    for (let t = start; t < end; t += 20) {
      const seconds = Math.min(20, end - t), warm = 7;
      const contexts = Array.from({ length: twins ? 2 : 1 }, () => new OfflineAudioContext(2, rate * (seconds + warm), rate));
      const voices = contexts.map(instrument);
      const [synth] = voices;
      // Both channels normally describe one space. For twins, each ear
      // receives the mono sound of a separate run, including its own reverb.
      if (pair) {
        events.forEach((n, i) => {
          synth.play(n, warm + 0.25 + 2 * i);
          synth.play({ ...n, amp: 0.65 }, warm + 4.25 + 2 * i);
        });
      } else for (const n of events) {
        if (n.at >= t - warm && n.at < t + seconds) voices[n.side ?? 0].play(n, n.at - t + warm);
      }
      const audio = await Promise.all(contexts.map(ctx => ctx.startRendering()));
      const data = new Uint8Array(seconds * rate * 4), view = new DataView(data.buffer);
      for (let ch = 0; ch < 2; ch++) {
        const track = audio[twins ? ch : 0];
        const samples = track.getChannelData(ch), other = track.getChannelData(1 - ch);
        for (let i = 0; i < seconds * rate; i++) {
          const fade = Math.min(1, ((t - start) * rate + i) / 1200, ((end - t) * rate - i) / 12000);
          const j = i + rate * warm;
          const value = twins ? (samples[j] + other[j]) * fade : samples[j] * fade * (pair || sites ? 2 : follow ? 1.45 : 1);
          if (!Number.isFinite(value) || Math.abs(value) > 1) throw Error('Invalid audio sample');
          view.setInt16(i * 4 + ch * 2, Math.round(value * 32767), true);
        }
      }
      let raw = '';
      for (let i = 0; i < data.length; i += 16384) raw += String.fromCharCode(...data.subarray(i, i + 16384));
      await window.pcm(btoa(raw));
      console.log('audio through', t + seconds);
    }
  }, trial);
  if (take.pair) {
    const strip = await page.evaluate(async () => {
      const { Loam, WIDTH, HEIGHT } = await import('./world.js');
      const { painter } = await import('./draw.js');
      const w = new Loam(2026);
      const canvas = document.createElement('canvas');
      canvas.width = WIDTH * 3;
      canvas.height = HEIGHT * 3;
      const draw = painter(canvas, w);
      const strip = document.createElement('canvas');
      strip.width = 1362;
      strip.height = 360;
      const g = strip.getContext('2d');
      g.fillStyle = '#ecf0ef';
      g.fillRect(0, 0, strip.width, strip.height);
      for (const [j, tick] of [2538, 3960, 5558].entries()) {
        while (w.tick < tick) w.step();
        draw();
        g.drawImage(canvas, 716 * 3, 0, 450, 360, 456 * j, 0, 450, 360);
      }
      return strip.toDataURL('image/jpeg', 0.975).split(',')[1];
    });
    await writeFile(join(dest, 'opening.jpg'), Buffer.from(strip, 'base64'));
  }
  const input = ['-f', 's16le', '-ar', '48000', '-ac', '2', '-i', file];
  const video = ['-f', 'image2pipe', '-framerate', '30', '-vcodec', 'mjpeg', '-i', '-', ...input,
    '-c:v', 'libx264', '-crf', '17', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-threads', '3',
    '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart'];
  encoder = spawn('ffmpeg', ['-nostdin', '-loglevel', 'error', '-n', ...(take.pair ? input : video), out],
    { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = once(encoder, 'close');
  if (!take.pair) {
    await page.exposeFunction('frame', async data => {
      if (encoder.exitCode !== null) throw Error('Encoder stopped');
      if (!encoder.stdin.write(Buffer.from(data, 'base64'))) await once(encoder.stdin, 'drain');
    });
    for (const trial of trials) await page.evaluate(async ({ start, end, view, twins, frames, mask }) => {
      const { maskOneReturn } = mask ? await import('../experiments/loam/sense.js') : {};
      const { Loam, WIDTH, HEIGHT, HZ } = await import('./world.js');
      const { painter } = await import('./draw.js');
      const c = document.createElement('canvas');
      c.width = WIDTH;
      c.height = HEIGHT;
      const g = c.getContext('2d', { alpha: false });
      const scale = view || twins ? 2 : 1;
      const planes = Array.from({ length: twins ? 2 : 1 }, (_, side) => {
        const w = new Loam(2026);
        if (mask) maskOneReturn(w, mask);
        if (side) w.returnFood = s => s.id !== 11;
        const plane = document.createElement('canvas');
        plane.width = WIDTH * scale;
        plane.height = HEIGHT * scale;
        while (w.time < start) w.step();
        const lens = frames && (time => frames[Math.round(time * 30)]);
        return { w, plane, draw: painter(plane, w, lens) };
      });
      while (planes[0].w.time < end) {
        for (const [side, { w, plane, draw }] of planes.entries()) {
          draw();
          if (twins) {
            const crop = w.time < 83 ? [183, 246, 125, 150] : [0, 360, 300, 360];
            g.drawImage(plane, ...crop.map(v => v * scale), side * WIDTH / 2, 0, WIDTH / 2, HEIGHT);
          } else if (view) g.drawImage(plane, ...view.map(v => v * scale), 0, 0, WIDTH, HEIGHT);
          else g.drawImage(plane, 0, 0);
          if (!side && !(w.tick % (HZ * 10))) console.log('image', w.time);
          for (let j = 0; j < HZ / 30; j++) w.step();
        }
        await window.frame(c.toDataURL('image/jpeg', 0.955).split(',')[1]);
      }
    }, trial);
  }
  encoder.stdin.end();
  const [code] = await done;
  if (code !== 0) throw Error('ffmpeg exited ' + code);
  console.log(out);
} finally {
  if (encoder?.exitCode === null) encoder.kill();
  await browser?.close();
  await server.close();
  await rm(folder, { recursive: true, force: true });
}

// Capture the unmodified thin-section renderer. Use render.js for the
// microphones so the same frame sequence can be auditioned many ways.
import { takes } from './takes.js';
import { FPS } from '../../static/understory/bed.js';
import { lens } from './lens.js';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const [name = 'colony', folder = 'dist/understory'] = process.argv.slice(2);
if (!Object.hasOwn(takes, name)) throw Error(Object.keys(takes).join(', '));
const take = takes[name];
const frames = take.moving && Array.from({ length: take.duration * FPS }, (_, i) => lens(take, take.start + i / FPS));
const dest = resolve(folder);
await mkdir(dest, { recursive: true });
const silent = join(dest, name + '.silent.mp4');
const server = await createServer({ server: { host: '127.0.0.1', port: 5184 }, logLevel: 'error' });
let browser, encoder;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH });
  const page = await browser.newPage();
  page.on('console', m => console.log(m.text()));
  await page.route('**/understory/take', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><link rel="icon" href="data:,">'
  }));
  await page.goto(server.resolvedUrls.local[0] + 'understory/take');
  encoder = spawn('ffmpeg', ['-nostdin', '-loglevel', 'error', '-n', '-f', 'image2pipe', '-framerate', String(FPS),
    '-vcodec', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '15', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
    '-threads', '3', silent], { stdio: ['pipe', 'inherit', 'inherit'] });
  const finished = once(encoder, 'close');
  await page.exposeFunction('frame', async data => {
    if (encoder.exitCode !== null) throw Error('Encoder stopped');
    if (!encoder.stdin.write(Buffer.from(data, 'base64'))) await once(encoder.stdin, 'drain');
  });
  await page.evaluate(async ({ take, frames }) => {
    const { Bed, FPS } = await import('./bed.js');
    const { takeBed } = await import('../experiments/understory/takes.js');
    const { painter } = await import('../section/draw.js');
    const bed = takeBed(Bed, take), { world } = bed;
    const { start, duration, region } = take;
    while (world.time < start) bed.step();
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 720;
    const glass = region ? () => region : frames && (time => frames[Math.round((time - start) * FPS)]);
    const draw = painter(canvas, world, glass);
    world.onChange = (kind, w, a, s, p) => {
      console.log(w.time.toFixed(2), kind, a.id, p.id, Math.round(s.x), Math.round(s.y));
    };
    while (world.time < start + duration) {
      draw();
      await window.frame(canvas.toDataURL('image/jpeg', 0.972).split(',')[1]);
      bed.step();
      if (Number.isInteger(world.time) && world.time % 10 === 0) console.log('through', world.time);
    }
  }, { take, frames });
  encoder.stdin.end();
  if ((await finished)[0] !== 0) throw Error('Video encoding failed');
  console.log(silent);
} finally {
  if (encoder?.exitCode === null) encoder.kill();
  await browser?.close();
  await server.close();
}

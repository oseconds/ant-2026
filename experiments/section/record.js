// Film the same world as the page. Camera and microphones never feed a value
// back into it. Take audio events from the very run which supplies the frames.
import { PATCH, START } from '../../static/section/listen.js';
import { frameAt } from '../loam/lens.js';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { appendFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const takes = {
  lineage: { duration: 360, follow: [9, 23, 42, 51, 71, 119] },
  forest: { duration: 260 },
  still: { start: START, duration: 180, region: PATCH, gain: 1.7 }
};
const name = process.argv[2] || 'lineage';
if (!Object.hasOwn(takes, name)) throw Error('Choose ' + Object.keys(takes).join(', '));
const take = takes[name];
const fps = 30;
if (take.follow) take.frames = Array.from({ length: take.duration * fps + 1 }, (_, i) => frameAt(i / fps));
const dest = resolve(process.argv[3] || 'dist/section');
await mkdir(dest, { recursive: true });
const movie = join(dest, name + '.mp4');
const temp = await mkdtemp(join(tmpdir(), 'section-'));
const raw = join(temp, 'track.f32le');
const silent = join(temp, 'silent.mp4');
const server = await createServer({ server: { host: '127.0.0.1', port: 5182 }, logLevel: 'error' });
function ffmpeg(...args) {
  const proc = spawn('ffmpeg', ['-nostdin', '-loglevel', 'error', '-n', ...args],
    { stdio: ['pipe', 'inherit', 'inherit'] });
  proc.finished = once(proc, 'close');
  return proc;
}

let browser, encoder;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH });
  const page = await browser.newPage();
  page.on('console', m => console.log(m.text()));
  await page.route('**/section/take', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><link rel="icon" href="data:,">'
  }));
  await page.goto(server.resolvedUrls.local[0] + 'section/take');
  encoder = ffmpeg('-f', 'image2pipe', '-framerate', String(fps), '-vcodec', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-crf', '17', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-threads', '3', silent);
  await page.exposeFunction('frame', async data => {
    if (encoder.exitCode !== null) throw Error('Encoder stopped');
    if (!encoder.stdin.write(Buffer.from(data, 'base64'))) await once(encoder.stdin, 'drain');
  });
  await page.exposeFunction('pcm', async data => appendFile(raw, Buffer.from(data, 'base64')));
  await page.evaluate(async ({ start = 0, duration, frames, region, gain = 1, follow, fps }) => {
    const { Loam, WIDTH, HEIGHT, HZ } = await import('../loam/world.js');
    const { painter } = await import('./draw.js');
    const { Pickup, RATE } = await import('./earth.js');
    const glass = region ? () => region : frames && (time => frames[Math.round(time * fps)]);
    const world = new Loam(2026);
    while (world.time < start - 5) world.step();
    const pickup = new Pickup(world.time);
    const { listenAt } = await import('./listen.js');
    world.onSound = n => listenAt(pickup, n, glass?.(n.at), false, follow);
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const draw = painter(canvas, world, glass);
    const chunk = RATE / 5;
    const data = new Uint8Array(chunk * 8), pcm = new DataView(data.buffer);
    let peak = 0;
    while (world.time < start) {
      for (let j = 0; j < HZ / 5; j++) world.step();
      pickup.read(chunk);
    }
    while (world.time < start + duration) {
      draw();
      await window.frame(canvas.toDataURL('image/jpeg', 0.97).split(',')[1]);
      for (let j = 0; j < HZ / fps; j++) world.step();
      if (world.tick % (HZ / 5)) continue;
      const [left, right] = pickup.read(chunk);
      for (let i = 0; i < chunk; i++) {
        pcm.setFloat32(i * 8, left[i] * gain, true);
        pcm.setFloat32(i * 8 + 4, right[i] * gain, true);
        peak = Math.max(peak, Math.abs(left[i] * gain), Math.abs(right[i] * gain));
      }
      if (!(peak < 1)) throw Error('Invalid audio sample');
      let s = '';
      for (let i = 0; i < data.length; i += 16384) s += String.fromCharCode(...data.subarray(i, i + 16384));
      await window.pcm(btoa(s));
      if (world.tick % (HZ * 10) === 0) console.log('through', world.time, 'peak', peak);
    }
  }, { ...take, fps });
  encoder.stdin.end();
  if ((await encoder.finished)[0] !== 0) throw Error('Video encoding failed');
  const mux = ffmpeg('-i', silent, '-f', 'f32le', '-ar', '48000', '-ac', '2', '-i', raw,
    '-af', 'afade=t=in:d=0.025,afade=t=out:st=' + (take.duration - 0.35) + ':d=0.35',
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '224k', '-movflags', '+faststart', movie);
  if ((await mux.finished)[0] !== 0) throw Error('Mux failed');
  console.log(movie);
} finally {
  if (encoder?.exitCode === null) encoder.kill();
  await browser?.close();
  await server.close();
  await rm(temp, { recursive: true, force: true });
}

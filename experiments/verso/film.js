import { chromium } from 'playwright';
import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { cuts } from './score.js';

const [name = 'verso', folder = 'dist/verso', mode = 'film'] = process.argv.slice(2);
if (!Object.hasOwn(cuts, name) || !['film', 'stills'].includes(mode)) throw Error('Unknown cut');
const dir = resolve(folder), target = join(dir, name + '.silent.mp4');
await mkdir(dir, { recursive: true });
const server = await createServer({ server: { host: '127.0.0.1', port: 5229 }, logLevel: 'error' });
let browser, encoder, done, count = 0;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH });
  const page = await browser.newPage();
  page.on('console', m => console.log(m.text()));
  await page.route('**/verso/take', r => r.fulfill({ contentType: 'text/html',
    body: '<!doctype html><link rel="icon" href="data:,">' }));
  await page.goto(server.resolvedUrls.local[0] + 'verso/take');
  if (mode === 'film') {
    encoder = spawn('ffmpeg', ['-nostdin', '-loglevel', 'error', '-n', '-f', 'image2pipe',
      '-framerate', '30', '-vcodec', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '14',
      '-preset', 'veryfast', '-threads', '3', '-pix_fmt', 'yuv420p', target],
    { stdio: ['pipe', 'inherit', 'inherit'] });
    done = once(encoder, 'close');
  }
  await page.exposeFunction('submit', async (t, data) => {
    count++;
    const bytes = Buffer.from(data, 'base64');
    if (mode === 'stills') return writeFile(join(dir, name + '-' + t + '.jpg'), bytes);
    if (encoder.exitCode !== null) throw Error('Encoder stopped');
    if (!encoder.stdin.write(bytes)) await once(encoder.stdin, 'drain');
  });
  await page.evaluate(async ({ name, mode }) => {
    const { Verso } = await import('./world.js');
    const { views } = await import('./views.js');
    const { print, residue } = await import('./print.js');
    const { Sheet, LIFE } = await import('../aftersoil/paper.js');
    const { replay, tick, coat } = await import('../experiments/verso/window.js');
    const { cuts, lens } = await import('../experiments/verso/score.js');
    const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });
    const split = name === 'fork', hollow = name === 'hollow';
    const key = hollow ? 81 : coat;
    const wide = mode === 'stills' && hollow ? canvas(1200, 720) : null;
    const output = split ? canvas(1080, 1350) : hollow ? canvas(1200, 720) : canvas(900, 1600);
    const g = output.getContext('2d', { alpha: false });
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, output.width, output.height);
    const takes = (split ? [{}, { change: 12, only: 7 }] : [{}]).map((options, k) => {
      const v = hollow ? new Verso(5009) : replay(options), w = v.world;
      const c = split ? canvas(1080, 670) : output;
      const draw = print(c, w, t => lens(t, name)), sheet = new Sheet();
      let f;
      w.onChange = (kind, w, a, site, p) => {
        if (p.id === key || p.parent === key) console.log(k, w.time, kind, a.id, p.id);
      };
      return function advance(time, start, expose) {
        while (w.time < time) {
          f = v.step();
          if (f.time >= start - LIFE) f.drops = sheet.advance(f);
          if (hollow && f.tick === 40190 && f.bodies.get(key)?.film?.felt !== 0.2927920725847774)
            throw Error('Unexpected pressure at the empty flower');
          if (!hollow && f.tick === tick && f.bodies.get(coat)?.film?.felt !== 0.09692412754013378)
            throw Error('Browser and offline scene have diverged');
        }
        if (wide && f.tick === 40190) {
          f.marks = residue(v);
          print(wide, w, () => views.across.region)(false, f);
        }
        if (!expose) return;
        f.marks = residue(v);
        draw(false, f);
        if (split) g.drawImage(c, 0, 680 * k);
      };
    });
    for (const [start, end] of cuts[name]) {
      for (let i = 30 * start; i < 30 * end; i++) {
        const expose = mode === 'film' || i % 30 === 0 ||
          [143.6,144.4,157.7,421.4,422.3,444.4,454.4,456.6,511.4,512.3,518.7,526.9].includes(i / 30);
        for (const advance of takes) advance(i / 30, start, expose);
        if (wide && i * 2 === 40190) await window.submit('across', wide.toDataURL('image/jpeg', 0.96).split(',')[1]);
        if (expose) await window.submit(i / 30, output.toDataURL('image/jpeg', 0.975).split(',')[1]);
        if (i % 150 === 0) console.log('through', i / 30);
      }
    }
  }, { name, mode });
  if (encoder) {
    encoder.stdin.end();
    if ((await done)[0]) throw Error('Encoding failed');
    const expected = cuts[name].reduce((sum, [a, b]) => sum + (b - a) * 30, 0);
    if (count !== expected) throw Error('Frame count mismatch');
  }
  console.log(name, count, mode);
} finally {
  if (encoder?.exitCode === null) encoder.kill();
  await browser?.close();
  await server.close();
}

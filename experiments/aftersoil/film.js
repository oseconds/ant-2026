import { chromium } from 'playwright';
import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pieces } from './score.js';

const [piece = 'portrait', paper = 'ink', folder = 'dist/aftersoil'] = process.argv.slice(2);
if (!['ink', 'plain'].includes(paper) || !Object.hasOwn(pieces, piece)) throw Error('Unknown cut');
const path = resolve(folder);
await mkdir(path, { recursive: true });
const target = join(path, piece + '-' + paper + '.silent.mp4');
const server = await createServer({ server: { host: '127.0.0.1', port: 5204 }, logLevel: 'error' });
let browser, encoder;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH });
  const page = await browser.newPage();
  page.on('console', m => console.log(m.text()));
  await page.route('**/aftersoil/take', r => r.fulfill({ contentType: 'text/html',
    body: '<!doctype html><link rel="icon" href="data:,">' }));
  await page.goto(server.resolvedUrls.local[0] + 'aftersoil/take');
  encoder = spawn('ffmpeg', ['-loglevel', 'error', '-n', '-f', 'image2pipe', '-framerate', '30',
    '-vcodec', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '14', '-preset', 'veryfast',
    '-threads', '3', '-pix_fmt', 'yuv420p', target], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = once(encoder, 'close');
  await page.exposeFunction('submit', async data => {
    if (encoder.exitCode !== null) throw Error('Encoder stopped');
    if (!encoder.stdin.write(Buffer.from(data, 'base64'))) await once(encoder.stdin, 'drain');
  });
  await page.evaluate(async ({ piece, paper }) => {
    const { Earth } = await import('./earth.js');
    const { pieces, omit, frameAt } = await import('../experiments/aftersoil/score.js');
    const { plate } = await import('./plate.js');
    const { Sheet, LIFE } = await import('./paper.js');
    const earth = new Earth(2026, { omit: piece === 'right' ? omit : undefined });
    const w = earth.world, camera = time => frameAt(time, piece);
    const c = document.createElement('canvas');
    [c.width, c.height] = piece === 'portrait' ? [900, 1600] :
      piece === 'wash' ? [1440, 864] : ['left', 'right'].includes(piece) ? [540, 960] : [1100, 660];
    const draw = plate(c, w, camera, paper === 'ink' ? undefined : 0);
    w.onChange = (kind, w, a, site, p) => {
      if ([40,75,85].includes(p.id)) console.log(w.time, kind, a.id, p.id, p.parent);
    };
    for (const [start, end] of pieces[piece]) {
      const sheet = paper === 'ink' ? new Sheet() : null;
      while (w.time < start) {
        const f = earth.step();
        if (f.time > start - LIFE) sheet?.advance(f);
      }
      while (w.time < end) {
        draw(false, sheet?.drops);
        await window.submit(c.toDataURL('image/jpeg', 0.975).split(',')[1]);
        const f = earth.step();
        sheet?.advance(f);
        for (const r of f.transfers) if (r.call.id === 297) console.log('return', r.at, r.amount);
        if (w.time % 5 === 0) console.log('through', w.time);
      }
    }
  }, { piece, paper });
  encoder.stdin.end();
  if ((await done)[0]) throw Error('Encoding failed');
  console.log(target);
} finally {
  if (encoder?.exitCode === null) encoder.kill();
  await browser?.close();
  await server.close();
}

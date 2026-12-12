// A continuous take from 04:48 to 06:03. The interventions use the same
// switches and hit tests as the page; no recorded soundtrack or frame interpolation.
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const out = resolve(process.argv[2] || 'silk-observation.mp4');
const dir = await mkdtemp(join(tmpdir(), 'silk-film-'));
const pcm = join(dir, 'forest.s16');
const server = await createServer({ server: { host: '127.0.0.1', port: 5174 }, logLevel: 'error' });
let browser, encoder;
try {
  await server.listen();
  browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE_PATH });
  const page = await browser.newPage();
  page.on('console', m => console.log(m.text()));
  await page.goto(server.resolvedUrls.local[0] + 'silk/world.js');
  await page.exposeFunction('saveSound', async base64 => {
    await writeFile(pcm, Buffer.from(base64, 'base64'));
    encoder = spawn('ffmpeg', [
      '-nostdin', '-loglevel', 'error', '-n', '-f', 'image2pipe', '-framerate', '30', '-vcodec', 'mjpeg', '-i', '-',
      '-f', 's16le', '-ar', '48000', '-ac', '2', '-i', pcm, '-c:v', 'libx264', '-crf', '17', '-preset', 'fast',
      '-pix_fmt', 'yuv420p', '-threads', '3', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out
    ], { stdio: ['pipe', 'inherit', 'inherit'] });
  });
  await page.exposeFunction('frame', async jpeg => {
    if (encoder.exitCode !== null) throw new Error('ffmpeg stopped early');
    if (!encoder.stdin.write(Buffer.from(jpeg, 'base64'))) await once(encoder.stdin, 'drain');
  });
  await page.evaluate(async () => {
    const { Forest, HZ, WIDTH, HEIGHT } = await import('./world.js');
    const { painter } = await import('./draw.js');
    const { instrument } = await import('./sound.js');
    const start = 288, end = 363;
    function act(f) {
      f.fatigue = f.time >= 300;
      f.awake = f.time < 343;
      if (f.time === 349 || f.time === 359) f.brush(f.pods[11]);
      if (f.time === 354) f.brush({ x: 1014, y: 465 }, null, true);
      if (f.time === 355) f.brush({ x: 1100, y: 495 }, null, true);
      if (f.time === 356) f.brush({ x: 943, y: 361 }, null, true);
    }
    const ctx = new OfflineAudioContext(2, 48000 * (end - start), 48000);
    const synth = instrument(ctx);
    const audioWorld = new Forest(2026, note => {
      if (note.at >= start) synth.play(note, note.at - start);
    });
    while (audioWorld.time < end) {
      act(audioWorld);
      audioWorld.step();
    }
    const audio = await ctx.startRendering();
    const bytes = new Uint8Array(audio.length * 4), view = new DataView(bytes.buffer);
    for (let ch = 0; ch < 2; ch++) {
      const samples = audio.getChannelData(ch);
      for (let i = 0; i < audio.length; i++) {
        const fade = Math.min(1, i / 2400, (audio.length - i) / 24000);
        view.setInt16(i * 4 + ch * 2, samples[i] * fade * 32767, true);
      }
    }
    let raw = '';
    for (let i = 0; i < bytes.length; i += 16384) raw += String.fromCharCode(...bytes.subarray(i, i + 16384));
    await window.saveSound(btoa(raw));

    const world = new Forest(2026);
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const draw = painter(canvas, world), g = canvas.getContext('2d');
    while (world.time < end) {
      act(world);
      if (world.time >= start && world.tick % (HZ / 30) === 0) {
        draw();
        const t = Math.floor(world.time);
        const time = '0' + Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
        const text = t < 300 ? '씨앗의 피로 끔' : t < 343 ? '씨앗의 피로 켬' :
          t < 349 ? '개미 재우기' : t < 354 ? '오른쪽 씨앗 누르기' :
          t < 359 ? '실 세 가닥 자르기' : '같은 씨앗 다시 누르기';
        g.font = '16px sans-serif';
        g.fillStyle = '#d4e4e1';
        g.fillText(time + '    /    실 ' + world.threads.length + '    /    ' + text, 20, 27);
        if (world.tick % (5 * HZ) === 0) console.log(time, world.threads.length, world.waves.length);
        await window.frame(canvas.toDataURL('image/jpeg', 0.97).split(',')[1]);
      }
      world.step();
    }
  });
  encoder.stdin.end();
  const [exit] = await once(encoder, 'close');
  if (exit) throw new Error('ffmpeg exit ' + exit);
  console.log(out);
} finally {
  if (encoder?.exitCode === null) encoder.kill();
  await browser?.close();
  await server.close();
  await rm(dir, { recursive: true, force: true });
}

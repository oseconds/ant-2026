// Listen again at the position of the missing flower. In the second pass,
// retain only contacts of ant 15 with site 51 and their returning vibrations.
import { listenAt, PATCH, START } from '../../static/section/listen.js';
import { Loam, HZ } from '../../static/loam/world.js';
import { Pickup, RATE } from '../../static/section/earth.js';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const movie = process.argv[2] || 'dist/section/still.mp4';
const file = resolve(process.argv[3] || 'dist/section/four.mp4');
await mkdir(dirname(file), { recursive: true });
const start = 251, duration = 6;
const world = new Loam(2026);
while (world.time < start) world.step();
const pickup = new Pickup(start);
const notes = [];
world.onSound = n => {
  if (n.ant !== 15 || n.site !== 51) return;
  const cargo = world.ants[n.ant - 1].cargo;
  if (cargo?.id !== 45 || cargo.parent !== 32) throw Error('Seed changed');
  notes.push(n);
  // All four contacts and their returns are inside the fixed lens.
  listenAt(pickup, n, PATCH);
};
const pcm = new Float32Array(2 * RATE * duration);
let i = 0;
while (world.time < start + duration) {
  for (let j = 0; j < HZ / 5; j++) world.step();
  const [l, r] = pickup.read(RATE / 5);
  for (let j = 0; j < l.length; j++) {
    pcm[i++] = l[j] * 8.5;
    pcm[i++] = r[j] * 8.5;
  }
}
if (notes.length !== 8 || !pcm.every(v => Math.abs(v) < 1)) throw Error('Unexpected passage');
for (let j = 0; j < notes.length; j += 2) {
  const a = notes[j], b = notes[j + 1];
  if (a.kind !== 'fibre' || b.kind !== 'root' || a.s !== b.s || !b.empty) throw Error('Unexpected contact');
  console.log('foot', a.at.toFixed(4), 'root', b.at.toFixed(4), 'delay (ms)', ((b.at - a.at) * 1000).toFixed(1));
}
const filter = [
  '[0:v]trim=end_frame=180,setpts=PTS-STARTPTS,split[v][repeat]',
  '[0:a]atrim=end_sample=288000,asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st=5.96:d=0.04[all]',
  '[v][all][repeat][1:a]concat=n=2:v=1:a=1[image][audio]'
].join(';');
const encoder = spawn('ffmpeg', ['-nostdin', '-loglevel', 'error', '-n', '-ss', String(start - START), '-t', '6', '-i', movie,
  '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', '-', '-filter_complex', filter,
  '-map', '[image]', '-map', '[audio]', '-c:v', 'libx264', '-crf', '17', '-preset', 'veryfast',
  '-pix_fmt', 'yuv420p', '-r', '30', '-fps_mode', 'cfr', '-threads', '3', '-force_key_frames', '0,6',
  '-c:a', 'aac', '-b:a', '224k', '-movflags', '+faststart', file], { stdio: ['pipe', 'inherit', 'inherit'] });
const done = once(encoder, 'close');
encoder.stdin.end(Buffer.from(pcm.buffer));
if ((await done)[0] !== 0) throw Error('FFmpeg failed');
console.log(file);

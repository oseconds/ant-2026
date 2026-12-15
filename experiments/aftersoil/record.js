// Real-time acoustics rendered without a sound card. The film and sound
// tracks are sampled from independent deterministic replays of one world.
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Earth } from '../../static/aftersoil/earth.js';
import { Sheet, LIFE } from '../../static/aftersoil/paper.js';
import { Microphone, RATE, BLOCK } from '../../static/aftersoil/voice.js';
import { pieces, frameAt, omit } from './score.js';

const [piece = 'wash', folder = 'dist/aftersoil'] = process.argv.slice(2);
if (!Object.hasOwn(pieces, piece)) throw Error('Unknown cut');
const path = resolve(folder);
await mkdir(path, { recursive: true });
const earth = new Earth(2026, { omit: piece === 'right' ? omit : undefined });
const studies = piece === 'ear' ? ['fibre', 'coat', 'ink'] : ['ink'];

for (const [start, end] of pieces[piece]) {
  const sheet = new Sheet();
  const mics = studies.map(study => ({
    study, microphone: new Microphone(study), samples: new Float32Array((end - start) * RATE * 2)
  }));
  while (earth.world.time < end) {
    const f = earth.step();
    if (f.time <= start - LIFE) continue;
    const drops = sheet.advance(f);
    if (f.time <= start - 6) continue;
    const view = frameAt(Math.max(start, f.time), piece);
    for (const { microphone, samples } of mics) {
      const [l, r] = microphone.render(f, drops, view);
      if (f.time <= start) continue;
      let j = 2 * ((f.tick / 2 - 1) * BLOCK - start * RATE);
      for (let i = 0; i < BLOCK; i++) {
        samples[j++] = l[i];
        samples[j++] = r[i];
      }
    }
  }
  for (const { study, samples } of mics) {
    const name = piece + '-' + start + '-' + study + '.f32';
    if (!samples.every(Number.isFinite)) throw Error('Non-finite sample in ' + name);
    await writeFile(join(path, name), samples);
    console.log(name, samples.length / (2 * RATE));
  }
}

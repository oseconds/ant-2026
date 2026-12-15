// Keep the dynamics of each film, including the retreat from the empty seat.
// Each listening study has its own trim for the same integrated loudness.
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { RATE } from '../../static/aftersoil/contact.js';
import { distances, pieces } from './score.js';

const folder = resolve(process.argv[2] || 'dist/aftersoil');
const trims = [
  ['hanji', 'wash', { ink: 9.4 }],
  ['aftersoil', 'portrait', { ink: 3.8 }],
  ['listening', 'ear', { fibre: 3.6, coat: 4.5, ink: 1.6 }],
  ['fork', 'left', { ink: 2.5 }],
  ['distance', 'distance', { ink: 9.4 }]
];
const taper = t => t >= 1 ? 1 : Math.sin(0.5 * Math.PI * t) ** 2;

for (const [name, piece, gains] of trims) {
  if (process.argv[3] && name !== process.argv[3]) continue;
  const tracks = [];
  let peak = 0;
  for (const [study, gain] of Object.entries(gains)) {
    const cuts = piece === 'distance' ? Object.keys(distances).map(key => [key, ...pieces[key][0]]) :
      pieces[piece].map(pair => [piece, ...pair]);
    for (const [title, start, end] of cuts) {
      const path = join(folder, title + '-' + start + '-' + study + '.f32');
      const bytes = await readFile(path);
      const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
      if (samples.length !== 2 * RATE * (end - start)) throw Error('Incomplete sound for ' + path);
      const level = 10 ** (gain / 20);
      const brief = piece === 'ear' || piece === 'distance';
      const attack = brief ? 0.14 : start === cuts[0][1] ? 0.74 : 0.19;
      const release = brief ? 0.24 : end === cuts.at(-1)[2] ? 1.6 : 0.22;
      for (let i = 0; i < samples.length; i += 2) {
        const scale = level * taper(i / (2 * RATE * attack)) * taper((samples.length - 2 - i) / (2 * RATE * release));
        samples[i] *= scale;
        samples[i + 1] *= scale;
        peak = Math.max(peak, Math.abs(samples[i]), Math.abs(samples[i + 1]));
      }
      tracks.push(bytes);
    }
  }
  if (!(peak > 0 && peak < 0.91)) throw Error('Check headroom in ' + name);
  const master = Buffer.concat(tracks);
  await writeFile(join(folder, name + '.f32'), master);
  console.log(name, master.length / (8 * RATE), 's', (20 * Math.log10(peak)).toFixed(2), 'dBFS');
}

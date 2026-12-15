import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { RATE } from '../../static/verso/ear.js';
import { cuts } from './score.js';

const dir = resolve(process.argv[2] || 'dist/verso');
const window = x => x >= 1 ? 1 : Math.sin(Math.PI / 2 * x) ** 2;
for (const [name, spans] of Object.entries(cuts)) {
  if (process.argv[3] && process.argv[3] !== name) continue;
  const compare = name === 'inside';
  const gain = 10 ** ((compare ? 4.5 : 0) / 20);
  const buffers = [];
  let peak = 0;
  for (const mode of compare ? ['front', 'later', 'actual'] : ['field']) {
    for (const [a, b] of spans) {
      const data = await readFile(join(dir, [name, a, mode].join('-') + '.f32'));
      const samples = new Float32Array(data.buffer, data.byteOffset, data.length / 4);
      assert.equal(samples.length, (b - a) * RATE * 2);
      const attack = compare ? 0.17 : a === spans[0][0] ? 0.52 : 0.13;
      const release = compare ? 0.28 : b === spans.at(-1)[1] ? 1.18 : 0.19;
      for (let i = 0; i < samples.length; i += 2) {
        const scale = gain * window(i / (2 * RATE * attack)) * window((samples.length - 2 - i) / (2 * RATE * release));
        samples[i] *= scale;
        samples[i + 1] *= scale;
        peak = Math.max(peak, Math.abs(samples[i]), Math.abs(samples[i + 1]));
      }
      buffers.push(data);
    }
  }
  assert.ok(peak > 0 && peak < 0.89);
  const master = Buffer.concat(buffers);
  await writeFile(join(dir, name + '.f32'), master);
  console.log(name, master.length / (8 * RATE), 's', (20 * Math.log10(peak)).toFixed(2), 'dBFS');
}

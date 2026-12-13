// Write stereo float PCM at the simulation clock. For relay/quiet the
// isolated microphone is AFTER the coupling, so other seeds still act.
import { Bed } from '../../static/understory/bed.js';
import { BLOCK, Instrument, RATE, studies } from '../../static/understory/instrument.js';
import { lens, centre } from './lens.js';
import { takeBed, takes } from './takes.js';
import { mkdir, open } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const [name = 'colony', study = 'resonance', folder = 'dist/understory', solo] = process.argv.slice(2);
if (!Object.hasOwn(takes, name)) throw Error(Object.keys(takes).join(', '));
if (!Object.hasOwn(studies, study)) throw Error(Object.keys(studies).join(', '));
const take = takes[name], { start, duration } = take;
const bed = takeBed(Bed, take);
const inst = new Instrument(study);
const dest = resolve(folder);
await mkdir(dest, { recursive: true });
const path = join(dest, [name, study, solo, 'f32le'].filter(Boolean).join('.'));
const data = new Float32Array(RATE * 2);
let count = 0, peak = 0, frames = 0;
const out = await open(path, 'w');
try {
  while (bed.world.time < start + duration) {
    const f = bed.step();
    if (f.time <= start - 8) continue;
    if (solo && solo !== 'centre') {
      const n = f.bodies.get(Number(solo));
      f.bodies = n ? new Map([[n.key, n]]) : new Map();
      f.ants = [];
      f.notes = n?.site ? f.notes.filter(e => e.site === n.site) : [];
    }
    const view = lens(take, f.time);
    const [l, r] = inst.render(f, solo === 'centre' ? centre(view) : view);
    if (f.time <= start) continue;
    for (let i = 0; i < BLOCK; i++) {
      data[count++] = l[i];
      data[count++] = r[i];
      peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
    }
    if (count === data.length) {
      await out.writeFile(data);
      frames += count / 2;
      count = 0;
    }
  }
} finally { await out.close(); }
if (!(peak > 0 && peak < 1) || frames !== duration * RATE) throw Error('Invalid recording');
console.log(path, frames, 'stereo frames. Peak', (20 * Math.log10(peak)).toFixed(1), 'dBFS');

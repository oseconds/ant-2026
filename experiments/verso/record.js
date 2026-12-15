// Independent replay for sound. The isolated pressure comparison runs all
// three pickups on the same frames. Neither alternate goes to the ants.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Verso } from '../../static/verso/world.js';
import { Ear, BLOCK, RATE } from '../../static/verso/ear.js';
import { bend } from '../../static/verso/skin.js';
import { Sheet, LIFE } from '../../static/aftersoil/paper.js';
import { cuts, lens } from './score.js';
import { seed, coat, tick, replay } from './window.js';

const [name = 'verso', folder = 'dist/verso'] = process.argv.slice(2);
if (!Object.hasOwn(cuts, name)) throw Error('Unknown cut');
const dir = resolve(folder);
await mkdir(dir, { recursive: true });
const inside = name === 'inside', hollow = name === 'hollow';
const main = new Verso(hollow ? 5009 : seed), wash = new Sheet();
const pressure = ['time,front,backAt63,backAt51,depth,frontOnly,at63,at51'];
const modes = inside ? ['front', 'later', 'actual'] : ['field'];
for (const [a, b] of cuts[name]) {
  // After the cut, listen to the lower plate while the flower is still alive.
  const lower = name === 'fork' && a === 544;
  const v = lower ? replay({ change: 12, only: 7 }) : main;
  const sheet = lower ? new Sheet() : wash;
  const mics = modes.map(mode => ({ mode, pcm: new Float32Array((b - a) * RATE * 2),
    ear: new Ear(inside ? { solo: coat, gain: 2.8 } : hollow ? { solo: 81, gain: 4.9 } : {}) }));
  while (v.world.time < b) {
    const f = v.step();
    if (f.time < a - LIFE) continue;
    if (!inside && !hollow) f.drops = sheet.advance(f);
    if (f.time <= a - 4) continue;
    const view = lens(Math.max(a, f.time), name);
    if (f.tick === tick) assert.equal(f.bodies.get(coat).film.felt, 0.09692412754013378);
    if (hollow && f.tick === 40190) assert.equal(f.bodies.get(81).film.felt, 0.2927920725847774);
    let treatments;
    if (inside) {
      const n = f.bodies.get(coat), { front, back, depth } = n.film;
      const later = v.skins.get(coat).past(63);
      treatments = { front: bend(front, 0, depth), later: bend(front, later, depth), actual: n.film };
      if (f.time > a) pressure.push([f.time, front, later, back, depth,
        ...modes.map(m => treatments[m].felt)].map(x => +x.toFixed(8)).join(','));
    }
    for (const { ear, mode, pcm } of mics) {
      const frame = inside ? { bodies: new Map([[coat, { ...f.bodies.get(coat), film: treatments[mode] }]]) } : f;
      const [l, r] = ear.render(frame, view);
      if (f.time <= a) continue;
      let j = 2 * ((f.tick / 2 - 1) * BLOCK - a * RATE);
      for (let i = 0; i < BLOCK; i++) {
        pcm[j++] = l[i];
        pcm[j++] = r[i];
      }
    }
  }
  for (const { pcm, mode } of mics) {
    let peak = 0, energy = 0;
    for (const x of pcm) {
      peak = Math.max(peak, Math.abs(x));
      energy += x * x;
    }
    assert.ok(peak > 0 && peak < 0.951);
    const file = [name, a, mode].join('-') + '.f32';
    await writeFile(join(dir, file), pcm);
    console.log(file, 'peak', (20 * Math.log10(peak)).toFixed(2),
      'rms', (10 * Math.log10(energy / pcm.length)).toFixed(2));
  }
}
if (inside) await writeFile(join(dir, 'surface.csv'), pressure.join('\n') + '\n');

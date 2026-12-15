// Take just the two ends of imprint 17 through the same microphone four
// ways. Keep the actual drop keys, pitches, humidity and one-second offset.
// The camera stays at flower distance even after the film has pulled away.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { Earth } from '../../static/aftersoil/earth.js';
import { Sheet } from '../../static/aftersoil/paper.js';
import { Microphone, RATE, BLOCK } from '../../static/aftersoil/voice.js';
import { distances } from './score.js';

const folder = resolve(process.argv[2] || 'dist/aftersoil');
await mkdir(folder, { recursive: true });
const seconds = 13;
function take(label, overrides = {}) {
  const mic = new Microphone();
  Object.assign(mic.mix, overrides);
  return { label, mic, samples: new Float32Array(2 * seconds * RATE) };
}

const earth = new Earth(2026);
const original = take('two feet');
const direct = take('return without paper', { ink: 0 });
const paper = take('paper on its own', { direct: 0 });
const both = take('return on paper');
const oldFeet = [];
for (const [start, channels] of [[43, [original]], [937, [direct, paper, both]]]) {
  const sheet = new Sheet();
  const events = [];
  while (earth.world.time < start + seconds) {
    const f = earth.step();
    if (f.time <= start) continue;
    const pair = sheet.advance(f).filter(({ event: e }) => start === 43 ?
      e.type === 'touch' && e.id === 16 && e.at < 45 : e.link?.id === 17 && e.link.use === 1);
    for (const { event: e, frame } of pair) {
      if (frame !== 0) continue;
      events.push(e);
      if (!e.link) oldFeet.push(e);
      else {
        const then = e.type === 'call' ? e.link.from : e.link.to;
        assert.ok(oldFeet.some(a => a.at === then.at && a.ant === then.ant && a.string === then.string));
        assert.ok(e.link.gone);
      }
    }
    // Isolate these two vibrations. Ant friction, other roots and coat modes
    // remain in the simulated world, but receive no channel on this recording.
    const frame = { time: f.time, tick: f.tick, ants: [], notes: [], bodies: new Map() };
    const offset = Math.round((f.time - start) * RATE) - BLOCK;
    for (const { mic, samples } of channels) {
      const [l, r] = mic.render(frame, pair, distances.seat);
      for (let i = 0; i < BLOCK; i++) {
        samples[2 * (offset + i)] = l[i];
        samples[2 * (offset + i) + 1] = r[i];
      }
    }
  }
  assert.equal(events.length, 2);
  assert.equal(events[1].at - events[0].at, 1);
  console.log(events.map(e => [e.type, e.at, e.string, e.wet]));
}

const tracks = [original, direct, paper, both];
const level = 10 ** (9.4 / 20);
for (const { label, samples } of tracks) {
  let peak = 0;
  const power = new Float64Array(seconds * 4);
  for (let i = 0; i < samples.length; i++) {
    const release = Math.min(1, (samples.length - 1 - i) / (2 * RATE * 0.8));
    samples[i] *= level * Math.sin(0.5 * Math.PI * release) ** 2;
    const x = samples[i];
    peak = Math.max(peak, Math.abs(x));
    power[Math.floor(i / (2 * RATE / 4))] += x * x;
  }
  const sum = a => a.reduce((acc, v) => acc + v, 0);
  const late = sum(power.subarray(8)) / sum(power);
  console.log(label, 'peak', peak.toFixed(5), 'energy after 2s', (100 * late).toFixed(1) + '%',
    'loudest 250ms start', power.indexOf(Math.max(...power)) / 4);
  assert.ok(peak > 0 && peak < 0.93);
}
assert.notDeepEqual(direct.samples, both.samples);
await writeFile(join(folder, 'interval.f32'), Buffer.concat(tracks.map(t => Buffer.from(t.samples.buffer))));

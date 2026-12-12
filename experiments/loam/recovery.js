// A separate listening question about the preceding forest (static/silk).
// A: current rule. B: replay the identical pre-filter arrivals, updating last
// only on synthesized pod voices. C: let that change feed back into the walk.
import assert from 'node:assert/strict';
import { Forest, HZ, clamp } from '../../static/silk/world.js';

function take(seed, changeClock) {
  const arrivals = [], voices = [];
  let gain;
  const w = new Forest(seed, n => {
    if (n.kind === 'pod') {
      gain = 0.47 * n.amp ** 2;
      if (gain >= 0.005) voices.push(n.at);
    }
  });
  w.arrive = function (p, amp, at, t, hop) {
    const before = p.last;
    if (!changeClock) arrivals.push({ id: p.id, amp, at });
    gain = 0;
    Forest.prototype.arrive.call(this, p, amp, at, t, hop);
    if (changeClock && gain < 0.005) p.last = before;
  };
  while (w.tick < HZ * 600) w.step();
  return { arrivals, voices };
}

function fixed(arrivals, voicedOnly, threshold = 0.005, sample) {
  // Preserve processing order even for simultaneous arrivals in the same tick.
  const last = new Map(), voices = [];
  for (const { id, amp, at } of arrivals) {
    const dt = at - (last.get(id) ?? -10);
    if (dt < 0.24) continue;
    const gain = 0.47 * (amp * clamp(dt / 1.4, 0.18, 1)) ** 2;
    if (sample && id === 10 && at > 377.7 && at < 379) sample.push({ at, gain });
    if (gain >= threshold) voices.push(at);
    if (!voicedOnly || gain >= threshold) last.set(id, at);
  }
  return voices;
}

function gapCount(voices) {
  const sorted = [...voices].sort((a, b) => a - b);
  return sorted.filter((t, i) => i && t - sorted[i - 1] >= 0.5).length;
}

console.log('seed,arrivals,original,frozen,feedback,gaps_original,gaps_frozen,gaps_feedback');
for (const seed of [2026, 317, 1304, 52, 1789, 7, 665, 4211]) {
  const { arrivals, voices: a } = take(seed, false);
  assert.deepEqual(fixed(arrivals, false), a);
  const b = fixed(arrivals, true), c = take(seed, true).voices;
  console.log([seed, arrivals.length, a.length, b.length, c.length, ...[a, b, c].map(gapCount)].join(','));
  if (seed === 2026) {
    for (const voicedOnly of [false, true]) {
      const sample = [];
      fixed(arrivals, voicedOnly, 0.005, sample);
      console.error(voicedOnly ? 'B' : 'A', JSON.stringify(sample));
    }
    for (const cutoff of [0.003, 0.004, 0.005, 0.0075, 0.010, 0.011]) {
      const target = t => Math.abs(t - 378.983972) < 0.00001;
      console.error('378.984s cutoff', cutoff, 'A/B', fixed(arrivals, false, cutoff).some(target),
        fixed(arrivals, true, cutoff).some(target));
    }
  }
}

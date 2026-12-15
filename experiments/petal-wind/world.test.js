// Deterministic verification & realtime audio budget test for Petal-Wind World
import assert from 'node:assert/strict';
import test from 'node:test';
import { PetalWindWorld, HZ } from '../../static/petal-wind/world.js';
import { PetalWindSoundEngine, RATE, BLOCK } from '../../static/petal-wind/sound.js';

test('world simulation is bit-deterministic and produces rich emergent ecology', () => {
  const countsA = {};
  const countsB = {};
  const wA = new PetalWindWorld(421907, ev => { countsA[ev.kind] = (countsA[ev.kind] || 0) + 1; });
  const wB = new PetalWindWorld(421907, ev => { countsB[ev.kind] = (countsB[ev.kind] || 0) + 1; });

  let maxSway = 0, maxShade = 0, maxProx = 0, maxPollen = 0;
  for (let i = 0; i < HZ * 90; i++) {
    wA.step();
    wB.step();
    for (const f of wA.flowers) {
      const sw = Math.hypot(f.swayX, f.swayY);
      if (sw > maxSway) maxSway = sw;
    }
    if (wA.listener.shade > maxShade) maxShade = wA.listener.shade;
    if (wA.listener.seedProx > maxProx) maxProx = wA.listener.seedProx;
    if (wA.pollens.length > maxPollen) maxPollen = wA.pollens.length;
  }

  assert.deepEqual(countsA, countsB, 'event counts must be deterministic');
  assert.equal(wA.flowers.length, wB.flowers.length);
  assert.ok(maxSway > 3.5, `flowers should visibly sway in wind (got ${maxSway.toFixed(2)})`);
  assert.ok(maxPollen > 0, 'gusts or stamens should lift real pollen motes');
  assert.ok(maxShade > 0.2, `ants should enter flower canopy shade (got ${maxShade.toFixed(2)})`);
  assert.ok(maxProx > 0.2, `ants should encounter seed proximity fields (got ${maxProx.toFixed(2)})`);
  assert.ok((countsA.step || 0) > 10, 'tactile steps should occur');
  assert.ok((countsA.root_pluck || 0) > 0, 'root plucks should occur');
  console.log('90s event counts:', countsA, { maxSway: +maxSway.toFixed(1), maxPollen, maxShade: +maxShade.toFixed(2) });
});

test('sound engine is deterministic, bounded, finite, and fast enough for realtime AudioWorklet', () => {
  const eventsA = [];
  const wA = new PetalWindWorld(421907, ev => eventsA.push(ev));
  const engA = new PetalWindSoundEngine(421907);
  const engB = new PetalWindSoundEngine(421907);

  const outLA = new Float32Array(BLOCK);
  const outRA = new Float32Array(BLOCK);
  const outLB = new Float32Array(BLOCK);
  const outRB = new Float32Array(BLOCK);

  const blocksPerTick = RATE / HZ / BLOCK; // 48000 / 60 / 128 = 6.25 -> handle via sample accumulator
  assert.ok(blocksPerTick > 0);

  let peak = 0, sq = 0, nSamples = 0, nanCount = 0;
  let sampleCarry = 0;
  const t0 = performance.now();
  const totalTicks = HZ * 25; // 25 seconds of audio

  for (let tick = 0; tick < totalTicks; tick++) {
    wA.step();
    const st = wA.audioState();
    engA.updateState(st);
    engB.updateState(st);
    for (const ev of eventsA) {
      engA.handleEvent(ev);
      engB.handleEvent(ev);
    }
    eventsA.length = 0;

    sampleCarry += RATE / HZ;
    while (sampleCarry >= BLOCK) {
      engA.renderBlock(outLA, outRA);
      engB.renderBlock(outLB, outRB);
      for (let i = 0; i < BLOCK; i++) {
        const a = outLA[i], b = outRA[i];
        if (!Number.isFinite(a) || !Number.isFinite(b)) nanCount++;
        if (tick < 60) {
          assert.equal(a, outLB[i], 'left channel must be bit-identical');
          assert.equal(b, outRB[i], 'right channel must be bit-identical');
        }
        const m = Math.max(Math.abs(a), Math.abs(b));
        if (m > peak) peak = m;
        sq += 0.5 * (a * a + b * b);
        nSamples++;
      }
      sampleCarry -= BLOCK;
    }
  }

  const elapsedMs = performance.now() - t0;
  const totalBlocks = nSamples / BLOCK;
  const msPerBlock = elapsedMs / totalBlocks;
  const rmsDb = 20 * Math.log10(Math.sqrt(sq / nSamples) + 1e-12);
  const peakDb = 20 * Math.log10(peak + 1e-12);

  console.log(`25s audio rendered in ${elapsedMs.toFixed(0)} ms (${msPerBlock.toFixed(3)} ms/block, budget 2.67 ms) | Peak ${peakDb.toFixed(2)} dBFS | RMS ${rmsDb.toFixed(2)} dBFS`);
  assert.equal(nanCount, 0, 'must never output NaN or Infinity');
  assert.ok(peak <= 0.90, `lookahead limiter ceiling -1 dBFS (~0.891), got ${peak.toFixed(4)}`);
  assert.ok(rmsDb > -48 && rmsDb < -8, `RMS should be audible and dynamic, got ${rmsDb.toFixed(1)} dBFS`);
  assert.ok(msPerBlock < 1.2, `realtime AudioWorklet budget exceeded: ${msPerBlock.toFixed(3)} ms/block`);
});

// One replay for every distinct response that reached living tissue after
// its own host had disappeared. Start all replays at the actual beginning.
import assert from 'node:assert/strict';
import { Earth } from '../../static/aftersoil/earth.js';
import { HZ } from '../../static/loam/world.js';
import { CELL } from '../../static/loam/soil.js';

const end = 960 * HZ, span = 15 * HZ;
const seeds = [2026, 317, 81, 5009];
const fmt = v => Number(v.toFixed(6));
const key = c => c.id + '/' + c.use;

// 'daughter' names the new travelling coat. Its parent is the source.
// A lifted seed is its own source. Keep the site too, since seeds can move.
function observe(earth, picks, after = -1) {
  earth.world.onChange = (kind, w, ant, site, seed) => {
    if (w.tick > after && kind !== 'land') {
      const source = kind === 'daughter' ? seed.parent : seed.id;
      picks.push({ tick: w.tick, ant: ant.id, site: site.id, source });
    }
  };
}

function reference(seed) {
  const earth = new Earth(seed);
  const entries = new Map(), picks = [];
  // Each frame advances two ticks. At index tick * n we can therefore
  // store exactly n pairs of coordinates before the next frame.
  const n = earth.world.ants.length, coords = new Float64Array((end + span + 2) * n);
  observe(earth, picks);
  while (earth.world.tick < end + span) {
    const f = earth.step();
    let j = f.tick * n;
    for (const a of f.ants) {
      coords[j++] = a.x;
      coords[j++] = a.y;
    }
    for (const r of f.transfers) {
      const { call } = r;
      if (!call.gone) continue;
      if (!entries.has(call)) {
        if (f.tick > end) continue;
        const living = new Set(earth.world.sites.filter(s => s.seed).map(s => s.id));
        entries.set(call, { tick: f.tick, call, living, first: r.amount, count: 0 });
      }
      entries.get(call).count++;
    }
  }
  return { n, coords, picks, entries: [...entries.values()] };
}

function firstPerAnt(picks, tick) {
  const out = new Map();
  for (const p of picks) {
    if (p.tick > tick && p.tick <= tick + span && !out.has(p.ant)) out.set(p.ant, p);
  }
  return out;
}

function intervene(seed, ref, { tick, call, living, first, count }, retained) {
  let adjusted = 0, when;
  const bed = new Earth(seed, { omit(r) {
    if (r.call.id !== call.id || r.call.use !== call.use) return false;
    if (!adjusted) {
      assert.equal(r.amount, first);
      when = bed.world.tick;
    }
    adjusted++;
    if (!retained) return true;
    // A transfer belongs to this replay only. Adjust the arriving pressure
    // without changing either endpoint, the delay, or the shared simulation.
    r.amount *= retained;
    return false;
  } });
  const picks = [];
  observe(bed, picks, tick);
  let max = 0, at = 0;
  const moved = new Set();
  while (bed.world.tick < tick + span) {
    const f = bed.step();
    if (f.tick < tick) continue;
    let j = f.tick * ref.n;
    for (const a of f.ants) {
      const dx = a.x - ref.coords[j++], dy = a.y - ref.coords[j++];
      const d2 = dx * dx + dy * dy;
      if (f.tick === tick) assert.equal(d2, 0);
      if (d2 >= CELL * CELL) {
        moved.add(a.id);
        if (!at) at = f.tick - tick;
      }
      max = Math.max(max, d2);
    }
  }
  assert.equal(when, tick);
  const live = firstPerAnt(ref.picks, tick), quiet = firstPerAnt(picks, tick);
  const changed = [];
  let pairs = 0;
  for (const [ant, a] of live) {
    const b = quiet.get(ant);
    if (!b || !living.has(a.site) || !living.has(b.site)) continue;
    pairs++;
    if (a.source !== b.source) changed.push(ant + '/' + a.source + '/' + b.source);
  }
  return { seed, reading: key(call), time: fmt(tick / HZ), age: fmt(call.age), ant: call.ant,
    receivers: count, adjusted, firstPressure: fmt(first), largestShift: fmt(Math.sqrt(max)),
    firstCell: at ? fmt(at / HZ) : '', moved: moved.size, paired: pairs, changed: changed.length,
    other: changed.filter(x => Number(x.split('/')[0]) !== call.ant).length, picks: changed.join(' ') };
}

const retained = Number(process.argv[3] ?? 0);
if (!(retained >= 0 && retained <= 1)) throw Error('Expected a fraction between zero and one');
const arg = process.argv[2] === 'all' ? 0 : Number(process.argv[2]);
if (process.argv[2] && process.argv[2] !== 'all' && !seeds.includes(arg)) throw Error('Unknown seed');
let header = true;
for (const seed of arg ? [arg] : seeds) {
  const ref = reference(seed);
  console.error(seed, ref.entries.length, 'connected returns');
  for (const entry of ref.entries) {
    const row = intervene(seed, ref, entry, retained);
    if (header) console.log(Object.keys(row).join(','));
    header = false;
    console.log(Object.values(row).join(','));
  }
}

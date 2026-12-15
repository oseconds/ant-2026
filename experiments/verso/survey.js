// Each row is one physical loading, including re-use of a pore by another
// seed. Counterfactual pressures below never re-enter a moving world.
import { Verso } from '../../static/verso/world.js';
import { MAX_GAP, bend } from '../../static/verso/skin.js';
import { HZ } from '../../static/loam/world.js';
import { FPS } from '../../static/understory/bed.js';

const seeds = [81, 317, 2026, 5009];
const places = ['actual', 'shorter', 'longer', 'constant', 'other'];
const fixed = x => Number(x.toFixed(7));

function compare(rows) {
  // Exchange delays only within one run. Every other load takes an equal
  // turn as donor, including loads with the same delay as the recipient.
  const delays = new Set([51]);
  for (const e of rows) {
    delays.add(e.ticks);
    delays.add(e.ticks - 12);
    delays.add(Math.min(MAX_GAP, e.ticks + 12));
  }
  for (const e of rows) {
    const energy = new Float64Array(MAX_GAP + 1);
    const { inputs: x, depth, ground } = e;
    e.raw = e.samples = 0;
    for (let i = Math.ceil(MAX_GAP * FPS / HZ); i < x.length; i++) {
      if (!ground[i]) continue;
      e.samples++;
      e.raw += x[i] ** 2;
      for (const g of delays) {
        const j = i - Math.floor(g / 2);
        const past = g % 2 ? (x[j] + x[j - 1]) / 2 : x[j];
        energy[g] += bend(x[i], past, depth[i]).felt ** 2;
      }
    }
    e.actual = energy[e.ticks];
    e.shorter = energy[e.ticks - 12];
    e.longer = energy[Math.min(MAX_GAP, e.ticks + 12)];
    e.constant = energy[51];
    e.other = rows.reduce((sum, r) => r === e ? sum : sum + energy[r.ticks], 0) / (rows.length - 1);
    delete e.inputs;
    delete e.depth;
    delete e.ground;
  }
}

function observe(seed) {
  const earth = new Verso(seed);
  const rows = [], byLoad = new Map(), vacant = new Set(), touched = new Set();
  let vacantGone = 0;
  while (earth.world.time < 960) {
    const f = earth.step();
    for (const a of f.answers) {
      if (a.receivers.length) continue;
      vacant.add(a);
      if (a.gone) vacantGone++;
    }
    for (const load of f.loads) {
      const a = load.answer;
      touched.add(a);
      const row = { seed, id: a.id, use: a.use, origin: a.seed, gone: Number(a.gone),
        fromAnt: a.from.ant, toAnt: a.to.ant, reader: a.ant, carrier: load.ant,
        coat: load.seed, ticks: load.ticks, time: f.time, age: a.age, waited: f.time - a.at,
        landFrame: '', distance: '', inputs: [], depth: [], ground: [] };
      rows.push(row);
      byLoad.set(load, row);
    }
    for (const [key, skin] of earth.skins) {
      const row = byLoad.get(skin.load), n = f.bodies.get(key);
      row.inputs.push(n.front);
      row.depth.push(n.film.depth);
      row.ground.push(Boolean(n.site));
      if (n.site && !row.landFrame) {
        const { x, y } = skin.load.answer.to;
        row.landFrame = f.time;
        row.distance = Math.hypot(x - n.x, y - n.y);
      }
    }
  }
  compare(rows);
  const sum = k => rows.reduce((v, e) => v + e[k], 0);
  const rates = places.map(k => fixed(sum(k) / sum('raw')));
  console.error([seed, vacant.size, vacantGone, touched.size, rows.length, sum('gone'),
    rows.filter(e => e.landFrame).length, rows.filter(e => e.ticks <= 54).length, sum('samples'), ...rates].join(','));
  return rows;
}

const arg = process.argv[2] && Number(process.argv[2]);
if (process.argv[2] && !seeds.includes(arg)) throw Error('Unknown world');
console.error(['seed','empty','emptyGone','distinctLifted','loads','gone','landed','ticksLE54','samples',...places].join(','));
let header = true;
for (const seed of arg ? [arg] : seeds) {
  for (const row of observe(seed)) {
    if (header) console.log(Object.keys(row).join(','));
    header = false;
    console.log(Object.values(row).map(v => typeof v === 'number' ? fixed(v) : v).join(','));
  }
}

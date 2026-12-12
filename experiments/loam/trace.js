// The first two worlds differ in mineral release from one abandoned site.
// The third reuses the first fruit draw for just one visit in the second world.
import { Loam, HZ } from '../../static/loam/world.js';
import { cell } from '../../static/loam/soil.js';
import { atTip } from '../../static/loam/root.js';

const site = (w, id) => w.sites.find(s => s.id === id);
const row = (tag, data) => console.log(tag, JSON.stringify(data));

function replay(condition, reuse) {
  const pair = [], transfers = [], choices = [], trace = [];
  const w = new Loam(2026, n => {
    if (n.kind !== 'root' || n.site !== 23 || Math.abs(n.open - 0.212) >= 0.005) return;
    const { crown, water, fruit } = site(w, 23).seed;
    pair.push({ t: n.at, ant: n.ant, hz: n.hz, amp: n.amp, open: n.open, anchor: n.anchor, crown, water, fruit });
  }, (kind, w, a, s, p) => {
    if ([6, 12, 26].includes(p.id) || s.id === 11) {
      transfers.push({ t: w.time, kind, ant: a.id, site: s.id, seed: p.id, parent: p.parent, open: p.open });
    }
  });
  if (condition !== 'baseline') w.returnFood = s => s.id !== 11;

  // Read the random stream at the visit itself. Always advance the stream
  // normally, even when replacing just that single draw.
  const visit = w.visit;
  w.visit = function (ant, s) {
    if (ant.id !== 6 || s.id !== 3 || w.time < 89 || w.time >= 90) return visit.call(w, ant, s);
    const chance = s.seed.fruit ** 3, random = ant.rand;
    let draw;
    ant.rand = () => {
      const u = random();
      if (draw !== undefined) return u;
      draw = reuse ?? u;
      return draw;
    };
    visit.call(w, ant, s);
    ant.rand = random;
    choices.push({ t: w.time, chance, draw, took: Boolean(ant.cargo) });
  };

  const samples = [70.6, 70.8, 77.6, 89, 91];
  while (w.tick < (condition === 'baseline' ? 222 : 92) * HZ) {
    w.step();
    if (!samples.includes(w.time)) continue;
    const donor = site(w, 11), recipient = site(w, 18);
    const tip = atTip(donor.arms[0]), arm = recipient.arms[4], other = atTip(arm);
    const source = cell(tip.x, tip.y), target = cell(other.x, other.y);
    const a = w.ants[5];
    trace.push({ t: w.time, source, target, food: w.soil.food[source], crown: recipient.seed.crown,
      direction: arm.theta, ant6: [a.x, a.y] });
  }
  if (condition === 'baseline') {
    for (const x of transfers) row('transfer', x);
    for (const x of pair) row('opening', x);
  }
  for (const x of trace) row(condition, x);
  row(condition + '-choice', choices[0]);
  return choices[0].draw;
}

const original = replay('baseline');
replay('withheld');
replay('withheld-matched', original);

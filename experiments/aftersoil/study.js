// Count distinct readings, not every recipient of a reading. In the three
// silent-return controls the ants must walk exactly the same paths.
import { createHash } from 'node:crypto';
import { Earth } from '../../static/aftersoil/earth.js';

const conditions = [[360, 1], [90, 0], [360, 0], [900, 0]];
const round = n => Math.round(100 * n) / 100;
function measure(seed, lifetime, returnGain) {
  const earth = new Earth(seed, { lifetime, returnGain });
  const trajectory = createHash('sha256');
  const xy = new Float64Array(earth.world.ants.length * 2);
  const family = new Map();
  earth.world.onChange = (kind, w, ant, site, p) => {
    if (kind === 'daughter') family.set(p.id, p.parent);
  };
  function depth(child, ancestor) {
    let steps = 0;
    while (child && child !== ancestor) {
      steps++;
      child = family.get(child);
    }
    return child ? steps : -1;
  }
  const ages = [], connected = new Set(), clear = new Set(), children = new Set();
  let gone = 0, other = 0, reverse = 0, greatest = 0;
  while (earth.world.time < 960) {
    const f = earth.step();
    for (const ant of f.ants) {
      xy[2 * ant.id - 2] = ant.x;
      xy[2 * ant.id - 1] = ant.y;
    }
    trajectory.update(xy);
    for (const call of f.answers) {
      ages.push(call.age);
      if (call.gone) gone++;
      if (call.from.at > call.to.at) reverse++;
      if (call.from.ant !== call.ant && call.to.ant !== call.ant) other++;
    }
    for (const r of f.transfers) {
      connected.add(r.call);
      if (!r.call.gone) continue;
      clear.add(r.call);
      const generations = depth(r.seed, r.call.seed);
      if (generations > 0) {
        greatest = Math.max(greatest, generations);
        children.add(r.call);
      }
    }
  }
  ages.sort((a, b) => a - b);
  const quantile = q => round(ages[Math.round(q * (ages.length - 1))]);
  return { seed, lifetime, returnGain, answers: ages.length, gone, other, reverse,
    p50: quantile(0.5), p95: quantile(0.95), oldest: quantile(1),
    over300: ages.filter(t => t > 300).length, connected: connected.size,
    goneConnected: clear.size, goneDescendant: children.size, generations: greatest,
    path: trajectory.digest('hex').slice(0, 16) };
}

let header = true;
for (const seed of [2026, 317, 81, 5009]) {
  const paths = new Set();
  for (const [lifetime, gain] of conditions) {
    const row = measure(seed, lifetime, gain);
    if (!gain) paths.add(row.path);
    if (header) console.log(Object.keys(row).join(','));
    header = false;
    console.log(Object.values(row).join(','));
  }
  if (paths.size !== 1) throw Error('Listening changed a silent trajectory');
}

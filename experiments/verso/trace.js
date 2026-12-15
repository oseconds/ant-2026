// Reconstruct the two paths from the first touch. Also check the embedded
// world state in each close view against a fresh replay from empty ground.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Verso } from '../../static/verso/world.js';
import { restore } from '../../static/verso/resume.js';
import { views } from '../../static/verso/views.js';
import { LIFE } from '../../static/aftersoil/paper.js';

const folder = process.argv[2] || 'dist';
const events = [];
for (const [name, link, key, site, when] of [['near', 180, 71, 138, 30738], ['across', 794, 81, 198, 40190]]) {
  const { seed, start } = views[name];
  const html = await readFile(join(folder, 'silk-verso-' + name + '.html'), 'utf8');
  const saved = restore(html.split('id="checkpoint">')[1].split('</script>')[0]);
  assert.equal(saved.world.time, start - LIFE);
  const v = new Verso(seed), w = v.world;
  const add = (action, time, ant, id, x, y, film) => events.push([seed, action, time, ant, id, x, y,
    film?.front, film?.back, film?.felt]);
  const change = [], parents = new Map();
  w.onChange = (kind, world, ant, s, p) => {
    parents.set(p.id, p.parent);
    change.push([kind, world.time, ant.id, p.id, s.x, s.y]);
  };
  let answer;
  while (w.time < 685) {
    const f = v.step();
    if (w.time > start - LIFE) {
      const g = saved.step();
      assert.equal(g.tick, f.tick);
      assert.deepEqual(f.ants, g.ants);
      assert.equal(f.bodies.size, g.bodies.size);
      for (const [k, n] of f.bodies) {
        assert.equal(n.front, g.bodies.get(k).front);
        assert.deepEqual(n.film, g.bodies.get(k).film);
      }
    }
    for (const load of f.loads) if (load.seed === key && load.answer.id === link) {
      answer = load.answer;
      const { from, to, start, at, ant, seed: old } = answer;
      assert.ok(answer.gone && !answer.receivers.length);
      for (const p of [from, to]) add('write', p.at, p.ant, old, p.x, p.y);
      add('read', start, ant, old, from.x, from.y);
      add('vacant', at, null, old, to.x, to.y);
      add('brush', f.time, load.ant, key, load.x, load.y);
    }
    if (f.sites.get(site)?.key === key && Math.abs(f.time - when / 60) < 11) {
      for (const q of f.notes) if (q.site === site && ['fibre', 'root'].includes(q.kind)) {
        add(q.kind, q.at, q.ant, key, q.x, q.y);
      }
      if (f.tick === when || (name === 'across' && f.tick === when + 600)) {
        const n = f.bodies.get(key);
        add('compare', f.time, null, key, n.x, n.y, n.film);
      }
    }
  }
  const family = n => n ? [n, ...family(parents.get(n))] : [];
  console.error(name, 'original', family(answer.seed), 'carrier', family(key), 'matched until', w.time);
  for (const e of change) {
    const [kind, time, , id] = e;
    if (time < answer.from.at - 5) continue;
    if (id === key || parents.get(id) === key || parents.get(id) === answer.seed && kind === 'daughter') {
      events.push([seed, ...e]);
    }
  }
}
console.log('world,event,time,ant,seed,x,y,front,back,felt');
for (const e of events.sort((a, b) => a[0] - b[0] || a[2] - b[2])) {
  console.log(Array.from({ length: 10 }, (_, k) => typeof e[k] === 'number' ? +e[k].toFixed(8) : e[k]).join(','));
}

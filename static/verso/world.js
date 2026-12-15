import { Earth } from '../aftersoil/earth.js';
import { FPS, response } from '../understory/bed.js';
import { HZ } from '../loam/world.js';
import { Skin } from './skin.js';

const overlap = (n, p) => Math.max(0, 1 - ((n.x - p.x) ** 2 + (n.y - p.y) ** 2) / 64);

// When an answer reaches no living root, one soil cell can hold its wet
// impression. Only a moving coat in jaws can lift pigment from that spot.
export class Verso extends Earth {
  constructor(seed = 2026, { retime, listen = true } = {}) {
    super(seed);
    this.pores = new Map();
    this.skins = new Map();
    this.retime = retime;
    const direct = this.world.sense;
    if (listen) this.world.sense = (ant, site) => {
      const bare = direct(ant, site);
      const film = this.sites.get(site.id)?.film;
      // The exposed area still feels fast 60 Hz impacts. The covered
      // area bends to the same 30 Hz pressure field that we hear.
      return film ? (1 - film.depth) * bare + Math.abs(film.strain) : bare;
    };
  }

  settle(f) {
    const { water, pores } = this.world.soil;
    if (f.tick % 12 === 0) {
      for (const [i, p] of this.pores) {
        p.mass *= Math.exp(-12 / HZ * (0.5 + water[i] + pores[i]) / 78);
        if (p.mass < 0.001) this.pores.delete(i);
      }
    }
    for (const answer of f.answers) {
      if (answer.receivers.length) continue;
      const i = answer.to.i;
      if (answer.amp <= (this.pores.get(i)?.mass ?? 0)) continue;
      this.pores.set(i, { answer, mass: answer.amp });
    }
  }

  brush(n, f) {
    let skin = this.skins.get(n.key);
    if (!skin) {
      let source, best = 0.035;
      for (const p of this.pores.values()) {
        const wet = overlap(n, p.answer.to) * p.mass;
        if (wet <= best) continue;
        best = wet;
        source = p;
      }
      if (!source) return;
      const { answer } = source;
      const ticks = Math.round(Math.abs(answer.from.at - answer.to.at) * HZ);
      const load = { tick: f.tick, seed: n.key, ant: n.carrier, x: n.x, y: n.y, ticks, answer };
      skin = new Skin(load, this.retime?.(load) ?? ticks);
      this.skins.set(n.key, skin);
      f.loads.push(load);
    }
    // One coat, one impression. A different interval must wait until
    // this one wears away. Anything lifted is lost from the soil.
    const { answer } = skin.load, p = this.pores.get(answer.to.i);
    if (p?.answer !== answer) return;
    const amount = p.mass * (1 - Math.exp(-11 * overlap(n, answer.to) / FPS));
    skin.mass += amount;
    p.mass -= amount;
  }

  step() {
    const f = super.step();
    f.loads = [];
    this.settle(f);
    for (const [key, skin] of this.skins) {
      const n = f.bodies.get(key);
      if (n) skin.mass *= Math.exp(-(0.52 + n.wet) / (68 * FPS));
      // A lifted seed keeps its coat. A newly formed daughter has its own.
      if (!n || skin.mass < 0.001) this.skins.delete(key);
    }
    for (const n of f.bodies.values()) if (n.carrier) {
      this.brush(n, f);
      n.front = response(n.energy);
    }
    for (const site of this.world.sites) {
      const n = f.sites.get(site.id);
      n.front = site.tremor + response(n.shared);
    }
    for (const [key, skin] of this.skins) {
      const n = f.bodies.get(key);
      n.film = skin.press(n.front);
    }
    return f;
  }
}

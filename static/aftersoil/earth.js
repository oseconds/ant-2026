// The medium remembers a relation. No waveform or ant trajectory is kept.
import { Bed } from '../understory/bed.js';
import { cell } from '../loam/soil.js';
import { HZ } from '../loam/world.js';
import { touched } from '../loam/root.js';

const distance2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const atEnd = (note, body) => ({
  at: note.at, ant: note.ant, x: note.x, y: note.y, i: cell(note.x, note.y),
  force: note.amp, s: note.s, string: note.hz, body: body.hz
});

export class Earth extends Bed {
  constructor(seed = 2026, { lifetime = 360, returnGain = 1, omit } = {}) {
    super(seed, { feedback: true });
    this.lifetime = lifetime;
    this.returnGain = returnGain;
    this.omit = omit;
    this.records = new Set();
    this.index = new Map();
    this.last = new Map();
    this.travel = [];
    this.incoming = [];
    this.number = 0;
  }

  forget(link) {
    this.records.delete(link);
    for (const end of [link.a, link.b]) {
      const slot = this.index.get(end.i);
      slot.delete(link);
      if (!slot.size) this.index.delete(end.i);
    }
  }

  write(note, body) {
    if (!body || body.empty) return;
    const b = atEnd(note, body), a = this.last.get(note.site);
    this.last.set(note.site, b);
    if (!a || a.ant === b.ant || b.at - a.at > 4.5 || distance2(a, b) < 24 ** 2) return;
    const gap = b.at - a.at;
    const strength = Math.min(1, 1.8 * Math.sqrt(a.force * b.force)) * Math.exp(-gap / 6);
    const link = { id: ++this.number, site: note.site, seed: body.key, a, b, gap,
      strength, next: b.at, uses: 0 };
    // Both ends must survive. A new impression may displace an older one.
    const replaced = new Set();
    for (const end of [a, b]) {
      const slot = this.index.get(end.i);
      if (slot?.size !== 2) continue;
      const [one, two] = slot;
      const weak = one.strength <= two.strength ? one : two;
      if (weak.strength > strength) return;
      replaced.add(weak);
    }
    for (const old of replaced) this.forget(old);
    for (const end of [a, b]) {
      if (!this.index.has(end.i)) this.index.set(end.i, new Set());
      this.index.get(end.i).add(link);
    }
    this.records.add(link);
  }

  weather(water, pores) {
    for (const link of this.records) {
      const i = link.a.i, j = link.b.i;
      const wash = 0.48 + 0.51 * (water[i] + water[j]) + 0.78 * (pores[i] + pores[j]);
      link.strength *= Math.exp(-12 / HZ * wash / this.lifetime);
      if (link.strength < 0.025) this.forget(link);
    }
    for (const [id, end] of this.last) if (this.world.time - end.at > 4.5) this.last.delete(id);
  }

  read(p, f, soil) {
    const slot = this.index.get(p.i);
    if (!slot) return;
    let best, gain = 0.028;
    for (const link of slot) {
      if (p.at < link.next) continue;
      const host = f.sites.get(link.site);
      if (host && !host.empty) continue;
      const from = link.a.i === p.i ? link.a : link.b;
      const proximity = 1 - distance2(p, from) / 49;
      if (proximity <= 0) continue;
      const freed = 1 - (host?.remains ?? 0);
      const force = proximity * freed ** 3 * link.strength;
      if (force > gain) {
        best = link;
        gain = force;
      }
    }
    if (!best) return;
    const { a, b, id, seed, site, gap } = best;
    const [from, to] = a.i === p.i ? [a, b] : [b, a];
    const wet = soil.water[p.i];
    const foot = f.ants[p.ant - 1];
    const amp = Math.sqrt(gain) * (0.77 + 0.18 * foot.load + 0.25 * foot.hard);
    const call = { id, seed, site, from, to, ant: p.ant, start: p.at, at: p.at + gap,
      amp, age: p.at - b.at, gone: !f.sites.has(site), use: ++best.uses, wet };
    f.calls.push(call);
    this.travel.push(call);
    // The interval of the two builders survives even when crossed backwards.
    best.next = call.at + 1.4;
    best.strength *= 0.73 - 0.32 * wet;
  }

  arrive(call, f, soil) {
    const p = call.to, wet = soil.water[p.i];
    const receivers = [];
    for (const s of this.world.sites) {
      if (!s.seed || s.id === call.site) continue;
      const hit = touched(s, p.x, p.y, 8);
      if (!hit) continue;
      const body = f.sites.get(s.id);
      const harmonic = Math.log2(body.hz / p.body);
      const match = 1 / (1 + 38 * (harmonic - Math.round(harmonic)) ** 2);
      const weight = hit.contact * (0.28 + 0.72 * match);
      const at = call.at + hit.s / (151 + 92 * wet + 55 * s.anchor);
      receivers.push({ site: s.id, seed: body.key, at, weight });
    }
    const share = Math.max(1, receivers.reduce((sum, r) => sum + r.weight, 0));
    const power = call.amp ** 2 * (0.19 + 0.43 * wet);
    const answer = { ...call, wet, receivers };
    f.answers.push(answer);
    for (const r of receivers) {
      this.incoming.push({ call, at: r.at, seed: r.seed, site: r.site, amount: power * r.weight / share });
    }
  }

  step() {
    const f = super.step();
    const { prints, soil } = this.world;
    f.calls = [];
    f.answers = [];
    f.transfers = [];
    if (f.tick % 12 === 0) this.weather(soil.water, soil.pores);
    for (const note of f.notes) if (note.kind === 'fibre') this.write(note, f.sites.get(note.site));
    // The two most recent 60 Hz ticks, including steps too soft for a note.
    let j = prints.length;
    while (j && Math.round(prints[j - 1].at * HZ) > f.tick - 2) j--;
    for (; j < prints.length; j++) this.read(prints[j], f, soil);
    this.travel = this.travel.filter(call => {
      if (call.at > f.time + 1e-9) return true;
      this.arrive(call, f, soil);
      return false;
    });
    this.incoming = this.incoming.filter(r => {
      if (r.at > f.time + 1e-9) return true;
      const n = f.sites.get(r.site);
      if (n?.key === r.seed && !this.omit?.(r)) {
        const amount = r.amount * this.returnGain;
        n.shared += amount;
        n.energy += amount;
        f.transfers.push({ ...r, amount });
      }
      return false;
    });
    return f;
  }
}

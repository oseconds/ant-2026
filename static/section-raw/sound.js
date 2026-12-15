// RawSlideSoundEngine — Unquantized, physical/electro-acoustic 48 kHz contraption.
// ZERO musical scales, ZERO chord progressions, ZERO ambient pads or concert reverb!
//
// 4 raw physical sound mechanisms taped to a backlit hanji microscope slide:
//   1. Karplus-Strong Root Waveguides: exact pitch from physical `armLen` & `wet`,
//      comb-plucked at contact position `pos`, or scraped continuously (`drag`).
//   2. Nonlinear Stick-Slip Flower Network + Real Audio-Rate Inter-Flower Feedback:
//      each bloom has 2 inharmonic physical modes (`size`, `petals`, `open`, `wet`);
//      crawling ants drive a real stick-slip friction curve (dry scratch -> sudden
//      catching howl -> slip!), AND nearby flowers exchange real delayed audio samples
//      across their geometric distance bridge (can spontaneously self-oscillate,
//      beat microtonally, stutter, or growl!).
//   3. Chitin Stridulation Ratchets & Dry/Wet Paper-Slide Contact Foley:
//      multi-pulse insect stridulation combs, mandible tug creaks, sandy dry steps,
//      visceral fibrous root-tear rips + sub-100 Hz slide thumps.
//   4. Contact-Mic Slide Diaphragm & Unstable Surface Strip:
//      true stereo acoustic propagation delay across the hanji sheet, tiny crisp
//      specimen-box reflections, and a short 1.83s / 2.61s magnetic/scratched strip
//      whose playback speed physically wobbles whenever `state.shock` bumps the slide!

import { WIDTH, clamp, randomStream } from '../silk/world.js';

export const RATE = 48000;
export const BLOCK = 1600; // 30 Hz
const TAU = Math.PI * 2;
const pole = hz => 1 - Math.exp((-TAU * clamp(hz, 4, 19000)) / RATE);

function panGains(x) {
  const u = clamp(x / WIDTH, 0.04, 0.96);
  const a = (0.04 + 0.92 * u) * Math.PI * 0.5;
  return [Math.cos(a), Math.sin(a)];
}

// ============================================================================
// 1. Physical Karplus-Strong Root String Waveguide (Unquantized!)
// ============================================================================
class RootString {
  constructor() {
    this.buf = new Float32Array(1200); // down to 40 Hz
    this.active = false;
    this.key = '';
    this.len = 200;
    this.w = 0;
    this.lp = 0;
    this.hp = 0;
    this.damp = 0.992;
    this.lpK = 0.45;
    this.hpK = pole(48);
    this.gL = 0.7;
    this.gR = 0.7;
    this.age = 0;
    this.maxAge = RATE * 2;
    this.bend = 0;
    this.rand = randomStream(4109);
  }

  excite({ key, armLen, pos, wet, spent, amp, x, isDrag = false, seed = 1 }) {
    this.rand = randomStream(seed);
    // Physical string pitch directly from root pixel length & soil dryness tension!
    // Short dry root (~20 px) -> ~650-980 Hz taut wire; long wet root (~155 px) -> ~68-105 Hz low rubbery thrum!
    const dryTension = 0.68 + 0.66 * (1 - clamp(wet, 0, 1)) + (spent ? 0.14 : 0);
    const hz = clamp((2350 / Math.pow(Math.max(8, armLen) + 9, 0.78)) * dryTension, 52, 1900);
    const targetLen = clamp(RATE / hz, 24, this.buf.length - 4);
    const [gL, gR] = panGains(x);
    this.gL = gL;
    this.gR = gR;

    if (!this.active || this.key !== key) {
      this.buf.fill(0);
      this.lp = 0;
      this.hp = 0;
      this.w = 0;
      this.key = key;
    }
    this.len = targetLen;
    this.active = true;
    this.age = 0;
    this.maxAge = Math.round(RATE * (isDrag ? 0.9 : 1.1 + 1.4 * (1 - wet)));
    this.damp = isDrag ? 0.986 : clamp(0.9915 - 0.011 * wet - (spent ? 0.005 : 0), 0.968, 0.9955);
    this.lpK = clamp(0.18 + 0.62 * (1 - wet) + (spent ? 0.14 : 0), 0.12, 0.88);
    this.bend = wet * 0.035; // wet soggy root sags slightly in pitch right after pluck!

    // Fill excitation combed by exact pluck position `pos` along the root arm!
    const nLen = Math.floor(this.len);
    const comb = Math.max(2, Math.floor(nLen * clamp(pos, 0.08, 0.92)));
    const exc = new Float32Array(nLen);
    let smooth = 0;
    const excK = clamp(0.28 + 0.58 * (1 - wet), 0.2, 0.9);
    for (let i = 0; i < nLen; i++) {
      const z = (this.rand() - 0.5) * 2;
      smooth += excK * (z - smooth);
      exc[i] = smooth;
    }
    const gain = clamp(amp * (isDrag ? 0.24 : 0.44), 0.04, 0.62);
    const B = this.buf.length;
    for (let i = 0; i < nLen; i++) {
      const c = i >= comb ? exc[i] - 0.82 * exc[i - comb] : exc[i];
      // Write directly into the active delay window [w - nLen .. w - 1] so sample 0 rings immediately!
      const idx = (this.w - nLen + i + B) % B;
      this.buf[idx] = Math.tanh(this.buf[idx] + c * gain);
    }
  }

  render(l, r, stripL, stripR, start = 0) {
    if (!this.active) return;
    const { buf, gL, gR, damp, lpK, hpK } = this;
    const B = buf.length;
    let peak = 0;

    for (let i = start; i < BLOCK; i++) {
      this.age++;
      const curLen = clamp(this.len * (1 + this.bend * Math.exp(-this.age / 2400)), 22, B - 3);
      let rp = this.w - curLen;
      if (rp < 0) rp += B;
      const i0 = Math.floor(rp);
      const i1 = i0 + 1 === B ? 0 : i0 + 1;
      const f = rp - i0;
      const s = buf[i0] + f * (buf[i1] - buf[i0]);

      this.lp += lpK * (s - this.lp);
      this.hp += hpK * (this.lp - this.hp);
      const y = (this.lp - this.hp) * damp;
      buf[this.w] = Math.tanh(y * 1.04);
      if (++this.w === B) this.w = 0;

      const out = y * 0.62;
      if (Math.abs(out) > peak) peak = Math.abs(out);
      l[i] += out * gL;
      r[i] += out * gR;
      stripL[i] += out * gL * 0.22;
      stripR[i] += out * gR * 0.22;
    }
    if (this.age > this.maxAge || (this.age > Math.max(600, this.len * 2) && peak < 0.00018)) {
      this.active = false;
    }
  }
}

// ============================================================================
// 2. Nonlinear Stick-Slip Flower Resonators + Audio-Rate Cross-Flower Feedback!
// ============================================================================
const INHARMONIC_BY_PETALS = [1.593, 1.718, 2.136, 2.295, 2.414, 2.653, 2.812];

class FlowerNetwork {
  constructor(maxFlowers = 8) {
    this.slots = Array.from({ length: maxFlowers }, (_, i) => ({
      id: 0,
      alive: false,
      x: WIDTH * 0.5,
      gL: 0.7,
      gR: 0.7,
      // 2 coupled physical resonant modes (state-variable / damped spring resonators)
      y1: 0, v1: 0, w1: 0.02, r1: 0.999,
      y2: 0, v2: 0, w2: 0.045, r2: 0.998,
      fatigue: 0, // physical membrane relaxation: sustained feedback fatigues & collapses naturally!
      scrapeSpeed: 0,
      scrapeLoad: 0,
      wet: 0.5,
      open: 0.5,
      ring: new Float32Array(640), // real audio delay ring for cross-flower feedback!
      rw: 0,
      airLp: 0,
      rand: randomStream(7703 + i * 919),
    }));
    this.couplings = [];
  }

  whack(ev) {
    const slot = this.slots.find(s => s.id === ev.site && s.alive);
    if (!slot) return;
    // Physical impulse entering both membrane modes
    const kick = clamp(ev.amp * 0.34, 0.04, 0.55);
    slot.v1 += kick * 0.85;
    slot.v2 += kick * (0.45 + 0.55 * (1 - ev.wet));
  }

  snap(ev) {
    const slot = this.slots.find(s => s.id === ev.site && s.alive);
    if (!slot) return;
    slot.v2 += clamp(ev.amp * 0.55, 0.1, 0.7);
    slot.v1 -= clamp(ev.amp * 0.25, 0.05, 0.35);
  }

  update(flowers, couplings) {
    const active = flowers
      .slice()
      .sort((a, b) => (b.scrapeLoad + b.feedback + b.tremor + b.open * 0.3) - (a.scrapeLoad + a.feedback + a.tremor + a.open * 0.3))
      .slice(0, this.slots.length);

    const ids = new Set(active.map(f => f.id));
    for (const s of this.slots) {
      if (!ids.has(s.id)) {
        s.scrapeSpeed = 0;
        s.scrapeLoad = 0;
        if (Math.abs(s.y1) + Math.abs(s.y2) < 1e-4) s.alive = false;
      }
    }

    for (const f of active) {
      let s = this.slots.find(sl => sl.id === f.id && sl.alive);
      if (!s) {
        s = this.slots.find(sl => !sl.alive) || this.slots[0];
        s.id = f.id;
        s.alive = true;
        s.y1 = s.v1 = s.y2 = s.v2 = 0;
        s.fatigue = 0;
        s.ring.fill(0);
      }
      s.x = f.x;
      const [gL, gR] = panGains(f.x);
      s.gL = gL;
      s.gR = gR;
      s.wet = f.wet;
      s.open = f.open;
      s.scrapeSpeed = f.scrapeSpeed;
      s.scrapeLoad = f.scrapeLoad;

      // COMPLETELY UNQUANTIZED physical membrane frequencies from real flower geometry & dryness!
      const dryBoost = 0.78 + 0.58 * (1 - clamp(f.wet, 0, 1));
      const f1 = clamp((9200 / (f.size + 18)) * (0.76 + 0.34 * f.stiffness) * dryBoost * (1.14 - 0.26 * f.open), 85, 880);
      const ratio = INHARMONIC_BY_PETALS[(f.petals - 5 + 70) % INHARMONIC_BY_PETALS.length];
      const f2 = clamp(f1 * ratio * (0.94 + 0.14 * (1 - f.wet)), 180, 3200);

      const tw1 = (TAU * f1) / RATE;
      const tw2 = (TAU * f2) / RATE;
      s.w1 += 0.12 * (tw1 - s.w1);
      s.w2 += 0.12 * (tw2 - s.w2);

      // Dry crisp papery bloom rings much longer than wet soggy bloom!
      s.r1 = clamp(0.99945 - 0.00055 * f.wet, 0.9984, 0.99962);
      s.r2 = clamp(0.99905 - 0.00085 * f.wet, 0.9974, 0.99938);
    }

    // Map geometric flower couplings to live slot indices + acoustic propagation delay samples!
    this.couplings = [];
    for (const c of couplings) {
      const ia = this.slots.findIndex(sl => sl.alive && sl.id === c.a);
      const ib = this.slots.findIndex(sl => sl.alive && sl.id === c.b);
      if (ia >= 0 && ib >= 0) {
        const delay = clamp(Math.round(c.dist * 1.55), 20, 620);
        // Edge-of-chaos bridge gain: ignites wild surging feedback & sidebands, then collapses under fatigue!
        this.couplings.push({ ia, ib, delay, gain: c.gain * 0.0155, fm: c.gain * 0.065 });
      }
    }
  }

  render(l, r, stripL, stripR) {
    const slots = this.slots;
    const couples = this.couplings;
    const RLEN = 640;

    for (let i = 0; i < BLOCK; i++) {
      // 1. Real audio-rate cross-flower feedback + physical stiffness cross-modulation!
      for (let c = 0; c < couples.length; c++) {
        const { ia, ib, delay, gain, fm } = couples[c];
        const a = slots[ia], b = slots[ib];
        let ra = a.rw - delay; if (ra < 0) ra += RLEN;
        let rb = b.rw - delay; if (rb < 0) rb += RLEN;
        const sigA = a.ring[ra];
        const sigB = b.ring[rb];
        const nlA = Math.tanh(sigA * 2.2) - 0.14 * sigA * sigA;
        const nlB = Math.tanh(sigB * 2.2) - 0.14 * sigB * sigB;
        const effA = gain * (1 - 0.72 * b.fatigue);
        const effB = gain * (1 - 0.72 * a.fatigue);
        b.v1 += nlA * effA + nlA * b.y2 * fm * 0.045;
        b.v2 += nlA * effA * 0.85 - nlA * b.y1 * fm * 0.07;
        a.v1 += nlB * effB + nlB * a.y2 * fm * 0.045;
        a.v2 += nlB * effB * 0.85 - nlB * a.y1 * fm * 0.07;
      }

      // 2. Advance every active physical flower resonator + erratic stick-slip + membrane fatigue!
      for (let j = 0; j < slots.length; j++) {
        const s = slots[j];
        if (!s.alive) continue;

        // Membrane fatigue builds during loud sustained vibration & recovers when quiet!
        const energy = Math.abs(s.y1) + Math.abs(s.y2);
        if (energy > 0.24) {
          s.fatigue = clamp(s.fatigue + 0.000014 * (energy - 0.20), 0, 1);
        } else {
          s.fatigue = Math.max(0, s.fatigue - 0.0000055);
        }

        let drive1 = 0;
        let drive2 = 0;

        if (s.scrapeLoad > 0.01) {
          const z = (s.rand() - 0.5) * 2;
          s.airLp += (0.16 + 0.42 * (1 - s.wet)) * (z - s.airLp);

          // Unstable stick-slip catch/slip: crisp papery brushing suddenly catching into fragile squeak/resonance!
          const vBow = clamp(s.scrapeSpeed * 0.44, 0.04, 0.95);
          const vRel = vBow - (s.v1 * 2.3 + s.v2 * 1.2);
          const grip = (2.1 + 3.2 * (1 - s.wet)) * (1 - 0.55 * s.fatigue);
          const slipForce = (vRel * grip) / (1 + 10.5 * vRel * vRel);
          const grit = s.airLp * (0.0042 + 0.0068 * (1 - s.wet)) * s.scrapeLoad;
          const pressure = clamp(s.scrapeLoad * 0.0048, 0, 0.013);
          drive1 += slipForce * pressure + grit * 0.48;
          drive2 += slipForce * pressure * 0.72 + grit * 0.95;
        }

        // Fatigue slightly relaxes membrane tension (eerie downward groan as feedback collapses!) & increases damping!
        const relax = 1 - 0.09 * s.fatigue;
        const r1Eff = s.r1 - 0.0022 * s.fatigue;
        const r2Eff = s.r2 - 0.0028 * s.fatigue;

        const nlStiff1 = (1 + 0.22 * s.y1 * s.y1) * relax;
        s.v1 = (s.v1 - (s.w1 * s.w1 * nlStiff1) * s.y1 + drive1) * r1Eff;
        s.y1 += s.v1;

        const nlStiff2 = (1 + 0.16 * s.y2 * s.y2) * relax;
        s.v2 = (s.v2 - (s.w2 * s.w2 * nlStiff2) * s.y2 + drive2 + 0.0012 * s.y1 * s.y1) * r2Eff;
        s.y2 += s.v2;

        if (Math.abs(s.y1) > 1.05) { s.y1 = Math.tanh(s.y1 * 0.82) * 1.05; s.v1 *= 0.82; }
        if (Math.abs(s.y2) > 0.90) { s.y2 = Math.tanh(s.y2 * 0.82) * 0.90; s.v2 *= 0.82; }

        const out = Math.tanh((s.y1 * 0.52 + s.y2 * 0.48) * 1.15) * 0.185;
        s.ring[s.rw] = out;
        if (++s.rw === RLEN) s.rw = 0;

        l[i] += out * s.gL;
        r[i] += out * s.gR;
        stripL[i] += out * s.gL * 0.22;
        stripR[i] += out * s.gR * 0.22;
      }
    }
  }
}

// ============================================================================
// 3. Raw Bio-Foley & Chitin Stridulation Ratchets
// ============================================================================
class RawImpulseVoice {
  // kind: 'strid' | 'step' | 'husk' | 'tear' | 'tug_snap' | 'drop' | 'snap'
  constructor({ kind, x, amp, wet = 0.4, grain = 0.5, size = 1.0, anchor = 0.5, pulses = 7, tug = false, start = 0, seed = 1 }) {
    this.kind = kind;
    this.start = clamp(start | 0, 0, BLOCK - 1);
    const [gL, gR] = panGains(x);
    this.gL = gL;
    this.gR = gR;
    this.amp = amp;
    this.wet = wet;
    this.age = 0;
    this.rand = randomStream(seed);

    this.bp1 = 0;
    this.bp2 = 0;
    this.lp = 0;
    this.hp = 0;
    this.subP = 0;
    this.subAmp = 0;

    if (kind === 'strid') {
      // Real ant stridulation file: comb train of crisp chitin micro-clicks!
      const baseGap = Math.round((0.0045 + 0.009 * this.rand()) * RATE);
      const count = clamp(pulses | 0, 4, 16);
      this.clicks = [];
      let t = 0;
      const accel = 0.92 + 0.16 * this.rand();
      let gap = baseGap;
      for (let k = 0; k < count; k++) {
        this.clicks.push(Math.round(t));
        t += gap;
        gap = Math.max(140, gap * accel);
      }
      this.clickIdx = 0;
      this.totalS = Math.round(t + 0.03 * RATE);
      // Smaller ant -> sharper higher chitin resonance; larger ant -> deeper woody click!
      const hz = clamp(3200 / (0.55 + 0.65 * size) * (0.85 + 0.3 * this.rand()), 1100, 5200);
      this.f = (TAU * hz) / RATE;
      this.q = 0.14;
      this.stripSend = 0.25;
    } else if (kind === 'tear') {
      // Visceral fibrous root-tear rip + microscope-slide low sub-thump!
      this.totalS = Math.round((0.14 + 0.18 * anchor) * RATE);
      this.f = (TAU * (950 + 1800 * (1 - wet))) / RATE;
      this.q = 0.45;
      this.subHz = 48 + 32 * (1 - anchor);
      this.subAmp = 0.42 * (0.4 + 0.6 * anchor);
      this.stripSend = 0.42;
    } else if (kind === 'husk' || kind === 'tug_snap') {
      // Dry striped seed-husk scraping or snapping over paper grain
      this.totalS = Math.round((kind === 'tug_snap' ? 0.085 : tug ? 0.065 : 0.048) * RATE);
      this.f = (TAU * (1100 + 2100 * grain * (1 - wet * 0.5))) / RATE;
      this.q = kind === 'tug_snap' ? 0.18 : 0.32;
      this.stripSend = kind === 'tug_snap' ? 0.28 : 0.08;
    } else if (kind === 'rattle') {
      // Hollow striped seed-pod rattling in an ant's mandibles when jolted!
      const count = 3 + Math.floor(this.rand() * 4);
      this.clicks = [];
      let t = 0;
      for (let k = 0; k < count; k++) {
        this.clicks.push(Math.round(t));
        t += (0.009 + 0.016 * this.rand()) * RATE;
      }
      this.clickIdx = 0;
      this.totalS = Math.round(t + 0.035 * RATE);
      const hz = clamp(1650 * (40 / Math.max(20, size)) * (0.85 + 0.35 * this.rand()), 720, 3200);
      this.f = (TAU * hz) / RATE;
      this.q = 0.16;
      this.stripSend = 0.22;
    } else if (kind === 'snap') {
      // Dried brittle petal / paper micro-crack
      this.totalS = Math.round(0.055 * RATE);
      this.f = (TAU * (2400 + 2600 * this.rand())) / RATE;
      this.q = 0.16;
      this.stripSend = 0.30;
    } else if (kind === 'drop') {
      // Seed thudding softly onto damp/dry paper
      this.totalS = Math.round(0.095 * RATE);
      this.f = (TAU * (260 + 480 * (1 - wet))) / RATE;
      this.q = 0.24;
      this.subHz = 95 + 60 * (1 - wet);
      this.subAmp = 0.18;
      this.stripSend = 0.16;
    } else {
      // 'step': crisp dry grain tick or muted sticky wet tap
      this.totalS = Math.round((0.014 + 0.018 * (1 - wet)) * RATE);
      this.f = (TAU * (1350 + 3400 * (1 - wet * 0.72))) / RATE;
      this.q = 0.38;
      this.stripSend = 0.0;
    }
    this.env = 1;
    this.dec = Math.exp(-3.4 / Math.max(60, this.totalS));
  }

  render(l, r, stripL, stripR) {
    const i0 = this.start;
    this.start = 0;
    const count = Math.min(BLOCK - i0, this.totalS - this.age);
    const { kind, f, q, gL, gR, amp, stripSend } = this;

    for (let k = 0; k < count; k++) {
      const i = i0 + k;
      let exc = 0;

      if (kind === 'strid' || kind === 'rattle') {
        if (this.clickIdx < this.clicks.length && this.age >= this.clicks[this.clickIdx]) {
          this.clickIdx++;
          exc = (this.rand() > 0.5 ? 1 : -1) * (0.75 + 0.5 * this.rand());
        }
        exc += (this.rand() - 0.5) * (kind === 'rattle' ? 0.03 : 0.06);
      } else if (kind === 'tear') {
        // Stuttering fibrous rip bursts!
        const burst = this.rand() < 0.22 ? (this.rand() - 0.5) * 3.4 : (this.rand() - 0.5) * 0.6;
        exc = burst * this.env;
      } else {
        exc = (this.rand() - 0.5) * 2.0 * this.env;
      }

      // Simple crisp SVF bandpass resonator
      const hp = exc - this.bp2 - q * this.bp1;
      this.bp1 += f * hp;
      this.bp2 += f * this.bp1;
      let sig = this.bp1 * 0.55;

      if (this.subAmp > 0) {
        this.subP += (TAU * this.subHz) / RATE;
        sig += Math.sin(this.subP) * this.subAmp * this.env * this.env;
      }

      this.env *= this.dec;
      this.age++;

      const fadeOut = Math.min(1, (this.totalS - this.age) / 80);
      const out = Math.tanh(sig * 1.4) * amp * fadeOut;
      l[i] += out * gL;
      r[i] += out * gR;
      if (stripSend > 0) {
        stripL[i] += out * gL * stripSend;
        stripR[i] += out * gR * stripSend;
      }
    }
    return this.age < this.totalS;
  }
}

// ============================================================================
// 4. Contact-Mic Slide Diaphragm + Shock-Perturbed Magnetic Surface Strip
// ============================================================================
class ContactSlideStage {
  constructor() {
    // Short unstable surface strip (1.83s L / 2.61s R) — wobbles on slide shock!
    this.lenL = Math.round(1.83 * RATE);
    this.lenR = Math.round(2.61 * RATE);
    this.bufL = new Float32Array(this.lenL);
    this.bufR = new Float32Array(this.lenR);
    this.wL = 0;
    this.wR = 0;
    this.lpL = this.lpR = 0;
    this.hpL = this.hpR = 0;
    this.lpK = pole(3200);
    this.hpK = pole(180);
    this.wobblePh = 0;
    this.wobbleAmt = 0;

    // Tiny crisp 4-tap specimen-box / wooden-desk close reflections (8..37 ms!)
    this.refLens = [409, 733, 1181, 1777];
    this.refBuf = this.refLens.map(n => new Float32Array(n));
    this.refIdx = new Uint16Array(4);
    this.refLp = new Float32Array(4);

    // Master DC block + raw contact-mic dynamic protector
    this.dcL = this.dcR = 0;
    this.dcK = pole(28);
    this.rms = 0;
    this.gainSmooth = 1;
    this.attK = pole(18);
    this.relK = pole(3.5);
  }

  readInterp(buf, len, w, delay) {
    let pos = w - delay;
    while (pos < 0) pos += len;
    while (pos >= len) pos -= len;
    const i0 = Math.floor(pos);
    const i1 = i0 + 1 === len ? 0 : i0 + 1;
    return buf[i0] + (pos - i0) * (buf[i1] - buf[i0]);
  }

  process(l, r, stripL, stripR, shock, totalVib) {
    const { bufL, bufR, lenL, lenR, refBuf, refIdx, refLp, lpK, hpK } = this;
    const targetWobble = clamp(shock * 145 + totalVib * 16, 0, 180);
    const refLpK = pole(2800);

    for (let i = 0; i < BLOCK; i++) {
      this.wobbleAmt += 0.0012 * (targetWobble - this.wobbleAmt);
      this.wobblePh += (TAU * (0.35 + 2.8 * clamp(shock, 0, 1))) / RATE;
      if (this.wobblePh > TAU) this.wobblePh -= TAU;

      // Short magnetic/scratched plate ghost: wobbles dramatically when the slide is bumped!
      const modL = 22 + this.wobbleAmt * (0.5 + 0.5 * Math.sin(this.wobblePh));
      const modR = 26 + this.wobbleAmt * (0.5 + 0.5 * Math.cos(this.wobblePh * 1.17));
      const tL = this.readInterp(bufL, lenL, this.wL, lenL - 260 - modL);
      const tR = this.readInterp(bufR, lenR, this.wR, lenR - 260 - modR);

      this.lpL += lpK * (tL - this.lpL);
      this.hpL += hpK * (this.lpL - this.hpL);
      const gL = Math.tanh((this.lpL - this.hpL) * 1.25) * 0.88;

      this.lpR += lpK * (tR - this.lpR);
      this.hpR += hpK * (this.lpR - this.hpR);
      const gR = Math.tanh((this.lpR - this.hpR) * 1.25) * 0.88;

      const fb = 0.44 + 0.16 * clamp(totalVib, 0, 1);
      bufL[this.wL] = stripL[i] + fb * (gL * 0.82 + gR * 0.18);
      bufR[this.wR] = stripR[i] + fb * (gR * 0.82 + gL * 0.18);
      if (++this.wL === lenL) this.wL = 0;
      if (++this.wR === lenR) this.wR = 0;

      // Tiny crisp physical specimen-slide box reflections (raw & immediate, NEVER swampy!)
      const rawL = l[i] + gL * 0.36;
      const rawR = r[i] + gR * 0.36;
      let boxL = 0, boxR = 0;
      for (let j = 0; j < 4; j++) {
        const rb = refBuf[j];
        const idx = refIdx[j];
        const tap = rb[idx];
        refLp[j] += refLpK * (tap - refLp[j]);
        const src = (j & 1 ? rawR : rawL) + refLp[j] * 0.34;
        rb[idx] = src;
        if (++refIdx[j] === rb.length) refIdx[j] = 0;
        if (j & 1) boxR += refLp[j] * 0.16;
        else boxL += refLp[j] * 0.16;
      }

      let xL = rawL + boxL;
      let xR = rawR + boxR;

      this.dcL += this.dcK * (xL - this.dcL);
      this.dcR += this.dcK * (xR - this.dcR);
      xL -= this.dcL;
      xR -= this.dcR;

      const e = 0.5 * (xL * xL + xR * xR);
      this.rms += (e > this.rms ? this.attK : this.relK) * (e - this.rms);
      const env = Math.sqrt(this.rms + 1e-9);
      const target = env > 0.24 ? Math.pow(0.24 / env, 0.72) : 1.0;
      this.gainSmooth += 0.0025 * (target - this.gainSmooth);

      const g = 1.65 * this.gainSmooth;
      l[i] = 0.90 * Math.tanh(xL * g);
      r[i] = 0.90 * Math.tanh(xR * g);
    }
  }
}

// ============================================================================
// 5. Unified RawSlideSoundEngine
// ============================================================================
export class RawSlideSoundEngine {
  constructor() {
    this.strings = Array.from({ length: 12 }, () => new RootString());
    this.nextStr = 0;
    this.flowers = new FlowerNetwork(8);
    this.foley = [];
    this.slide = new ContactSlideStage();
    this.seq = 1;
  }

  allocString(key) {
    const existing = this.strings.find(s => s.active && s.key === key);
    if (existing) return existing;
    const free = this.strings.find(s => !s.active);
    if (free) return free;
    const s = this.strings[this.nextStr];
    this.nextStr = (this.nextStr + 1) % this.strings.length;
    return s;
  }

  pushFoley(spec) {
    this.foley.push(new RawImpulseVoice({ ...spec, seed: (++this.seq * 2654435761) >>> 0 }));
    if (this.foley.length > 48) this.foley.splice(0, this.foley.length - 48);
  }

  render(events, state) {
    const l = new Float32Array(BLOCK);
    const r = new Float32Array(BLOCK);
    const stripL = new Float32Array(BLOCK);
    const stripR = new Float32Array(BLOCK);

    this.flowers.update(state.flowers, state.couplings);

    const frameTime = state.time;
    const strStarts = new Map();

    for (const ev of events) {
      const start = clamp(Math.round((ev.at - frameTime) * RATE) + BLOCK, 0, BLOCK - 1);

      if (ev.kind === 'pluck' || ev.kind === 'drag') {
        const key = `${ev.site}:${ev.armIdx}`;
        const st = this.allocString(key);
        st.excite({
          key,
          armLen: ev.armLen,
          pos: ev.pos,
          wet: ev.wet,
          spent: ev.spent,
          amp: ev.amp,
          x: ev.x,
          isDrag: ev.kind === 'drag',
          seed: (++this.seq * 1597334677) >>> 0,
        });
        strStarts.set(st, start);
      } else if (ev.kind === 'whack') {
        this.flowers.whack(ev);
        if (ev.empty) {
          // Hollow spent husk tap
          this.pushFoley({ kind: 'drop', x: ev.x, amp: 0.14 * ev.amp, wet: ev.wet, start });
        }
      } else if (ev.kind === 'snap') {
        this.flowers.snap(ev);
        this.pushFoley({ kind: 'snap', x: ev.x, amp: 0.24 * ev.amp, wet: ev.wet, start });
      } else if (ev.kind === 'strid') {
        this.pushFoley({
          kind: 'strid', x: ev.x, amp: 0.28 * ev.amp, wet: ev.wet,
          size: ev.size, pulses: ev.pulses, start,
        });
      } else if (ev.kind === 'tear') {
        this.pushFoley({
          kind: 'tear', x: ev.x, amp: 0.36 * ev.amp, wet: ev.wet,
          anchor: ev.anchor, start,
        });
      } else if (ev.kind === 'husk' || ev.kind === 'tug_snap') {
        this.pushFoley({
          kind: ev.kind, x: ev.x, amp: (ev.kind === 'tug_snap' ? 0.30 : 0.18) * ev.amp,
          wet: ev.wet, grain: ev.grain ?? 0.5, size: ev.size, tug: ev.tug, start,
        });
      } else if (ev.kind === 'rattle') {
        this.pushFoley({
          kind: 'rattle', x: ev.x, amp: 0.30 * ev.amp, wet: ev.wet,
          size: ev.size, start,
        });
      } else if (ev.kind === 'drop') {
        this.pushFoley({ kind: 'drop', x: ev.x, amp: 0.20 * ev.amp, wet: ev.wet, start });
      } else if (ev.kind === 'step') {
        this.pushFoley({
          kind: 'step', x: ev.x, amp: 0.12 * ev.amp, wet: ev.wet,
          grain: ev.grain, size: ev.size, start,
        });
      }
    }

    // 1. Render active physical root waveguides
    for (const s of this.strings) {
      if (s.active) s.render(l, r, stripL, stripR, strStarts.get(s) || 0);
    }

    // 2. Render nonlinear stick-slip + cross-flower audio-rate feedback network
    this.flowers.render(l, r, stripL, stripR);

    // 3. Render raw bio-foley & stridulation ratchets
    const alive = [];
    for (let i = 0; i < this.foley.length; i++) {
      if (this.foley[i].render(l, r, stripL, stripR)) alive.push(this.foley[i]);
    }
    this.foley = alive;

    // 4. Contact-mic slide reflections + shock-perturbed surface strip
    this.slide.process(l, r, stripL, stripR, state.shock, state.totalVib);

    return [l, r];
  }
}

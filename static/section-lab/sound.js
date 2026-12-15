// SectionSoundEngine — 48 kHz Generative Sound-Art Engine for 박편 (Section Lab).
//   Layer 1: Hyper-close dry 박편 hanji paper, root fibre, and husk micro-foley
//   Layer 2: Breathing pigment-matched bowed flower membranes driven by live `bow`
//   Layer 3: Spacious relational voices (handoff felt dyads, tandem stereo hockets,
//            dormant-ghost crystal wakes, crowded-bloom cello bursts)
//   Layer 4: Asymmetric 4.73s / 7.19s aging hanji tape loop + modulated courtyard chamber

import { WIDTH, clamp, randomStream } from '../silk/world.js';
import { BASE_HZ } from './world.js';

export const RATE = 48000;
export const BLOCK = 1600; // 30 Hz lockstep audio block
const TAU = Math.PI * 2;
const pole = hz => 1 - Math.exp((-TAU * clamp(hz, 5, 18000)) / RATE);

function panLaw(x) {
  const u = clamp(x / WIDTH, 0.06, 0.94);
  const a = (0.06 + 0.88 * u) * Math.PI * 0.5;
  return [Math.cos(a), Math.sin(a)];
}

class TapeMemory {
  constructor(secL = 4.73, secR = 7.19, fb = 0.67) {
    this.lenL = Math.round(secL * RATE);
    this.lenR = Math.round(secR * RATE);
    this.bufL = new Float32Array(this.lenL);
    this.bufR = new Float32Array(this.lenR);
    this.wL = 0;
    this.wR = 0;
    this.fb = fb;
    this.lpL = this.lpR = 0;
    this.hpL = this.hpR = 0;
    this.lpK = pole(2200);
    this.hpK = pole(145);
    this.ph1 = 0.2;
    this.ph2 = 1.9;
    this.w1 = (TAU * 0.12) / RATE;
    this.w2 = (TAU * 0.37) / RATE;
  }

  readInterp(buf, len, w, delaySamples) {
    let pos = w - delaySamples;
    while (pos < 0) pos += len;
    while (pos >= len) pos -= len;
    const i0 = Math.floor(pos);
    const i1 = i0 + 1 === len ? 0 : i0 + 1;
    const f = pos - i0;
    return buf[i0] + f * (buf[i1] - buf[i0]);
  }

  process(inL, inR, outL, outR, returnGain = 0.64, dampHz = 2100, fbTarget = 0.67) {
    this.lpK = pole(clamp(dampHz, 950, 4400));
    this.fb += 0.04 * (clamp(fbTarget, 0.45, 0.74) - this.fb);
    const { bufL, bufR, lenL, lenR, fb, lpK, hpK, w1, w2 } = this;
    const n = inL.length;

    for (let i = 0; i < n; i++) {
      this.ph1 += w1; if (this.ph1 > TAU) this.ph1 -= TAU;
      this.ph2 += w2; if (this.ph2 > TAU) this.ph2 -= TAU;

      const modL = 36 + 18 * Math.sin(this.ph1) + 4.5 * Math.sin(this.ph2 * 1.7);
      const modR = 42 + 21 * Math.cos(this.ph1 * 0.83) + 5.2 * Math.sin(this.ph2);

      const tapL = this.readInterp(bufL, lenL, this.wL, lenL - 110 - modL);
      const tapR = this.readInterp(bufR, lenR, this.wR, lenR - 110 - modR);

      this.lpL += lpK * (tapL - this.lpL);
      this.hpL += hpK * (this.lpL - this.hpL);
      const agedL = Math.tanh((this.lpL - this.hpL) * 1.12) * 0.91;

      this.lpR += lpK * (tapR - this.lpR);
      this.hpR += hpK * (this.lpR - this.hpR);
      const agedR = Math.tanh((this.lpR - this.hpR) * 1.12) * 0.91;

      bufL[this.wL] = inL[i] + fb * (agedL * 0.85 + agedR * 0.15);
      bufR[this.wR] = inR[i] + fb * (agedR * 0.85 + agedL * 0.15);

      if (++this.wL === lenL) this.wL = 0;
      if (++this.wR === lenR) this.wR = 0;

      outL[i] += agedL * returnGain;
      outR[i] += agedR * returnGain;
    }
  }
}

class Allpass {
  constructor(len, g) {
    this.buf = new Float32Array(len);
    this.i = 0;
    this.g = g;
  }
  step(x) {
    const d = this.buf[this.i];
    const y = d - this.g * x;
    this.buf[this.i] = x + this.g * y;
    if (++this.i === this.buf.length) this.i = 0;
    return y;
  }
}

const FDN_PRIMES = [1487, 1811, 2153, 2543, 2957, 3391, 3853, 4391];
const IN_SIGNS = [1, -1, 1, 1, -1, 1, -1, -1];

class WarmChamber {
  constructor() {
    this.diffL = [new Allpass(211, 0.55), new Allpass(359, -0.51), new Allpass(547, 0.47)];
    this.diffR = [new Allpass(229, 0.55), new Allpass(389, -0.50), new Allpass(593, 0.46)];
    this.lines = FDN_PRIMES.map(n => new Float32Array(n + 28));
    this.idx = new Uint16Array(8);
    this.lp = new Float32Array(8);
    this.hp = new Float32Array(8);
    this.taps = new Float32Array(8);
    this.dampK = new Float32Array(8);
    this.keep = new Float32Array(8);
    this.loopHpK = pole(72);
    this.phase = Float64Array.from({ length: 8 }, (_, i) => i * 0.91);
    this.lfoStep = Float64Array.from({ length: 8 }, (_, i) => (TAU * (0.065 + 0.012 * i)) / RATE);
    this.rt60Cur = 3.4;
    this.dampCur = 3100;
    this.setParams(3.4, 3100);

    this.dcL = this.dcR = 0;
    this.dcK = pole(24);
    this.rms = 0;
    this.attK = pole(11);
    this.relK = pole(2.0);
    this.gainSmooth = 1;
  }

  setParams(rt60, dampHz) {
    this.rt60Cur += 0.04 * (clamp(rt60, 1.6, 6.2) - this.rt60Cur);
    this.dampCur += 0.04 * (clamp(dampHz, 1200, 5600) - this.dampCur);
    for (let j = 0; j < 8; j++) {
      this.keep[j] = Math.pow(0.001, FDN_PRIMES[j] / (RATE * this.rt60Cur));
      this.dampK[j] = pole(clamp(this.dampCur * (0.85 + 0.04 * j), 1100, 6000));
    }
  }

  process(dryL, dryR, sendL, sendR, wetAmt = 0.48, rt60 = 3.4, dampHz = 3100, masterGain = 1.48) {
    this.setParams(rt60, dampHz);
    const { diffL, diffR, lines, idx, lp, hp, taps, dampK, loopHpK, keep, phase, lfoStep } = this;
    const norm = Math.SQRT1_2 * 0.5;
    const n = dryL.length;

    for (let i = 0; i < n; i++) {
      const a = diffL[2].step(diffL[1].step(diffL[0].step(sendL[i])));
      const b = diffR[2].step(diffR[1].step(diffR[0].step(sendR[i])));

      for (let j = 0; j < 8; j++) {
        const line = lines[j];
        const len = line.length;
        phase[j] += lfoStep[j];
        if (phase[j] > TAU) phase[j] -= TAU;
        const mod = 12 + 7 * Math.sin(phase[j]);
        const whole = Math.floor(mod);
        const frac = mod - whole;
        let k = idx[j] + whole;
        if (k >= len) k -= len;
        const next = k + 1 === len ? 0 : k + 1;
        const s = line[k] + frac * (line[next] - line[k]);
        lp[j] += dampK[j] * (s - lp[j]);
        hp[j] += loopHpK * (lp[j] - hp[j]);
        taps[j] = lp[j] - hp[j];
      }

      const outL = 0.16 * a + 0.56 * (taps[0] - taps[2] + taps[4] - taps[6]);
      const outR = 0.16 * b + 0.56 * (taps[1] + taps[3] - taps[5] - taps[7]);

      for (let stride = 1; stride < 8; stride <<= 1) {
        for (let j = 0; j < 8; j++) {
          if (j & stride) continue;
          const x = taps[j], y = taps[j + stride];
          taps[j] = x + y;
          taps[j + stride] = x - y;
        }
      }
      for (let j = 0; j < 8; j++) {
        const inp = (j & 1 ? b : a) * IN_SIGNS[j] * 0.4;
        lines[j][idx[j]] = inp + keep[j] * taps[j] * norm;
        if (++idx[j] === lines[j].length) idx[j] = 0;
      }

      let xL = dryL[i] + outL * wetAmt;
      let xR = dryR[i] + outR * wetAmt;

      this.dcL += this.dcK * (xL - this.dcL);
      this.dcR += this.dcK * (xR - this.dcR);
      xL -= this.dcL;
      xR -= this.dcR;

      const e = 0.5 * (xL * xL + xR * xR);
      this.rms += (e > this.rms ? this.attK : this.relK) * (e - this.rms);
      const env = Math.sqrt(this.rms + 1e-9);
      const target = env > 0.22 ? Math.pow(0.22 / env, 0.62) : 1.0;
      this.gainSmooth += 0.0018 * (target - this.gainSmooth);

      const g = masterGain * this.gainSmooth;
      dryL[i] = 0.88 * Math.tanh(xL * g);
      dryR[i] = 0.88 * Math.tanh(xR * g);
    }
  }
}

const PIGMENT_PROFILE = [
  { reg: 0.5, sub: 0.22, h2: 0.28, h3: 0.16, air: 0.22, cutBase: 360, cutSpan: 1550 },
  { reg: 0.5, sub: 0.34, h2: 0.15, h3: 0.06, air: 0.14, cutBase: 260, cutSpan: 1050 },
  { reg: 1.0, sub: 0.24, h2: 0.22, h3: 0.11, air: 0.18, cutBase: 320, cutSpan: 1300 },
  { reg: 1.0, sub: 0.10, h2: 0.30, h3: 0.24, air: 0.30, cutBase: 480, cutSpan: 2050 },
];

class BreathingMembraneBed {
  constructor(maxVoices = 6) {
    this.slots = Array.from({ length: maxVoices }, (_, i) => ({
      id: 0,
      pigment: 0,
      hz: 110,
      targetHz: 110,
      amp: 0,
      targetAmp: 0,
      bright: 0.2,
      targetBright: 0.2,
      panL: 0.7,
      panR: 0.7,
      p1: i * 1.1,
      p2: i * 2.3,
      p3: i * 0.7,
      pSub: i * 1.7,
      lfoP: i * 1.37,
      lp: 0,
      airLp: 0,
      airHp: 0,
      rand: randomStream(9901 + i * 733),
    }));
  }

  update(flowers) {
    const ranked = flowers
      .filter(f => !f.dormant && f.bow > 0.012)
      .sort((a, b) => (b.bow + b.dwellers * 0.8 + b.tremor * 0.5) - (a.bow + a.dwellers * 0.8 + a.tremor * 0.5))
      .slice(0, this.slots.length);

    const usedIds = new Set(ranked.map(f => f.id));
    for (const s of this.slots) {
      if (!usedIds.has(s.id)) s.targetAmp = 0;
    }

    for (const f of ranked) {
      let slot = this.slots.find(s => s.id === f.id);
      const prof = PIGMENT_PROFILE[f.pigment % 4] || PIGMENT_PROFILE[0];
      const reg = f.size > 46 ? 0.5 : prof.reg;
      const desiredHz = clamp(f.hz * reg, 72, 540);
      if (!slot) {
        slot = this.slots.find(s => s.targetAmp === 0 && s.amp < 0.006)
          || this.slots.reduce((a, b) => (a.amp < b.amp ? a : b));
        slot.id = f.id;
        slot.hz = desiredHz;
        slot.amp = 0;
      }
      slot.pigment = f.pigment % 4;
      const [gL, gR] = panLaw(f.x);
      slot.panL = gL;
      slot.panR = gR;
      slot.targetHz = desiredHz;

      const shaped = Math.pow(clamp(f.bow, 0, 1), 1.48);
      slot.targetAmp = clamp(shaped * (0.088 + 0.042 * f.open), 0, 0.13);
      slot.targetBright = clamp(0.14 + 0.52 * f.bow + 0.25 * f.overheat + 0.18 * f.open, 0.1, 0.95);
    }
  }

  render(l, r, sl, sr, tL, tR) {
    const n = l.length;
    for (const s of this.slots) {
      if (s.amp < 1e-5 && s.targetAmp < 1e-5) continue;
      const prof = PIGMENT_PROFILE[s.pigment] || PIGMENT_PROFILE[0];
      for (let i = 0; i < n; i++) {
        const ampRate = s.targetAmp > s.amp ? 0.00014 : 0.000065;
        s.amp += ampRate * (s.targetAmp - s.amp);
        s.hz += 0.0003 * (s.targetHz - s.hz);
        s.bright += 0.0002 * (s.targetBright - s.bright);

        s.lfoP += (TAU * 0.17) / RATE;
        if (s.lfoP > TAU) s.lfoP -= TAU;
        const vib = 1 + 0.0018 * Math.sin(s.lfoP);
        const breath = 0.80 + 0.20 * Math.sin(s.lfoP * 0.43 + 1.1);

        const w = (TAU * s.hz * vib) / RATE;
        s.p1 += w; if (s.p1 > TAU) s.p1 -= TAU;
        s.p2 += w * 2.0022; if (s.p2 > TAU) s.p2 -= TAU;
        s.p3 += w * 2.997; if (s.p3 > TAU) s.p3 -= TAU;
        s.pSub += w * 0.5; if (s.pSub > TAU) s.pSub -= TAU;

        const z = s.rand() - 0.5;
        s.airLp += 0.075 * (z - s.airLp);
        s.airHp += 0.011 * (s.airLp - s.airHp);
        const air = (s.airLp - s.airHp) * 0.42;

        const raw =
          Math.sin(s.pSub) * prof.sub * (1 - 0.45 * s.bright) +
          Math.sin(s.p1) * 0.56 +
          Math.sin(s.p2) * (prof.h2 * (0.45 + 0.75 * s.bright)) +
          Math.sin(s.p3) * (prof.h3 * s.bright * s.bright) +
          air * prof.air * (0.35 + 0.8 * s.bright);

        const cutK = pole(prof.cutBase + prof.cutSpan * s.bright);
        s.lp += cutK * (raw - s.lp);
        const out = s.lp * s.amp * breath;

        l[i] += out * s.panL;
        r[i] += out * s.panR;
        sl[i] += out * s.panL * 0.88;
        sr[i] += out * s.panR * 0.88;
        tL[i] += out * s.panL * 0.08;
        tR[i] += out * s.panR * 0.08;
      }
    }
  }
}

class OrganicVoice {
  constructor({ style, hz, x, amp, dur, wet = 0.5, bright = 0.5, send = 0.8, tapeSend = 0.35, start = 0, seed = 1 }) {
    this.style = style;
    this.start = clamp(start | 0, 0, BLOCK - 1);
    const [gL, gR] = panLaw(x);
    this.gL = gL;
    this.gR = gR;
    this.send = send;
    this.tapeSend = tapeSend;
    this.age = 0;
    this.rand = randomStream(seed);

    this.hz = clamp(hz || 220, 55, 4200);
    this.totalS = Math.round(clamp(dur || 1.2, 0.035, 5.8) * RATE);
    this.attS = Math.round((
      style === 'cello' ? 0.18 :
      style === 'glass' ? 0.055 :
      style === 'felt' ? 0.014 :
      style === 'wood' ? 0.005 :
      0.0025
    ) * RATE);
    this.amp = amp;
    this.bright = clamp(bright, 0.05, 1.0);

    this.p1 = 0;
    this.p1b = 0.27;
    this.p2 = 0;
    this.p3 = 0;
    this.pMod = 0;
    this.lp = 0;
    this.nLp = 0;
    this.nHp = 0;

    if (style === 'felt') {
      this.dec1 = Math.exp(-1 / ((0.75 + 1.55 * (1 - wet * 0.2)) * RATE));
      this.dec2 = Math.exp(-1 / (0.26 * RATE));
      this.decN = Math.exp(-1 / (0.020 * RATE));
      this.fmIdx = 0.72 * this.bright;
      this.lpK = pole(640 + 1650 * this.bright);
    } else if (style === 'wood') {
      this.dec1 = Math.exp(-1 / ((0.16 + 0.24 * (1 - wet * 0.3)) * RATE));
      this.dec2 = Math.exp(-1 / (0.030 * RATE));
      this.decN = Math.exp(-1 / (0.010 * RATE));
      this.fmIdx = 0.95 * this.bright;
      this.lpK = pole(860 + 1800 * this.bright);
    } else if (style === 'glass') {
      this.dec1 = Math.exp(-1 / ((1.35 + 1.45 * wet) * RATE));
      this.dec2 = Math.exp(-1 / (0.72 * RATE));
      this.decN = Math.exp(-1 / (0.042 * RATE));
      this.fmIdx = 0.38 * this.bright;
      this.lpK = pole(1700 + 2700 * this.bright);
    } else if (style === 'cello') {
      this.dec1 = Math.exp(-1 / (2.15 * RATE));
      this.dec2 = Math.exp(-1 / (1.25 * RATE));
      this.decN = Math.exp(-1 / (0.16 * RATE));
      this.fmIdx = 0.55;
      this.lpK = pole(420 + 620 * this.bright);
    } else {
      this.dec1 = Math.exp(-1 / (0.016 * RATE));
      this.dec2 = Math.exp(-1 / (0.012 * RATE));
      this.decN = Math.exp(-1 / ((0.014 + 0.034 * (1 - wet)) * RATE));
      this.fmIdx = 0;
      this.lpK = pole(2500 + 3800 * (1 - wet));
      this.hpK = pole(720 + 950 * (1 - wet));
    }
    this.e1 = 1;
    this.e2 = 1;
    this.eN = 1;
  }

  render(l, r, sl, sr, tL, tR) {
    const i0 = this.start;
    this.start = 0;
    const count = Math.min(BLOCK - i0, this.totalS - this.age);
    const w = (TAU * this.hz) / RATE;
    const { style, attS, totalS, amp, gL, gR, send, tapeSend, lpK } = this;

    for (let k = 0; k < count; k++) {
      const i = i0 + k;
      this.age++;
      this.e1 *= this.dec1;
      this.e2 *= this.dec2;
      this.eN *= this.decN;

      let sig = 0;
      if (style === 'foley') {
        const z = this.rand() - 0.5;
        this.nLp += lpK * (z - this.nLp);
        this.nHp += this.hpK * (this.nLp - this.nHp);
        sig = (this.nLp - this.nHp) * this.eN * 1.75;
      } else {
        this.p1 += w; if (this.p1 > TAU) this.p1 -= TAU;
        this.p1b += w * 1.0016; if (this.p1b > TAU) this.p1b -= TAU;
        this.p2 += w * (style === 'wood' ? 3.94 : 2.0018); if (this.p2 > TAU) this.p2 -= TAU;
        this.p3 += w * (style === 'glass' ? 3.003 : 2.998); if (this.p3 > TAU) this.p3 -= TAU;
        this.pMod += w * (style === 'cello' ? 1.0 : 2.0); if (this.pMod > TAU) this.pMod -= TAU;

        const fm = Math.sin(this.pMod) * this.fmIdx * this.e2;
        const body = (Math.sin(this.p1 + fm) * 0.64 + Math.sin(this.p1b) * 0.36) * this.e1;
        const over = (Math.sin(this.p2) * 0.26 + Math.sin(this.p3) * 0.12) * this.e2;

        const z = this.rand() - 0.5;
        this.nLp += pole(1550) * (z - this.nLp);
        const thump = this.nLp * this.eN * (style === 'felt' ? 0.44 : style === 'wood' ? 0.52 : 0.14);

        const raw = body + over + thump;
        this.lp += lpK * (raw - this.lp);
        sig = this.lp;
      }

      const env = Math.min(1, this.age / Math.max(1, attS), (totalS - this.age) / 480);
      const out = sig * env * amp;
      l[i] += out * gL;
      r[i] += out * gR;
      sl[i] += out * gL * send;
      sr[i] += out * gR * send;
      if (tapeSend > 0) {
        tL[i] += out * gL * tapeSend;
        tR[i] += out * gR * tapeSend;
      }
    }
    return this.age < totalS;
  }
}

export class SectionSoundEngine {
  constructor() {
    this.voices = [];
    this.membrane = new BreathingMembraneBed(6);
    this.tape = new TapeMemory(4.73, 7.19, 0.67);
    this.chamber = new WarmChamber();
    this.subPh1 = 0;
    this.subPh2 = 1.4;
    this.subAmp = 0;
    this.seq = 1;
  }

  push(spec) {
    this.voices.push(new OrganicVoice({ ...spec, seed: (++this.seq * 2654435761) >>> 0 }));
    if (this.voices.length > 56) this.voices.splice(0, this.voices.length - 56);
  }

  ingestEvents(events, frameTime) {
    for (const ev of events) {
      const start = clamp(Math.round((ev.at - frameTime) * RATE) + BLOCK, 0, BLOCK - 1);

      if (ev.kind === 'step' || ev.kind === 'fibre' || ev.kind === 'tear') {
        const isTear = ev.kind === 'tear';
        const isFibre = ev.kind === 'fibre';
        this.push({
          style: 'foley',
          hz: ev.hz || 1400,
          x: ev.x,
          amp: (isTear ? 0.105 : isFibre ? 0.068 : 0.056) * ev.amp,
          dur: isTear ? 0.16 : isFibre ? 0.075 : 0.048,
          wet: ev.wet ?? 0.4,
          send: isTear ? 0.24 : 0.14,
          tapeSend: isTear ? 0.08 : 0.0,
          start
        });
        if (isTear) {
          this.push({
            style: 'wood', hz: ev.hz * 0.5, x: ev.x, amp: 0.065 * ev.amp,
            dur: 0.42, wet: ev.wet, bright: 0.35, send: 0.55, tapeSend: 0.22,
            start: Math.min(BLOCK - 1, start + 120)
          });
        }

      } else if (ev.kind === 'hocket') {
        const isExplorer = ev.role === 'explorer';
        this.push({
          style: isExplorer ? 'glass' : 'wood',
          hz: isExplorer ? ev.hz * 2.0 : ev.hz,
          x: ev.x,
          amp: (isExplorer ? 0.085 : 0.105) * ev.amp,
          dur: isExplorer ? 1.85 : 0.52,
          wet: ev.wet,
          bright: isExplorer ? 0.64 : 0.40,
          send: isExplorer ? 1.15 : 0.65,
          tapeSend: isExplorer ? 0.52 : 0.28,
          start
        });

      } else if (ev.kind === 'meet') {
        if (ev.action === 'touch') {
          this.push({
            style: 'wood', hz: ev.hzA * 1.5, x: ev.x, amp: 0.065 * ev.amp,
            dur: 0.38, wet: ev.wet, bright: 0.45, send: 0.65, tapeSend: 0.25, start
          });
        } else {
          this.push({
            style: 'felt', hz: ev.hzA, x: clamp(ev.x - 24, 30, WIDTH - 30),
            amp: 0.145 * ev.amp, dur: 2.8, wet: ev.wet, bright: 0.54,
            send: 1.05, tapeSend: 0.68, start
          });
          this.push({
            style: ev.action === 'handoff' ? 'glass' : 'felt',
            hz: ev.hzB * (ev.action === 'handoff' ? 2.0 : 1.5),
            x: clamp(ev.x + 24, 30, WIDTH - 30),
            amp: 0.088 * ev.amp, dur: 3.3, wet: ev.wet, bright: 0.58,
            send: 1.15, tapeSend: 0.65, start: Math.min(BLOCK - 1, start + 380)
          });
        }

      } else if (ev.kind === 'dwell') {
        this.push({
          style: 'felt', hz: ev.hz, x: ev.x, amp: 0.115 * ev.amp,
          dur: 3.1, wet: ev.wet, bright: 0.44, send: 1.05, tapeSend: 0.64, start
        });

      } else if (ev.kind === 'wake') {
        this.push({
          style: 'glass', hz: ev.hz * 2.0, x: ev.x, amp: 0.115 * ev.amp,
          dur: 4.1, wet: ev.wet, bright: 0.72, send: 1.25, tapeSend: 0.76, start
        });
        this.push({
          style: 'felt', hz: ev.hz, x: ev.x, amp: 0.11 * ev.amp,
          dur: 3.2, wet: ev.wet, bright: 0.46, send: 1.05, tapeSend: 0.60,
          start: Math.min(BLOCK - 1, start + 320)
        });

      } else if (ev.kind === 'burst') {
        this.push({
          style: 'cello', hz: ev.hz * 0.5, x: ev.x, amp: 0.18 * ev.amp,
          dur: 3.6, wet: ev.wet, bright: 0.52, send: 1.05, tapeSend: 0.54, start
        });
        this.push({
          style: 'glass', hz: ev.hz * 3.0, x: clamp(ev.x + 35, 30, WIDTH - 30),
          amp: 0.075 * ev.amp, dur: 2.9, wet: ev.wet, bright: 0.70,
          send: 1.2, tapeSend: 0.62, start: Math.min(BLOCK - 1, start + 480)
        });

      } else if (ev.kind === 'land') {
        this.push({
          style: 'cello', hz: ev.hz * 0.5, x: ev.x, amp: 0.145 * ev.amp,
          dur: 3.2, wet: ev.wet, bright: 0.42, send: 0.95, tapeSend: 0.46, start
        });

      } else if (ev.kind === 'root') {
        this.push({
          style: ev.empty ? 'wood' : 'felt',
          hz: ev.empty ? ev.hz * 1.5 : ev.hz,
          x: ev.x,
          amp: (ev.relayed ? 0.075 : 0.092) * ev.amp,
          dur: ev.empty ? 0.52 : 2.1,
          wet: ev.wet,
          bright: ev.relayed ? 0.56 : 0.44,
          send: 0.90,
          tapeSend: ev.empty ? 0.16 : 0.34,
          start
        });
      }
    }
  }

  render(events, state) {
    this.ingestEvents(events, state.time);

    const l = new Float32Array(BLOCK);
    const r = new Float32Array(BLOCK);
    const sl = new Float32Array(BLOCK);
    const sr = new Float32Array(BLOCK);
    const tL = new Float32Array(BLOCK);
    const tR = new Float32Array(BLOCK);

    this.membrane.update(state.activeFlowers);
    this.membrane.render(l, r, sl, sr, tL, tR);

    const targetSubAmp = clamp(state.bowSum * 0.016 * (0.25 + 0.75 * state.humidityTide), 0, 0.036);
    const subHz = BASE_HZ * 0.5;
    const w = (TAU * subHz) / RATE;
    for (let i = 0; i < BLOCK; i++) {
      this.subAmp += 0.00008 * (targetSubAmp - this.subAmp);
      this.subPh1 += w; if (this.subPh1 > TAU) this.subPh1 -= TAU;
      this.subPh2 += w * 1.5; if (this.subPh2 > TAU) this.subPh2 -= TAU;
      const sub = (Math.sin(this.subPh1) * 0.78 + Math.sin(this.subPh2) * 0.22) * this.subAmp;
      l[i] += sub;
      r[i] += sub;
    }

    const alive = [];
    for (let i = 0; i < this.voices.length; i++) {
      if (this.voices[i].render(l, r, sl, sr, tL, tR)) alive.push(this.voices[i]);
    }
    this.voices = alive;

    const tapeOutL = new Float32Array(BLOCK);
    const tapeOutR = new Float32Array(BLOCK);
    const tapeDamp = 1500 + 1600 * (1 - state.humidityTide * 0.65);
    const tapeFb = 0.62 + 0.10 * state.humidityTide;
    this.tape.process(tL, tR, tapeOutL, tapeOutR, 0.66, tapeDamp, tapeFb);
    for (let i = 0; i < BLOCK; i++) {
      l[i] += tapeOutL[i];
      r[i] += tapeOutR[i];
      sl[i] += tapeOutL[i] * 0.56;
      sr[i] += tapeOutR[i] * 0.56;
    }

    const rt60 = state.rt60Target ?? (2.5 + 2.2 * state.humidityTide);
    const dampHz = 3900 - 1500 * state.humidityTide;
    this.chamber.process(l, r, sl, sr, 0.48, rt60, dampHz, 1.48);

    return [l, r];
  }
}

// LaminaSynth — Multi-voice physical-modeling generative audio engine for
// "실의 숲 · 박편 공명" (Lamina). Runs identically at 48 kHz in the browser
// Web Worker and in Node.js offline rendering.
//
// Six distinct acoustic species driven purely by world events:
//   1. FibreVoice    — Dispersive fractional-delay Karplus-Strong plucked root string
//   2. ModalVoice    — 4-material modal body resonator (terracotta wood, sage mica-glass,
//                      plum silk-harp, amber resin-bell, plus hollow empty-root & land/tear)
//   3. SympathyVoice — Slow, luminous bowed-glass harmonic swells across wet soil seams
//   4. DewVoice      — Capillary water-droplet harmonic with Minnaert upward micro-chirp
//   5. CrackVoice    — Crisp organic thin-section drying micro-fracture
//   6. StepVoice     — Delicate chitin-on-mineral footstep micro-tick
// Plus subtle stereo weather-front air breath and bloom-driven octave shimmer FDN space.
import { WIDTH, HEIGHT, clamp, randomStream } from '../silk/world.js';
import { FPS } from './world.js';
import { LaminaSpace, MasterChain, RATE, pole } from './space.js';

export { RATE };
export const BLOCK = RATE / FPS; // 1600 samples @ 30 Hz
const TAU = Math.PI * 2;
const FULL_VIEW = [0, 0, WIDTH, HEIGHT];

export const MODES = {
  lamina: {
    name: '박편 공명',
    desc: '목질·운모·비단·호박의 사중 공명과 동조 잔광이 균형을 이루는 기본 세계',
    modal: 1.08, fibre: 0.90, sympathy: 1.42, dew: 1.18, crack: 0.62, step: 0.36,
    attackScale: 1.28, decayScale: 1.12, knockScale: 0.52, subWarmth: 0.24, harmonicLift: 1.10,
    fibreBright: 1.12, fibreOct: 1.0,
    weather: 0.008, wet: 0.55, rt60: 3.8, dampHz: 3900, shimmer: 0.19, air: 0.16, gain: 2.35
  },
  vitreous: {
    name: '유리 현',
    desc: '부드럽게 부풀어 오르는 유리 하프 배음과 동조 합창, 이슬 잔광이 흐르는 투명한 공간',
    modal: 0.96, fibre: 0.72, sympathy: 1.92, dew: 1.62, crack: 0.34, step: 0.10,
    attackScale: 3.8, decayScale: 1.48, knockScale: 0.08, subWarmth: 0.0, harmonicLift: 1.58,
    fibreBright: 1.45, fibreOct: 1.5,
    weather: 0.010, wet: 0.68, rt60: 5.2, dampHz: 5400, shimmer: 0.30, air: 0.25, gain: 2.05
  },
  subsoil: {
    name: '토양 맥',
    desc: '적토 목질의 깊은 저음 울림과 팽팽한 뿌리 튕김, 흙 위 발걸음이 도드라지는 따뜻한 밤',
    modal: 1.24, fibre: 1.28, sympathy: 0.52, dew: 0.54, crack: 0.82, step: 0.78,
    attackScale: 0.62, decayScale: 0.84, knockScale: 1.38, subWarmth: 0.82, harmonicLift: 0.68,
    fibreBright: 0.72, fibreOct: 0.75,
    weather: 0.006, wet: 0.38, rt60: 2.3, dampHz: 2000, shimmer: 0.0, air: 0.03, gain: 2.45
  },
  micro: {
    name: '접사 청취',
    desc: '슬라이드 표면 바로 위에서 듣는 미세한 균열, 발소리, 현의 질감과 선명한 원근감',
    modal: 1.06, fibre: 1.26, sympathy: 0.96, dew: 1.35, crack: 1.32, step: 1.15,
    attackScale: 0.58, decayScale: 0.80, knockScale: 1.35, subWarmth: 0.26, harmonicLift: 1.18,
    fibreBright: 1.24, fibreOct: 1.0,
    weather: 0.010, wet: 0.34, rt60: 2.2, dampHz: 4200, shimmer: 0.09, air: 0.20, gain: 2.75
  }
};

function spatialize(x, y, view, portrait, microMode = false) {
  const [vx, vy, vw, vh] = view ?? FULL_VIEW;
  const u = (x - vx) / vw;
  const v = (y - vy) / vh;
  const zoomed = vw < WIDTH * 0.95;
  const dist = Math.hypot((u - 0.5) * 1.32, v - 0.5);
  // In full slide view, every flower stays audible; in macro zoom, focal lens gets close-mic presence
  // while flowers outside the lens recede into spacious ambient distance.
  const near = zoomed
    ? 1 / (1 + (dist / 0.62) ** 2.8)
    : microMode
      ? 0.48 + 0.52 / (1 + (dist * 1.35) ** 2.2)
      : 0.62 + 0.38 / (1 + dist * dist);
  const panPos = clamp(portrait ? 1 - v : u, 0.04, 0.96);
  const angle = (0.07 + 0.86 * panPos) * (Math.PI * 0.5);
  const level = zoomed ? 0.14 + 1.55 * near : near;
  return {
    near,
    pan: panPos,
    left: level * Math.cos(angle),
    right: level * Math.sin(angle),
    send: (zoomed || microMode ? 0.52 : 0.68) + 0.82 * (1 - near)
  };
}

function frameOffset(noteAt, frameTime) {
  return clamp(Math.round((noteAt - frameTime) * RATE) + BLOCK, 0, BLOCK - 1);
}

// 1. Dispersive Karplus-Strong plucked root waveguide.
class FibreVoice {
  constructor(note, pos, level, start, cfg) {
    this.kind = 'fibre';
    this.pos = pos;
    this.start = start;
    const rand = randomStream(((note.at * RATE) | 0) ^ (note.ant * 41287) ^ (note.site * 313));
    const species = note.species ?? 2;
    const hz = clamp(note.hz * (species === 1 ? 1.5 : 1.0) * cfg.fibreOct, 95, 2200);
    const period = RATE / hz;
    const place = clamp((note.s ?? 15) / Math.max(4, note.span ?? 40), 0.08, 0.92);

    const dispBySpec = [0.09, 0.28, 0.16, 0.22];
    this.dispersion = dispBySpec[species % 4] + 0.06 * rand();
    const bright = (1100 + 2500 * (1 - note.wet) + (species === 2 ? 950 : species === 1 ? 1350 : 0)) * cfg.fibreBright;
    this.dragK = pole(clamp(bright, 520, 6400));
    const delay = Math.max(14, period - (1 - this.dragK) / this.dragK - 0.5);
    this.line = new Float32Array(Math.floor(delay));
    this.frac = delay - this.line.length;
    this.idx = 0;
    this.prev = 0;
    this.ap = 0;
    this.lp = 0;
    this.dc = 0;

    const decaySec = (note.empty ? 0.26 : 0.46 + 0.42 * (1 - note.wet)) * (species === 1 ? 1.30 : 1.0) * cfg.decayScale;
    this.loss = Math.exp(-1 / (hz * decaySec));
    this.remaining = Math.min(Math.round(RATE * 2.8), Math.round(RATE * decaySec * 4.5));

    // Soft silk-nail pluck excitation with pluck-position comb notch.
    const excLen = Math.max(24, Math.min(Math.round(0.0042 * RATE), Math.floor(period * 0.45)));
    const combOff = Math.max(2, Math.min(this.line.length - 2, Math.round(period * place)));
    this.exc = new Float32Array(excLen + combOff);
    let smooth = 0;
    const excCut = pole(clamp((1850 + 2800 * (1 - note.wet)) * cfg.fibreBright, 700, 6200));
    for (let j = 0; j < excLen; j++) {
      smooth += excCut * ((rand() * 2 - 1) - smooth);
      const win = Math.sin(Math.PI * j / excLen);
      const v = smooth * win * win;
      this.exc[j] += v;
      this.exc[j + combOff] -= v * 0.85;
    }
    this.excIdx = 0;
    // Steeper amplitude dynamics keep peripheral grazes airy while direct plucks shine.
    this.gain = level * 0.27 * (note.amp ** 1.55) * (note.empty ? 0.74 : 1.0);
    this.sendGain = (0.92 + 0.35 * (cfg.decayScale - 1)) * pos.send;
  }

  render(l, r, sl, sr) {
    const { line, frac, dispersion, dragK, loss, exc, gain, pos, sendGain } = this;
    const len = line.length;
    const i0 = this.start;
    this.start = 0;
    const count = Math.min(BLOCK - i0, this.remaining);
    for (let k = 0; k < count; k++) {
      const i = i0 + k;
      const cur = line[this.idx];
      const tap = cur + frac * (this.prev - cur);
      this.prev = cur;
      const apOut = this.ap - dispersion * tap;
      this.ap = tap + dispersion * apOut;
      this.lp += dragK * (apOut - this.lp);
      const drive = this.excIdx < exc.length ? exc[this.excIdx++] : 0;
      const z = drive + loss * this.lp;
      line[this.idx] = z;
      if (++this.idx === len) this.idx = 0;

      this.dc += 0.004 * (z - this.dc);
      const out = (z - this.dc) * gain;
      l[i] += out * pos.left;
      r[i] += out * pos.right;
      sl[i] += out * pos.left * sendGain;
      sr[i] += out * pos.right * sendGain;
    }
    this.remaining -= count;
    return this.remaining > 0;
  }
}

// 2. Four-species physical modal body resonator (root, land, tear, empty ghost).
class ModalVoice {
  constructor(note, pos, level, start, cfg) {
    this.kind = 'modal';
    this.pos = pos;
    this.start = start;
    const kind = note.kind;
    const species = note.species ?? 0;
    const hz = clamp(note.hz, 68, 1600);
    const wet = note.wet ?? 0.5;
    const open = note.open ?? 0.3;
    const damp = clamp(note.damp ?? 0.6, 0.16, 2.2);
    const rand = randomStream(((note.at * RATE) | 0) ^ (note.site * 19937) ^ (species * 7919));

    // Mode descriptors: [freqRatio, lifeSec, amp, driftFrac]
    let specs;
    let attackSec = 0.006;
    let knockGain = 0;
    let knockCut = 1800;
    let knockLife = 0.012;
    let baseGain = 0.26;
    let revSend = 0.92;

    if (kind === 'land') {
      // Warm hollow wooden/earthen drop when a seed settles into damp soil.
      specs = [
        [0.502, 0.28, 0.44 + 0.34 * cfg.subWarmth, -0.06],
        [1.000, 0.46, 0.62, -0.02],
        [1.860, 0.20, 0.28 * cfg.harmonicLift, 0.00],
        [3.140, 0.10, 0.14 * cfg.harmonicLift, 0.00]
      ];
      attackSec = 0.003;
      knockGain = 0.24;
      knockCut = 860 + 1050 * (1 - wet);
      knockLife = 0.016;
      baseGain = 0.30 * (note.amp ** 1.45);
      revSend = 0.82;
    } else if (kind === 'tear') {
      // Daughter harvest glides subtly upward (birth!); seed uproot glides downward.
      const dir = note.daughter ? 1 : -1;
      specs = [
        [1.46, 0.26, 0.44, dir * 0.09],
        [2.38, 0.18, 0.32 * cfg.harmonicLift, dir * 0.14],
        [3.76, 0.11, 0.18 * cfg.harmonicLift, dir * 0.22]
      ];
      attackSec = 0.0025;
      knockGain = 0.22;
      knockCut = 2600 + 1400 * (1 - wet);
      knockLife = 0.020;
      baseGain = 0.24 * (note.amp ** 1.45);
      revSend = 0.96;
    } else if (note.empty) {
      // Hollow dried ghost root — woody bamboo/gourd chime, clearly distinct from living bloom!
      const L = 0.28 + 0.56 * damp;
      specs = [
        [1.000, L * 1.00, 0.62, -0.008],
        [2.460, L * 0.54, 0.36 * cfg.harmonicLift, 0.00],
        [3.890, L * 0.28, 0.18 * cfg.harmonicLift, 0.00],
        [5.710, L * 0.14, 0.07 * cfg.harmonicLift, 0.00]
      ];
      attackSec = 0.003;
      knockGain = 0.25;
      knockCut = 2100 + 1500 * (1 - wet);
      knockLife = 0.012;
      baseGain = 0.28 * (note.amp ** 1.72);
      revSend = 1.08;
    } else if (species === 0) {
      // 0: TERRACOTTA / CLAY-WOOD MARIMBA — warm, earthy, woody bar-resonator!
      const L = 0.48 + 0.88 * damp;
      specs = [
        [0.500, L * 0.72, 0.52 * cfg.subWarmth, 0.00],
        [1.000, L * 1.00, 0.72, -0.004],
        [2.000, L * 0.50, 0.22 * (0.4 + open) * cfg.harmonicLift, 0.00],
        [2.756, L * 0.38, 0.28 * cfg.harmonicLift, 0.00],
        [3.980, L * 0.24, 0.15 * cfg.harmonicLift, 0.00],
        [5.404, L * 0.14, 0.07 * cfg.harmonicLift, 0.00]
      ];
      attackSec = 0.004 + 0.009 * open;
      knockGain = 0.18;
      knockCut = 1050 + 780 * (1 - wet);
      knockLife = 0.011;
      baseGain = 0.31 * (note.amp ** 1.78);
      revSend = 0.90;
    } else if (species === 1) {
      // 1: SAGE-MICA / TRANSLUCENT GLASS HARP — luminous, slow-blooming crystalline singing plate!
      const L = 0.80 + 1.32 * damp;
      const beat = (1.1 + 1.4 * wet) / hz;
      specs = [
        [1.000, L * 1.00, 0.52, 0.00],
        [2.002, L * 0.86, 0.38 * cfg.harmonicLift, 0.00],
        [2.002 + beat, L * 0.90, 0.30 * (0.45 + 0.55 * open) * cfg.harmonicLift, 0.00],
        [3.004, L * 0.58, 0.20 * cfg.harmonicLift, 0.00],
        [4.990, L * 0.38, 0.12 * (0.4 + open) * cfg.harmonicLift, 0.00],
        [6.020, L * 0.22, 0.05 * cfg.harmonicLift, 0.00]
      ];
      attackSec = 0.022 + 0.052 * open;
      knockGain = 0.035;
      knockCut = 3400;
      knockLife = 0.009;
      baseGain = 0.27 * (note.amp ** 1.72);
      revSend = 1.28;
    } else if (species === 2) {
      // 2: PLUM-SILK / TENSIONED KOTO-HARP — expressive dispersive string body!
      const L = 0.54 + 0.96 * damp;
      specs = [
        [1.000, L * 1.00, 0.58, 0.006],
        [2.006, L * 0.74, 0.38 * cfg.harmonicLift, 0.004],
        [3.021, L * 0.50, 0.24 * cfg.harmonicLift, 0.00],
        [4.052, L * 0.32, 0.14 * (0.5 + open) * cfg.harmonicLift, 0.00],
        [5.100, L * 0.20, 0.08 * cfg.harmonicLift, 0.00],
        [6.180, L * 0.12, 0.04 * cfg.harmonicLift, 0.00]
      ];
      attackSec = 0.004 + 0.012 * open;
      knockGain = 0.11;
      knockCut = 2700 + 1200 * (1 - wet);
      knockLife = 0.008;
      baseGain = 0.28 * (note.amp ** 1.75);
      revSend = 1.06;
    } else {
      // 3: AMBER-RESIN / SINGING GAMELAN BELL — radiant fifth & octave harmonic shimmer!
      const L = 0.72 + 1.20 * damp;
      const beat = (1.3 + 1.8 * open) / hz;
      specs = [
        [0.500, L * 0.65, 0.36 * cfg.subWarmth, 0.00],
        [1.000, L * 1.00, 0.54, 0.00],
        [1.501, L * 0.80, 0.28 * (0.4 + 0.6 * open) * cfg.harmonicLift, 0.00],
        [2.000, L * 0.84, 0.34 * cfg.harmonicLift, 0.00],
        [2.000 + beat, L * 0.86, 0.24 * cfg.harmonicLift, 0.00],
        [2.998, L * 0.54, 0.18 * cfg.harmonicLift, 0.00],
        [4.190, L * 0.34, 0.11 * cfg.harmonicLift, 0.00]
      ];
      attackSec = 0.012 + 0.028 * open;
      knockGain = 0.065;
      knockCut = 2300;
      knockLife = 0.010;
      baseGain = 0.27 * (note.amp ** 1.74);
      revSend = 1.18;
    }

    // Apply mode character transforms (vitreous glass bloom vs subsoil wood snap).
    attackSec = clamp(attackSec * cfg.attackScale, 0.002, 0.28);
    knockGain *= cfg.knockScale;

    // Build quadrature modal oscillators, omitting modes above 14 kHz or below 46 Hz.
    this.modes = [];
    let maxSamples = 0;
    for (const [ratio, lifeRaw, amp, drift] of specs) {
      const f = hz * ratio;
      if (f > 14000 || f < 46 || amp < 0.008) continue;
      const life = lifeRaw * cfg.decayScale;
      const samples = Math.min(Math.round(RATE * 6.2), Math.ceil(5.5 * life * RATE));
      if (samples > maxSamples) maxSamples = samples;
      const w = TAU * f / RATE;
      const dec = Math.exp(-1 / (RATE * life));
      const ph = rand() * 0.4;
      this.modes.push({
        x: Math.cos(ph) * amp,
        y: Math.sin(ph) * amp,
        co: Math.cos(w) * dec,
        si: Math.sin(w) * dec,
        w, dec, drift, lifeSamples: samples
      });
    }

    this.attackSamples = Math.max(12, Math.round(attackSec * RATE));
    this.totalSamples = Math.max(480, maxSamples);
    this.age = 0;
    this.gain = level * baseGain;
    this.sendGain = revSend * pos.send;

    // Optional physical mallet / husk knock transient.
    this.knockGain = knockGain;
    this.knockAmp = knockGain;
    this.knockDecay = Math.exp(-1 / (knockLife * RATE));
    this.knockCut = pole(knockCut);
    this.knockLow = 0;
    this.knockSlow = 0;
    this.rand = rand;
  }

  render(l, r, sl, sr) {
    const { modes, attackSamples, totalSamples, gain, pos, sendGain } = this;
    const i0 = this.start;
    this.start = 0;
    const count = Math.min(BLOCK - i0, totalSamples - this.age);
    const mLen = modes.length;
    const fadeTail = 640;

    for (let k = 0; k < count; k++) {
      const i = i0 + k;
      const age = this.age++;
      let sum = 0;

      for (let m = 0; m < mLen; m++) {
        const md = modes[m];
        if (md.drift && (age & 31) === 0) {
          const w = md.w * (1 + md.drift * Math.min(1, age / md.lifeSamples));
          md.co = Math.cos(w) * md.dec;
          md.si = Math.sin(w) * md.dec;
        }
        const nx = md.co * md.x - md.si * md.y;
        const ny = md.si * md.x + md.co * md.y;
        md.x = nx;
        md.y = ny;
        sum += ny;
      }

      if (this.knockAmp > 0.001) {
        const z = this.rand() - 0.5;
        this.knockLow += this.knockCut * (z - this.knockLow);
        this.knockSlow += 0.04 * (this.knockLow - this.knockSlow);
        sum += (this.knockLow - this.knockSlow) * this.knockAmp;
        this.knockAmp *= this.knockDecay;
      }

      let env = 1;
      if (age < attackSamples) {
        const t = age / attackSamples;
        env = t * (2 - t); // Smooth quadratic onset
      }
      const rem = totalSamples - age;
      if (rem < fadeTail) env *= rem / fadeTail;

      const out = sum * env * gain;
      l[i] += out * pos.left;
      r[i] += out * pos.right;
      sl[i] += out * pos.left * sendGain;
      sr[i] += out * pos.right * sendGain;
    }
    return this.age < totalSamples;
  }
}

// 3. Sympathetic bowed-glass harmonic swell — ethereal floating polyphony across wet soil!
class SympathyVoice {
  constructor(note, pos, level, start, cfg) {
    this.kind = 'sympathy';
    this.pos = pos;
    this.start = start;
    const rand = randomStream(((note.at * RATE) | 0) ^ (note.site * 92821));
    const hz = clamp(note.hz, 180, 2500);
    const beat = 0.45 + 0.75 * rand();
    const attackSec = (0.24 + 0.24 * (note.open ?? 0.5)) * clamp(cfg.decayScale, 0.85, 1.45);
    const holdSec = (0.18 + 0.24 * (note.wet ?? 0.5)) * cfg.decayScale;
    const relSec = (1.85 + 1.35 * (note.open ?? 0.5)) * cfg.decayScale;

    this.attackS = Math.round(attackSec * RATE);
    this.holdEnd = this.attackS + Math.round(holdSec * RATE);
    this.relS = Math.round(relSec * RATE);
    this.totalS = this.holdEnd + this.relS;
    this.age = 0;

    // 4 luminous glass harmonics (fundamental pair + pure fifth + airy octave) with stereo beating.
    const freqs = [hz, hz + beat, hz * 1.4995, hz * 2.001];
    const amps = [0.54, 0.36, 0.16 * cfg.harmonicLift, 0.16 * (0.4 + (note.open ?? 0.4)) * cfg.harmonicLift];
    this.osc = [];
    for (let idx = 0; idx < freqs.length; idx++) {
      const f = freqs[idx];
      if (f > 12500 || amps[idx] < 0.01) continue;
      const w = TAU * f / RATE;
      const ph = rand() * TAU;
      this.osc.push({
        x: Math.cos(ph) * amps[idx],
        y: Math.sin(ph) * amps[idx],
        co: Math.cos(w),
        si: Math.sin(w),
        side: idx & 1 ? 1 : -1
      });
    }
    this.gain = level * 0.165 * (note.amp ** 1.12);
    this.sendGain = 1.65 * pos.send;
  }

  render(l, r, sl, sr) {
    const { osc, attackS, holdEnd, relS, totalS, gain, pos, sendGain } = this;
    const i0 = this.start;
    this.start = 0;
    const count = Math.min(BLOCK - i0, totalS - this.age);
    const oLen = osc.length;

    for (let k = 0; k < count; k++) {
      const i = i0 + k;
      const age = this.age++;
      let sumL = 0, sumR = 0;
      for (let m = 0; m < oLen; m++) {
        const o = osc[m];
        const nx = o.co * o.x - o.si * o.y;
        const ny = o.si * o.x + o.co * o.y;
        o.x = nx; o.y = ny;
        // Subtle L/R stereo shimmer width from detuned glass partials.
        sumL += ny * (o.side > 0 ? 1.12 : 0.88);
        sumR += ny * (o.side > 0 ? 0.88 : 1.12);
      }
      let env;
      if (age < attackS) {
        env = 0.5 - 0.5 * Math.cos(Math.PI * age / attackS);
      } else if (age < holdEnd) {
        env = 1.0;
      } else {
        const t = (age - holdEnd) / relS;
        env = (1 - t) ** 2.2;
      }
      const g = env * gain;
      const outL = sumL * g, outR = sumR * g;
      l[i] += outL * pos.left * 0.62;
      r[i] += outR * pos.right * 0.62;
      sl[i] += outL * pos.left * sendGain;
      sr[i] += outR * pos.right * sendGain;
    }
    return this.age < totalS;
  }
}

// 4. Capillary water-droplet harmonic with authentic Minnaert upward micro-chirp!
class DewVoice {
  constructor(note, pos, level, start) {
    this.pos = pos;
    this.start = start;
    const hz = clamp(note.hz, 460, 3200);
    this.w0 = TAU * hz / RATE;
    this.w1 = TAU * (hz * 2.756) / RATE;
    this.ph0 = 0;
    this.ph1 = 0;
    this.chirpS = Math.round(0.022 * RATE);
    const life = 0.26 + 0.34 * (note.wet ?? 0.5);
    this.dec0 = Math.exp(-1 / (life * RATE));
    this.dec1 = Math.exp(-1 / (life * 0.38 * RATE));
    this.a0 = 0.78;
    this.a1 = 0.22;
    this.totalS = Math.round(life * 5 * RATE);
    this.age = 0;
    this.gain = level * 0.145 * (note.amp ** 1.15);
    this.sendGain = 1.48 * pos.send;
  }

  render(l, r, sl, sr) {
    const { w0, w1, chirpS, dec0, dec1, totalS, gain, pos, sendGain } = this;
    const i0 = this.start;
    this.start = 0;
    const count = Math.min(BLOCK - i0, totalS - this.age);
    for (let k = 0; k < count; k++) {
      const i = i0 + k;
      const age = this.age++;
      // Subtle upward bubble/meniscus pitch glide over first 22 ms.
      const chirp = 1 + 0.022 * (1 - Math.exp(-age / chirpS));
      this.ph0 += w0 * chirp;
      this.ph1 += w1 * chirp;
      const att = age < 96 ? age / 96 : 1;
      const out = (Math.sin(this.ph0) * this.a0 + Math.sin(this.ph1) * this.a1) * att * gain;
      this.a0 *= dec0;
      this.a1 *= dec1;
      l[i] += out * pos.left;
      r[i] += out * pos.right;
      sl[i] += out * pos.left * sendGain;
      sr[i] += out * pos.right * sendGain;
    }
    return this.age < totalS;
  }
}

// 5. Crisp organic drying micro-fracture (thin-section parchment/wood aftershock).
class CrackVoice {
  constructor(note, pos, level, start) {
    this.pos = pos;
    this.start = start;
    const rand = randomStream(((note.at * RATE) | 0) ^ (note.site * 5381));
    const hz = clamp(note.hz * 2.4, 900, 3800);
    const w1 = TAU * hz / RATE;
    const w2 = TAU * Math.min(6800, hz * 1.87) / RATE;
    const d1 = Math.exp(-1 / (0.018 * RATE));
    const d2 = Math.exp(-1 / (0.009 * RATE));
    this.m1 = { x: 0.65, y: 0, co: Math.cos(w1) * d1, si: Math.sin(w1) * d1 };
    this.m2 = { x: 0.40, y: 0, co: Math.cos(w2) * d2, si: Math.sin(w2) * d2 };
    this.snap = 0.85;
    this.snapDec = Math.exp(-1 / (0.0022 * RATE));
    this.lp = 0;
    this.hp = 0;
    this.lpK = pole(4800);
    this.hpK = pole(1200);
    this.rand = rand;
    this.totalS = Math.round(0.095 * RATE);
    this.age = 0;
    this.gain = level * 0.13 * (note.amp ** 1.15);
    this.sendGain = 0.75 * pos.send;
  }

  render(l, r, sl, sr) {
    const { m1, m2, snapDec, lpK, hpK, totalS, gain, pos, sendGain } = this;
    const i0 = this.start;
    this.start = 0;
    const count = Math.min(BLOCK - i0, totalS - this.age);
    for (let k = 0; k < count; k++) {
      const i = i0 + k;
      this.age++;
      const z = this.rand() - 0.5;
      this.lp += lpK * (z - this.lp);
      this.hp += hpK * (this.lp - this.hp);
      const click = (this.lp - this.hp) * this.snap;
      this.snap *= snapDec;

      const x1 = m1.co * m1.x - m1.si * m1.y;
      const y1 = m1.si * m1.x + m1.co * m1.y;
      m1.x = x1; m1.y = y1;
      const x2 = m2.co * m2.x - m2.si * m2.y;
      const y2 = m2.si * m2.x + m2.co * m2.y;
      m2.x = x2; m2.y = y2;

      const out = (click + (y1 + y2) * 0.55) * gain;
      l[i] += out * pos.left;
      r[i] += out * pos.right;
      sl[i] += out * pos.left * sendGain;
      sr[i] += out * pos.right * sendGain;
    }
    return this.age < totalS;
  }
}

// 6. Delicate chitin-on-mineral footstep micro-tick (clean, crisp, never abrasive).
class StepVoice {
  constructor(note, pos, level, start) {
    this.pos = pos;
    this.start = start;
    const rand = randomStream(((note.at * RATE) | 0) ^ (note.ant * 12997));
    const hz = clamp(note.hz * (0.9 + 0.25 * rand()), 820, 4200);
    const w1 = TAU * hz / RATE;
    const w2 = TAU * Math.min(7200, hz * 2.64) / RATE;
    const d1 = Math.exp(-1 / (0.0065 * RATE));
    const d2 = Math.exp(-1 / (0.0032 * RATE));
    this.m1 = { x: 0.45, y: 0, co: Math.cos(w1) * d1, si: Math.sin(w1) * d1 };
    this.m2 = { x: 0.22, y: 0, co: Math.cos(w2) * d2, si: Math.sin(w2) * d2 };
    this.grain = 0.65;
    this.grainDec = Math.exp(-1 / (0.0038 * RATE));
    this.low = 0;
    this.high = 0;
    this.lowK = pole(3200 + 2000 * (1 - (note.wet ?? 0.5)));
    this.highK = pole(1100);
    this.rand = rand;
    this.totalS = Math.round(0.036 * RATE);
    this.age = 0;
    this.gain = level * 0.072 * (note.amp ** 1.15);
    this.sendGain = 0.32 * pos.send;
  }

  render(l, r, sl, sr) {
    const { m1, m2, grainDec, lowK, highK, totalS, gain, pos, sendGain } = this;
    const i0 = this.start;
    this.start = 0;
    const count = Math.min(BLOCK - i0, totalS - this.age);
    for (let k = 0; k < count; k++) {
      const i = i0 + k;
      this.age++;
      const z = this.rand() - 0.5;
      this.low += lowK * (z - this.low);
      this.high += highK * (this.low - this.high);
      const tick = (this.low - this.high) * this.grain;
      this.grain *= grainDec;

      const x1 = m1.co * m1.x - m1.si * m1.y;
      const y1 = m1.si * m1.x + m1.co * m1.y;
      m1.x = x1; m1.y = y1;
      const x2 = m2.co * m2.x - m2.si * m2.y;
      const y2 = m2.si * m2.x + m2.co * m2.y;
      m2.x = x2; m2.y = y2;

      const out = (tick + y1 + y2) * gain;
      l[i] += out * pos.left;
      r[i] += out * pos.right;
      sl[i] += out * pos.left * sendGain;
      sr[i] += out * pos.right * sendGain;
    }
    return this.age < totalS;
  }
}

// Whisper-quiet stereo weather-front air breath (adds tactile life to silences).
class WeatherAir {
  constructor() {
    this.rand = randomStream(0x2026a17);
    this.lpL = this.hpL = 0;
    this.lpR = this.hpR = 0;
    this.lpK = pole(860);
    this.hpK = pole(240);
    this.level = 0;
  }

  render(sl, sr, flux, centroidX, targetAmt) {
    const target = targetAmt * (0.35 + 0.95 * flux);
    const angle = (0.22 + 0.56 * clamp(centroidX)) * (Math.PI * 0.5);
    const gL = Math.cos(angle), gR = Math.sin(angle);
    const { lpK, hpK } = this;
    for (let i = 0; i < BLOCK; i++) {
      this.level += 0.0005 * (target - this.level);
      const zL = this.rand() - 0.5;
      const zR = this.rand() - 0.5;
      this.lpL += lpK * (zL - this.lpL);
      this.hpL += hpK * (this.lpL - this.hpL);
      this.lpR += lpK * (zR - this.lpR);
      this.hpR += hpK * (this.lpR - this.hpR);
      sl[i] += (this.lpL - this.hpL) * this.level * gL;
      sr[i] += (this.lpR - this.hpR) * this.level * gR;
    }
  }
}

export class LaminaSynth {
  constructor(mode = 'lamina') {
    this.modeName = MODES[mode] ? mode : 'lamina';
    this.cfg = { ...MODES[this.modeName] };
    this.targetCfg = MODES[this.modeName];
    this.voices = [];
    this.space = new LaminaSpace();
    this.master = new MasterChain();
    this.weather = new WeatherAir();
    this.maxVoices = 56;
  }

  setMode(mode) {
    if (!MODES[mode]) return;
    this.modeName = mode;
    this.targetCfg = MODES[mode];
  }

  blendConfig() {
    const c = this.cfg, t = this.targetCfg;
    for (const key of [
      'modal', 'fibre', 'sympathy', 'dew', 'crack', 'step',
      'attackScale', 'decayScale', 'knockScale', 'subWarmth', 'harmonicLift', 'fibreBright', 'fibreOct',
      'weather', 'wet', 'rt60', 'dampHz', 'shimmer', 'air', 'gain'
    ]) {
      c[key] += (t[key] - c[key]) * 0.12;
    }
  }

  spawn(note, frameTime, view, portrait, activeModal, activeFibre) {
    const cfg = this.cfg;
    const pos = spatialize(note.x, note.y, view, portrait, this.modeName === 'micro');
    const start = frameOffset(note.at, frameTime);
    let voice = null;

    // Gentle polyphonic breathing: when many flowers are ringing, soften quieter overlapping arrivals
    // so foreground phrasing and negative space remain transparent.
    const modalCalm = 1 / (1 + Math.max(0, activeModal - 7) * 0.12);
    const fibreCalm = 1 / (1 + Math.max(0, activeFibre - 6) * 0.13);

    if (note.kind === 'fibre' && note.amp > 0.04) {
      voice = new FibreVoice(note, pos, cfg.fibre * fibreCalm, start, cfg);
    } else if (note.kind === 'root' || note.kind === 'land' || note.kind === 'tear') {
      if (note.amp > 0.03) voice = new ModalVoice(note, pos, cfg.modal * modalCalm, start, cfg);
    } else if (note.kind === 'sympathy') {
      if (note.amp > 0.05) voice = new SympathyVoice(note, pos, cfg.sympathy, start, cfg);
    } else if (note.kind === 'dew') {
      voice = new DewVoice(note, pos, cfg.dew, start);
    } else if (note.kind === 'crack') {
      voice = new CrackVoice(note, pos, cfg.crack, start);
    } else if (note.kind === 'step') {
      if (note.amp > 0.07 && pos.near > 0.28) voice = new StepVoice(note, pos, cfg.step, start);
    }

    if (voice) {
      if (this.voices.length >= this.maxVoices) this.voices.shift();
      this.voices.push(voice);
    }
  }

  render(frame, view = FULL_VIEW, portrait = false) {
    this.blendConfig();
    const cfg = this.cfg;
    const l = new Float32Array(BLOCK);
    const r = new Float32Array(BLOCK);
    const sl = new Float32Array(BLOCK);
    const sr = new Float32Array(BLOCK);

    let activeModal = 0, activeFibre = 0;
    for (let v = 0; v < this.voices.length; v++) {
      const kind = this.voices[v].kind;
      if (kind === 'modal') activeModal++;
      else if (kind === 'fibre') activeFibre++;
    }

    for (const note of frame.notes) {
      this.spawn(note, frame.time, view, portrait, activeModal, activeFibre);
    }

    const alive = [];
    for (let v = 0; v < this.voices.length; v++) {
      const voice = this.voices[v];
      if (voice.render(l, r, sl, sr)) alive.push(voice);
    }
    this.voices = alive;

    // Ultra-subtle stereo weather air routed softly into the chamber.
    this.weather.render(sl, sr, frame.moistureFlux ?? 0.2, frame.wetCentroidX ?? 0.5, cfg.weather);

    // Bloom-driven octave shimmer rises gently as petals open across the slide.
    const shimmer = cfg.shimmer * (0.28 + 0.72 * (frame.totalBloom ?? 0));
    this.space.process(l, r, sl, sr, cfg.wet, cfg.rt60, shimmer, cfg.dampHz);
    this.master.process(l, r, cfg.gain, cfg.air);

    return [l, r];
  }
}

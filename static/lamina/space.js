// LaminaSpace — Modulated 8-channel Hadamard FDN stereo chamber with
// pre-delay, clean low-cut (zero bass mud), and bloom-driven octave shimmer,
// followed by a transparent optical-style master bus compressor & soft limiter.
import { clamp } from '../silk/world.js';

export const RATE = 48000;
const TAU = Math.PI * 2;
export const pole = hz => 1 - Math.exp(-TAU * hz / RATE);

class Allpass {
  constructor(len, g) {
    this.buf = new Float32Array(len);
    this.i = 0;
    this.g = g;
  }
  step(x) {
    const delayed = this.buf[this.i];
    const y = delayed - this.g * x;
    this.buf[this.i] = x + this.g * y;
    if (++this.i === this.buf.length) this.i = 0;
    return y;
  }
}

// Smooth dual-window Hanning granular octave-up shifter for gossamer shimmer tails.
class OctaveShimmer {
  constructor(win = 2800) {
    this.win = win;
    this.bufSize = 8192;
    this.mask = this.bufSize - 1;
    this.bufL = new Float32Array(this.bufSize);
    this.bufR = new Float32Array(this.bufSize);
    this.w = 0;
    this.p1 = 0;
    this.p2 = win * 0.5;
    this.hpL = this.hpR = 0;
    this.lpL = this.lpR = 0;
    this.hpK = pole(520);
    this.lpK = pole(4600);
  }

  step(inL, inR) {
    const { bufL, bufR, mask, win } = this;
    bufL[this.w] = inL;
    bufR[this.w] = inR;

    const read = (buf, phase) => {
      // Reading backward from write head at 2x speed => delay shrinks from win -> 0 (pitch +1 octave).
      const delay = win - phase;
      const pos = this.w - delay;
      const i0 = Math.floor(pos) & mask;
      const i1 = (i0 + 1) & mask;
      const frac = pos - Math.floor(pos);
      const env = 0.5 - 0.5 * Math.cos(TAU * phase / win);
      return (buf[i0] + (buf[i1] - buf[i0]) * frac) * env;
    };

    const rawL = read(bufL, this.p1) + read(bufL, this.p2);
    const rawR = read(bufR, this.p1) + read(bufR, this.p2);

    this.p1 += 1;
    if (this.p1 >= win) this.p1 -= win;
    this.p2 += 1;
    if (this.p2 >= win) this.p2 -= win;
    this.w = (this.w + 1) & mask;

    // Band-limit shimmer so it floats cleanly like translucent glass harmonics.
    this.hpL += this.hpK * (rawL - this.hpL);
    this.hpR += this.hpK * (rawR - this.hpR);
    this.lpL += this.lpK * ((rawL - this.hpL) - this.lpL);
    this.lpR += this.lpK * ((rawR - this.hpR) - this.lpR);
    return [this.lpL, this.lpR];
  }
}

const FDN_PRIMES = [1327, 1609, 1933, 2297, 2677, 3089, 3541, 4051];
const IN_SIGNS = [1, -1, 1, 1, -1, 1, -1, -1];

export class LaminaSpace {
  constructor() {
    this.preLen = Math.round(0.022 * RATE);
    this.preL = new Float32Array(this.preLen);
    this.preR = new Float32Array(this.preLen);
    this.preIdx = 0;

    // Input low-cut at 145 Hz keeps reverb crystal clear and prevents low-mid soup.
    this.inHpL = this.inHpR = 0;
    this.inHpK = pole(145);

    this.diffL = [new Allpass(197, 0.62), new Allpass(347, -0.58), new Allpass(541, 0.54)];
    this.diffR = [new Allpass(223, 0.61), new Allpass(379, -0.57), new Allpass(587, 0.53)];

    this.lines = FDN_PRIMES.map(n => new Float32Array(n + 32));
    this.idx = new Uint16Array(8);
    this.lp = new Float32Array(8);
    this.hp = new Float32Array(8);
    this.taps = new Float32Array(8);
    this.dampHz = 3600;
    this.dampK = new Float32Array(8);
    this.updateDamp(this.dampHz);
    this.loopHpK = pole(75);
    this.phase = Float64Array.from({ length: 8 }, (_, i) => i * 0.87);
    this.lfoStep = Float64Array.from({ length: 8 }, (_, i) => TAU * (0.09 + 0.017 * i) / RATE);

    this.shimmer = new OctaveShimmer(2800);
    this.shimFeedL = this.shimFeedR = 0;

    this.rt60 = 3.6;
    this.keep = new Float32Array(8);
    this.updateDecay(this.rt60);
  }

  updateDamp(dampHz) {
    this.dampHz = dampHz;
    for (let j = 0; j < 8; j++) {
      this.dampK[j] = pole(clamp(dampHz * (0.85 + 0.045 * j), 1200, 8200));
    }
  }

  updateDecay(rt60) {
    this.rt60 = rt60;
    for (let j = 0; j < 8; j++) {
      this.keep[j] = Math.pow(0.001, FDN_PRIMES[j] / (RATE * rt60));
    }
  }

  process(dryL, dryR, sendL, sendR, wetAmt, rt60, shimmerAmt, dampHz = 3600) {
    if (Math.abs(rt60 - this.rt60) > 0.05) {
      this.updateDecay(this.rt60 + (rt60 - this.rt60) * 0.15);
    }
    if (Math.abs(dampHz - this.dampHz) > 40) {
      this.updateDamp(this.dampHz + (dampHz - this.dampHz) * 0.15);
    }
    const { preL, preR, diffL, diffR, lines, idx, lp, hp, taps, dampK, loopHpK, keep, phase, lfoStep } = this;
    const n = dryL.length;
    const norm = Math.SQRT1_2 * 0.5; // 1 / sqrt(8) for orthogonal 8-point Walsh-Hadamard

    for (let i = 0; i < n; i++) {
      // Pre-delay + input high-pass.
      const pL = preL[this.preIdx];
      const pR = preR[this.preIdx];
      preL[this.preIdx] = sendL[i];
      preR[this.preIdx] = sendR[i];
      if (++this.preIdx === this.preLen) this.preIdx = 0;

      this.inHpL += this.inHpK * (pL - this.inHpL);
      this.inHpR += this.inHpK * (pR - this.inHpR);
      let a = pL - this.inHpL + this.shimFeedL * shimmerAmt;
      let b = pR - this.inHpR + this.shimFeedR * shimmerAmt;

      a = diffL[2].step(diffL[1].step(diffL[0].step(a)));
      b = diffR[2].step(diffR[1].step(diffR[0].step(b)));

      // Read modulated delay taps with air damping & DC cleanup.
      for (let j = 0; j < 8; j++) {
        const line = lines[j];
        const len = line.length;
        phase[j] += lfoStep[j];
        if (phase[j] > TAU) phase[j] -= TAU;
        const mod = 12 + 8.5 * Math.sin(phase[j]);
        const whole = Math.floor(mod);
        const frac = mod - whole;
        let k = idx[j] + whole;
        if (k >= len) k -= len;
        const next = k + 1 === len ? 0 : k + 1;
        const sample = line[k] + frac * (line[next] - line[k]);
        lp[j] += dampK[j] * (sample - lp[j]);
        hp[j] += loopHpK * (lp[j] - hp[j]);
        taps[j] = lp[j] - hp[j];
      }

      const outL = 0.24 * a + 0.56 * (taps[0] - taps[2] + taps[4] - taps[6]);
      const outR = 0.24 * b + 0.56 * (taps[1] + taps[3] - taps[5] - taps[7]);

      // Compute octave shimmer gently from the stereo reverb field (cross-fed for width).
      if (shimmerAmt > 0.002) {
        const [sL, sR] = this.shimmer.step(outR * 0.65, outL * 0.65);
        this.shimFeedL = sL;
        this.shimFeedR = sR;
      } else {
        this.shimFeedL *= 0.99;
        this.shimFeedR *= 0.99;
      }

      // Fast 8-point Walsh-Hadamard orthogonal mixing.
      for (let stride = 1; stride < 8; stride <<= 1) {
        for (let j = 0; j < 8; j++) {
          if (j & stride) continue;
          const x = taps[j], y = taps[j + stride];
          taps[j] = x + y;
          taps[j + stride] = x - y;
        }
      }

      for (let j = 0; j < 8; j++) {
        const input = (j & 1 ? b : a) * IN_SIGNS[j] * 0.42;
        lines[j][idx[j]] = input + keep[j] * taps[j] * norm;
        if (++idx[j] === lines[j].length) idx[j] = 0;
      }

      dryL[i] += outL * wetAmt;
      dryR[i] += outR * wetAmt;
    }
  }
}

export class MasterChain {
  constructor() {
    this.dcL = this.dcR = 0;
    this.dcK = pole(32);
    // Gentle clarity shelf: subtle lift above 3.2 kHz for glass/silk air.
    this.airL = this.airR = 0;
    this.airK = pole(3200);
    // Optical-style RMS bus envelope.
    this.rms = 0;
    this.attK = pole(18);
    this.relK = pole(3.5);
    this.gainSmooth = 1;
  }

  process(l, r, masterGain = 1.0, airBoost = 0.16) {
    const { dcK, airK, attK, relK } = this;
    for (let i = 0; i < l.length; i++) {
      this.dcL += dcK * (l[i] - this.dcL);
      this.dcR += dcK * (r[i] - this.dcR);
      let xL = l[i] - this.dcL;
      let xR = r[i] - this.dcR;

      // Subtle translucent air shelf.
      this.airL += airK * (xL - this.airL);
      this.airR += airK * (xR - this.airR);
      xL += (xL - this.airL) * airBoost;
      xR += (xR - this.airR) * airBoost;

      // Smooth optical bus leveling so busy polyphonic clusters stay lush and open.
      const energy = 0.5 * (xL * xL + xR * xR);
      const k = energy > this.rms ? attK : relK;
      this.rms += k * (energy - this.rms);
      const env = Math.sqrt(this.rms + 1e-9);
      const target = env > 0.28 ? Math.pow(0.28 / env, 0.58) : 1.0;
      this.gainSmooth += 0.002 * (target - this.gainSmooth);

      const g = masterGain * this.gainSmooth;
      l[i] = 0.91 * Math.tanh(xL * g);
      r[i] = 0.91 * Math.tanh(xR * g);
    }
  }
}

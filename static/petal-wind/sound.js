// Petal-Wind Multi-Dimensional Sound Engine v2 (꽃잎바람)
// Pure ES module usable identically in Web AudioWorklet AND offline Node.js renders.
// Zero per-sample heap allocations in renderBlock().
//
// 6 coupled non-percussive botanical-electronic synthesis layers:
//  1. Swaying Flower Formant Choir + Wind-Modulated Stereo Tape Chorus + Brittle Wavefold
//  2. Granular Pollen Micro-Cloud (staggered Hann-windowed crystalline grains) + Stereo Wind Air-Bed
//  3. Cross-Pollination Ring-Modulation Shimmer & Two-Syllable Elastic FM Ant Antenna Dialogue
//  4. Ant-Scale Hollow Wooden/Ceramic Seed Capsules + Sub-Bass Proximity Gravity + Reverse Germination Swell
//  5. Karplus-Strong Fibrous Guqin Roots + Organic Granular Fiber Drag & Whisper Steps (density-choked)
//  6. Ant's-Ear Canopy Cathedral Lens + Hadamard FDN Paper Room + Asymmetric Tape Ping-Pong Dub
//     + Master Bus (24 Hz HPF, monoizeSub <105 Hz, M/S width >240 Hz, Bus Glue, 2.5 ms Lookahead Limiter)

export const RATE = 48000;
export const BLOCK = 128;

const TAU = Math.PI * 2;
const { sin, cos, exp, abs, max, min, sqrt, tanh, pow, round } = Math;

function clamp(v, lo = 0, hi = 1) {
  return v < lo ? lo : v > hi ? hi : v;
}

function createRng(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Biquad {
  constructor() {
    this.b0 = 1; this.b1 = 0; this.b2 = 0;
    this.a1 = 0; this.a2 = 0;
    this.x1 = 0; this.x2 = 0;
    this.y1 = 0; this.y2 = 0;
  }

  reset() {
    this.x1 = this.x2 = this.y1 = this.y2 = 0;
  }

  setLowpass(sr, freq, q = 0.7071) {
    const f = clamp(freq, 18, sr * 0.44);
    const w0 = (TAU * f) / sr;
    const cosw = cos(w0);
    const alpha = sin(w0) / (2 * max(q, 0.1));
    const a0 = 1 + alpha;
    this.b0 = ((1 - cosw) * 0.5) / a0;
    this.b1 = (1 - cosw) / a0;
    this.b2 = this.b0;
    this.a1 = (-2 * cosw) / a0;
    this.a2 = (1 - alpha) / a0;
    return this;
  }

  setHighpass(sr, freq, q = 0.7071) {
    const f = clamp(freq, 12, sr * 0.44);
    const w0 = (TAU * f) / sr;
    const cosw = cos(w0);
    const alpha = sin(w0) / (2 * max(q, 0.1));
    const a0 = 1 + alpha;
    this.b0 = ((1 + cosw) * 0.5) / a0;
    this.b1 = -(1 + cosw) / a0;
    this.b2 = this.b0;
    this.a1 = (-2 * cosw) / a0;
    this.a2 = (1 - alpha) / a0;
    return this;
  }

  setBandpass(sr, freq, q = 1.5) {
    const f = clamp(freq, 24, sr * 0.44);
    const w0 = (TAU * f) / sr;
    const cosw = cos(w0);
    const alpha = sin(w0) / (2 * max(q, 0.12));
    const a0 = 1 + alpha;
    this.b0 = alpha / a0;
    this.b1 = 0;
    this.b2 = -alpha / a0;
    this.a1 = (-2 * cosw) / a0;
    this.a2 = (1 - alpha) / a0;
    return this;
  }

  process(x) {
    let y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2
          - this.a1 * this.y1 - this.a2 * this.y2;
    if (abs(y) < 1e-24) y = 0;
    this.x2 = this.x1;
    this.x1 = x;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}

function warmSaturate(x, drive = 1.0, asym = 0.07) {
  const s = x * drive + asym;
  return (tanh(s) - tanh(asym)) / max(drive, 0.001);
}

function worldPan(nx, spread = 0.86) {
  const p = clamp((nx * 2 - 1) * spread, -1, 1);
  const angle = (p + 1) * 0.25 * Math.PI;
  return [cos(angle), sin(angle)];
}

// ============================================================================
// 1. SWAYING FLOWER FORMANT CHOIR (Rich Harmonic Veil + Wind Doppler + Brittle Fold)
// ============================================================================
class FlowerFormantSlot {
  constructor() {
    this.active = false;
    this.id = 0;
    this.gain = 0;
    this.targetGain = 0;
    this.x = 0.5;
    this.baseFreq = 160;
    this.targetFreq = 160;
    this.f1 = 360;
    this.f2 = 960;
    this.targetF1 = 360;
    this.targetF2 = 960;
    this.brittle = 0;
    this.targetBrittle = 0;
    this.swayX = 0;
    this.swaySpeed = 0;
    this.tremor = 0;
    this.canopyBoost = 0; // rises when witness ant stands underneath this specific flower!

    this.pL = new Float64Array(5);
    this.pR = new Float64Array(5);
    for (let k = 0; k < 5; k++) {
      this.pL[k] = k * 1.13;
      this.pR[k] = k * 1.97 + 0.9;
    }
    this.breathLfo = 0;
    this.breathRate = 0.22;

    this.bp1L = new Biquad();
    this.bp2L = new Biquad();
    this.bp1R = new Biquad();
    this.bp2R = new Biquad();
    this.filtCounter = 0;
  }

  assign(f, canopyIntimacy) {
    if (!this.active || this.id !== f.id) {
      this.active = true;
      this.id = f.id;
      this.baseFreq = f.baseFreq;
      this.f1 = f.f1;
      this.f2 = f.f2;
      this.brittle = f.brittle;
      this.x = f.x;
      this.breathRate = 0.16 + ((f.id * 37) % 100) * 0.0022;
      this.breathLfo = ((f.id * 1.618) % 1) * TAU;
    }
    this.targetFreq = f.baseFreq;
    this.x += (f.x - this.x) * 0.25;
    this.swayX += (f.swayX - this.swayX) * 0.35;
    this.swaySpeed += (f.swaySpeed - this.swaySpeed) * 0.35;
    this.tremor += (f.tremor - this.tremor) * 0.4;
    this.targetBrittle = f.brittle;
    this.canopyBoost += (canopyIntimacy - this.canopyBoost) * 0.25;

    // Formants unfold upward with open & glide smoothly along wind sway!
    const swayShift = 1 + this.swayX * 0.24;
    this.targetF1 = f.f1 * (0.78 + 0.36 * f.open) * swayShift * (1 + 0.24 * f.brittle);
    this.targetF2 = f.f2 * (0.76 + 0.46 * f.open) * (1 - this.swayX * 0.16) * (1 + 0.36 * f.brittle);

    // True negative-space silence in calm air (floor 0.025!), rising silkily when wind catches petals or ant enters shade!
    const gustPush = pow(clamp(this.swaySpeed * 0.95, 0, 1.4), 1.45);
    const motionDrive = clamp(0.025 + gustPush * 1.05 + this.tremor * 0.85 + this.canopyBoost * 0.72, 0, 1.55);
    this.targetGain = f.open * motionDrive * 0.155;
  }

  release() {
    this.targetGain = 0;
  }

  render(sr, rng, flowerBusL, flowerBusR, duckArr, n) {
    if (!this.active && this.gain < 1e-5) return;
    const [gL, gR] = worldPan(clamp(this.x + this.swayX * 0.12, 0.04, 0.96), 0.88);
    // Translucent botanical overtones (soft hollow intervals — zero reed-organ buzz!)
    const ratios = [1.0, 1.503, 2.009, 3.021, 4.19];
    const amps   = [0.46, 0.24, 0.16, 0.09, 0.05];

    for (let i = 0; i < n; i++) {
      this.gain += (this.targetGain - this.gain) * 0.00045;
      if (this.gain < 1e-5 && this.targetGain === 0) {
        this.active = false;
        return;
      }
      this.baseFreq += (this.targetFreq - this.baseFreq) * 0.0008;
      this.f1 += (this.targetF1 - this.f1) * 0.0009;
      this.f2 += (this.targetF2 - this.f2) * 0.0009;
      this.brittle += (this.targetBrittle - this.brittle) * 0.0006;

      this.breathLfo += (TAU * this.breathRate) / sr;
      if (this.breathLfo > TAU) this.breathLfo -= TAU;
      const breathMod = 0.58 + 0.42 * sin(this.breathLfo);

      if ((this.filtCounter++ & 63) === 0) {
        const q1 = 2.6 + this.brittle * 2.2;
        const q2 = 3.2 + this.brittle * 2.6;
        this.bp1L.setBandpass(sr, this.f1 * 0.975, q1);
        this.bp2L.setBandpass(sr, this.f2 * 1.025, q2);
        this.bp1R.setBandpass(sr, this.f1 * 1.025, q1);
        this.bp2R.setBandpass(sr, this.f2 * 0.975, q2);
      }

      // Wind-coupled Doppler pitch sway + subtle organic stereo chorus detune!
      const doppler = 1 + this.swayX * 0.025 + sin(this.pL[0] * 0.012) * this.swaySpeed * 0.005;
      const fL = this.baseFreq * doppler;
      const fR = this.baseFreq * doppler * (1.0038 + 0.004 * this.swaySpeed);

      let sL = 0, sR = 0;
      for (let k = 0; k < 5; k++) {
        this.pL[k] += (TAU * fL * ratios[k]) / sr;
        this.pR[k] += (TAU * fR * ratios[k]) / sr;
        if (this.pL[k] > TAU) this.pL[k] -= TAU;
        if (this.pR[k] > TAU) this.pR[k] -= TAU;
        sL += sin(this.pL[k]) * amps[k];
        sR += sin(this.pR[k]) * amps[k];
      }

      // Airy silk-petal breath exciter increases when gusts bend petals!
      const breath = 0.08 + this.swaySpeed * 0.24;
      const exL = sL + (rng() * 2 - 1) * breath;
      const exR = sR + (rng() * 2 - 1) * breath;

      let wL = exL, wR = exR;
      if (this.brittle > 0.04) {
        const fold = this.brittle * 0.65;
        wL = exL * (1 - fold * 0.3) + sin(exL * (2.6 + fold * 1.8)) * fold * 0.32;
        wR = exR * (1 - fold * 0.3) + sin(exR * (2.6 + fold * 1.8)) * fold * 0.32;
      }

      const satL = warmSaturate(wL * 1.25, 1.25, 0.05);
      const satR = warmSaturate(wR * 1.25, 1.25, 0.05);

      // Sculpted translucent formants + airy upper veil
      const formL = this.bp1L.process(satL) * 1.75 + this.bp2L.process(satL) * 1.55 + sin(this.pL[0]) * 0.16;
      const formR = this.bp1R.process(satR) * 1.75 + this.bp2R.process(satR) * 1.55 + sin(this.pR[0]) * 0.16;

      const sc = 1.0 / (1.0 + duckArr[i] * 2.1);
      const wrap = this.canopyBoost * 0.52;
      const panL = gL * (1 - wrap) + 0.86 * wrap;
      const panR = gR * (1 - wrap) + 0.86 * wrap;
      const env = this.gain * breathMod * sc;
      flowerBusL[i] += formL * env * panL;
      flowerBusR[i] += formR * env * panR;
    }
  }
}

// ============================================================================
// 2. GRANULAR POLLEN MICRO-CLOUD (Staggered Hann-Windowed Crystalline Dust)
// ============================================================================
class PollenGrain {
  constructor() {
    this.active = false;
    this.delay = 0;
    this.pos = 0;
    this.len = 1;
    this.freq1 = 900;
    this.freq2 = 1350;
    this.p1 = 0;
    this.p2 = 0;
    this.amp = 0;
    this.gL = 0.7;
    this.gR = 0.7;
    this.noiseMix = 0.3;
    this.dubSend = 0.72;
    this.bp = new Biquad();
  }

  trigger(sr, rng, opts) {
    this.active = true;
    this.delay = max(0, round((opts.delaySec ?? 0) * sr));
    this.pos = 0;
    this.len = max(512, round((opts.durSec ?? 0.095) * sr));
    this.freq1 = clamp(opts.freq1 ?? 950, 280, 4600);
    this.freq2 = clamp(opts.freq2 ?? this.freq1 * 1.503, 340, 6000);
    this.p1 = rng() * TAU;
    this.p2 = rng() * TAU;
    this.amp = opts.amp ?? 0.14;
    const [gL, gR] = worldPan(clamp(opts.nx ?? 0.5, 0.03, 0.97), 0.94);
    this.gL = gL;
    this.gR = gR;
    this.noiseMix = opts.noiseMix ?? 0.30;
    this.dubSend = opts.dubSend ?? 0.76;
    this.bp.reset();
    this.bp.setBandpass(sr, clamp(this.freq1 * 1.35, 720, 6400), 3.2);
  }

  render(sr, rng, dryL, dryR, roomL, roomR, dubL, dubR, n) {
    if (!this.active) return;
    for (let i = 0; i < n; i++) {
      if (this.delay > 0) { this.delay--; continue; }
      if (this.pos >= this.len) { this.active = false; return; }
      const u = this.pos / this.len;
      const env = 0.5 * (1 - cos(TAU * u)); // silky zero-click Hann window
      // Tiny upward crystalline shimmer drift across the grain's brief life
      const drift = 1 + 0.015 * u;
      this.p1 += (TAU * this.freq1 * drift) / sr;
      this.p2 += (TAU * this.freq2 * drift) / sr;
      const tone = sin(this.p1) * 0.62 + sin(this.p2) * 0.38;
      const air = this.bp.process(rng() * 2 - 1) * 2.1;
      const sig = (tone * (1 - this.noiseMix) + air * this.noiseMix) * env * this.amp;

      const l = sig * this.gL;
      const r = sig * this.gR;
      dryL[i] += l * 0.68;
      dryR[i] += r * 0.68;
      roomL[i] += l * 0.54;
      roomR[i] += r * 0.54;
      dubL[i] += l * this.dubSend;
      dubR[i] += r * this.dubSend;
      this.pos++;
    }
  }
}

// ============================================================================
// 3. KARPLUS-STRONG FIBROUS ROOT WAVEGUIDE (Unpitched Guqin Wet/Dry Bend)
// ============================================================================
class RootString {
  constructor() {
    this.active = false;
    this.buf = new Float32Array(2048);
    this.w = 0;
    this.len = 200;
    this.targetLen = 200;
    this.damp = 0.992;
    this.lp = 0;
    this.lpCoeff = 0.35;
    this.age = 0;
    this.maxAge = 2.6;
    this.gL = 0.7;
    this.gR = 0.7;
    this.roomSend = 0.42;
    this.dubSend = 0.36;
  }

  pluck(sr, rng, ev, choke) {
    this.active = true;
    const lenPx = clamp(ev.rootLen ?? 70, 20, 145);
    const wet = clamp(ev.wet ?? 0.5, 0, 1);
    const tension = clamp(ev.tension ?? 0.5, 0.1, 1);
    const frac = clamp(ev.frac ?? 0.5, 0.08, 0.92);

    const baseHz = clamp((265 - lenPx * 1.1) * (0.72 + tension * 0.50) * (1.08 - wet * 0.25), 80, 380);
    const startHz = baseHz * (1.0 + (0.04 + wet * 0.12)); // wet roots bend smoothly downward!
    this.len = clamp(sr / startHz, 40, 1400);
    this.targetLen = clamp(sr / baseHz, 40, 1400);

    this.damp = (0.988 + wet * 0.007) - choke * 0.015;
    this.lpCoeff = clamp(0.20 + wet * 0.44, 0.14, 0.68);
    this.age = 0;
    this.maxAge = (1.8 + wet * 1.2) * (1 - choke * 0.42);
    this.lp = 0;
    this.w = 0;

    const [gL, gR] = worldPan(clamp((ev.x ?? 600) / 1200, 0.05, 0.95), 0.84);
    this.gL = gL;
    this.gR = gR;
    this.roomSend = 0.44 - choke * 0.24;
    this.dubSend = 0.38 - choke * 0.26;

    this.buf.fill(0);
    const nLen = min(1400, round(this.len));
    const amp = 0.24 * (ev.carrying ? 1.18 : 0.94);
    let smooth = 0;
    for (let k = 0; k < nLen; k++) {
      const u = k / nLen;
      const tri = u < frac ? u / frac : (1 - u) / (1 - frac);
      smooth = smooth * 0.58 + (rng() * 2 - 1) * 0.42;
      this.buf[k] = (smooth * 0.58 + (tri * 2 - 1) * 0.42) * amp;
    }
  }

  render(sr, dryL, dryR, roomL, roomR, dubL, dubR, subEnv, n) {
    if (!this.active) return;
    const BLEN = 2048;
    const mask = BLEN - 1;
    for (let i = 0; i < n; i++) {
      this.age += 1 / sr;
      if (this.age >= this.maxAge) { this.active = false; return; }
      this.len += (this.targetLen - this.len) * 0.00016;

      let rPos = this.w - this.len;
      while (rPos < 0) rPos += BLEN;
      const i0 = Math.floor(rPos) & mask;
      const i1 = (i0 + 1) & mask;
      const f = rPos - Math.floor(rPos);
      const raw = this.buf[i0] * (1 - f) + this.buf[i1] * f;

      this.lp = raw * (1 - this.lpCoeff) + this.lp * this.lpCoeff;
      const fb = warmSaturate(this.lp * this.damp, 1.10, 0.03);
      this.buf[this.w] = fb;
      this.w = (this.w + 1) & mask;

      const fade = this.age > this.maxAge - 0.14 ? max(0, (this.maxAge - this.age) / 0.14) : 1;
      const sig = fb * fade;
      const l = sig * this.gL;
      const r = sig * this.gR;
      dryL[i] += l;
      dryR[i] += r;
      roomL[i] += l * this.roomSend;
      roomR[i] += r * this.roomSend;
      dubL[i] += l * this.dubSend;
      dubR[i] += r * this.dubSend;

      const m = abs(sig) * 0.4;
      if (m > subEnv[i]) subEnv[i] = m;
    }
  }
}

// ============================================================================
// 4. NON-PERCUSSIVE ORGANIC EVENT VOICES
//    - seed_drop / seed_place: hollow wooden-ceramic capsule resonance (NO 808 kick!)
//    - seed_crack: dry fibrous husk split + soft-attack earthy sub-bloom
//    - seed_swell: eerie reverse-envelope suction breath before germination
//    - cross_pollinate: luminous Ring-Modulation sum/difference sideband shimmer!
//    - ant_greet: two-syllable staggered elastic FM antenna call-and-response!
//    - flower_bloom: slow lush formant-opening spectral sigh
//    - flower_shed / shade_enter: papery rustle & translucent canopy air shift
//    - seed_roll: irregular silky-fibrous granular paper drag (zero rhythmic clicks!)
//    - step: whisper-quiet tactile fiber touch
// ============================================================================
class EventVoice {
  constructor() {
    this.active = false;
    this.kind = '';
    this.t = 0;
    this.dur = 0.1;
    this.amp = 0.3;
    this.gL = 0.7;
    this.gR = 0.7;
    this.roomSend = 0.25;
    this.dubSend = 0;
    this.trackSub = false;

    this.f1 = 180; this.f2 = 420; this.f3 = 720;
    this.p1 = 0; this.p2 = 0; this.p3 = 0;
    this.tau1 = 0.12; this.tau2 = 0.03;
    this.atkLen = 0.008;
    this.wet = 0.5;

    this.bpL1 = new Biquad();
    this.bpL2 = new Biquad();
    this.bpR1 = new Biquad();
    this.bpR2 = new Biquad();
    this.lp = new Biquad();
    this.hp = new Biquad();
  }

  trigger(sr, rng, ev, choke) {
    this.active = true;
    this.kind = ev.kind;
    this.t = 0;
    this.p1 = 0; this.p2 = 0; this.p3 = 0;
    this.wet = clamp(ev.wet ?? 0.5, 0, 1);
    this.trackSub = false;
    this.bpL1.reset(); this.bpL2.reset();
    this.bpR1.reset(); this.bpR2.reset();
    this.lp.reset(); this.hp.reset();

    const nx = clamp((ev.x ?? 600) / 1200, 0.04, 0.96);
    const [gL, gR] = worldPan(nx, 0.88);
    this.gL = gL;
    this.gR = gR;
    const drift = 1 + (rng() - 0.5) * 0.08;

    if (ev.kind === 'seed_crack') {
      // Germination rupture: crisp dry husk split + soft-attack warm earthy bloom (NO techno kick!)
      this.dur = 1.05;
      this.f1 = clamp((ev.subFreq ?? 56) * drift, 46, 86);
      this.f2 = clamp((ev.freq ?? 190) * 1.32, 160, 420);
      this.f3 = this.f2 * 2.41;
      this.atkLen = 0.022; // soft 22 ms bloom -> deep resonant earth, zero kick punch!
      this.tau1 = 0.34;
      this.tau2 = 0.035;
      this.amp = 0.58;
      this.trackSub = true;
      this.roomSend = 0.48;
      this.dubSend = 0.52;
      this.lp.setLowpass(sr, 260, 0.8);
      this.bpL1.setBandpass(sr, 1380 * drift, 1.5);
      this.bpR1.setBandpass(sr, 1620 * drift, 1.5);
      this.bpL2.setBandpass(sr, 3600 * drift, 1.6);
      this.bpR2.setBandpass(sr, 4100 * drift, 1.6);
    } else if (ev.kind === 'seed_drop' || ev.kind === 'seed_place') {
      // Hollow wooden-ceramic seed capsule settling onto taut handmade paper!
      const isDrop = ev.kind === 'seed_drop';
      const mass = clamp(ev.mass ?? 1.0, 0.7, 1.35);
      this.dur = isDrop ? 0.36 : 0.20;
      this.f1 = clamp((ev.subFreq ?? 62) * 1.15 * drift, 56, 98); // subtle gentle paper-membrane warmth
      this.f2 = clamp((285 / sqrt(mass)) * drift, 180, 390);      // hollow wooden shell mode 1
      this.f3 = this.f2 * (2.32 + rng() * 0.24);                  // inharmonic shell mode 2
      this.atkLen = isDrop ? 0.008 : 0.006;
      this.tau1 = isDrop ? 0.095 : 0.052;
      this.tau2 = isDrop ? 0.034 : 0.020;
      this.amp = isDrop ? 0.34 : 0.20;
      this.trackSub = isDrop;
      this.roomSend = isDrop ? 0.38 : 0.22;
      this.dubSend = isDrop ? 0.34 : 0.12;
      this.lp.setLowpass(sr, 210, 0.75);
      this.bpL1.setBandpass(sr, 1180 * drift, 1.8);
      this.bpR1.setBandpass(sr, 1340 * drift, 1.8);
    } else if (ev.kind === 'seed_swell') {
      // Eerie 720 ms reverse-envelope suction inhale right before germination!
      this.dur = 0.72;
      this.f1 = clamp(ev.subFreq ?? 54, 44, 84);
      this.f2 = clamp(ev.freq ?? 190, 115, 340);
      this.amp = 0.44;
      this.roomSend = 0.42;
      this.dubSend = 0.32;
      this.bpL1.setBandpass(sr, 760, 2.2);
      this.bpR1.setBandpass(sr, 860, 2.2);
    } else if (ev.kind === 'cross_pollinate') {
      // Luminous Ring-Modulation bloom between Source Flower A & Target Flower B!
      this.dur = 2.15;
      this.f1 = clamp(ev.freqA ?? 180, 95, 350) * 2.0;
      this.f2 = clamp(ev.freqB ?? 240, 95, 350) * 2.0;
      this.f3 = clamp(0.5 * (this.f1 + this.f2), 190, 620);
      this.atkLen = 0.048; // silky glassy bloom!
      this.amp = ev.viaAnt ? 0.30 : 0.26;
      this.roomSend = 0.62;
      this.dubSend = 0.74;
      this.trackSub = true;
      this.bpL1.setBandpass(sr, clamp(this.f1 + this.f2, 460, 2600), 1.35);
      this.bpR1.setBandpass(sr, clamp(this.f1 + this.f2 * 1.05, 480, 2750), 1.35);
      this.hp.setHighpass(sr, 190, 0.7);
    } else if (ev.kind === 'flower_bloom') {
      // Lush slow-unfolding spectral/formant breath when a new flower opens!
      this.dur = 2.35;
      this.f1 = clamp(ev.freq ?? 165, 92, 315);
      this.f2 = clamp(ev.f1 ?? 360, 220, 740);
      this.f3 = clamp(ev.f2 ?? 980, 580, 1850);
      this.atkLen = 0.28;
      this.amp = 0.38;
      this.roomSend = 0.68;
      this.dubSend = 0.56;
      this.bpL1.setBandpass(sr, this.f2, 2.4);
      this.bpR1.setBandpass(sr, this.f2 * 1.04, 2.4);
      this.bpL2.setBandpass(sr, this.f3, 3.0);
      this.bpR2.setBandpass(sr, this.f3 * 0.96, 3.0);
    } else if (ev.kind === 'ant_greet') {
      // Two-syllable staggered elastic FM + brushed antenna call-and-response!
      this.dur = 0.24;
      this.f1 = clamp((ev.freqA ?? 190) * 2.2, 280, 820);
      this.f2 = clamp((ev.freqB ?? 250) * 2.5, 320, 960);
      this.atkLen = 0.006;
      this.tau1 = 0.030;
      this.amp = ev.hasPollen ? 0.28 : 0.20;
      this.roomSend = 0.34;
      this.dubSend = ev.hasPollen ? 0.44 : 0.22;
      this.bpL1.setBandpass(sr, 1650 * drift, 2.0);
      this.bpR1.setBandpass(sr, 1950 * drift, 2.0);
      this.lp.setLowpass(sr, 3600, 0.8);
    } else if (ev.kind === 'flower_shed' || ev.kind === 'shade_enter') {
      const isShed = ev.kind === 'flower_shed';
      this.dur = isShed ? 0.78 : 0.36;
      this.f1 = clamp(ev.freq ?? 180, 95, 340);
      this.atkLen = isShed ? 0.035 : 0.055;
      this.tau1 = isShed ? 0.22 : 0.11;
      this.amp = isShed ? 0.28 : 0.18;
      this.roomSend = isShed ? 0.56 : 0.50;
      this.dubSend = isShed ? 0.48 : 0.28;
      this.bpL1.setBandpass(sr, isShed ? 2200 * drift : (ev.f1 ?? 440), isShed ? 1.4 : 2.2);
      this.bpR1.setBandpass(sr, isShed ? 2650 * drift : (ev.f1 ?? 440) * 1.07, isShed ? 1.4 : 2.2);
    } else if (ev.kind === 'seed_roll') {
      // Silky-fibrous granular paper drag — raised-cosine soft puff (ZERO rhythmic tick!)
      const shade = clamp(ev.shade ?? 0, 0, 1);
      const grain = clamp(ev.grain ?? 0.5, 0.1, 1);
      this.dur = (0.075 + rng() * 0.055) * (1 - choke * 0.32);
      this.f1 = clamp((ev.subFreq ?? 68) * 2.4 * drift, 120, 260);
      this.amp = 0.125;
      this.roomSend = 0.22 + shade * 0.16;
      this.dubSend = 0.06;
      const cut = (1 - shade * 0.35) * (1 - this.wet * 0.2);
      this.bpL1.setBandpass(sr, (640 + grain * 480) * drift * cut, 1.3);
      this.bpR1.setBandpass(sr, (740 + grain * 520) * drift * cut, 1.3);
      this.bpL2.setBandpass(sr, (1950 + grain * 800) * drift * cut, 1.5);
      this.bpR2.setBandpass(sr, (2250 + grain * 850) * drift * cut, 1.5);
      this.hp.setHighpass(sr, 120, 0.7);
    } else {
      // Whisper-quiet tactile step / soft seed_grip (no snare-rimshot clicks!)
      const isGrip = ev.kind === 'seed_grip';
      const shade = clamp(ev.shade ?? 0, 0, 1);
      const grain = clamp(ev.grain ?? 0.5, 0.1, 1);
      this.dur = (isGrip ? 0.072 : 0.044) * (1 - choke * 0.35);
      this.f1 = (isGrip ? 260 : 390) * drift;
      this.atkLen = isGrip ? 0.003 : 0.004; // smooth brush attack -> zero digital tick!
      this.tau1 = (isGrip ? 0.016 : 0.009) * (1 - choke * 0.4);
      this.tau2 = (isGrip ? 0.019 : 0.011) * (1 - choke * 0.45);
      this.amp = isGrip ? 0.18 : (ev.isFocus ? 0.085 : 0.052);
      this.roomSend = (0.18 - choke * 0.12) + shade * 0.18;
      this.dubSend = isGrip ? 0.12 : 0.0;
      const cut = (1 - shade * 0.35) * (1 - this.wet * 0.2);
      this.bpL1.setBandpass(sr, (1050 + grain * 550) * drift * cut, 1.5);
      this.bpR1.setBandpass(sr, (1220 + grain * 580) * drift * cut, 1.5);
      this.bpL2.setBandpass(sr, (2800 + grain * 900) * drift * cut, 1.6);
      this.bpR2.setBandpass(sr, (3150 + grain * 950) * drift * cut, 1.6);
      this.hp.setHighpass(sr, 190, 0.75);
    }
  }

  render(sr, rng, dryL, dryR, roomL, roomR, dubL, dubR, subEnv, n) {
    if (!this.active) return;
    const invSr = 1 / sr;
    const kind = this.kind;

    for (let i = 0; i < n; i++) {
      const t = this.t;
      if (t >= this.dur) { this.active = false; return; }
      this.t += invSr;

      let l = 0, r = 0;

      if (kind === 'seed_crack') {
        // Soft-attack earthy sub bloom + crisp organic husk split!
        const atkSub = t < this.atkLen ? 0.5 * (1 - cos(Math.PI * t / this.atkLen)) : 1;
        const atkCrisp = t < 0.0012 ? t / 0.0012 : 1;
        this.p1 += TAU * (this.f1 * (1 + 0.08 * exp(-t / 0.045))) * invSr;
        this.p2 += TAU * this.f2 * invSr;
        this.p3 += TAU * this.f3 * invSr;

        const sub = this.lp.process(warmSaturate(sin(this.p1) * 1.45, 1.45, 0.07)) * atkSub * exp(-t / this.tau1) * 0.62;
        const shell = (sin(this.p2) * 0.42 * exp(-t / 0.055) + sin(this.p3) * 0.24 * exp(-t / 0.028)) * atkCrisp;
        const nL = rng() * 2 - 1, nR = rng() * 2 - 1;
        const splitEnv = exp(-t / this.tau2) * atkCrisp;
        const splitL = (this.bpL1.process(nL) * 0.55 + this.bpL2.process(nL) * 0.28) * splitEnv;
        const splitR = (this.bpR1.process(nR) * 0.55 + this.bpR2.process(nR) * 0.28) * splitEnv;

        l = (sub + (shell + splitL) * (0.45 + this.gL * 0.85)) * this.amp;
        r = (sub + (shell + splitR) * (0.45 + this.gR * 0.85)) * this.amp;
      } else if (kind === 'seed_drop' || kind === 'seed_place') {
        // Hollow wooden-ceramic seed settle (zero 808 kick punch!)
        const atk = t < this.atkLen ? 0.5 * (1 - cos(Math.PI * t / this.atkLen)) : 1;
        this.p1 += TAU * this.f1 * invSr;
        this.p2 += TAU * (this.f2 * (1 + 0.06 * exp(-t / 0.009))) * invSr;
        this.p3 += TAU * this.f3 * invSr;

        const earth = this.lp.process(sin(this.p1)) * atk * exp(-t / this.tau1) * 0.26;
        const shell = (sin(this.p2) * 0.48 * exp(-t / this.tau2)
                     + sin(this.p3) * 0.22 * exp(-t / (this.tau2 * 0.55))) * atk;
        const nL = rng() * 2 - 1, nR = rng() * 2 - 1;
        const huskEnv = exp(-t / 0.015) * atk;
        const hL = this.bpL1.process(nL) * 0.36 * huskEnv;
        const hR = this.bpR1.process(nR) * 0.36 * huskEnv;

        l = (earth + warmSaturate((shell + hL) * 1.25, 1.25, 0.04) * (0.4 + this.gL * 0.9)) * this.amp;
        r = (earth + warmSaturate((shell + hR) * 1.25, 1.25, 0.04) * (0.4 + this.gR * 0.9)) * this.amp;
      } else if (kind === 'seed_swell') {
        const u = t / this.dur;
        const env = u < 0.86 ? pow(u / 0.86, 2.3) : max(0, (1 - u) / 0.14);
        this.p1 += TAU * (this.f1 * (0.86 + 0.32 * u)) * invSr;
        this.p2 += TAU * (this.f2 * (0.82 + 0.65 * u)) * invSr;
        const sub = sin(this.p1) * 0.36;
        const airL = this.bpL1.process(rng() * 2 - 1) * 0.78;
        const airR = this.bpR1.process(rng() * 2 - 1) * 0.78;
        const lift = sin(this.p2) * 0.22;
        l = (sub + (airL + lift) * this.gL) * env * this.amp;
        r = (sub + (airR + lift) * this.gR) * env * this.amp;
      } else if (kind === 'cross_pollinate') {
        const atk = t < this.atkLen ? 0.5 * (1 - cos(Math.PI * t / this.atkLen)) : 1;
        const env = atk * exp(-t / 0.62);
        const driftL = 1 + 0.005 * sin(t * 6.4);
        const driftR = 1 - 0.005 * sin(t * 6.4 + 1.5);
        this.p1 += TAU * this.f1 * driftL * invSr;
        this.p2 += TAU * this.f2 * driftR * invSr;
        this.p3 += TAU * this.f3 * invSr;

        const rm1 = sin(this.p1) * sin(this.p2);
        const rm2 = sin(this.p1 * 1.503) * sin(this.p2 * 0.997) * exp(-t / 0.34) * 0.45;
        const warmCore = sin(this.p3) * exp(-t / 0.36) * 0.20;
        const raw = rm1 * 0.76 + rm2 + warmCore;

        const sL = this.hp.process(this.bpL1.process(raw) * 1.15 + raw * 0.34);
        const sR = this.bpR1.process(raw) * 1.15 + raw * 0.34;
        l = warmSaturate(sL * 1.15, 1.15, 0.03) * env * this.amp * (0.35 + this.gL * 0.95);
        r = warmSaturate(sR * 1.15, 1.15, 0.03) * env * this.amp * (0.35 + this.gR * 0.95);
      } else if (kind === 'flower_bloom') {
        const atk = t < this.atkLen ? 0.5 * (1 - cos(Math.PI * t / this.atkLen)) : 1;
        const env = atk * exp(-t / 0.82);
        const glide = 1 + 0.07 * (1 - exp(-t / 0.45));
        this.p1 += TAU * this.f1 * glide * invSr;
        this.p2 += TAU * (this.f1 * 2.0 * glide) * invSr;
        this.p3 += TAU * (this.f1 * 3.01 * glide) * invSr;
        const src = warmSaturate((sin(this.p1) * 0.46 + sin(this.p2) * 0.32 + sin(this.p3) * 0.22) * 1.45, 1.45, 0.06);
        const fL = this.bpL1.process(src) * 1.75 + this.bpL2.process(src) * 1.25 + sin(this.p1) * 0.22;
        const fR = this.bpR1.process(src) * 1.75 + this.bpR2.process(src) * 1.25 + sin(this.p1) * 0.22;
        l = fL * env * this.amp * (0.4 + this.gL * 0.9);
        r = fR * env * this.amp * (0.4 + this.gR * 0.9);
      } else if (kind === 'ant_greet') {
        // Two-syllable staggered antenna call (t=0..0.095) + reply (t=0.072..0.24)!
        let sigL = 0, sigR = 0;
        if (t < 0.11) {
          const e1 = (t < 0.006 ? 0.5 * (1 - cos(Math.PI * t / 0.006)) : 1) * exp(-t / 0.026);
          const fA = this.f1 * (0.92 + 0.22 * (1 - exp(-t / 0.02)));
          this.p1 += TAU * fA * invSr;
          this.p3 += TAU * (fA * 1.41) * invSr;
          const s1 = (sin(this.p1 + 1.4 * exp(-t / 0.015) * sin(this.p3)) * 0.42
                    + this.bpL1.process(rng() * 2 - 1) * 0.52) * e1;
          sigL += s1 * 1.12;
          sigR += s1 * 0.72;
        }
        const t2 = t - 0.072;
        if (t2 >= 0) {
          const e2 = (t2 < 0.007 ? 0.5 * (1 - cos(Math.PI * t2 / 0.007)) : 1) * exp(-t2 / 0.032);
          const fB = this.f2 * (1.08 - 0.18 * (1 - exp(-t2 / 0.025)));
          this.p2 += TAU * fB * invSr;
          const s2 = (sin(this.p2 + 1.2 * exp(-t2 / 0.018) * sin(this.p2 * 1.52)) * 0.42
                    + this.bpR1.process(rng() * 2 - 1) * 0.52) * e2;
          sigL += s2 * 0.72;
          sigR += s2 * 1.12;
        }
        l = this.lp.process(sigL) * this.amp * (0.4 + this.gL * 0.85);
        r = sigR * this.amp * (0.4 + this.gR * 0.85);
      } else if (kind === 'flower_shed' || kind === 'shade_enter') {
        const atk = t < this.atkLen ? 0.5 * (1 - cos(Math.PI * t / this.atkLen)) : 1;
        const env = atk * exp(-t / this.tau1);
        this.p1 += TAU * this.f1 * invSr;
        const nL = this.bpL1.process(rng() * 2 - 1);
        const nR = this.bpR1.process(rng() * 2 - 1);
        const breath = sin(this.p1) * 0.18;
        l = (nL * 0.92 + breath) * env * this.amp * (0.42 + this.gL * 0.88);
        r = (nR * 0.92 + breath) * env * this.amp * (0.42 + this.gR * 0.88);
      } else if (kind === 'seed_roll') {
        // Silky Hann-windowed granular fiber scrape — zero sharp transient click!
        const u = t / this.dur;
        const env = 0.5 * (1 - cos(TAU * u));
        this.p1 += TAU * this.f1 * invSr;
        const nL = rng() * 2 - 1, nR = rng() * 2 - 1;
        const fL = this.bpL1.process(nL) * 0.65 + this.bpL2.process(nL) * 0.25 + sin(this.p1) * 0.16;
        const fR = this.bpR1.process(nR) * 0.65 + this.bpR2.process(nR) * 0.25 + sin(this.p1) * 0.16;
        l = this.hp.process(fL) * env * this.amp * (0.38 + this.gL * 0.9);
        r = fR * env * this.amp * (0.38 + this.gR * 0.9);
      } else {
        // Whisper-quiet tactile fiber touch
        const atk = t < this.atkLen ? 0.5 * (1 - cos(Math.PI * t / this.atkLen)) : 1;
        this.p1 += TAU * (this.f1 * (1 + 0.25 * exp(-t / 0.005))) * invSr;
        const tap = sin(this.p1) * exp(-t / this.tau1) * 0.14;
        const nL = rng() * 2 - 1, nR = rng() * 2 - 1;
        const nEnv = exp(-t / this.tau2);
        const sL = (this.bpL1.process(nL) * 0.60 + this.bpL2.process(nL) * 0.30) * nEnv;
        const sR = (this.bpR1.process(nR) * 0.60 + this.bpR2.process(nR) * 0.30) * nEnv;
        l = this.hp.process((tap + sL) * atk) * this.amp * (0.35 + this.gL * 0.95);
        r = (tap + sR) * atk * this.amp * (0.35 + this.gR * 0.95);
      }

      dryL[i] += l;
      dryR[i] += r;
      roomL[i] += l * this.roomSend;
      roomR[i] += r * this.roomSend;
      dubL[i] += l * this.dubSend;
      dubR[i] += r * this.dubSend;

      if (this.trackSub) {
        const m = abs(0.5 * (l + r));
        if (m > subEnv[i]) subEnv[i] = m;
      }
    }
  }
}

// ============================================================================
// 5. MAIN MULTI-DIMENSIONAL ENGINE v2
// ============================================================================
export class PetalWindSoundEngine {
  constructor(seed = 731429) {
    this.rng = createRng((seed ^ 0x9e3779b9) >>> 0);
    this.mode = 'blend'; // 'blend' | 'ant' | 'overhead'

    this.dryL = new Float32Array(BLOCK);
    this.dryR = new Float32Array(BLOCK);
    this.flowerBusL = new Float32Array(BLOCK);
    this.flowerBusR = new Float32Array(BLOCK);
    this.roomL = new Float32Array(BLOCK);
    this.roomR = new Float32Array(BLOCK);
    this.dubL = new Float32Array(BLOCK);
    this.dubR = new Float32Array(BLOCK);
    this.subEnv = new Float32Array(BLOCK);
    this.duckArr = new Float32Array(BLOCK);

    this.flowers = Array.from({ length: 6 }, () => new FlowerFormantSlot());
    this.grains = Array.from({ length: 36 }, () => new PollenGrain());
    this.roots = Array.from({ length: 8 }, () => new RootString());
    this.events = Array.from({ length: 18 }, () => new EventVoice());
    this.grainCursor = 0;
    this.rootCursor = 0;
    this.eventCursor = 0;

    // Continuous world state
    this.windL = 0; this.windR = 0; this.globalWind = 0;
    this.paperWear = 0;
    this.eventDensity = 0;
    this.focusShade = 0;
    this.focusFlowerId = 0;
    this.focusSeedProx = 0;
    this.focusSeedFreq = 54;
    this.maxSwell = 0;
    this.swellSub = 52;

    // Wind-Modulated Stereo Tape/BBD Chorus dedicated to the Swaying Flower Choir!
    this.chLen = 2048; // ~42 ms
    this.chBufL = new Float32Array(this.chLen);
    this.chBufR = new Float32Array(this.chLen);
    this.chW = 0;
    this.chLfo1 = 0;
    this.chLfo2 = 2.1;

    // Subtle Ant-Scale Seed Proximity Sub-Gravity Bed
    this.gravPhase1 = 0;
    this.gravPhase2 = 1.2;
    this.gravLfo = 0;
    this.gravGain = 0;
    this.gravLp = new Biquad().setLowpass(RATE, 190, 0.85);

    // Dual-Band Stereo Wind Air-Bed (silky breeze rushing across hanji; silent in calms!)
    this.windBpL1 = new Biquad().setBandpass(RATE, 360, 1.3);
    this.windBpR1 = new Biquad().setBandpass(RATE, 430, 1.3);
    this.windBpL2 = new Biquad().setBandpass(RATE, 1150, 1.7);
    this.windBpR2 = new Biquad().setBandpass(RATE, 1340, 1.7);
    this.windFiltStep = 0;

    // Sidechain ducking envelope
    this.duckState = 0;
    this.duckAtk = exp(-1 / (0.005 * RATE));
    this.duckRel = exp(-1 / (0.16 * RATE));

    // Asymmetric Tape-Filtered Ping-Pong Dub Delay (347 ms L vs 523 ms R — organic non-BPM!)
    this.dLenL = round(0.347 * RATE);
    this.dLenR = round(0.523 * RATE);
    this.dBufL = new Float32Array(this.dLenL);
    this.dBufR = new Float32Array(this.dLenR);
    this.dIdxL = 0;
    this.dIdxR = 0;
    this.dHpL = new Biquad().setHighpass(RATE, 210, 0.7);
    this.dLpL = new Biquad().setLowpass(RATE, 2250, 1.25);
    this.dHpR = new Biquad().setHighpass(RATE, 260, 0.7);
    this.dLpR = new Biquad().setLowpass(RATE, 1720, 1.45);

    // 4-Line Hadamard FDN Dark Paper-Cavity Room
    this.fdnLens = [
      round(0.0293 * RATE),
      round(0.0419 * RATE),
      round(0.0569 * RATE),
      round(0.0733 * RATE),
    ];
    this.fdnBufs = this.fdnLens.map(l => new Float32Array(l));
    this.fdnIdxs = [0, 0, 0, 0];
    this.fdnLp = [0, 0, 0, 0];
    this.fdnHpL = new Biquad().setHighpass(RATE, 145, 0.7);
    this.fdnHpR = new Biquad().setHighpass(RATE, 145, 0.7);

    // Gentle Ant's-Ear Canopy Perspective Filter (keeps stereo air open & warm!)
    this.canopyLpL = new Biquad().setLowpass(RATE, 14000, 0.65);
    this.canopyLpR = new Biquad().setLowpass(RATE, 14000, 0.65);
    this.canopyCounter = 0;

    // Master Bus Chain (r1-neon discipline)
    this.dcL = new Biquad().setHighpass(RATE, 24, 0.7071);
    this.dcR = new Biquad().setHighpass(RATE, 24, 0.7071);
    this.subLpL1 = new Biquad().setLowpass(RATE, 105, 0.7071);
    this.subLpL2 = new Biquad().setLowpass(RATE, 105, 0.7071);
    this.subLpR1 = new Biquad().setLowpass(RATE, 105, 0.7071);
    this.subLpR2 = new Biquad().setLowpass(RATE, 105, 0.7071);
    this.msSideHp = new Biquad().setHighpass(RATE, 220, 0.7071);

    this.compEnv = 0;
    this.compAtk = exp(-1 / (0.018 * RATE));
    this.compRel = exp(-1 / (0.120 * RATE));

    this.lookLen = round(0.0025 * RATE);
    this.lookL = new Float32Array(this.lookLen);
    this.lookR = new Float32Array(this.lookLen);
    this.lookIdx = 0;
    this.limHold = 0;
    this.limAtk = exp(-1 / (0.0008 * RATE));
    this.limRel = exp(-1 / (0.055 * RATE));
    this.ceiling = pow(10, -1.0 / 20);
  }

  setMode(mode) {
    if (mode === 'blend' || mode === 'ant' || mode === 'overhead') this.mode = mode;
  }

  updateState(st) {
    if (!st) return;
    this.windL = st.windL ?? 0;
    this.windR = st.windR ?? 0;
    this.globalWind = st.globalWind ?? 0;
    this.paperWear = st.paperWear ?? 0;
    this.eventDensity = st.eventDensity ?? 0;
    this.maxSwell = st.maxSwell ?? 0;
    this.swellSub = st.swellSub ?? 52;
    if (st.listener) {
      this.focusShade = st.listener.shade ?? 0;
      this.focusFlowerId = st.listener.flowerId ?? 0;
      this.focusSeedProx = st.listener.seedProx ?? 0;
      this.focusSeedFreq = st.listener.seedFreq ?? 54;
    }

    const antFocusScale = this.mode === 'ant' ? 1.25 : (this.mode === 'blend' ? 0.65 : 0);
    const incoming = st.flowers || [];
    const matchedIds = new Set();
    for (const slot of this.flowers) {
      if (!slot.active) continue;
      const found = incoming.find(f => f.id === slot.id);
      if (found) {
        const intimacy = (found.id === this.focusFlowerId) ? this.focusShade * antFocusScale : 0;
        slot.assign(found, intimacy);
        matchedIds.add(found.id);
      } else {
        slot.release();
      }
    }
    for (const f of incoming) {
      if (matchedIds.has(f.id)) continue;
      const free = this.flowers.find(s => !s.active) || this.flowers.reduce((a, b) => (a.gain < b.gain ? a : b));
      const intimacy = (f.id === this.focusFlowerId) ? this.focusShade * antFocusScale : 0;
      free.assign(f, intimacy);
    }
  }

  _spawnGrain(opts) {
    const g = this.grains[this.grainCursor];
    this.grainCursor = (this.grainCursor + 1) % this.grains.length;
    g.trigger(RATE, this.rng, opts);
  }

  handleEvent(ev) {
    if (!ev) return;
    const choke = clamp(this.eventDensity * 0.68, 0, 0.88);

    if (ev.kind === 'root_pluck') {
      const r = this.roots[this.rootCursor];
      this.rootCursor = (this.rootCursor + 1) % this.roots.length;
      r.pluck(RATE, this.rng, ev, choke);
      return;
    }

    if (ev.kind === 'pollen_drift' || ev.kind === 'stamen_brush') {
      // Sparkling staggered granular cloud riding the wind & tape ping-pong dub!
      const isBurst = ev.kind === 'pollen_drift';
      const count = isBurst ? clamp(ev.count ?? 7, 5, 10) : 4;
      const baseHz = clamp(ev.freq ?? 180, 95, 320);
      const nx = clamp((ev.x ?? 600) / 1200, 0.05, 0.95);
      const mults = [3.005, 4.02, 5.04, 6.08, 7.12, 8.95, 11.08, 13.2];
      for (let k = 0; k < count; k++) {
        const m = mults[(k + Math.floor(this.rng() * mults.length)) % mults.length];
        const f1 = clamp(baseHz * m * (0.96 + this.rng() * 0.08), 680, 5400);
        this._spawnGrain({
          delaySec: k * (isBurst ? 0.068 : 0.036) + this.rng() * 0.048,
          durSec: (isBurst ? 0.095 : 0.062) + this.rng() * 0.085,
          freq1: f1,
          freq2: f1 * (1.25 + this.rng() * 0.52),
          nx: clamp(nx + (this.rng() - 0.5) * 0.44, 0.03, 0.97),
          amp: (isBurst ? 0.185 : 0.13) * (1 - choke * 0.22),
          noiseMix: 0.24 + (ev.brittle ?? 0) * 0.28,
          dubSend: isBurst ? 0.88 : 0.64,
        });
      }
      return;
    }

    // Add glittering moisture/pollen micro-grains on major botanical transformations!
    if (ev.kind === 'cross_pollinate' || ev.kind === 'flower_bloom' || ev.kind === 'seed_crack') {
      const fBase = ev.kind === 'cross_pollinate' ? ((ev.freqA + ev.freqB) * 0.5) : (ev.freq ?? 180);
      const nx = clamp((ev.x ?? 600) / 1200, 0.05, 0.95);
      for (let k = 0; k < 4; k++) {
        this._spawnGrain({
          delaySec: 0.05 + k * 0.11 + this.rng() * 0.05,
          durSec: 0.095 + this.rng() * 0.075,
          freq1: clamp(fBase * (2.5 + k * 1.48), 440, 4200),
          freq2: clamp(fBase * (3.75 + k * 1.51), 580, 5200),
          nx: clamp(nx + (this.rng() - 0.5) * 0.28, 0.04, 0.96),
          amp: 0.095,
          noiseMix: 0.22,
          dubSend: 0.80,
        });
      }
    }

    const slot = this.events[this.eventCursor];
    this.eventCursor = (this.eventCursor + 1) % this.events.length;
    slot.trigger(RATE, this.rng, ev, choke);
  }

  renderBlock(outL, outR) {
    const n = outL.length;
    const dryL = this.dryL, dryR = this.dryR;
    const flowerBusL = this.flowerBusL, flowerBusR = this.flowerBusR;
    const roomL = this.roomL, roomR = this.roomR;
    const dubL = this.dubL, dubR = this.dubR;
    const subEnv = this.subEnv, duckArr = this.duckArr;

    dryL.fill(0); dryR.fill(0);
    flowerBusL.fill(0); flowerBusR.fill(0);
    roomL.fill(0); roomR.fill(0);
    dubL.fill(0); dubR.fill(0);
    subEnv.fill(0);

    // 1. Discrete foreground events, roots, and pollen micro-grains
    for (let i = 0; i < this.events.length; i++) {
      if (this.events[i].active) {
        this.events[i].render(RATE, this.rng, dryL, dryR, roomL, roomR, dubL, dubR, subEnv, n);
      }
    }
    for (let i = 0; i < this.roots.length; i++) {
      if (this.roots[i].active) {
        this.roots[i].render(RATE, dryL, dryR, roomL, roomR, dubL, dubR, subEnv, n);
      }
    }
    for (let i = 0; i < this.grains.length; i++) {
      if (this.grains[i].active) {
        this.grains[i].render(RATE, this.rng, dryL, dryR, roomL, roomR, dubL, dubR, n);
      }
    }

    // 2. Smooth sidechain ducking envelope
    let duck = this.duckState;
    for (let i = 0; i < n; i++) {
      const s = subEnv[i];
      if (s > duck) duck = s + this.duckAtk * (duck - s);
      else duck = s + this.duckRel * (duck - s);
      duckArr[i] = duck;
    }
    this.duckState = duck;

    // 3. Render Swaying Flower Formant Choir -> Wind-Modulated Stereo Tape Chorus!
    for (let i = 0; i < this.flowers.length; i++) {
      this.flowers[i].render(RATE, this.rng, flowerBusL, flowerBusR, duckArr, n);
    }

    const chMask = this.chLen - 1;
    const chRate = 0.28 + this.globalWind * 0.55;
    const chDepth = 0.0032 + this.globalWind * 0.0052; // 3.2..8.4 ms lush wind sway shimmer!
    for (let i = 0; i < n; i++) {
      const fL = flowerBusL[i], fR = flowerBusR[i];
      this.chBufL[this.chW] = fL;
      this.chBufR[this.chW] = fR;

      this.chLfo1 += (TAU * chRate) / RATE;
      this.chLfo2 += (TAU * (chRate * 1.19)) / RATE;
      if (this.chLfo1 > TAU) this.chLfo1 -= TAU;
      if (this.chLfo2 > TAU) this.chLfo2 -= TAU;

      const dL = (0.015 + sin(this.chLfo1) * chDepth) * RATE;
      const dR = (0.019 + cos(this.chLfo2) * chDepth) * RATE;

      let pL = this.chW - dL; if (pL < 0) pL += this.chLen;
      let pR = this.chW - dR; if (pR < 0) pR += this.chLen;
      const i0L = Math.floor(pL) & chMask, i1L = (i0L + 1) & chMask, frL = pL - Math.floor(pL);
      const i0R = Math.floor(pR) & chMask, i1R = (i0R + 1) & chMask, frR = pR - Math.floor(pR);
      const wetL = this.chBufL[i0L] * (1 - frL) + this.chBufL[i1L] * frL;
      const wetR = this.chBufR[i0R] * (1 - frR) + this.chBufR[i1R] * frR;
      this.chW = (this.chW + 1) & chMask;

      // Cross-blend dry flower + wind-chorused translucent veil!
      const outFL = fL * 0.62 + wetL * 0.52 + wetR * 0.16;
      const outFR = fR * 0.62 + wetR * 0.52 + wetL * 0.16;
      dryL[i] += outFL * 0.76;
      dryR[i] += outFR * 0.76;
      roomL[i] += outFL * 0.62;
      roomR[i] += outFR * 0.62;
      dubL[i] += outFL * (0.14 + min(0.24, this.globalWind * 0.22));
      dubR[i] += outFR * (0.14 + min(0.24, this.globalWind * 0.22));
    }

    // 4. Subtle Ant-Scale Seed Proximity Sub-Gravity + Audible Stereo Wind Air-Bed
    const antWeight = this.mode === 'ant' ? 0.92 : (this.mode === 'overhead' ? 0.22 : 0.58);
    const proxLevel = max(this.focusSeedProx * antWeight, max(0, this.maxSwell - 0.35) * 0.95);
    const targetGrav = clamp(proxLevel, 0, 1) * 0.135;
    const gravHz = this.maxSwell > 0.55 ? this.swellSub : this.focusSeedFreq;

    // Silky dual-band breeze across taut handmade paper (never harsh ocean surf!)
    const wGainL = pow(clamp((this.windL - 0.30) * 0.92, 0, 1), 1.65) * 0.145;
    const wGainR = pow(clamp((this.windR - 0.30) * 0.92, 0, 1), 1.65) * 0.145;

    if ((this.windFiltStep++ & 7) === 0) {
      const driftL = sin(this.windFiltStep * 0.045) * 55;
      const driftR = cos(this.windFiltStep * 0.041) * 55;
      this.windBpL1.setBandpass(RATE, clamp(235 + this.windL * 290 + driftL, 180, 720), 2.1);
      this.windBpR1.setBandpass(RATE, clamp(275 + this.windR * 310 + driftR, 190, 780), 2.1);
      this.windBpL2.setBandpass(RATE, clamp(860 + this.windL * 680 - driftL, 620, 2100), 2.2);
      this.windBpR2.setBandpass(RATE, clamp(980 + this.windR * 720 - driftR, 680, 2300), 2.2);
    }

    for (let i = 0; i < n; i++) {
      this.gravGain += (targetGrav - this.gravGain) * 0.0004;
      if (this.gravGain > 1e-4) {
        this.gravLfo += (TAU * (1.35 + this.focusSeedProx * 0.95)) / RATE;
        if (this.gravLfo > TAU) this.gravLfo -= TAU;
        const pulse = 0.62 + 0.38 * sin(this.gravLfo);
        this.gravPhase1 += (TAU * gravHz) / RATE;
        this.gravPhase2 += (TAU * (gravHz * 1.007)) / RATE;
        if (this.gravPhase1 > TAU) this.gravPhase1 -= TAU;
        if (this.gravPhase2 > TAU) this.gravPhase2 -= TAU;

        const gRaw = sin(this.gravPhase1) * 0.70 + sin(this.gravPhase2) * 0.30 + sin(this.gravPhase1 * 2) * 0.14;
        const gSub = this.gravLp.process(warmSaturate(gRaw * 1.45, 1.45, 0.07)) * this.gravGain * pulse;
        const sc = 1 / (1 + duckArr[i] * 1.4);
        dryL[i] += gSub * sc;
        dryR[i] += gSub * sc;
      }

      if (wGainL > 1e-4 || wGainR > 1e-4) {
        const sc = 1 / (1 + duckArr[i] * 1.7);
        const nL = this.rng() * 2 - 1, nR = this.rng() * 2 - 1;
        const airL = (this.windBpL1.process(nL) * 0.72 + this.windBpL2.process(nL) * 0.38) * wGainL * sc;
        const airR = (this.windBpR1.process(nR) * 0.72 + this.windBpR2.process(nR) * 0.38) * wGainR * sc;
        dryL[i] += airL * 0.72;
        dryR[i] += airR * 0.72;
        roomL[i] += airL * 0.52;
        roomR[i] += airR * 0.52;
      }
    }

    // 5. Asymmetric Tape Ping-Pong Dub Delay + 4-Line Hadamard FDN Dark Micro-Room
    const choke = clamp(this.eventDensity * 0.62, 0, 0.82);
    const shadeDepth = this.mode === 'overhead' ? 0 : (this.mode === 'ant' ? this.focusShade : this.focusShade * 0.55);

    const dubFeedback = clamp(0.48 - choke * 0.22 + shadeDepth * 0.09, 0.18, 0.58);
    const dubWet = clamp(0.72 - choke * 0.32, 0.22, 0.76);
    const fdnDamp = clamp(0.36 + this.paperWear * 0.22 + shadeDepth * 0.10, 0.32, 0.70);
    const fdnDecay = clamp(0.62 - choke * 0.18 + shadeDepth * 0.11, 0.36, 0.74);
    const roomWet = clamp(0.58 - choke * 0.24 + shadeDepth * 0.18, 0.24, 0.78);

    // Gentle Ant's-Ear Canopy Perspective Filter (keeps stereo air open & warm, never muddy!)
    if ((this.canopyCounter++ & 3) === 0) {
      const canopyCut = this.mode === 'ant'
        ? 13800 * pow(0.40, this.focusShade)  // 13.8 kHz open -> 5.5 kHz warm cathedral shade
        : (this.mode === 'blend'
          ? 14200 * pow(0.65, this.focusShade) // 14.2 kHz open -> 9.2 kHz subtle canopy warmth
          : 14200);
      this.canopyLpL.setLowpass(RATE, canopyCut, 0.65);
      this.canopyLpR.setLowpass(RATE, canopyCut, 0.65);
    }

    const dBufL = this.dBufL, dBufR = this.dBufR;
    const dLenL = this.dLenL, dLenR = this.dLenR;
    const fdnBufs = this.fdnBufs, fdnLens = this.fdnLens, fdnIdxs = this.fdnIdxs, fdnLp = this.fdnLp;

    for (let i = 0; i < n; i++) {
      // Tape Ping-Pong Dub Delay (ducked gently by foreground impacts)
      const scDub = 1.0 / (1.0 + duckArr[i] * 1.35);
      const tapL = dBufL[this.dIdxL];
      const tapR = dBufR[this.dIdxR];
      const filtL = tanh(this.dLpL.process(this.dHpL.process(tapL)) * 1.25) / 1.10;
      const filtR = tanh(this.dLpR.process(this.dHpR.process(tapR)) * 1.25) / 1.10;
      const dubOutL = filtL * dubWet * scDub;
      const dubOutR = filtR * dubWet * scDub;

      dBufL[this.dIdxL] = (dubL[i] * 0.85 + dubR[i] * 0.20) + filtR * dubFeedback;
      dBufR[this.dIdxR] = (dubR[i] * 0.32 + dubL[i] * 0.68) * 0.30 + filtL * dubFeedback;
      if (++this.dIdxL >= dLenL) this.dIdxL = 0;
      if (++this.dIdxR >= dLenR) this.dIdxR = 0;

      // 4-Line Hadamard FDN Dark Paper-Cavity Room
      const r0 = fdnBufs[0][fdnIdxs[0]];
      const r1 = fdnBufs[1][fdnIdxs[1]];
      const r2 = fdnBufs[2][fdnIdxs[2]];
      const r3 = fdnBufs[3][fdnIdxs[3]];
      fdnLp[0] = r0 * (1 - fdnDamp) + fdnLp[0] * fdnDamp;
      fdnLp[1] = r1 * (1 - fdnDamp) + fdnLp[1] * fdnDamp;
      fdnLp[2] = r2 * (1 - fdnDamp) + fdnLp[2] * fdnDamp;
      fdnLp[3] = r3 * (1 - fdnDamp) + fdnLp[3] * fdnDamp;

      const d0 = fdnLp[0], d1 = fdnLp[1], d2 = fdnLp[2], d3 = fdnLp[3];
      const m0 = 0.5 * (d0 + d1 + d2 + d3);
      const m1 = 0.5 * (d0 - d1 + d2 - d3);
      const m2 = 0.5 * (d0 + d1 - d2 - d3);
      const m3 = 0.5 * (d0 - d1 - d2 + d3);

      const inRL = roomL[i], inRR = roomR[i];
      fdnBufs[0][fdnIdxs[0]] = inRL * 0.74 + m0 * fdnDecay;
      fdnBufs[1][fdnIdxs[1]] = inRR * 0.74 + m1 * fdnDecay;
      fdnBufs[2][fdnIdxs[2]] = (inRL - inRR) * 0.68 + m2 * fdnDecay;
      fdnBufs[3][fdnIdxs[3]] = (inRR - inRL) * 0.68 + m3 * fdnDecay;
      for (let k = 0; k < 4; k++) if (++fdnIdxs[k] >= fdnLens[k]) fdnIdxs[k] = 0;

      const rmOutL = this.fdnHpL.process((d0 * 0.85 + d2 * 0.78 - d1 * 0.35) * roomWet);
      const rmOutR = this.fdnHpR.process((d1 * 0.85 + d3 * 0.78 - d0 * 0.35) * roomWet);

      let xL = this.canopyLpL.process(this.dcL.process(dryL[i] + dubOutL + rmOutL));
      let xR = this.canopyLpR.process(this.dcR.process(dryR[i] + dubOutR + rmOutR));

      // monoizeSub (<105 Hz strictly mono-centered!)
      const lowL = this.subLpL2.process(this.subLpL1.process(xL));
      const lowR = this.subLpR2.process(this.subLpR1.process(xR));
      const hiL = xL - lowL;
      const hiR = xR - lowR;
      const lowM = 0.5 * (lowL + lowR);
      xL = lowM + hiL;
      xR = lowM + hiR;

      // M/S Upper-Band Stereo Width (>220 Hz side +38% for lush spatial breath!)
      const mid = 0.5 * (xL + xR);
      const side = 0.5 * (xL - xR);
      const sideBoost = side + this.msSideHp.process(side) * 0.38;
      xL = mid + sideBoost;
      xR = mid - sideBoost;

      // Gentle Bus Glue Compressor (18 ms attack, 120 ms release) + Warmth
      const makeUp = 1.55;
      const gInL = xL * makeUp;
      const gInR = xR * makeUp;
      const lvl = max(abs(gInL), abs(gInR));
      if (lvl > this.compEnv) this.compEnv = lvl + this.compAtk * (this.compEnv - lvl);
      else this.compEnv = lvl + this.compRel * (this.compEnv - lvl);
      let cGain = 1.0;
      if (this.compEnv > 0.26) cGain = pow(this.compEnv / 0.26, -0.34);

      const satL = tanh(gInL * cGain * 1.12) / 1.04;
      const satR = tanh(gInR * cGain * 1.12) / 1.04;

      // Streaming 2.5 ms Lookahead Peak Limiter to -1.0 dBFS
      const pk = max(abs(satL), abs(satR));
      if (pk > this.limHold) this.limHold = pk + this.limAtk * (this.limHold - pk);
      else this.limHold = pk + this.limRel * (this.limHold - pk);

      const delL = this.lookL[this.lookIdx];
      const delR = this.lookR[this.lookIdx];
      this.lookL[this.lookIdx] = satL;
      this.lookR[this.lookIdx] = satR;
      if (++this.lookIdx >= this.lookLen) this.lookIdx = 0;

      const limG = this.limHold > this.ceiling ? this.ceiling / this.limHold : 1.0;
      outL[i] = clamp(delL * limG, -this.ceiling, this.ceiling);
      outR[i] = clamp(delR * limG, -this.ceiling, this.ceiling);
    }
  }
}

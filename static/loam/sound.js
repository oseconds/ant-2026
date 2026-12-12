// Event times, root length and the receiving body's current state all come
// from the same walk. Reverb and mode ratios are an artistic choice.
import { WIDTH, clamp, randomStream } from '../silk/world.js';

const RATE = 24000, TAU = 2 * Math.PI;

function partial(out, hz, life, gain, drift = 0) {
  const w = hz * TAU / RATE, decay = Math.exp(-1 / (RATE * life));
  let v = gain * Math.sin(w), u = 0, k = 2 * decay * Math.cos(w);
  const stop = Math.min(out.length, Math.ceil(6 * life * RATE));
  for (let i = 0; i < stop; i++) {
    if (drift && i % 32 === 0) k = 2 * decay * Math.cos(w * (1 + drift * i / stop));
    out[i] += v;
    const next = k * v - decay * decay * u;
    u = v;
    v = next;
  }
}

function grain(out, note, life, gain) {
  const rand = randomStream((note.at * RATE) ^ (note.hz * 9787));
  const smooth = 0.4 + note.wet * 0.55;
  let low = 0, slow = 0, amp = gain;
  const fade = Math.exp(-1 / (life * RATE));
  for (let i = 0; i < Math.min(out.length, RATE * life * 6); i++) {
    low = low * smooth + rand() - 0.5;
    slow += 0.11 * (low - slow);
    out[i] += (low - slow) * amp;
    amp *= fade;
  }
}

export function strength(n) {
  const scale = { step: 0.094, land: 0.36, fibre: 0.16, root: n.empty ? 0.32 : 0.26, tear: 0.23 };
  return scale[n.kind] * n.amp ** (n.kind === 'step' ? 1.2 : 1.86);
}

function voice(ctx, note) {
  const { hz: f, kind, wet, open, damp } = note;
  const length = kind === 'root' ? Math.min(4, 5.3 * damp) : kind === 'step' ? 0.065
    : kind === 'land' ? 1.12 : kind === 'tear' ? 0.65 : 0.84;
  const buf = ctx.createBuffer(1, Math.ceil(RATE * length), RATE);
  const data = buf.getChannelData(0);
  if (kind === 'step') {
    partial(data, f, 0.007, 0.29);
    partial(data, f * 2.79, 0.0035, 0.11);
    grain(data, note, 0.006, 0.74);
  } else if (kind === 'land') {
    partial(data, f * 0.51, 0.068, 0.42, -0.11);
    partial(data, f, 0.18, 0.6);
    partial(data, f * 1.85, 0.073, 0.31);
    partial(data, f * 3.24, 0.04, 0.11);
    grain(data, note, 0.014, 0.37);
  } else if (kind === 'fibre') {
    const life = 0.048 + 0.084 * (1 - wet);
    partial(data, f * 2.01, life, 0.69);
    partial(data, f * 3.1, life * 0.77, 0.3);
    partial(data, f * 6.58, life * 0.48, 0.16);
    grain(data, note, 0.009, 0.44);
  } else if (kind === 'tear') {
    partial(data, f * 1.73, 0.073, 0.36, -0.16);
    partial(data, f * 2.96, 0.048, 0.26, -0.33);
    partial(data, f * 4.2, 0.036, 0.17, -0.6);
    grain(data, note, 0.048, 0.27);
  } else if (note.empty) {
    partial(data, f, damp, 0.7);
    partial(data, f * 2.7, damp * 0.57, 0.37);
    partial(data, f * 4.08, damp * 0.29, 0.16);
    grain(data, note, damp * 0.17, 0.38);
  } else {
    partial(data, f, damp * 0.85, 0.51);
    partial(data, f * 2.004, damp * 0.73, 0.4);
    partial(data, f * 2 + 1.3 + 2.1 * wet, damp * 0.8, open * 0.27);
    partial(data, f * 3.038, damp * 0.51, 0.23);
    partial(data, f * (4.8 + open * 0.31), damp * 0.58, 0.19);
    partial(data, f * 7.26, damp * 0.15, 0.062);
    grain(data, note, 0.024, 0.04);
  }
  const attack = RATE * (kind === 'root' && !note.empty ? 0.013 + open * 0.037 : kind === 'step' ? 0.0008 : 0.0025);
  for (let i = 0; i < data.length; i++) data[i] *= Math.min(1, i / attack, (data.length - i) / 480);
  return buf;
}

function space(ctx) {
  const ir = ctx.createBuffer(2, ctx.sampleRate * 3, ctx.sampleRate);
  const rand = randomStream(6245);
  for (let ch = 0; ch < 2; ch++) {
    const data = ir.getChannelData(ch);
    let low = 0;
    for (let i = Math.floor(ctx.sampleRate * 0.032); i < data.length; i++) {
      const t = i / ctx.sampleRate - 0.032;
      low = low * 0.8 + rand() - 0.5;
      data[i] = low * Math.exp(-t / 0.42) * clamp(t * 20);
    }
  }
  return ir;
}

export function instrument(ctx) {
  const dry = ctx.createGain(), convolver = ctx.createConvolver(), wet = ctx.createGain();
  const level = ctx.createGain(), ceiling = ctx.createWaveShaper();
  convolver.buffer = space(ctx);
  wet.gain.value = 0.66;
  level.gain.value = 0.8;
  ceiling.curve = Float32Array.from({ length: 4097 }, (_, i) => 0.91 * Math.tanh((i - 2048) / 1640));
  dry.connect(level);
  dry.connect(convolver).connect(wet).connect(level);
  level.connect(ceiling).connect(ctx.destination);
  return {
    level,
    play(note, time) {
      const gain = strength(note);
      if (gain < 0.00065) return;
      const src = ctx.createBufferSource(), pan = ctx.createStereoPanner(), amp = ctx.createGain();
      src.buffer = voice(ctx, note);
      amp.gain.value = gain;
      pan.pan.value = (note.x / WIDTH - 0.5) * 1.66;
      src.connect(amp).connect(pan).connect(dry);
      src.start(time);
    }
  };
}

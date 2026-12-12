// No score or recorded samples. Each excitation leaves the model with its own time.
import { WIDTH, clamp, randomStream } from './world.js';

const rate = 24000;
const tau = 2 * Math.PI;

// A short impulse excites a bank of exponentially damped modes. Compute the
// recurrence once per mode so even the high partials can have their own decay.
function mode(samples, hz, seconds, gain, glide = 0) {
  const decay = Math.exp(-1 / (seconds * rate));
  const w = tau * hz / rate;
  let k = 2 * decay * Math.cos(w), v = gain * Math.sin(w), prev = 0;
  const end = Math.min(samples.length, Math.ceil(seconds * rate * 7));
  for (let i = 0; i < end; i++) {
    if (glide && i % 24 === 0) k = 2 * decay * Math.cos(w * (1 + glide * i / end));
    samples[i] += v;
    const next = k * v - decay * decay * prev;
    prev = v;
    v = next;
  }
}

function voice(ctx, note) {
  const pod = note.kind === 'pod', cut = note.kind === 'cut';
  const f = clamp(note.hz, 63, 540);
  const buf = ctx.createBuffer(1, Math.round(rate * (pod ? 2.55 : cut ? 0.36 : 1.9)), rate);
  const data = buf.getChannelData(0);
  if (pod) {
    // The shell's lowest two modes are slightly split. Loaded shells ring lower.
    mode(data, f * 0.5, 0.55, 0.49);
    mode(data, f, 0.24, 0.56);
    mode(data, f + 1.7, 0.26, 0.17);
    mode(data, f * 2.72, 0.12, 0.12);
    mode(data, f * 4.17, 0.44, 0.14);
    mode(data, f * 6.91, 0.034, 0.05);
  } else if (cut) {
    for (let j = 1; j <= 7; j++) mode(data, f * j, 0.047, 0.7 / j, -0.87);
  } else {
    // A pluck near the tie excites a different set of partials from one at midspan.
    const brightness = 1 / Math.sqrt(note.fibres);
    for (let j = 1; j <= 12; j++) {
      const hz = f * 1.97 * j * Math.sqrt(1 + 0.00061 * j * j * note.fibres);
      const gain = Math.sin(Math.PI * note.u * j) / j ** 1.35;
      const decay = 0.29 / (1 + 0.37 * j / brightness);
      mode(data, hz, decay, gain);
      if (j < 4) mode(data, hz * 0.994, decay * 0.9, 0.23 * gain);
    }
  }
  const rng = randomStream((note.at * rate) ^ (f * 17));
  let rub = 0;
  for (let i = 0; i < data.length; i++) {
    if (i < 2400) {
      rub = 0.56 * rub + rng() - 0.5;
      data[i] += rub * (cut ? 0.7 : pod ? 0.044 : 0.43) * Math.exp(-i / 298);
    }
    data[i] *= Math.min(1, i / (pod ? 240 : 39), (data.length - i) / 500);
  }
  return buf;
}

function air(ctx) {
  const buf = ctx.createBuffer(2, 3 * ctx.sampleRate, ctx.sampleRate);
  const rng = randomStream(1025);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let low = 0;
    for (let i = Math.round(ctx.sampleRate * 0.024); i < data.length; i++) {
      const t = i * rate / ctx.sampleRate;
      low = 0.76 * low + rng() - 0.5;
      data[i] = low * Math.exp(-t / 11300) * Math.min(1, (t - 570) / 1290);
    }
  }
  return buf;
}

// Used by both the live AudioContext and offline listening renders.
export function instrument(ctx) {
  const dry = ctx.createGain(), space = ctx.createConvolver(), wet = ctx.createGain();
  const level = ctx.createGain(), ceiling = ctx.createWaveShaper();
  space.buffer = air(ctx);
  wet.gain.value = 0.96;
  level.gain.value = 0.7;
  ceiling.curve = Float32Array.from({ length: 4097 }, (_, i) => 0.91 * Math.tanh((i - 2048) / 1720));
  dry.connect(level);
  dry.connect(space).connect(wet).connect(level);
  level.connect(ceiling).connect(ctx.destination);
  return {
    level,
    play(note, time) {
      const gain = (note.kind === 'pod' ? 0.47 : 0.52) * note.amp ** 2.0;
      if (gain < 0.005) return;
      const src = ctx.createBufferSource(), pan = ctx.createStereoPanner(), amp = ctx.createGain();
      src.buffer = voice(ctx, note);
      amp.gain.value = gain;
      pan.pan.value = (note.x / WIDTH - 0.5) * 1.65;
      src.connect(amp).connect(pan).connect(dry);
      src.start(time);
    },
    disconnect() { ceiling.disconnect(); }
  };
}

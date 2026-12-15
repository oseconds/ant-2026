import { HZ } from '../loam/world.js';
import { timeline } from '../understory/timeline.js';
import { Earth } from './earth.js';
import { Sheet, LIFE } from './paper.js';
import { plate } from './plate.js';
import { RATE, BLOCK } from './contact.js';

const canvas = document.querySelector('#forest');
const elapsed = document.querySelector('#elapsed');
const button = document.querySelector('#audio');
const note = document.querySelector('#note');
const params = new URLSearchParams(location.search);
const seed = params.get('seed');
const views = {
  forest: { start: 0 },
  first: { start: 36, region: [691, 232, 184, 110.4] },
  return: { start: 930, region: [691, 232, 184, 110.4] },
  garden: { start: 584, region: [106, 390, 345, 207] }
};
const choice = params.get('view') ?? canvas.dataset.view;
const { region, start } = Object.hasOwn(views, choice) ? views[choice] : views.forest;
const study = ['fibre', 'coat'].includes(params.get('study')) ? params.get('study') : 'ink';
const earth = new Earth(/^\d{1,9}$/.test(seed) ? Number(seed) : 2026);
const sheet = new Sheet();
let tape, world, shown = [];
let rotated, paint, previous, pending = 0, lastSecond = -1;
let context, input, level, audible = false, origin, scheduled, sent, prefill;
const ready = [];
const embedded = document.querySelector('#microphone')?.textContent;
const moduleURL = embedded ? URL.createObjectURL(new Blob([embedded], { type: 'text/javascript' })) :
  new URL('./worker.js', document.baseURI);

function resize() {
  const rect = canvas.getBoundingClientRect();
  rotated = rect.height > rect.width;
  const ratio = Math.min(2, window.devicePixelRatio);
  const w = Math.round(rect.width * ratio), h = Math.round(rect.height * ratio);
  if (!w || !h || paint && canvas.width === w && canvas.height === h) return;
  canvas.width = w;
  canvas.height = h;
  const amount = params.get('paper') === 'plain' ? 0 : undefined;
  paint ??= plate(canvas, world, region ? () => region : undefined, amount);
  paint(rotated, shown);
}

function showTime() {
  const t = Math.floor(world.time);
  if (lastSecond === t) return;
  lastSecond = t;
  elapsed.dateTime = 'PT' + t + 'S';
  elapsed.textContent = String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
}

// Accumulate packets before opening the microphone. While running, schedule
// 100 ms at a time. Audio and drawing reference the same 60 Hz world clock.
function receive({ data, target }) {
  if (target !== input) return;
  ready.push(data);
  if (ready.length < (origin === undefined ? prefill : 3)) return;
  const buffer = context.createBuffer(2, BLOCK * ready.length, RATE);
  for (const [i, frame] of ready.entries()) {
    buffer.copyToChannel(frame.l, 0, i * BLOCK);
    buffer.copyToChannel(frame.r, 1, i * BLOCK);
  }
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(level);
  if (origin === undefined || origin + scheduled / HZ < context.currentTime + 0.005) {
    origin = context.currentTime + 0.065 - scheduled / HZ;
  }
  source.start(origin + scheduled / HZ);
  scheduled = ready.at(-1).tick;
  ready.length = 0;
}

function send() {
  // The input and the display can stall independently. Leave about two
  // seconds of material with the microphone, including on a busy plate.
  const frames = tape.ahead(2 * HZ);
  for (const { sound } of frames) {
    if (sound.tick <= sent) continue;
    input.postMessage({ frame: sound, view: region, rotated, study });
    sent = sound.tick;
  }
}

function failed() {
  audible = false;
  listen();
  note.textContent = '소리를 시작하지 못했습니다. 브라우저의 오디오 설정을 확인해 주세요.';
}

function listen() {
  button.textContent = audible ? '소리 끄기' : '소리 켜기';
  button.setAttribute('aria-pressed', String(audible));
  const active = audible && !document.hidden && context.state === 'running';
  if (active === Boolean(input)) return;
  previous = origin = undefined;
  ready.length = 0;
  if (!active) {
    input.terminate();
    level.gain.setTargetAtTime(0, context.currentTime, 0.008);
    input = level = undefined;
    return;
  }
  level = context.createGain();
  level.connect(context.destination);
  input = embedded ? new Worker(moduleURL) : new Worker(moduleURL, { type: 'module' });
  input.onmessage = receive;
  input.onerror = failed;
  // Reconstructing many overlapping echoes costs more than a fresh start.
  // Buffer a longer opening only when the plate is already full of ink.
  prefill = shown.length > 60 ? 39 : 12;
  scheduled = sent = world.tick;
  send();
}

button.onclick = async () => {
  try {
    if (!context) {
      try { context = new AudioContext({ sampleRate: RATE }); }
      catch { context = new AudioContext(); }
      context.onstatechange = listen;
    }
    if (!audible) await context.resume();
    audible = !audible;
    note.textContent = '';
    listen();
  } catch { failed(); }
};
document.addEventListener('visibilitychange', () => { previous = undefined; listen(); });

function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden || !paint) return;
  let ticks;
  if (input) {
    if (origin === undefined) return;
    const due = Math.floor((context.currentTime - origin) * HZ / 2) * 2;
    ticks = Math.min(due, scheduled) - world.tick;
  } else {
    pending += Math.min(0.12, Math.max(0, (now - (previous ?? now)) / 1000)) * HZ;
    previous = now;
    ticks = 2 * Math.floor(pending / 2);
    pending -= ticks;
  }
  if (ticks <= 0) return;
  shown = tape.ahead(ticks)[ticks / 2 - 1].sound.drops;
  tape.advance(ticks);
  if (input) send();
  paint(rotated, shown);
  showTime();
}

async function begin() {
  while (earth.world.time < start) {
    note.textContent = '앞선 시간을 재생하는 중… ' + Math.floor(earth.world.time) + ' / ' + start;
    await new Promise(requestAnimationFrame);
    const until = performance.now() + 62;
    do {
      const f = earth.step();
      if (f.time > start - LIFE) shown = sheet.advance(f);
    } while (earth.world.time < start && performance.now() < until);
  }
  tape = timeline({ world: earth.world, step() {
    const f = earth.step();
    f.drops = sheet.advance(f);
    return f;
  } });
  world = tape.view;
  resize();
  showTime();
  note.textContent = '';
  button.disabled = false;
  new ResizeObserver(resize).observe(canvas);
  requestAnimationFrame(frame);
}
begin();

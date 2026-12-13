import { timeline } from './timeline.js';
import { views } from './windows.js';
import { Bed } from './bed.js';
import { HZ } from '../loam/world.js';
import { painter } from '../section/draw.js';
import { Instrument, RATE, studies } from './instrument.js';

const canvas = document.querySelector('#forest');
const elapsed = document.querySelector('#elapsed');
const button = document.querySelector('#audio');
const note = document.querySelector('#note');
const params = new URLSearchParams(location.search);
const seed = params.get('seed');
const view = params.get('view') ?? canvas.dataset.view;
const { region, start, feedback } = Object.hasOwn(views, view) ? views[view] : views.forest;
const study = Object.hasOwn(studies, params.get('study')) ? params.get('study') : 'resonance';
const bed = new Bed(/^\d{1,9}$/.test(seed) ? Number(seed) : 2026, { feedback });
let tape, world, head;
const samples = RATE / HZ;
let portrait, paint, previous, pending = 0, lastSecond = -1;
let context, pickup, level, origin, audible = false;

function resize() {
  const rect = canvas.getBoundingClientRect();
  portrait = rect.height > rect.width;
  const ratio = Math.min(2, window.devicePixelRatio);
  const w = Math.round(rect.width * ratio), h = Math.round(rect.height * ratio);
  if (!w || !h || (paint && canvas.width === w && canvas.height === h)) return;
  canvas.width = w;
  canvas.height = h;
  paint ??= painter(canvas, world, region ? () => region : undefined);
  paint(portrait);
}

function showTime() {
  const t = Math.floor(world.time);
  if (lastSecond === t) return;
  lastSecond = t;
  elapsed.dateTime = 'PT' + t + 'S';
  elapsed.textContent = String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
}

// Open the microphones at the current instant. A silent or hidden page
// should neither construct buffers nor replay a backlog on return.
function listen() {
  const active = audible && !document.hidden && context.state === 'running';
  if (active === Boolean(pickup)) return;
  previous = undefined;
  if (!active) {
    level.gain.setTargetAtTime(0, context.currentTime, 0.008);
    pickup = level = undefined;
  } else {
    pickup = new Instrument(study);
    head = world.tick * samples;
    level = context.createGain();
    level.connect(context.destination);
    origin = undefined;
    schedule();
  }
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
    listen();
    button.textContent = audible ? '소리 끄기' : '소리 켜기';
    button.setAttribute('aria-pressed', String(audible));
    note.textContent = '';
  } catch { note.textContent = '소리를 시작하지 못했습니다. 브라우저의 오디오 설정을 확인해 주세요.'; }
};
document.addEventListener('visibilitychange', () => { previous = undefined; listen(); });

// Both paths consume the same frames. Queue up to 600 ms of PCM and show
// each image on the audio clock. On mute, just run from the display clock.
function schedule() {
  const first = head;
  const queue = tape.ahead(36);
  const count = queue.at(-1).image.tick * samples - first;
  const buffer = context.createBuffer(2, count, RATE);
  for (const { sound } of queue) {
    if (sound.tick * samples <= head) continue;
    const channels = pickup.render(sound, region, portrait);
    channels.forEach((data, channel) => buffer.copyToChannel(data, channel, head - first));
    head = sound.tick * samples;
  }
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(level);
  if (origin === undefined || origin + first / RATE < context.currentTime + 0.005) {
    origin = context.currentTime + 0.04 - first / RATE;
  }
  source.start(origin + first / RATE);
}

function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden || !paint) return;
  if (pickup) {
    const audibleTick = Math.floor((context.currentTime - origin) * HZ / 2) * 2;
    const target = Math.min(audibleTick, head / samples);
    if (target <= world.tick) return;
    tape.advance(target - world.tick);
    if (head / samples - target <= 22) schedule();
  } else {
    pending += Math.min(0.12, Math.max(0, (now - (previous ?? now)) / 1000)) * HZ;
    previous = now;
    if (pending < 2) return;
    const ticks = 2 * Math.floor(pending / 2);
    tape.advance(ticks);
    pending -= ticks;
  }
  paint(portrait);
  showTime();
}

// Reconstruct the observation from its actual past, including the shared
// energy, before opening a close view. Yield during long runs on phones.
async function begin() {
  while (bed.world.time < start) {
    note.textContent = '앞선 시간을 재생하는 중… ' + Math.floor(bed.world.time) + ' / ' + start;
    await new Promise(requestAnimationFrame);
    const until = performance.now() + 65;
    do { bed.step(); } while (bed.world.time < start && performance.now() < until);
  }
  tape = timeline(bed);
  world = tape.view;
  resize();
  showTime();
  note.textContent = '';
  button.disabled = false;
  new ResizeObserver(resize).observe(canvas);
  requestAnimationFrame(frame);
}
begin();

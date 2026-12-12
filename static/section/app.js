import { timeline } from './timeline.js';
import { listenAt, PATCH, START } from './listen.js';
import { HZ } from '../loam/world.js';
import { painter } from './draw.js';
import { Pickup, RATE } from './earth.js';

const canvas = document.querySelector('#forest');
const elapsed = document.querySelector('#elapsed');
const button = document.querySelector('#audio');
const note = document.querySelector('#note');
const params = new URLSearchParams(location.search);
const seed = params.get('seed');
const fixed = (params.get('view') ?? canvas.dataset.view) === 'still';
const tape = timeline(/^\d{1,9}$/.test(seed) ? Number(seed) : 2026, fixed ? START : 0);
const world = tape.view;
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
  paint ??= painter(canvas, world, fixed ? () => PATCH : undefined);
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
    pickup = new Pickup(world.time);
    level = context.createGain();
    level.connect(context.destination);
    origin = undefined;
    schedule();
  }
}

button.onclick = async () => {
  try {
    if (!context) {
      context = new AudioContext({ sampleRate: RATE });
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
  const start = pickup.head;
  const queue = tape.ahead(36);
  for (const frame of queue) {
    if (frame.image.tick * samples <= start) continue;
    for (const n of frame.notes) listenAt(pickup, n, fixed ? PATCH : null, portrait);
  }
  const count = queue.at(-1).image.tick * samples - start;
  const channels = pickup.read(count);
  const buffer = context.createBuffer(2, count, RATE);
  channels.forEach((data, channel) => buffer.copyToChannel(data, channel));
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(level);
  if (origin === undefined || origin + start / RATE < context.currentTime + 0.005) {
    origin = context.currentTime + 0.04 - start / RATE;
  }
  source.start(origin + start / RATE);
}

function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden || !paint) return;
  if (pickup) {
    const audibleTick = Math.floor((context.currentTime - origin) * HZ / 2) * 2;
    const target = Math.min(audibleTick, pickup.head / samples);
    if (target <= world.tick) return;
    tape.advance(target - world.tick);
    if (pickup.head / samples - target <= 22) schedule();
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

resize();
showTime();
new ResizeObserver(resize).observe(canvas);
requestAnimationFrame(frame);

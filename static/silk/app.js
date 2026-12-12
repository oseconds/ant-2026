import { Forest, HZ, WIDTH, HEIGHT, clamp } from './world.js';
import { painter } from './draw.js';
import { instrument } from './sound.js';

const $ = id => document.getElementById(id);
const canvas = $('forest'), stage = canvas.parentElement;
const params = new URLSearchParams(location.search);
const controls = ['relay', 'listening', 'fatigue'];
let world, paint, portrait, lastTime, fraction = 0, speed = 1;
let running = true, cut = false, busy = false, pointer = null, toast;
let ctx, synth, sound = false, volume = 0.7, clock = 0;

function announce(message, ms = 2000) {
  clearTimeout(toast);
  $('status').textContent = message;
  if (ms) toast = setTimeout(() => $('status').textContent = '', ms);
}

function resize() {
  const { width, height } = stage.getBoundingClientRect();
  portrait = height > width;
  const w = portrait ? HEIGHT : WIDTH, h = portrait ? WIDTH : HEIGHT;
  const scale = Math.min(width / w, height / h);
  const density = Math.min(2, scale * window.devicePixelRatio);
  canvas.width = Math.round(w * density);
  canvas.height = Math.round(h * density);
  canvas.style.width = w * scale + 'px';
  canvas.style.height = h * scale + 'px';
  paint(portrait);
}

function readout() {
  const sec = Math.floor(world.time);
  const pad = n => String(n).padStart(2, '0');
  $('time').textContent = pad(Math.floor(sec / 60)) + ':' + pad(sec % 60);
  $('threads').textContent = world.threads.length;
  $('waves').textContent = world.waves.length;
}

function soundEvent(note) {
  if (!sound) return;
  const time = Math.max(ctx.currentTime, clock + note.at / speed);
  // In portrait the x-axis on screen is the negative world y-axis.
  synth.play(portrait ? { ...note, x: WIDTH * (1 - note.y / HEIGHT) } : note, time);
}

function applyLevel() {
  if (!synth) return;
  const play = sound && running && !document.hidden && !busy;
  synth.level.gain.setTargetAtTime(play ? volume / Math.sqrt(Math.max(1, speed)) : 0, ctx.currentTime, 0.02);
}

async function toggleSound(enabled) {
  try {
    if (enabled) {
      ctx ??= new AudioContext();
      await ctx.resume();
      synth ??= instrument(ctx);
      clock = ctx.currentTime + 0.045 - world.time / speed;
    }
    sound = enabled;
    applyLevel();
    $('audio').setAttribute('aria-pressed', sound);
    $('audio').textContent = sound ? '소리 끄기' : '소리 켜기';
  } catch {
    announce('이 브라우저에서 소리를 시작할 수 없습니다.', 4000);
  }
}

function sleep(asleep) {
  world.awake = !asleep;
  $('sleep').setAttribute('aria-pressed', asleep);
  $('sleep').textContent = asleep ? '개미 깨우기' : '개미 재우기';
}

function pause(paused) {
  running = !paused;
  $('running').textContent = running ? '일시정지' : '재생';
  lastTime = performance.now();
  applyLevel();
}

function setSpeed(value) {
  speed = value;
  $('speed').textContent = value + '×';
  applyLevel();
}

function conditions() {
  for (const key of controls) world[key] = $(key).checked;
  $('fatigue').disabled = !world.listening;
}

function tool(scissors) {
  cut = scissors;
  $('finger').checked = !cut;
  $('scissors').checked = cut;
  canvas.classList.toggle('cutting', cut);
}

function focusMode(enabled) {
  document.body.classList.toggle('focus', enabled);
  $('exit').hidden = !enabled;
  resize();
  (enabled ? $('exit') : $('focus')).focus({ preventScroll: true });
}

// Checkpoints are computed from the same initial conditions, never loaded from a recording.
async function start(seed, seconds = 0) {
  if (busy) return;
  busy = true;
  pointer = null;
  fraction = 0;
  if (synth) {
    synth.disconnect();
    synth = null;
  }
  world = new Forest(seed);
  conditions();
  sleep(false);
  tool(false);
  $('number').textContent = seed;
  paint = painter(canvas, world);
  resize();
  if (seconds) {
    document.body.inert = true;
    while (world.tick < seconds * HZ) {
      announce('숲을 키우는 중  ' + Math.floor(100 * world.time / seconds) + '%', 0);
      await new Promise(requestAnimationFrame);
      const end = Math.min(world.tick + 15 * HZ, seconds * HZ);
      while (world.tick < end) world.step();
      paint(portrait);
      readout();
    }
    document.body.inert = false;
    announce('05:00  ·  씨앗의 피로 ' + (world.fatigue ? '켬' : '끔'));
  } else announce('');
  if (ctx && sound) synth = instrument(ctx);
  world.onSound = soundEvent;
  readout();
  busy = false;
  pause(false);
}

function compare(fatigue) {
  for (const key of controls) $(key).checked = true;
  $('fatigue').checked = fatigue;
  setSpeed(1);
  start(2026, 300);
}

function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - lastTime) / 1000, 0, 0.1);
  lastTime = now;
  if (busy || !running || document.hidden) return;
  fraction += dt * speed * HZ;
  if (fraction < 1) return;
  if (sound) clock = ctx.currentTime + 0.036 - (world.time + fraction / HZ) / speed;
  while (fraction >= 1) {
    world.step();
    fraction--;
  }
  paint(portrait);
  readout();
}

function point(event) {
  const rect = canvas.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width, y = (event.clientY - rect.top) / rect.height;
  return { x: WIDTH * (portrait ? y : x), y: HEIGHT * (portrait ? 1 - x : y) };
}

canvas.onpointerdown = e => {
  if (!e.isPrimary || e.button !== 0 || busy) return;
  if (!running) return announce('재생한 뒤 실을 만져 보세요');
  canvas.setPointerCapture(e.pointerId);
  pointer = point(e);
  world.brush(pointer, null, cut);
};
canvas.onpointermove = e => {
  if (!pointer || !running || !canvas.hasPointerCapture(e.pointerId)) return;
  const p = point(e);
  world.brush(p, pointer, cut);
  pointer = p;
};
canvas.onlostpointercapture = () => pointer = null;

$('audio').onclick = () => toggleSound(!sound);
$('volume').oninput = e => {
  volume = Number(e.target.value) / 100;
  $('level').value = e.target.value + '%';
  if (!sound && volume) toggleSound(true);
  else applyLevel();
};
$('running').onclick = () => pause(running);
$('speed').onclick = () => setSpeed(speed === 1 ? 2 : speed === 2 ? 0.5 : 1);
$('reset').onclick = () => start(world.seed);
$('seed').onclick = () => {
  const next = 1000 + Math.floor(Math.random() * 9000);
  start(next === world.seed ? 1000 + (next - 999) % 9000 : next);
};
$('finger').onclick = () => tool(false);
$('scissors').onclick = () => tool(true);
$('sleep').onclick = () => sleep(world.awake);
$('trap').onclick = () => compare(false);
$('release').onclick = () => compare(true);
for (const key of controls) $(key).onchange = conditions;
$('focus').onclick = () => focusMode(true);
$('exit').onclick = () => focusMode(false);
document.addEventListener('visibilitychange', () => {
  lastTime = performance.now();
  applyLevel();
});
document.addEventListener('keydown', event => {
  if (busy || event.metaKey || event.altKey || event.ctrlKey || event.repeat) return;
  if (event.key === 'Escape') {
    focusMode(false);
    return;
  }
  if (event.code === 'Space' && event.target.matches('button:focus-visible, input:focus-visible')) return;
  if (event.code === 'KeyF') return focusMode(!document.body.classList.contains('focus'));
  const id = { Space: 'running', KeyA: 'sleep', KeyR: 'reset', Digit1: 'finger', Digit2: 'scissors' }[event.code];
  if (id) {
    event.preventDefault();
    $(id).click();
  }
});

$('fatigue').checked = params.get('fatigue') !== '0';
start(/^\d{1,9}$/.test(params.get('seed')) ? Number(params.get('seed')) : 2026);
new ResizeObserver(resize).observe(stage);
requestAnimationFrame(frame);

// Live browser controller for 박편 · 공명실 (Section Sound Lab).
// Lockstep 30 Hz world simulation + off-thread 48 kHz Web Worker stereo audio.

import { RelationalSectionWorld, HZ } from './world.js';
import { RATE, BLOCK } from './sound.js';
import { painter } from './draw.js';

const canvas = document.querySelector('#forest');
const elapsed = document.querySelector('#elapsed');
const seasonEl = document.querySelector('#season');
const button = document.querySelector('#audio');
const note = document.querySelector('#note');

const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');
const startParam = Number(params.get('start') || 0);
const seed = /^\d{1,9}$/.test(seedParam || '') ? Number(seedParam) : 2026;

const pendingEvents = [];
const world = new RelationalSectionWorld(seed, ev => pendingEvents.push(ev));

// Optional fast-forward (?start=88 or ?start=175 or ?start=252) so any season can be observed immediately
const startTicks = Number.isFinite(startParam) && startParam > 0
  ? Math.min(36000, Math.floor(startParam * HZ))
  : 0;
if (startTicks > 0) {
  for (let i = 0; i < startTicks; i++) world.step();
  pendingEvents.length = 0;
}

let portrait = false;
let paint = null;
let previous = undefined;
let acc = 0;
let lastSecond = -1;

// Off-thread 48 kHz audio state
let ctx = null;
let gainNode = null;
let worker = null;
let audible = false;
let audioSession = 0;
let nextAt = 0;
let scheduledBlocks = 0;
let lastAudioError = '';

function ensureWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (data.type !== 'pcm' || !audible || !ctx || !gainNode || data.session !== audioSession) return;
    if (ctx.state !== 'running' || document.hidden) return;
    const buf = ctx.createBuffer(2, BLOCK, RATE);
    buf.copyToChannel(data.l, 0);
    buf.copyToChannel(data.r, 1);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(gainNode);
    const now = ctx.currentTime;
    if (nextAt < now + 0.015 || nextAt > now + 0.42) {
      nextAt = now + 0.065;
    }
    src.start(nextAt);
    nextAt += BLOCK / RATE;
    scheduledBlocks++;
  };
  worker.onerror = err => {
    lastAudioError = err.message || 'worker error';
    note.textContent = '오디오 워커 오류가 발생했습니다.';
  };
  return worker;
}

function updateAudioState() {
  const active = audible && !document.hidden && ctx && ctx.state === 'running';
  if (!active) {
    audioSession++;
    if (gainNode && ctx) {
      try { gainNode.gain.setTargetAtTime(0, ctx.currentTime, 0.02); } catch {}
    }
    gainNode = null;
    nextAt = 0;
    return;
  }
  if (!gainNode) {
    audioSession++;
    gainNode = ctx.createGain();
    gainNode.gain.setValueAtTime(0.0001, ctx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(1.0, ctx.currentTime + 0.12);
    gainNode.connect(ctx.destination);
    nextAt = ctx.currentTime + 0.075;
    const w = ensureWorker();
    w.postMessage({ type: 'reset' });
    // Pre-prime 2 initial blocks (~66 ms jitter cushion) for glitch-free start
    const st = world.stateFrame();
    w.postMessage({ type: 'block', session: audioSession, events: [], state: st });
    w.postMessage({ type: 'block', session: audioSession, events: [], state: st });
  }
}

button.onclick = async () => {
  try {
    if (!ctx) {
      ctx = new AudioContext({ sampleRate: RATE });
      ctx.onstatechange = updateAudioState;
    }
    audible = !audible;
    if (audible) await ctx.resume();
    updateAudioState();
    button.textContent = audible ? '소리 끄기' : '소리 켜기';
    button.setAttribute('aria-pressed', String(audible));
    note.textContent = '';
  } catch (err) {
    lastAudioError = String(err?.message || err);
    note.textContent = '소리를 시작하지 못했습니다. 브라우저의 오디오 설정을 확인해 주세요.';
  }
};

document.addEventListener('visibilitychange', () => {
  previous = undefined;
  updateAudioState();
});

function resize() {
  const rect = canvas.getBoundingClientRect();
  portrait = rect.height > rect.width;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(rect.width * ratio);
  const h = Math.round(rect.height * ratio);
  if (!w || !h || (paint && canvas.width === w && canvas.height === h)) return;
  canvas.width = w;
  canvas.height = h;
  paint ??= painter(canvas, world);
  paint(portrait);
}

function showMeta() {
  const t = Math.floor(world.time);
  if (lastSecond === t) return;
  lastSecond = t;
  elapsed.dateTime = 'PT' + t + 'S';
  elapsed.textContent = String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
  seasonEl.textContent = world.season.ko;
}

const FRAME_DT = 1 / 30;
const STEPS_PER_FRAME = HZ / 30; // 2 ticks per 30 Hz block

function stepBlock() {
  for (let k = 0; k < STEPS_PER_FRAME; k++) world.step();
  const evs = pendingEvents.splice(0, pendingEvents.length);
  if (audible && gainNode && worker && !document.hidden && ctx?.state === 'running') {
    worker.postMessage({
      type: 'block',
      session: audioSession,
      events: evs,
      state: world.stateFrame(),
    });
  }
}

function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden || !paint) return;
  if (previous === undefined) {
    previous = now;
    return;
  }
  const dt = Math.min(0.1, Math.max(0, (now - previous) / 1000));
  previous = now;
  acc += dt;
  let stepped = false;
  let guard = 0;
  while (acc >= FRAME_DT && guard < 3) {
    stepBlock();
    acc -= FRAME_DT;
    stepped = true;
    guard++;
  }
  if (stepped) {
    paint(portrait);
    showMeta();
  }
}

// Read-only diagnostic handle for automated Playwright verification
window.__SECTION_LAB__ = {
  get state() {
    const st = world.stateFrame();
    let dormant = 0;
    for (const f of st.activeFlowers) if (f.dormant) dormant++;
    return {
      tick: world.tick,
      time: Number(world.time.toFixed(2)),
      season: st.seasonName,
      seasonKo: st.seasonKo,
      livingFlowers: st.activeFlowers.length,
      dormantFlowers: dormant,
      links: st.links.length,
      bonds: world.bonds.length,
      dwellingAnts: st.dwellingAnts,
      audible,
      ctxState: ctx?.state ?? 'uncreated',
      scheduledBlocks,
      lastAudioError,
    };
  },
};

resize();
showMeta();
new ResizeObserver(resize).observe(canvas);
requestAnimationFrame(frame);

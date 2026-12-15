import { WIDTH, HEIGHT, HZ, FPS } from './world.js';
import { createTimeline } from './timeline.js';
import { painter } from './draw.js';
import { MODES, RATE, BLOCK } from './sound.js';

const canvas = document.querySelector('#forest');
const elapsed = document.querySelector('#elapsed');
const audioBtn = document.querySelector('#audio');
const volumeInput = document.querySelector('#volume');
const pauseBtn = document.querySelector('#pause');
const zoomBtn = document.querySelector('#zoom');
const seedBtn = document.querySelector('#seed-btn');
const modeButtons = Array.from(document.querySelectorAll('#modes button[data-mode]'));
const modeDesc = document.querySelector('#mode-desc');
const noteEl = document.querySelector('#note');

const FULL_VIEW = [0, 0, WIDTH, HEIGHT];
const CURATED_SEEDS = [2026, 317, 81, 419, 1088];
const PREFILL_FRAMES = 8; // ~267 ms lookahead: snappy clicks + glitch-free worker margin

const params = new URLSearchParams(location.search);
let currentSeed = /^\d{1,9}$/.test(params.get('seed') ?? '') ? Number(params.get('seed')) : 2026;
let currentMode = MODES[params.get('mode')] ? params.get('mode') : 'lamina';
const startSec = /^\d+(\.\d+)?$/.test(params.get('start') ?? '') ? Math.min(600, Number(params.get('start'))) : 0;
let zoomed = (params.get('view') === 'micro') || (currentMode === 'micro' && params.get('view') !== 'full');

let tape, world, paint;
let portrait = false;
let paused = false;
let previous, pending = 0, lastSecond = -1;

// Smooth microscope camera viewport [vx, vy, vw, vh].
let curView = FULL_VIEW.slice();
let targetView = FULL_VIEW.slice();
let focusCenter = [WIDTH * 0.5, HEIGHT * 0.5];

// Web Audio + Worker state.
let context, masterGain, worker;
let audible = false;
let origin, sentTick = 0, scheduledBlocks = 0, audioSession = 0;
let activeSources = [];

function pickFocusCluster(w) {
  let best = null, bestScore = -1;
  for (const s of w.sites) {
    const score = (s.seed ? 1.5 + s.seed.open * 3 + s.seed.crown : 0.4 * s.remains)
      + s.tremor * 2 + (s.sympathyGlow ?? 0) * 2;
    if (score > bestScore) { bestScore = score; best = s; }
  }
  return best ? [best.x, best.y] : [WIDTH * 0.5, HEIGHT * 0.5];
}

function updateTargetView() {
  if (!zoomed) {
    targetView = FULL_VIEW.slice();
  } else {
    const vw = 480, vh = 288;
    const vx = Math.max(0, Math.min(WIDTH - vw, focusCenter[0] - vw * 0.5));
    const vy = Math.max(0, Math.min(HEIGHT - vh, focusCenter[1] - vh * 0.5));
    targetView = [vx, vy, vw, vh];
  }
  zoomBtn.setAttribute('aria-pressed', String(zoomed));
  zoomBtn.textContent = zoomed ? '전체 슬라이드' : '접사 확대';
}

function stepCamera() {
  for (let i = 0; i < 4; i++) {
    curView[i] += (targetView[i] - curView[i]) * 0.11;
    if (Math.abs(targetView[i] - curView[i]) < 0.08) curView[i] = targetView[i];
  }
}

function showTime() {
  const t = Math.floor(world.time);
  if (lastSecond === t) return;
  lastSecond = t;
  elapsed.dateTime = 'PT' + t + 'S';
  elapsed.textContent = String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
}

function updateModeUI() {
  for (const btn of modeButtons) {
    btn.setAttribute('aria-pressed', String(btn.dataset.mode === currentMode));
  }
  modeDesc.textContent = `${MODES[currentMode].name} — ${MODES[currentMode].desc}`;
}

function initWorld(seed, initialSec = 0) {
  stopAudioPipeline(false);
  currentSeed = seed;
  seedBtn.textContent = `시드 ${seed}`;
  tape = createTimeline(seed, initialSec);
  world = tape.view;
  lastSecond = -1;
  pending = 0;
  previous = undefined;
  if (zoomed) {
    focusCenter = pickFocusCluster(world);
    updateTargetView();
    curView = targetView.slice();
  } else {
    updateTargetView();
    curView = FULL_VIEW.slice();
  }
  paint = undefined;
  resize();
  showTime();
  if (audible && !paused) startAudioPipeline();
}

function resize() {
  const rect = canvas.getBoundingClientRect();
  portrait = rect.height > rect.width;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.round(rect.width * ratio), h = Math.round(rect.height * ratio);
  if (!w || !h || (paint && canvas.width === w && canvas.height === h)) return;
  canvas.width = w;
  canvas.height = h;
  paint ??= painter(canvas, world, () => curView);
  paint(portrait);
}

function ensureWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    if (!audible || paused || !context || !masterGain || document.hidden) return;
    if (data.session !== audioSession) return;
    const { tick, l, r } = data;
    const buffer = context.createBuffer(2, BLOCK, RATE);
    buffer.copyToChannel(l, 0);
    buffer.copyToChannel(r, 1);

    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(masterGain);

    const frameStartTick = tick - 2;
    if (origin === undefined || origin + frameStartTick / HZ < context.currentTime + 0.012) {
      origin = context.currentTime + 0.055 - frameStartTick / HZ;
    }
    const when = origin + frameStartTick / HZ;
    source.start(when);
    scheduledBlocks++;
    activeSources.push(source);
    source.onended = () => {
      const idx = activeSources.indexOf(source);
      if (idx >= 0) activeSources.splice(idx, 1);
    };
  };
  worker.onerror = () => {
    noteEl.textContent = '오디오 합성 워커를 초기화하지 못했습니다.';
  };
  return worker;
}

function pumpWorker() {
  if (!audible || paused || !context || context.state !== 'running' || document.hidden) return;
  const queue = tape.ahead(PREFILL_FRAMES * 2);
  const w = ensureWorker();
  for (const item of queue) {
    if (item.audio.tick <= sentTick) continue;
    sentTick = item.audio.tick;
    w.postMessage({
      frame: item.audio,
      view: curView.slice(),
      portrait,
      mode: currentMode,
      session: audioSession
    });
  }
}

function startAudioPipeline() {
  if (!context || context.state !== 'running' || document.hidden || paused) return;
  audioSession++;
  const w = ensureWorker();
  w.postMessage({ reset: true, mode: currentMode });
  masterGain = context.createGain();
  const vol = Number(volumeInput.value) / 100;
  masterGain.gain.setValueAtTime(0.0001, context.currentTime);
  masterGain.gain.linearRampToValueAtTime(vol, context.currentTime + 0.04);
  masterGain.connect(context.destination);
  origin = undefined;
  sentTick = world.tick;
  pumpWorker();
}

function stopAudioPipeline(keepSourcesQuiet = true) {
  audioSession++;
  if (masterGain && context) {
    try {
      const now = context.currentTime;
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(0, now, 0.012);
    } catch { /* ignore */ }
  }
  if (!keepSourcesQuiet) {
    for (const s of activeSources) {
      try { s.stop(); } catch { /* ignore */ }
    }
    activeSources = [];
  }
  masterGain = undefined;
  origin = undefined;
  sentTick = world?.tick ?? 0;
}

function syncAudioState() {
  const shouldRun = audible && !paused && !document.hidden && context && context.state === 'running';
  if (shouldRun && !masterGain) startAudioPipeline();
  else if (!shouldRun && masterGain) stopAudioPipeline(false);
}

audioBtn.onclick = async () => {
  try {
    if (!context) {
      context = new AudioContext({ sampleRate: RATE });
      context.onstatechange = syncAudioState;
    }
    if (!audible) await context.resume();
    audible = !audible;
    syncAudioState();
    audioBtn.textContent = audible ? '소리 끄기' : '소리 켜기';
    audioBtn.setAttribute('aria-pressed', String(audible));
    noteEl.textContent = '';
  } catch {
    noteEl.textContent = '소리를 시작하지 못했습니다. 브라우저의 오디오 설정을 확인해 주세요.';
  }
};

volumeInput.addEventListener('input', () => {
  const pct = Number(volumeInput.value);
  if (!CSS.supports('accent-color', 'auto')) {
    volumeInput.style.setProperty('--progress', `${pct}%`);
  }
  if (masterGain && context) {
    masterGain.gain.setTargetAtTime(pct / 100, context.currentTime, 0.02);
  }
});

pauseBtn.onclick = () => {
  paused = !paused;
  pauseBtn.setAttribute('aria-pressed', String(paused));
  pauseBtn.textContent = paused ? '재개' : '일시정지';
  previous = undefined;
  syncAudioState();
};

zoomBtn.onclick = () => {
  zoomed = !zoomed;
  if (zoomed) focusCenter = pickFocusCluster(world);
  updateTargetView();
};

seedBtn.onclick = () => {
  const idx = CURATED_SEEDS.indexOf(currentSeed);
  const next = idx >= 0 && idx < CURATED_SEEDS.length - 1
    ? CURATED_SEEDS[idx + 1]
    : (idx === CURATED_SEEDS.length - 1 ? Math.floor(100 + Math.random() * 8900) : CURATED_SEEDS[0]);
  initWorld(next, 0);
};

for (const btn of modeButtons) {
  btn.onclick = () => {
    currentMode = btn.dataset.mode;
    updateModeUI();
    if (currentMode === 'micro' && !zoomed) {
      zoomed = true;
      focusCenter = pickFocusCluster(world);
      updateTargetView();
    } else if (currentMode !== 'micro' && zoomed && params.get('view') !== 'micro') {
      zoomed = false;
      updateTargetView();
    }
  };
}

// Convert pointer click on canvas into world coordinates and drop a resonant dewdrop.
canvas.addEventListener('pointerdown', e => {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
  const [vx, vy, vw, vh] = curView;
  const wx = portrait ? vx + ny * vw : vx + nx * vw;
  const wy = portrait ? vy + (1 - nx) * vh : vy + ny * vh;
  tape.touch(wx, wy, 0.92);
  if (zoomed) {
    focusCenter = [wx, wy];
    updateTargetView();
  }
  if (!audible && paused && paint) paint(portrait);
});

window.addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON') return;
  if (e.code === 'Space') {
    e.preventDefault();
    pauseBtn.click();
  } else if (e.key === '1') modeButtons[0]?.click();
  else if (e.key === '2') modeButtons[1]?.click();
  else if (e.key === '3') modeButtons[2]?.click();
  else if (e.key === '4') modeButtons[3]?.click();
});

document.addEventListener('visibilitychange', () => {
  previous = undefined;
  syncAudioState();
});

function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden || !paint) return;
  stepCamera();

  if (paused) {
    paint(portrait);
    return;
  }

  if (masterGain && origin !== undefined) {
    const audibleTick = Math.floor((context.currentTime - origin) * FPS) * 2;
    const maxTick = sentTick;
    const target = Math.min(audibleTick, maxTick);
    if (target > world.tick) {
      tape.advance(target - world.tick);
    }
    if (sentTick - world.tick < PREFILL_FRAMES * 2) {
      pumpWorker();
    }
  } else {
    pending += Math.min(0.12, Math.max(0, (now - (previous ?? now)) / 1000)) * HZ;
    previous = now;
    if (pending >= 2) {
      const ticks = 2 * Math.floor(pending / 2);
      tape.advance(ticks);
      pending -= ticks;
    }
  }

  paint(portrait);
  showTime();
}

updateModeUI();
initWorld(currentSeed, startSec);
new ResizeObserver(resize).observe(canvas);
requestAnimationFrame(frame);

// Read-only inspection hook for automated verification.
window.__lamina = {
  get state() {
    return {
      seed: currentSeed,
      time: world?.time ?? 0,
      tick: world?.tick ?? 0,
      mode: currentMode,
      audible,
      paused,
      zoomed,
      scheduledBlocks,
      sites: world?.sites?.length ?? 0,
      arcs: world?.arcs?.length ?? 0,
      ripples: world?.ripples?.length ?? 0,
      view: curView.slice()
    };
  },
  touch: (x, y, s = 0.92) => tape.touch(x, y, s)
};

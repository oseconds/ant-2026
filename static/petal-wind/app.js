// Browser controller for Petal-Wind World (꽃잎바람)
// Also exposes a deterministic headless stepping hook (`window.__petalWind`)
// for frame-exact synchronized video + audio recording in observe.js.

import { PetalWindWorld, WIDTH, HEIGHT, DT } from './world.js';
import { createPetalWindPainter } from './draw.js';

const canvas = document.getElementById('stage');
const btnSound = document.getElementById('btn-sound');
const btnLens = document.getElementById('btn-lens');
const btnSeed = document.getElementById('btn-seed');
const seedLabel = document.getElementById('seed-label');

const params = new URLSearchParams(location.search);
const headless = params.get('headless') === '1';
const initialSeed = Number(params.get('seed')) || (Math.floor(Date.now() % 900000) + 100000);

canvas.width = WIDTH;
canvas.height = HEIGHT;

const MODES = ['blend', 'ant', 'overhead'];
const MODE_LABELS = { blend: '시점: 공명 혼합', ant: '시점: 개미의 귀', overhead: '시점: 한지 전체' };
let modeIdx = 0;

let pendingEvents = [];
let world = new PetalWindWorld(initialSeed, ev => pendingEvents.push(ev));
let draw = createPetalWindPainter(canvas, world);

let audioCtx = null;
let audioNode = null;
let audioOn = false;

function updateLabels() {
  if (seedLabel) seedLabel.textContent = `seed ${world.seed}`;
  if (btnLens) btnLens.textContent = MODE_LABELS[MODES[modeIdx]];
}
updateLabels();

async function toggleSound() {
  if (!audioCtx) {
    audioCtx = new AudioContext({ sampleRate: 48000 });
    await audioCtx.audioWorklet.addModule('./worker.js');
    audioNode = new AudioWorkletNode(audioCtx, 'petal-wind-processor', {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      processorOptions: { seed: world.seed },
    });
    audioNode.connect(audioCtx.destination);
    audioNode.port.postMessage({ type: 'mode', mode: MODES[modeIdx] });
    audioOn = true;
    btnSound.textContent = '소리 끄기';
    btnSound.classList.add('active');
    return;
  }
  if (audioOn) {
    await audioCtx.suspend();
    audioOn = false;
    btnSound.textContent = '소리 켜기';
    btnSound.classList.remove('active');
  } else {
    await audioCtx.resume();
    audioOn = true;
    btnSound.textContent = '소리 끄기';
    btnSound.classList.add('active');
  }
}

function cycleLens() {
  modeIdx = (modeIdx + 1) % MODES.length;
  updateLabels();
  if (audioNode) audioNode.port.postMessage({ type: 'mode', mode: MODES[modeIdx] });
}

function reseed(newSeed) {
  const s = newSeed ?? (Math.floor(Math.random() * 899999) + 100000);
  pendingEvents = [];
  world = new PetalWindWorld(s, ev => pendingEvents.push(ev));
  draw = createPetalWindPainter(canvas, world);
  updateLabels();
  if (audioNode) {
    audioNode.port.postMessage({ type: 'reset', seed: world.seed });
    audioNode.port.postMessage({ type: 'mode', mode: MODES[modeIdx] });
  }
}

btnSound?.addEventListener('click', toggleSound);
btnLens?.addEventListener('click', cycleLens);
btnSeed?.addEventListener('click', () => reseed());

// Deterministic headless hook for frame-exact video capture
window.__petalWind = {
  init(seed, mode = 'blend') {
    const idx = MODES.indexOf(mode);
    if (idx >= 0) modeIdx = idx;
    reseed(seed);
    draw({ showWitness: MODES[modeIdx] === 'ant' });
    return { seed: world.seed, width: WIDTH, height: HEIGHT };
  },
  advance(ticks) {
    for (let i = 0; i < ticks; i++) world.step();
    pendingEvents.length = 0;
    draw({ showWitness: MODES[modeIdx] === 'ant' });
    return {
      time: world.time,
      flowers: world.flowers.length,
      seeds: world.seeds.length,
      pollens: world.pollens.length,
      wind: world.globalWind,
    };
  },
};

if (headless) {
  document.body.classList.add('headless');
  draw({ showWitness: false });
} else {
  let last = performance.now();
  let accum = 0;
  let stateSendTick = 0;

  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    accum += dt;
    while (accum >= DT) {
      world.step();
      accum -= DT;
      if (audioOn && audioNode) {
        if (pendingEvents.length) {
          audioNode.port.postMessage({ type: 'events', events: pendingEvents });
          pendingEvents = [];
        }
        if ((stateSendTick++ & 1) === 0) {
          audioNode.port.postMessage({ type: 'state', state: world.audioState() });
        }
      } else {
        pendingEvents.length = 0;
      }
    }
    draw({ showWitness: MODES[modeIdx] === 'ant' });
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

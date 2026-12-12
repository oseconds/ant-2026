import { Loam, HZ, WIDTH, HEIGHT } from './world.js';
import { painter } from './draw.js';
import { instrument } from './sound.js';

const canvas = document.querySelector('#forest');
const elapsed = document.querySelector('#elapsed');
const button = document.querySelector('#audio');
const note = document.querySelector('#note');
const seed = new URLSearchParams(location.search).get('seed');
const world = new Loam(/^\d{1,9}$/.test(seed) ? Number(seed) : 2026);
const paint = painter(canvas, world);
let portrait, context, synth, audible = false;
let previous, pending = 0, audioOrigin = 0, lastSecond = -1;

function resize() {
  const rect = canvas.getBoundingClientRect();
  portrait = rect.height > rect.width;
  const ratio = Math.min(2.5, window.devicePixelRatio);
  canvas.width = Math.round(rect.width * ratio);
  canvas.height = Math.round(rect.height * ratio);
  paint(portrait);
}
function showTime() {
  const t = Math.floor(world.time);
  if (lastSecond === t) return;
  lastSecond = t;
  elapsed.dateTime = 'PT' + t + 'S';
  elapsed.textContent = String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
}
function gain() {
  if (synth) synth.level.gain.setTargetAtTime(audible && !document.hidden ? 0.8 : 0, context.currentTime, 0.025);
}
button.onclick = async () => {
  try {
    context ??= new AudioContext();
    await context.resume();
    synth ??= instrument(context);
    audible = !audible;
    gain();
    button.textContent = audible ? '소리 끄기' : '소리 켜기';
    button.setAttribute('aria-pressed', String(audible));
    note.textContent = '';
  } catch { note.textContent = '소리를 시작하지 못했습니다. 브라우저의 오디오 설정을 확인해 주세요.'; }
};
document.addEventListener('visibilitychange', () => { previous = undefined; gain(); });

world.onSound = n => {
  if (!audible) return;
  const sound = portrait ? { ...n, x: WIDTH * (1 - n.y / HEIGHT) } : n;
  synth.play(sound, Math.max(context.currentTime, audioOrigin + n.at));
};
function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden) return;
  pending += Math.min(0.1, Math.max(0, (now - (previous ?? now)) / 1000)) * HZ;
  previous = now;
  if (pending < 1) return;
  if (audible) audioOrigin = context.currentTime + 0.048 - (world.time + pending / HZ);
  while (pending >= 1) { world.step(); pending--; }
  paint(portrait);
  showTime();
}
resize();
new ResizeObserver(resize).observe(canvas);
requestAnimationFrame(frame);

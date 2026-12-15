// Audio synthesis Web Worker for 실의 숲 · 박편 공명 (Lamina).
import { LaminaSynth } from './sound.js';

let synth;
self.onmessage = ({ data }) => {
  if (data.reset) {
    synth = new LaminaSynth(data.mode ?? 'lamina');
    return;
  }
  const { frame, view, portrait, mode, session } = data;
  if (!synth) synth = new LaminaSynth(mode ?? 'lamina');
  else if (mode && synth.modeName !== mode) synth.setMode(mode);
  const [l, r] = synth.render(frame, view, portrait);
  self.postMessage({ tick: frame.tick, session, l, r }, [l.buffer, r.buffer]);
};

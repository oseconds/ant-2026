// Off-main-thread 48 kHz Web Worker for RawSlideSoundEngine.
import { RawSlideSoundEngine } from './sound.js';

let engine = new RawSlideSoundEngine();

self.onmessage = ({ data }) => {
  if (data.type === 'reset') {
    engine = new RawSlideSoundEngine();
    return;
  }
  if (data.type === 'block') {
    const [l, r] = engine.render(data.events, data.state);
    self.postMessage(
      { type: 'pcm', session: data.session, l, r },
      [l.buffer, r.buffer]
    );
  }
};

import { Ear } from './ear.js';

const ear = new Ear();
self.onmessage = ({ data: { frame, view, rotated } }) => {
  const [l, r] = ear.render(frame, view, rotated);
  self.postMessage({ tick: frame.tick, l, r }, [l.buffer, r.buffer]);
};

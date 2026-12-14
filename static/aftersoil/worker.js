// Sound runs ahead of the plate. Only state snapshots leave the world.
import { Microphone } from './voice.js';

let mic;
self.onmessage = ({ data }) => {
  const { frame, view, rotated, study } = data;
  mic ??= new Microphone(study);
  const [l, r] = mic.render(frame, frame.drops, view, rotated);
  self.postMessage({ tick: frame.tick, l, r }, [l.buffer, r.buffer]);
};

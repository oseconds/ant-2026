// AudioWorkletProcessor wrapping PetalWindSoundEngine for real-time 48 kHz browser playback
import { PetalWindSoundEngine } from './sound.js';

class PetalWindProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const seed = options?.processorOptions?.seed ?? 731429;
    this.engine = new PetalWindSoundEngine(seed);
    this.port.onmessage = ({ data }) => {
      if (!data) return;
      if (data.type === 'state') this.engine.updateState(data.state);
      else if (data.type === 'events') {
        for (let i = 0; i < data.events.length; i++) this.engine.handleEvent(data.events[i]);
      } else if (data.type === 'mode') this.engine.setMode(data.mode);
      else if (data.type === 'reset') this.engine = new PetalWindSoundEngine(data.seed ?? 731429);
    };
  }

  process(_inputs, outputs) {
    const out = outputs[0];
    if (!out || out.length < 2) return true;
    this.engine.renderBlock(out[0], out[1]);
    return true;
  }
}

registerProcessor('petal-wind-processor', PetalWindProcessor);

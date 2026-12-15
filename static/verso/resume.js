import { randomStream } from '../silk/world.js';
import { Soil } from '../loam/soil.js';
import { Skin } from './skin.js';
import { Verso } from './world.js';

// The LCG outputs its whole unsigned state divided by 2^32. Return
// the number sampled by the exporter once, then resume from that state.
function resume(first) {
  const next = randomStream(first * 2 ** 32);
  let pending = true;
  return () => {
    if (!pending) return next();
    pending = false;
    return first;
  };
}

export function restore(json) {
  const nodes = JSON.parse(json);
  const table = nodes.map(([kind, data]) => {
    switch (kind) {
      case 'list': return [];
      case 'set': return new Set();
      case 'map': return new Map();
      case 'skin': return Object.create(Skin.prototype);
      case 'soil': return Object.create(Soil.prototype);
      case 'f32': return new Float32Array(data);
      case 'f64': return new Float64Array(data);
      case 'rand': return resume(data);
      default: return {};
    }
  });
  const get = value => Array.isArray(value) ? table[value[0]] : value;
  for (const [i, [kind, data]] of nodes.entries()) {
    const item = table[i];
    if (kind === 'list') for (const v of data) item.push(get(v));
    if (kind === 'set') for (const v of data) item.add(get(v));
    if (kind === 'map') for (const [k, v] of data) item.set(get(k), get(v));
    if (kind === 'object' || kind === 'skin' || kind === 'soil') {
      for (const [key, value] of Object.entries(data)) item[key] = get(value);
    }
  }
  // Keep the live callbacks and methods of a fresh instrument.
  const { world, ...state } = table[0];
  const v = new Verso(world.seed);
  Object.assign(v.world, world);
  return Object.assign(v, state);
}

// Export one world in progress, before the oldest drop visible at opening.
// This consumes the next number of each live stream, so the builder owns
// this throwaway simulation. There are no pre-rendered frames or future paths.
import { Verso } from '../../static/verso/world.js';
import { Skin } from '../../static/verso/skin.js';
import { Soil } from '../../static/loam/soil.js';

export function checkpoint(seed, time) {
  const v = new Verso(seed);
  while (v.world.time < time) v.step();
  const ids = new Map(), nodes = [];
  // Identity matters for ant.last, the two cell indices of a record,
  // roots carrying pulses, and a coat still touching its own deposit.
  function save(value) {
    if (value == null || !['object', 'function'].includes(typeof value)) return value;
    if (ids.has(value)) return [ids.get(value)];
    const id = nodes.length;
    nodes.push(null);
    ids.set(value, id);
    if (typeof value === 'function') nodes[id] = ['rand', value()];
    else if (value instanceof Map) nodes[id] = ['map', [...value].map(([k, v]) => [save(k), save(v)])];
    else if (value instanceof Set) nodes[id] = ['set', [...value].map(save)];
    else if (Array.isArray(value)) nodes[id] = ['list', value.map(save)];
    else if (ArrayBuffer.isView(value)) nodes[id] = [value instanceof Float32Array ? 'f32' : 'f64', [...value]];
    else {
      const type = value instanceof Skin ? 'skin' : value instanceof Soil ? 'soil' : 'object';
      const props = {};
      for (const [k, item] of Object.entries(value)) {
        if (item === undefined || typeof item === 'function' && k !== 'rand') continue;
        props[k] = save(item);
      }
      nodes[id] = [type, props];
    }
    return [id];
  }
  save(v);
  return JSON.stringify(nodes).replaceAll('<', '\\u003c');
}

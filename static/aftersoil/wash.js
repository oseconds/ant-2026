import { LIFE, N } from './paper.js';
import { layer } from '../section/ink.js';

// A translucent carbon wash between the original soil and the roots.
export function wash(amount = 1.04) {
  const patch = layer(N, N);
  const buf = patch.createImageData(N, N);
  return function draw(g, drops, view) {
    const [x, y, w, h] = view;
    g.save();
    g.globalCompositeOperation = 'multiply';
    for (const { event: e, mobile, mask, age, cos, sin } of drops) {
      const width = e.size * N, left = e.x - width / 2, top = e.y - width / 2;
      if (left > x + w || top > y + h || left + width < x || top + width < y) continue;
      const load = e.type === 'touch' ? 0.48 * e.amp ** 1.65 : (e.type === 'call' ? 0.72 : 1.26) * e.amp * (e.link.gone ? 1.68 : 1);
      g.globalAlpha = Math.min(0.78, amount * load) * Math.min(1, age * 12, (LIFE - age) / 2);
      const data = buf.data;
      for (let i = 0; i < mask.length; i++) {
        const k = 4 * i;
        data[k] = 32 + 15 * mobile;
        data[k+1] = 34 + 18 * mobile;
        data[k+2] = 39 + 22 * mobile;
        data[k+3] = mask[i];
      }
      patch.putImageData(buf, 0, 0);
      g.save();
      g.transform(cos, sin, -sin, cos, e.x, e.y);
      g.drawImage(patch.canvas, -width / 2, -width / 2, width, width);
      g.restore();
    }
    g.restore();
  };
}

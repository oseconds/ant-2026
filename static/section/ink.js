export { randomStream, clamp } from '../silk/world.js';
export const TAU = Math.PI * 2;

export function layer(w, h, alpha = true) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w);
  c.height = Math.ceil(h);
  return c.getContext('2d', { alpha });
}

export function dot(g, x, y, r, color, b = r, angle = 0) {
  g.beginPath();
  g.ellipse(x, y, r, b, angle, 0, TAU);
  g.fillStyle = color;
  g.fill();
}

export function stroke(g, color, width, path) {
  g.lineWidth = width;
  g.strokeStyle = color;
  if (path) g.stroke(path);
  else g.stroke();
}

export function shade(g, x, y, rx, ry, color, angle = 0) {
  g.save();
  g.translate(x, y);
  if (angle) g.rotate(angle);
  g.scale(rx, ry);
  const f = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  f.addColorStop(0, color);
  f.addColorStop(1, color.slice(0, 7) + '00');
  g.fillStyle = f;
  g.fillRect(-1, -1, 2, 2);
  g.restore();
}

// Tileable, differentiable watermarks in the slide, locked to soil coordinates.
export function noise(random) {
  const cells = Float32Array.from({ length: 65536 }, () => random() - 0.5);
  return function (x, y) {
    const a = Math.floor(x), b = Math.floor(y), c = a & 255, d = (a + 1) & 255;
    const i = (b & 255) << 8, j = ((b + 1) & 255) << 8;
    x -= a;
    y -= b;
    x *= x * (3 - 2 * x);
    y *= y * (3 - 2 * y);
    return (cells[i + c] * (1 - x) + cells[i + d] * x) * (1 - y)
      + (cells[j + c] * (1 - x) + cells[j + d] * x) * y;
  };
}

// A reduced copy averages the grain before rotation or a long shot. Keep fine
// venation and bristles in the close view without sparkling in a small frame.
export function print(canvas) {
  const copies = [canvas];
  while (copies.at(-1).width >= 34) {
    const previous = copies.at(-1);
    const g = layer(previous.width / 2, previous.height / 2);
    g.drawImage(previous, 0, 0, g.canvas.width, g.canvas.height);
    copies.push(g.canvas);
  }
  return function (g, x, y, width, height, scale) {
    let j = 0;
    while (copies[j + 1] && copies[j].width > width * scale * 2.2) j++;
    g.drawImage(copies[j], x, y, width, height);
  };
}

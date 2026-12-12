import { dot, layer, print, randomStream, shade, stroke, TAU } from './ink.js';

const { sin, cos } = Math;

// Local x points towards the mandibles. The legs exchange support in
// alternating tripods, with the distal segments trailing during recovery.
function leg(g, a, side, j) {
  const t = (a.stride / 10 + (side < 0 ? 0.5 : 0) + (j === 0 ? 0.5 : 0)) % 1;
  const swing = t < 0.62 ? 3.1 - 10 * t : -3.1 * cos(Math.PI * (t - 0.62) / 0.38);
  const up = t < 0.62 ? 0 : sin(Math.PI * (t - 0.62) / 0.38);
  const hip = 0.62 + 1.31 * j;
  const elbow = (j * 3.8 + 0.78 + 0.57 * swing + 0.45 * j * up);
  const knee = (5.1 + (j === -1 ? 0.95 : 0) - 0.68 * up) * side;
  const ankle = j * (j < 0 ? 9.7 : 6.6) - 0.9 + swing - 0.43 * a.turn * side;
  const sole = side * (9.3 - 1.6 * Math.abs(j) - 1.88 * up);
  g.beginPath();
  g.moveTo(hip, side * 0.4);
  g.lineTo(hip + j * 0.62 - 0.27, side * 2.1);
  g.quadraticCurveTo(0.5 * (elbow + hip) + 0.47 * j, 3.31 * side, elbow, knee);
  stroke(g, '#27190eea', 0.6);
  g.beginPath();
  g.moveTo(elbow, knee);
  g.quadraticCurveTo((elbow + ankle) / 2 - 0.18, (knee + sole) / 2, ankle, sole);
  stroke(g, '#381f11d6', 0.47);
  g.beginPath();
  g.moveTo(ankle, sole);
  g.lineTo(ankle + j * 1.36 - 0.7, sole + side * 0.71);
  g.lineTo(ankle + j * 2.6 - 1.15 - 0.9 * up, sole + side * (1.1 - up * 0.94));
  stroke(g, '#372113c7', 0.27);
  dot(g, elbow, knee, 0.38, '#3a2117c5', 0.32);
  dot(g, ankle, sole, 0.27, '#2a1910a6', 0.33);
}

function feeler(g, a, side, now) {
  const scan = sin(11 * now + 7.1 * a.id + side) + 0.46 * sin(17 * now + side * 4.8);
  const angle = side * (0.99 + 0.25 * scan + (a.cargo ? 0.3 : 0)) + a.turn * 0.051;
  const x = 7.25 + 4.68 * cos(angle), y = 1.29 * side + 4.68 * sin(angle);
  const aim = angle * 0.5 - (0.65 + 0.27 * scan) * side + 0.31 * a.turn;
  g.beginPath();
  g.moveTo(7.17, 1.24 * side);
  g.lineTo(x, y);
  stroke(g, '#25180fe8', 0.48);
  g.beginPath();
  g.moveTo(x, y);
  g.quadraticCurveTo(x + 3.45 * cos(aim), y + 3.45 * sin(aim),
    x + 6.04 * cos(aim - 0.14 * side), y + 6.04 * sin(aim - 0.14 * side));
  stroke(g, '#45301eee', 0.35);
  g.beginPath();
  g.moveTo(7.76, 1.22 * side);
  g.lineTo(9.54, 1.23 * side);
  g.lineTo(10.41, (a.cargo ? 0.83 : 0.18) * side);
  stroke(g, '#3d2618', 0.71);
}

function gaster(g) {
  dot(g, -0.58, 0, 1.46, '#322317', 0.85);
  g.beginPath();
  g.moveTo(-1.15, 0);
  g.bezierCurveTo(-2.7, -3.48, -7.27, -4.63, -9.48, -0.45);
  g.quadraticCurveTo(-9.81, 0, -9.44, 0.56);
  g.bezierCurveTo(-8.26, 3.41, -4.02, 4.76, -1.15, 0);
  g.fillStyle = '#181613';
  g.fill();
  shade(g, -5.3, -1.74, 3.36, 1.02, '#b19b7170', -0.13);
  for (const x of [-4.91, -6.67, -8.11]) {
    const r = x < -8 ? 2.0 : 2.82;
    g.beginPath();
    g.moveTo(x, -r);
    g.quadraticCurveTo(x + 1.15, 0, x, r);
    stroke(g, '#b7a17969', 0.13);
  }
}

function thorax(g) {
  dot(g, 0, 0, 2.64, '#2d211a', 1.36);
  dot(g, 2.08, 0, 1.86, '#241b16', 1.69);
  dot(g, 3.84, 0, 1.31, '#1d1613', 0.87);
  g.beginPath();
  g.moveTo(4.16, 0);
  g.bezierCurveTo(4.01, -2.66, 6.27, -2.83, 7.91, -1.79);
  g.lineTo(8.63, -0.67);
  g.lineTo(8.51, 1.21);
  g.bezierCurveTo(7.12, 2.82, 3.93, 2.97, 4.16, 0);
  g.fillStyle = '#231b16';
  g.fill();
  for (const side of [-1, 1]) dot(g, 6.26, 2.08 * side, 0.89, '#100f0d', 0.43, -side * 0.12);
  shade(g, 5.7, -1.31, 1.62, 0.66, '#c4ab836e');
  shade(g, 2.08, -0.73, 1.42, 0.61, '#c4a97770');
}

// The two sclerites pivot separately. Fine surface marks belong to the
// cuticle and travel with it, including when an ant turns on the spot.
function cuticle(body, seed) {
  const g = layer(176, 120);
  const rand = randomStream(seed);
  g.scale(12, 12);
  g.translate(body === gaster ? 12 : 4, 5);
  body(g);
  g.globalCompositeOperation = 'source-atop';
  for (let j = 0; j < 450; j++) {
    const x = rand() * 13 - (body === gaster ? 11.37 : 3);
    const y = (rand() - 0.5) * 6.4;
    dot(g, x, y, 0.015 + rand() * 0.17, j % 2 ? '#0b0c08ae' : '#e5cca334', 0.039, rand() * 1.6 - 0.8);
  }
  g.globalCompositeOperation = 'source-over';
  if (body === gaster) {
    for (let i = 0; i < 57; i++) {
      const a = TAU * rand(), u = cos(a), v = sin(a);
      const x = -5.45 + 4.01 * u, y = 2.79 * v;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x - 0.27 - 0.76 * rand(), y + 0.75 * rand() * v);
      stroke(g, '#312015af', 0.065);
    }
  }
  const img = g.getImageData(0, 0, 176, 120);
  for (let k = 0; k < img.data.length; k += 4) {
    const rough = (rand() - 0.5) * 26;
    for (let j = k; j < k + 3; j++) img.data[j] += rough;
    img.data[k + 3] *= 0.99 - 0.17 * rand() ** 3;
  }
  g.putImageData(img, 0, 0);
  return print(g.canvas);
}

export function prepareAnt() {
  const back = cuticle(gaster, 78), front = cuticle(thorax, 87);
  return function ant(g, a, now, scale) {
    g.save();
    g.translate(a.x, a.y);
    g.rotate(a.theta);
    g.scale(a.size, a.size);
    shade(g, -0.74, 0.21, 15, 4.2, '#36271447');
    for (const side of [-1, 1]) {
      for (let j = -1; j <= 1; j++) leg(g, a, side, j);
      feeler(g, a, side, now);
    }

    g.save();
    g.translate(-2.4, 0);
    g.rotate(-0.083 * a.turn + 0.057 * sin(a.stride * TAU / 10));
    back(g, -12, -5, 176 / 12, 10, scale * a.size);
    g.restore();
    front(g, -4, -5, 176 / 12, 10, scale * a.size);
    g.restore();
  };
}

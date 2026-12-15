// A contact microphone on a flexible skin. The pressure does not start
// notes. It continuously excites lossy modes through a rough contact.
// A push from behind reaches the same modes through a softer surface.
import { randomStream, clamp } from '../silk/world.js';
import { RATE, BLOCK, pole, tau } from '../aftersoil/contact.js';

const band = [
  // relative frequency, bandwidth (Hz), weight
  [0.73, 25, 0.22], [1, 1.08, 0.66], [1.009, 1.66, 0.36],
  [1.984, 2.5, 0.4], [3.02, 9, 0.18], [4.71, 14, 0.245],
  [7.9, 52, 0.17], [11.57, 150, 0.148], [16.5, 285, 0.088]
];
const frequency = n => 159 * (clamp(n.hz, 65, 425) / 160) ** 0.61;

export class Surface {
  constructor(n) {
    const rng = this.random = randomStream(n.key ^ 0x61ad5a17);
    this.pitch = frequency(n);
    this.modes = band.map(([r, bw, level], j) => ({
      ratio: r * (1 + (rng() - 0.5) * (j < 3 ? 0.002 : 0.11)),
      bw, level, x: 0, y: 0
    }));
    this.left = this.right = this.front = this.back = 0;
    this.press = this.moving = 0;
    this.go = 0;
    const rough = randomStream(n.key ^ 0x7c423a);
    this.ridge = Float32Array.from({ length: 4096 }, () => (rough() - 0.5) * (0.3 + 2 * rough() ** 5));
    this.previous = this.ridge[0];
    this.spacing = 1220 + 420 * rough();
    // The two pickups meet different lobes of each standing wave.
    for (const m of this.modes) m.side = (rough() * 2 - 1) * Math.min(0.56, m.ratio * 0.21);
    this.grip = this.fast = this.slow = this.moist = 0;
  }

  render(n, face, reverse, left, right, l, r, rough, felt, motion, side) {
    const wet = n.wet;
    const a = pole(510 + 830 * (1 - wet));
    const b = pole(1800 + 3150 * (1 - wet));
    const breadth = 0.61 + 0.52 * wet + (n.carrier ? 1.1 : 0.64 * (1 - n.open));
    const dl = (left - this.left) / BLOCK, dr = (right - this.right) / BLOCK;
    const df = (face - this.front) / BLOCK, db = (reverse - this.back) / BLOCK;
    this.pitch += (frequency(n) - this.pitch) * (n.carrier ? 0.019 : 0.048);
    const drag = 1 / (RATE * (0.018 + 0.029 * wet));
    const scale = this.spacing;

    // One source feeds both faces. Tiny catches in the material and slow
    // changes of friction live on the coat through lifts and landings.
    const random = this.random;
    let x = this.front, y = this.back;
    for (let i = 0; i < BLOCK; i++) {
      x += df;
      y += db;
      const z = random() * 2 - 1;
      this.grip += 0.00031 * (z - this.grip);
      this.press += drag * (x - y - this.press);
      const travel = drag * (this.press - this.moving);
      this.moving += travel;
      const velocity = Math.abs(travel);
      const speed = Math.min(1, 9800 * velocity);
      const brush = travel > 0 ? 1 : 0.58;
      const grainX = this.moving * scale;
      const k = Math.floor(grainX);
      const u = grainX - k, ridge = this.ridge;
      const here = ridge[k & 4095] + u * u * (3 - 2 * u) * (ridge[(k + 1) & 4095] - ridge[k & 4095]);
      const scrape = here - this.previous;
      this.previous = here;
      const stress = z * (0.57 + 18 * this.grip);
      this.go += 0.0015 * (speed - this.go);
      this.fast += b * (stress - this.fast);
      this.slow += a * (stress - this.slow);
      this.moist += 0.26 * (scrape - this.moist);
      const grain = this.fast - 0.53 * this.slow;
      const slip = scrape - this.moist;
      const moving = 0.57 + 0.51 * this.go;
      rough[i] = moving * (grain * x + this.slow * y * 0.32) + slip * 0.72 * brush;
      felt[i] = moving * (this.fast * x + 1.12 * this.slow * y) + this.moist * 0.28;
      motion[i] = rough[i] * 0.36;
      side[i] = 0;
    }
    // Quadrature modes are stable when the changing load bends their pitch.
    // The input gain follows bandwidth so opening a flower does not add power.
    const pitch = this.pitch * (1 + clamp(0.015 * (x - y) + 0.19 * this.grip, -0.035, 0.035));
    for (const m of this.modes) {
      const phi = tau * pitch * m.ratio / RATE;
      const loss = Math.exp(-Math.PI * m.bw * breadth / RATE);
      const c = Math.cos(phi) * loss, s = Math.sin(phi) * loss;
      const gain = Math.sqrt(1 - loss * loss) * m.level;
      const input = m.ratio < 3 ? felt : rough;
      let u = m.x, v = m.y;
      for (let i = 0; i < BLOCK; i++) {
        const t = c * u - s * v + input[i] * gain;
        v = s * u + c * v;
        u = t;
        motion[i] += v;
        side[i] += m.side * v;
      }
      m.x = u;
      m.y = v;
    }
    for (let i = 0; i < BLOCK; i++) {
      this.left += dl;
      this.right += dr;
      l[i] += (motion[i] - side[i]) * this.left;
      r[i] += (motion[i] + side[i]) * this.right;
    }
    this.left = left;
    this.right = right;
    this.front = face;
    this.back = reverse;
  }
}

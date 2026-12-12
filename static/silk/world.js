// The slow, visible clock. All coordinates are in the same plane, including hit tests.
export const WIDTH = 1200, HEIGHT = 720, HZ = 60;
const TAU = Math.PI * 2;
// Limit amplification of tiny cross-engine trigonometry differences in long replays.
const round = x => Math.round(x * 1e8) / 1e8;
export const tiredness = p => clamp((p.dose - 0.48) / 0.35);
export const clamp = (x, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export function randomStream(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function closest(a, b, p) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const u = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1));
  return { u, d: Math.hypot(a.x + u * dx - p.x, a.y + u * dy - p.y) };
}

// Keep some of the walk's curvature, taking up slack as a thread is tied.
function spine(a, b, walk, pull) {
  const points = [a];
  for (let i = 2; i < walk.length - 1; i++) {
    const p = walk[i], u = i / walk.length;
    const x = (walk[i - 1].x + p.x * 2 + walk[i + 1].x) / 4;
    const y = (walk[i - 1].y + p.y * 2 + walk[i + 1].y) / 4;
    points.push({ x: x + pull * (a.x + (b.x - a.x) * u - x),
                  y: y + pull * (a.y + (b.y - a.y) * u - y) });
  }
  points.push(b);
  let s = 0;
  return points.map((p, i) => {
    if (i) s += distance(p, points[i - 1]);
    return { x: p.x, y: p.y, s };
  });
}

export function along(thread, s) {
  const ps = thread.points;
  let i = 1;
  while (i < ps.length - 1 && ps[i].s < s) i++;
  const a = ps[i - 1], b = ps[i];
  const f = clamp((s - a.s) / (b.s - a.s || 1));
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}

// Intersection between the current foot/brush sweep and a polyline, in arc length.
function crossing(t, a, b) {
  if (Math.max(a.x, b.x) < t.x0 || Math.min(a.x, b.x) > t.x1 ||
      Math.max(a.y, b.y) < t.y0 || Math.min(a.y, b.y) > t.y1) return;
  const dx = b.x - a.x, dy = b.y - a.y;
  for (let i = 1; i < t.points.length; i++) {
    const p = t.points[i - 1], q = t.points[i];
    const ex = q.x - p.x, ey = q.y - p.y, det = dx * ey - dy * ex;
    if (Math.abs(det) < 1e-8) continue;
    const u = ((p.x - a.x) * ey - (p.y - a.y) * ex) / det;
    const v = ((p.x - a.x) * dy - (p.y - a.y) * dx) / det;
    if (u > 0 && u <= 1 && v >= 0 && v <= 1) {
      return { s: p.s + v * (q.s - p.s), u, angle: Math.abs(det) / ((q.s - p.s) * distance(a, b)) };
    }
  }
}

export class Forest {
  constructor(seed, onSound = () => {}) {
    this.seed = seed;
    this.random = randomStream(seed);
    this.onSound = onSound;
    this.tick = this.serial = 0;
    this.awake = this.relay = this.listening = this.fatigue = true;
    this.pods = [];
    this.ants = [];
    this.threads = [];
    this.waves = [];
    this.rings = [];
    const rand = this.random;
    for (let attempt = 0; attempt < 1000 && this.pods.length < 23; attempt++) {
      const x = 68 + rand() * (WIDTH - 136), y = 67 + rand() * (HEIGHT - 134);
      if (this.pods.some(p => distance(p, { x, y }) < 117)) continue;
      this.pods.push({ id: this.pods.length, x, y, r: 12 + rand() ** 1.5 * 24,
        phase: rand() * TAU, heat: 0, dose: 0, last: -10 });
    }
    for (const pod of this.pods.slice(0, 15)) {
      const theta = rand() * TAU;
      this.ants.push({ x: pod.x, y: pod.y, last: pod, theta, turn: 0, wander: 0,
        phase: rand() * TAU, speed: 43 + rand() * 31, stride: 0, path: [pod],
        size: 0.83 + rand() * 0.38, since: 0, recoil: 0 });
    }
  }

  get time() { return this.tick / HZ; }

  step() {
    this.tick++;
    const now = this.time;
    this.rings = this.rings.filter(r => now - r.at < 1.6);
    for (const p of this.pods) {
      p.heat *= 0.984;
      p.dose += (p.heat - p.dose) / (18 * HZ);
    }
    for (const t of this.threads) t.life -= 1 / HZ;
    this.threads = this.threads.filter(t => t.life > 0);
    const travelling = this.waves;
    this.waves = [];
    for (const w of travelling) {
      if (w.thread.life <= 0) continue;
      if (now < w.end) this.waves.push(w);
      else this.arrive(w.dir > 0 ? w.thread.b : w.thread.a, w.amp, w.end, w.thread, w.hop);
    }
    if (this.awake) for (const ant of this.ants) this.walk(ant);
  }

  walk(a) {
    const dx = Math.cos(a.theta), dy = Math.sin(a.theta);
    // Two antennae sense a local gradient. Excited pods can be sensed farther away.
    let fx = 0, fy = 0;
    for (const p of this.pods) {
      const x = p.x - a.x, y = p.y - a.y, d = Math.hypot(x, y);
      if (d > 310 || !d) continue;
      const heat = this.listening ? p.heat : 0;
      const tired = this.fatigue && this.listening ? tiredness(p) : 0;
      const front = (x * dx + y * dy) / d;
      const pull = p === a.last ? -2 * clamp(1 - d / 94)
        : (0.45 + p.r / 42) * clamp(1 - d / 185) ** 1.3 * clamp(front + 0.72)
          + 1.8 * heat * (1 - tired) * clamp(1 - d / 310)
          - 2.3 * tired * clamp(1 - d / 166);
      fx += pull * x / d;
      fy += pull * y / d;
    }
    for (const other of this.ants) {
      if (a === other) continue;
      const x = a.x - other.x, y = a.y - other.y, d2 = x * x + y * y;
      if (d2 < 900) {
        const force = (1 - d2 / 900) * 17 / (d2 + 5);
        fx += x * force;
        fy += y * force;
      }
    }
    const wall = x => clamp((100 - x) / 90) ** 2;
    fx += 3 * (wall(a.x) - wall(WIDTH - a.x));
    fy += 3 * (wall(a.y) - wall(HEIGHT - a.y));
    a.wander = 0.954 * a.wander + 0.61 * (this.random() - 0.5);
    a.turn = round(a.turn + 0.1 * (clamp(5.6 * (dx * fy - dy * fx) + a.wander, -3.9, 3.9) - a.turn));
    a.theta += a.turn / HZ;
    a.recoil *= 0.95;
    const speed = a.speed * (1 - 0.11 * Math.abs(a.turn)) * (1 + a.recoil);
    const before = { x: a.x, y: a.y };
    a.x += Math.cos(a.theta) * speed / HZ;
    a.y += Math.sin(a.theta) * speed / HZ;
    if (a.x < 12 || a.x > WIDTH - 12) a.theta = Math.PI - a.theta;
    if (a.y < 12 || a.y > HEIGHT - 12) a.theta = -a.theta;
    a.x = round(clamp(a.x, 12, WIDTH - 12));
    a.y = round(clamp(a.y, 12, HEIGHT - 12));
    a.stride += speed / HZ;
    a.since += 1 / HZ;
    for (const t of this.threads) {
      if (this.time - t.last < 1 || t.life < 2) continue;
      const hit = crossing(t, before, a);
      if (!hit || hit.angle < 0.26 || hit.s < t.a.r || t.length - hit.s < t.b.r) continue;
      const strength = hit.angle * clamp(speed / 66) * clamp((this.time - t.last) / 4);
      this.pluck(t, hit.s, 0.22 + 0.64 * strength, this.time - (1 - hit.u) / HZ);
      a.recoil = this.listening ? strength * 0.6 : 0;
    }
    if (distance(a, a.path.at(-1)) > 9) a.path.push({ x: a.x, y: a.y });
    if (a.path.length > 65) a.path.shift();
    for (const p of this.pods) {
      if (distance(a, p) > p.r * 0.72 + 9 || (a.last === p && a.since < 2)) continue;
      if (a.last !== p && a.path[0] === a.last) this.tie(a.last, p, a.path);
      a.last = p;
      a.path = [p];
      a.since = 0;
      break;
    }
  }

  tie(a, b, walk) {
    const old = this.threads.find(t => t.a === a && t.b === b || t.b === a && t.a === b);
    if (old) {
      old.life = Math.min(95, old.life + 31);
      old.fibres = Math.min(6, old.fibres + 1);
      this.pluck(old, old.b === b ? old.length * 0.93 : old.length * 0.07, 0.48, this.time);
      return;
    }
    const pull = 0.32 + 0.45 * distance(a, b) / (walk.length * 9 + 35);
    const points = spine(a, b, walk, clamp(pull, 0.32, 0.84));
    const length = points.at(-1).s;
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    const t = { id: ++this.serial, a, b, points, length, speed: 160 + 136 * pull,
      x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys),
      born: this.time, last: this.time, life: 54, fibres: 1 };
    this.threads.push(t);
    this.pluck(t, length * 0.92, 0.55, this.time);
  }

  pluck(t, s, amp, at) {
    t.last = at;
    t.life = Math.max(0.45, t.life - 2.4 * amp);
    const p = along(t, s);
    this.ring(p, at, amp, 'pluck');
    this.onSound({ at, kind: 'silk', x: p.x, y: p.y, amp, u: s / t.length, hz: 154 * t.speed / t.length,
      fibres: t.fibres, hop: 0 });
    for (const dir of [-1, 1]) this.launch(t, dir, s, at, amp * 0.84, 1);
  }

  launch(thread, dir, s, at, amp, hop) {
    const d = dir > 0 ? thread.length - s : s;
    this.waves.push({ thread, dir, s, at, end: at + d / thread.speed, amp, hop });
  }

  arrive(p, amp, at, source = null, hop = 0) {
    // A pod that just spoke absorbs the next impulse instead of repeating it.
    if (source && at - p.last < 0.24) return;
    const fresh = source ? clamp((at - p.last) / 1.4, 0.18, 1) : 1;
    p.last = at;
    p.heat = Math.min(1.7, p.heat + amp);
    const exits = this.threads.filter(t => t !== source && (t.a === p || t.b === p) && t.life > 1);
    const load = exits.reduce((sum, t) => sum + t.fibres, 0);
    this.ring(p, at, amp * fresh, 'pod');
    this.onSound({ at, kind: 'pod', x: p.x, y: p.y, hz: 4600 / (p.r + load * 0.84), amp: amp * fresh, hop });
    if (!this.relay || hop >= 5) return;
    for (const t of exits) {
      const share = amp * 0.78 * Math.sqrt(t.fibres / load);
      if (share < 0.095) continue;
      this.launch(t, t.a === p ? 1 : -1, t.a === p ? 0 : t.length, at, share, hop + 1);
    }
  }

  ring({ x, y }, at, amp, kind) {
    this.rings.push({ x, y, at, amp, kind });
  }

  brush(point, previous, cut = false) {
    if (previous) {
      for (const t of this.threads) {
        const hit = crossing(t, previous, point);
        if (hit && (cut || this.time - t.last > 0.09)) this.touch(t, hit.s, cut);
      }
      return;
    }
    const pod = this.pods.find(p => distance(p, point) <= p.r + 12);
    if (pod && !cut) return this.arrive(pod, 1, this.time);
    let nearest, s, d = 30;
    for (const t of this.threads) {
      for (let i = 1; i < t.points.length; i++) {
        const a = t.points[i - 1], b = t.points[i], hit = closest(a, b, point);
        if (hit.d < d) {
          d = hit.d;
          nearest = t;
          s = a.s + hit.u * (b.s - a.s);
        }
      }
    }
    if (nearest) this.touch(nearest, s, cut);
    else if (!cut) {
      const target = this.pods.reduce((a, b) => distance(a, point) < distance(b, point) ? a : b);
      this.ring(point, this.time, 0.6, 'pluck');
      this.arrive(target, 0.65, this.time);
    }
  }

  touch(t, s, cut) {
    if (!cut) return this.pluck(t, s, 1, this.time);
    const p = along(t, s);
    this.ring(p, this.time, 1, 'cut');
    this.onSound({ at: this.time, kind: 'cut', x: p.x, y: p.y, amp: 0.85, hz: 140 * t.speed / t.length, hop: 0 });
    t.life = 0;
    this.threads = this.threads.filter(other => other !== t);
    this.waves = this.waves.filter(w => w.thread !== t);
  }
}

import { BODY_GEOMETRY } from '../agents/ant/BodyPoseController.js';
import { pheromoneValueToAlpha } from './AntRenderer.js';

/**
 * Snapshot-only p5 renderer for the exploratory ANT Tectonic world.
 * Renders sintered mineral crust, elastic shear strain, stick-slip rupture
 * flashes, fast/slow acoustic vibration fields, chemical trails, and ants
 * tinted by vibrational arousal and exhaustion state.
 */
export class TectonicRenderer {
  constructor(canvas, { loadP5 = () => import('p5') } = {}) {
    if (!canvas) throw new TypeError('TectonicRenderer requires a canvas element');
    this.canvas = canvas;
    this.canvasParent = canvas.parentElement || null;
    this.canvasId = canvas.getAttribute ? canvas.getAttribute('id') : (canvas.id || null);
    this.canvasAriaAttributes = [...(canvas.attributes || [])]
      .filter((a) => a.name?.startsWith('aria-'))
      .map((a) => [a.name, a.value]);
    this.loadP5 = loadP5;
    this.instance = null;
    this.snapshot = null;
    this.crustImage = null;
    this.strainImage = null;
    this.vibImage = null;
    this.fieldImage = null;
    this.debugOptions = {
      material: true,
      fractures: true,
      strain: true,
      vibration: true,
      pheromone: false
    };
    this.width = 1;
    this.height = 1;
    this.pixelRatio = 1;
    this.destroyed = false;
    this.initializing = null;
    this.resolveInitialization = null;
    this.rejectInitialization = null;
    this.setupStarted = false;
    this.pendingRemovedInstance = null;
  }

  async init({ width, height, pixelRatio = 1 } = {}) {
    if (this.destroyed) return false;
    if (this.initializing) return this.initializing;
    if (this.instance) return true;

    const bounds = this.canvas.getBoundingClientRect?.();
    this.width = positiveSize(width ?? bounds?.width ?? this.canvas.clientWidth ?? 1);
    this.height = positiveSize(height ?? bounds?.height ?? this.canvas.clientHeight ?? this.width);
    this.pixelRatio = positiveRatio(pixelRatio);

    this.initializing = new Promise((resolve, reject) => {
      this.resolveInitialization = resolve;
      this.rejectInitialization = reject;
      Promise.resolve()
        .then(() => this.loadP5())
        .then((module) => {
          if (this.destroyed) { resolve(false); return; }
          const P5 = module?.default || module;
          if (typeof P5 !== 'function') throw new TypeError('The p5 module did not provide a constructor');
          this.instance = new P5((p) => this.#createSketch(p), this.canvasParent || undefined);
          if (this.destroyed || this.initializationFailed) this.#removeInstance();
        })
        .catch((error) => {
          if (this.destroyed) resolve(false);
          else this.#failInitialization(error);
        });
    });

    try { return await this.initializing; }
    finally {
      this.initializing = null;
      this.resolveInitialization = null;
      this.rejectInitialization = null;
      this.initializationFailed = false;
    }
  }

  render(snapshot) {
    if (this.destroyed) return;
    this.snapshot = snapshot || null;
    this.instance?.redraw?.();
  }

  setDebugOptions(patch = {}) {
    if (this.destroyed || !patch || typeof patch !== 'object') return { ...this.debugOptions };
    for (const key of Object.keys(this.debugOptions)) {
      if (key in patch) this.debugOptions[key] = Boolean(patch[key]);
    }
    this.instance?.redraw?.();
    return { ...this.debugOptions };
  }

  resize(width, height, pixelRatio = this.pixelRatio) {
    if (this.destroyed) return;
    this.width = positiveSize(width);
    this.height = positiveSize(height);
    this.pixelRatio = positiveRatio(pixelRatio);
    if (!this.instance) return;
    this.instance.pixelDensity(this.pixelRatio);
    this.instance.resizeCanvas(this.width, this.height, true);
    this.instance.redraw();
  }

  destroy() {
    if (this.destroyed) return this.removalPromise || Promise.resolve();
    this.destroyed = true;
    this.snapshot = null;
    this.crustImage = null;
    this.strainImage = null;
    this.vibImage = null;
    this.fieldImage = null;
    this.resolveInitialization?.(false);
    this.rejectInitialization = null;
    const removal = this.#removeInstance();
    this.canvas = null;
    this.loadP5 = null;
    return removal || Promise.resolve();
  }

  #removeInstance() {
    if (!this.instance) return;
    const instance = this.instance;
    this.instance = null;
    if (this.destroyed && this.initializing && !this.setupStarted) this.pendingRemovedInstance = instance;
    const removal = instance.remove?.();
    this.removalPromise = Promise.resolve(removal).catch(() => undefined);
    return this.removalPromise;
  }

  #createSketch(p) {
    p.setup = () => {
      this.setupStarted = true;
      if (this.destroyed) {
        const instance = this.pendingRemovedInstance;
        this.pendingRemovedInstance = null;
        if (instance) {
          const removal = instance.remove?.();
          this.removalPromise = Promise.resolve(removal).catch(() => undefined);
        }
        return;
      }
      try {
        p.pixelDensity(this.pixelRatio);
        p.createCanvas(this.width, this.height, p.P2D, this.canvas);
        this.#restoreCanvasIdentity();
        p.noLoop();
        if (this.canvas && this.canvas.tabIndex < 0) this.canvas.tabIndex = 0;
        p.redraw();
        this.resolveInitialization?.(true);
      } catch (error) {
        this.#restoreCanvasIdentity();
        this.#failInitialization(error);
      }
    };
    p.draw = () => {
      if (this.destroyed) return;
      drawTectonicSnapshot(p, this.snapshot, this);
    };
  }

  #failInitialization(error) {
    if (this.destroyed || this.initializationFailed) return;
    this.initializationFailed = true;
    this.rejectInitialization?.(error);
    this.#removeInstance();
  }

  #restoreCanvasIdentity() {
    const canvas = this.canvas;
    if (!canvas) return;
    if (canvas.setAttribute && canvas.removeAttribute) {
      if (this.canvasId === null) canvas.removeAttribute('id');
      else if (canvas.getAttribute('id') !== this.canvasId) canvas.setAttribute('id', this.canvasId);
      for (const attr of [...(canvas.attributes || [])]) {
        if (attr.name?.startsWith('aria-')) canvas.removeAttribute(attr.name);
      }
      for (const [name, val] of this.canvasAriaAttributes) canvas.setAttribute(name, val);
    }
    if (this.canvasParent && canvas.parentNode !== this.canvasParent) this.canvasParent.appendChild(canvas);
  }
}

function drawTectonicSnapshot(p, snapshot, renderer) {
  const width = p.width;
  const height = p.height;
  p.background(247, 245, 240);
  const tec = snapshot?.tectonic;

  if (renderer.debugOptions.material && tec?.width > 0 && tec?.height > 0) {
    const img = updateCrustImage(p, renderer, tec, renderer.debugOptions.fractures);
    if (p.drawingContext) {
      p.drawingContext.imageSmoothingEnabled = true;
    }
    p.image(img, 0, 0, width, height);
    if (renderer.debugOptions.fractures && tec.cxx?.length && tec.cyy?.length && tec.cxy?.length) {
      drawCleavageSeams(p, tec, width, height);
    }
  }

  if (renderer.debugOptions.strain && tec?.strain?.length) {
    const sImg = updateStrainImage(p, renderer, tec);
    if (p.drawingContext) p.drawingContext.imageSmoothingEnabled = true;
    p.image(sImg, 0, 0, width, height);
  }

  if (renderer.debugOptions.vibration && tec?.vibFast?.length && tec.solverGrid > 0) {
    const vImg = updateVibrationImage(p, renderer, tec);
    if (p.drawingContext) p.drawingContext.imageSmoothingEnabled = true;
    p.image(vImg, 0, 0, width, height);
  }

  const field = snapshot?.pheromone;
  if (renderer.debugOptions.pheromone && field?.values?.length && field.width > 0) {
    const fieldImg = updatePheromoneImage(p, renderer, field);
    p.image(fieldImg, 0, 0, width, height);
  }

  if (renderer.debugOptions.vibration && Array.isArray(tec?.recentQuakes)) {
    p.stroke(255, 210, 95, 195);
    p.strokeWeight(1.4);
    for (const q of tec.recentQuakes.slice(0, 48)) {
      const qx = q.x * width;
      const qy = q.y * height;
      const len = 4 + Math.min(10, q.slip * 12);
      const dx = Math.cos(q.angle || 0) * len;
      const dy = Math.sin(q.angle || 0) * len;
      p.line(qx - dx, qy - dy, qx + dx, qy + dy);
    }
  }

  const diameterScale = Math.min(width, height) * BODY_GEOMETRY.radiusScale;
  for (const agent of snapshot?.agents || []) {
    if (!isPoint(agent)) continue;
    drawTectonicAnt(p, agent, width, height, diameterScale);
  }
}

function updateCrustImage(p, renderer, tec, showFractures) {
  const w = tec.width, h = tec.height;
  if (!renderer.crustImage || renderer.crustImage.width !== w || renderer.crustImage.height !== h) {
    renderer.crustImage = p.createImage(w, h);
  }
  const img = renderer.crustImage;
  img.loadPixels();
  const px = img.pixels;
  const { compaction, mineral, quench, damage, slipFlash } = tec;
  for (let i = 0; i < w * h; i += 1) {
    const m = compaction[i], c = mineral[i], q = quench[i];
    const d = showFractures ? damage[i] : 0;
    const fl = slipFlash?.[i] ?? 0;
    const o = i * 4;
    if (m < 0.005 && c < 0.005 && fl < 0.01) {
      px[o] = 0; px[o + 1] = 0; px[o + 2] = 0; px[o + 3] = 0;
      continue;
    }
    const annealedR = 44, annealedG = 48, annealedB = 56;
    const quenchedR = 22, quenchedG = 68, quenchedB = 100;
    let r = annealedR + (quenchedR - annealedR) * q;
    let g = annealedG + (quenchedG - annealedG) * q;
    let b = annealedB + (quenchedB - annealedB) * q;

    const fractureBlend = Math.min(1, d * 1.1) * Math.min(1, c * 1.8);
    r += (186 - r) * fractureBlend * 0.34;
    g += (104 - g) * fractureBlend * 0.34;
    b += (56 - b) * fractureBlend * 0.34;

    const flashBlend = Math.min(1, fl);
    r += (255 - r) * flashBlend;
    g += (228 - g) * flashBlend;
    b += (135 - b) * flashBlend;

    px[o] = Math.round(r);
    px[o + 1] = Math.round(g);
    px[o + 2] = Math.round(b);
    px[o + 3] = Math.min(244, Math.round(Math.pow(Math.max(0, m), 0.72) * 160 + c * 95 + fractureBlend * 22 + flashBlend * 95));
  }
  img.updatePixels();
  return img;
}

function drawCleavageSeams(p, tec, width, height) {
  const w = tec.width;
  const h = tec.height;
  const cellW = width / w;
  const cellH = height / h;
  const { cxx, cyy, cxy, mineral } = tec;
  p.strokeCap(p.ROUND);
  for (let y = 0; y < h; y += 1) {
    const row = y * w;
    for (let x = 0; x < w; x += 1) {
      const idx = row + x;
      const m = mineral[idx];
      if (m < 0.12) continue;
      const a = cxx[idx], b = cyy[idx], c = cxy[idx];
      const halfTr = 0.5 * (a + b);
      const rad = Math.hypot(0.5 * (a - b), c);
      const lMax = halfTr + rad;
      if (lMax <= 0.08) continue;
      const theta = rad > 1e-12 ? 0.5 * Math.atan2(2 * c, a - b) : 0;
      // Tangent along crack is orthogonal to normal (cos(theta), sin(theta))
      const tx = -Math.sin(theta);
      const ty = Math.cos(theta);
      const cx = (x + 0.5) * cellW;
      const cy = (y + 0.5) * cellH;
      const span = Math.max(cellW, cellH) * 0.72 * Math.min(1.28, 0.56 + 0.75 * lMax);
      const strength = Math.min(1, (lMax - 0.08) * 1.4);
      const alpha = Math.min(250, Math.round(95 + 155 * strength));
      p.stroke(196, 88, 38, Math.round(alpha * 0.42));
      p.strokeWeight(Math.max(1.5, cellW * (0.22 + 0.18 * strength)));
      p.line(cx - tx * span, cy - ty * span, cx + tx * span, cy + ty * span);
      p.stroke(16, 18, 24, alpha);
      p.strokeWeight(Math.max(0.9, cellW * (0.12 + 0.13 * strength)));
      p.line(cx - tx * span, cy - ty * span, cx + tx * span, cy + ty * span);
    }
  }
}

function updateStrainImage(p, renderer, tec) {
  const w = tec.width, h = tec.height;
  if (!renderer.strainImage || renderer.strainImage.width !== w || renderer.strainImage.height !== h) {
    renderer.strainImage = p.createImage(w, h);
  }
  const img = renderer.strainImage;
  img.loadPixels();
  const px = img.pixels;
  const strain = tec.strain;
  for (let i = 0; i < w * h; i += 1) {
    const s = strain[i];
    const o = i * 4;
    if (s <= 0.14) {
      px[o] = 0; px[o + 1] = 0; px[o + 2] = 0; px[o + 3] = 0;
      continue;
    }
    const t = Math.min(1, (s - 0.14) * 2.0);
    px[o] = 212;
    px[o + 1] = 108;
    px[o + 2] = 68;
    px[o + 3] = Math.min(52, Math.round(t * 50));
  }
  img.updatePixels();
  return img;
}

function updateVibrationImage(p, renderer, tec) {
  const w = tec.solverGrid, h = tec.solverGrid;
  if (!renderer.vibImage || renderer.vibImage.width !== w || renderer.vibImage.height !== h) {
    renderer.vibImage = p.createImage(w, h);
  }
  const img = renderer.vibImage;
  img.loadPixels();
  const px = img.pixels;
  const fast = tec.vibFast;
  const slow = tec.vibSlow;
  for (let i = 0; i < w * h; i += 1) {
    const v = Math.max(fast[i] || 0, (slow?.[i] || 0) * 0.7);
    const o = i * 4;
    if (v <= 0.055) {
      px[o] = 0; px[o + 1] = 0; px[o + 2] = 0; px[o + 3] = 0;
      continue;
    }
    px[o] = 40;
    px[o + 1] = 192;
    px[o + 2] = 204;
    px[o + 3] = Math.min(72, Math.round((v - 0.055) * 82));
  }
  img.updatePixels();
  return img;
}

function updatePheromoneImage(p, renderer, field) {
  const w = Math.floor(field.width), h = Math.floor(field.height);
  if (!renderer.fieldImage || renderer.fieldImage.width !== w || renderer.fieldImage.height !== h) {
    renderer.fieldImage = p.createImage(w, h);
  }
  const img = renderer.fieldImage;
  img.loadPixels();
  const px = img.pixels;
  for (let i = 0; i < w * h; i += 1) {
    const o = i * 4;
    px[o] = 0; px[o + 1] = 0; px[o + 2] = 0;
    px[o + 3] = pheromoneValueToAlpha(field.values[i]);
  }
  img.updatePixels();
  return img;
}

function drawTectonicAnt(p, agent, width, height, diameterScale) {
  const radius = Number.isFinite(agent.radius) && agent.radius > 0 ? agent.radius : 0.006;
  const centerX = agent.x * width, centerY = agent.y * height;
  const arousal = Math.max(0, Math.min(1, Number(agent.arousal) || 0));
  const resting = Boolean(agent.resting);
  const bodyR = resting ? 115 : Math.round(24 + 178 * arousal);
  const bodyG = resting ? 120 : Math.round(24 + 42 * arousal);
  const bodyB = resting ? 132 : Math.round(26 - 10 * arousal);

  const legs = Array.isArray(agent.gait?.legs) ? agent.gait.legs : null;
  if (!legs || !legs.length) {
    p.noStroke(); p.fill(bodyR, bodyG, bodyB);
    p.circle(centerX, centerY, Math.max(1.5, radius * diameterScale));
    return;
  }
  const r = radius * diameterScale;
  const pose = agent.bodyPose;
  const headYaw = Number.isFinite(pose?.headYaw) ? pose.headYaw : 0;
  const gasterYaw = Number.isFinite(pose?.gasterYaw) ? pose.gasterYaw : 0;

  p.stroke(bodyR + 25, bodyG + 20, bodyB + 20);
  p.strokeWeight(Math.max(0.45, r * 0.06));
  p.strokeCap(p.ROUND);
  p.strokeJoin(p.ROUND);
  p.noFill();
  for (const leg of legs) {
    if (!isPoint(leg.root) || !isPoint(leg.knee) || !isPoint(leg.foot)) continue;
    p.line(leg.root.x * width, leg.root.y * height, leg.knee.x * width, leg.knee.y * height);
    p.line(leg.knee.x * width, leg.knee.y * height, leg.foot.x * width, leg.foot.y * height);
  }

  p.push();
  p.translate(centerX, centerY);
  p.rotate(Number.isFinite(agent.heading) ? agent.heading : 0);
  p.push();
  p.translate(BODY_GEOMETRY.gasterPivotX * r, 0);
  p.rotate(gasterYaw);
  p.noStroke(); p.fill(bodyR, bodyG, bodyB);
  p.ellipse(BODY_GEOMETRY.gasterCenterX * r, 0, BODY_GEOMETRY.gasterHalfLength * 2 * r, 1.02 * r);
  p.pop();
  p.noStroke(); p.fill(bodyR, bodyG, bodyB);
  p.ellipse(BODY_GEOMETRY.gasterPivotX * r, 0, 0.28 * r, 0.22 * r);
  p.ellipse(0, 0, 1.05 * r, 0.70 * r);
  p.push();
  p.translate(BODY_GEOMETRY.headPivotX * r, 0);
  p.rotate(headYaw);
  p.stroke(bodyR + 40, bodyG + 35, bodyB + 30);
  p.strokeWeight(Math.max(0.35, r * 0.055));
  p.strokeCap(p.ROUND);
  p.noFill();
  const rootX = (1.28 - BODY_GEOMETRY.headPivotX) * r;
  const elbowX = (1.85 - BODY_GEOMETRY.headPivotX) * r;
  const tipX = (2.45 - BODY_GEOMETRY.headPivotX) * r;
  const antennae = pose?.antennae || null;
  for (const [side, eng] of [[-1, Number.isFinite(antennae?.left) ? antennae.left : 0],
    [1, Number.isFinite(antennae?.right) ? antennae.right : 0]]) {
    const spread = side * (0.42 + 0.055 * eng) * r;
    const tipSpread = side * (0.68 + 0.095 * eng) * r;
    p.line(rootX, side * 0.23 * r, elbowX + 0.045 * eng * r, spread);
    p.line(elbowX + 0.045 * eng * r, spread, tipX + 0.12 * eng * r, tipSpread);
  }
  p.noStroke();
  p.fill(bodyR, bodyG, bodyB);
  p.ellipse((1.09 - BODY_GEOMETRY.headPivotX) * r, 0, 1.08 * r, 0.86 * r);
  p.pop();
  p.pop();
}

function isPoint(v) { return v && Number.isFinite(v.x) && Number.isFinite(v.y); }
function positiveSize(v) { return Number.isFinite(v) && v > 0 ? v : 1; }
function positiveRatio(v) { return Number.isFinite(v) && v > 0 ? Math.min(2, v) : 1; }
export default TectonicRenderer;

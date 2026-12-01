import { BODY_GEOMETRY } from '../agents/ant/BodyPoseController.js';
import { pheromoneValueToAlpha } from './AntRenderer.js';

/**
 * Snapshot-only p5 renderer for the exploratory AcousticCrust world.
 *Visualizes mineral consolidation, quench-vs-anneal character, micro-fracture
 * damage, optional pre-master acoustic climate tremor, and articulated ants.
 */
export class AcousticCrustRenderer {
  constructor(canvas, { loadP5 = () => import('p5') } = {}) {
    if (!canvas) throw new TypeError('AcousticCrustRenderer requires a canvas element');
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
    this.fieldImage = null;
    this.climateImage = null;
    this.debugOptions = {
      material: true,
      fractures: true,
      climate: true,
      anisotropy: false,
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
    this.fieldImage = null;
    this.climateImage = null;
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
      drawCrustSnapshot(p, this.snapshot, this);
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

function drawCrustSnapshot(p, snapshot, renderer) {
  const width = p.width, height = p.height;
  p.background(249, 247, 242);
  const crust = snapshot?.crust;

  if (renderer.debugOptions.material && crust?.width > 0 && crust?.height > 0) {
    const img = updateCrustImage(p, renderer, crust, renderer.debugOptions.fractures);
    if (p.drawingContext) {
      p.drawingContext.imageSmoothingEnabled = true;
      if ('imageSmoothingQuality' in p.drawingContext) p.drawingContext.imageSmoothingQuality = 'high';
    }
    p.image(img, 0, 0, width, height);
  }

  if (renderer.debugOptions.climate && crust?.climate?.length && crust.solverGrid > 0) {
    const climImg = updateClimateImage(p, renderer, crust);
    p.image(climImg, 0, 0, width, height);
  }

  if (renderer.debugOptions.anisotropy && crust?.width > 0) {
    drawAnisotropyGlyphs(p, crust, width, height);
  }

  const field = snapshot?.pheromone;
  if (renderer.debugOptions.pheromone && field?.values?.length && field.width > 0) {
    const fieldImg = updatePheromoneImage(p, renderer, field);
    p.image(fieldImg, 0, 0, width, height);
  }

  const diameterScale = Math.min(width, height) * BODY_GEOMETRY.radiusScale;
  for (const agent of snapshot?.agents || []) {
    if (!isPoint(agent)) continue;
    drawAnt(p, agent, width, height, diameterScale);
  }
}

function updateCrustImage(p, renderer, crust, showFractures) {
  const w = crust.width, h = crust.height;
  if (!renderer.crustImage || renderer.crustImage.width !== w || renderer.crustImage.height !== h) {
    renderer.crustImage = p.createImage(w, h);
  }
  const img = renderer.crustImage;
  img.loadPixels();
  const px = img.pixels;
  const { compaction, mineral, quench, damage } = crust;
  for (let i = 0; i < w * h; i += 1) {
    const m = compaction[i], c = mineral[i], q = quench[i], d = showFractures ? damage[i] : 0;
    const o = i * 4;
    if (m < 0.005 && c < 0.005) {
      px[o] = 0; px[o + 1] = 0; px[o + 2] = 0; px[o + 3] = 0;
      continue;
    }
    // Warm earth compaction -> mineral slate/umber depending on quench -> pale fracture fissures
    const annealedR = 76, annealedG = 66, annealedB = 56;
    const quenchedR = 46, quenchedG = 86, quenchedB = 112;
    let r = annealedR + (quenchedR - annealedR) * q;
    let g = annealedG + (quenchedG - annealedG) * q;
    let b = annealedB + (quenchedB - annealedB) * q;

    const fractureBlend = Math.min(1, d * 1.45) * Math.min(1, c * 2.2);
    r = r + (216 - r) * fractureBlend;
    g = g + (118 - g) * fractureBlend;
    b = b + (68 - b) * fractureBlend;

    const alpha = Math.min(230, Math.round(m * 32 + c * 185 + fractureBlend * 35));
    px[o] = Math.round(r);
    px[o + 1] = Math.round(g);
    px[o + 2] = Math.round(b);
    px[o + 3] = alpha;
  }
  img.updatePixels();
  return img;
}

function updateClimateImage(p, renderer, crust) {
  const w = crust.solverGrid, h = crust.solverGrid;
  if (!renderer.climateImage || renderer.climateImage.width !== w || renderer.climateImage.height !== h) {
    renderer.climateImage = p.createImage(w, h);
  }
  const img = renderer.climateImage;
  img.loadPixels();
  const px = img.pixels;
  const clim = crust.climate;
  for (let i = 0; i < w * h; i += 1) {
    const v = clim[i];
    const o = i * 4;
    if (v <= 0.01) {
      px[o] = 0; px[o + 1] = 0; px[o + 2] = 0; px[o + 3] = 0;
      continue;
    }
    px[o] = 28;
    px[o + 1] = 148;
    px[o + 2] = 165;
    px[o + 3] = Math.min(105, Math.round(v * 115));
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

function drawAnisotropyGlyphs(p, crust, width, height) {
  const step = 4;
  p.strokeWeight(1);
  for (let y = 2; y < crust.height; y += step) {
    for (let x = 2; x < crust.width; x += step) {
      const idx = y * crust.width + x;
      if (crust.mineral[idx] < 0.15) continue;
      const xx = crust.jxx[idx], yy = crust.jyy[idx], xy = crust.jxy[idx];
      const alpha = Math.hypot(xx - yy, 2 * xy) / (xx + yy + 0.05);
      if (alpha < 0.15) continue;
      const phi = 0.5 * Math.atan2(2 * xy, xx - yy);
      const cx = (x / (crust.width - 1)) * width;
      const cy = (y / (crust.height - 1)) * height;
      const len = (step * 0.45 / crust.width) * width * Math.min(1, alpha * 1.4);
      p.stroke(245, 240, 225, Math.round(140 * Math.min(1, alpha)));
      p.line(cx - Math.cos(phi) * len, cy - Math.sin(phi) * len,
        cx + Math.cos(phi) * len, cy + Math.sin(phi) * len);
    }
  }
}

function drawAnt(p, agent, width, height, diameterScale) {
  const radius = Number.isFinite(agent.radius) && agent.radius > 0 ? agent.radius : 0.006;
  const centerX = agent.x * width, centerY = agent.y * height;
  const legs = Array.isArray(agent.gait?.legs) ? agent.gait.legs : null;
  if (!legs || !legs.length) {
    p.noStroke(); p.fill(28); p.circle(centerX, centerY, Math.max(1.5, radius * diameterScale));
    return;
  }
  const r = radius * diameterScale;
  const pose = agent.bodyPose;
  const headYaw = Number.isFinite(pose?.headYaw) ? pose.headYaw : 0;
  const gasterYaw = Number.isFinite(pose?.gasterYaw) ? pose.gasterYaw : 0;

  p.stroke(55);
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
  p.noStroke(); p.fill(22);
  p.ellipse(BODY_GEOMETRY.gasterCenterX * r, 0, BODY_GEOMETRY.gasterHalfLength * 2 * r, 1.02 * r);
  p.pop();
  p.noStroke(); p.fill(22);
  p.ellipse(BODY_GEOMETRY.gasterPivotX * r, 0, 0.28 * r, 0.22 * r);
  p.ellipse(0, 0, 1.05 * r, 0.70 * r);
  p.push();
  p.translate(BODY_GEOMETRY.headPivotX * r, 0);
  p.rotate(headYaw);
  p.stroke(85);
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
  p.fill(22);
  p.ellipse((1.09 - BODY_GEOMETRY.headPivotX) * r, 0, 1.08 * r, 0.86 * r);
  p.pop();
  p.pop();
}

function isPoint(v) { return v && Number.isFinite(v.x) && Number.isFinite(v.y); }
function positiveSize(v) { return Number.isFinite(v) && v > 0 ? v : 1; }
function positiveRatio(v) { return Number.isFinite(v) && v > 0 ? Math.min(2, v) : 1; }
export default AcousticCrustRenderer;

const WORKLET_NAME = 'tectonic-crust-processor';
const WORKLET_URL = '/worklets/tectonic-crust.worklet.js';
const OUTPUT_GAIN = 0.78;
const MAX_GROUP_STRENGTH = 0.06;

/** Connects the continuous ANT Tectonic simulation to its 40x40@9kHz AudioWorklet. */
export class TectonicAudioBridge {
  constructor({ audioEngine, workletBaseUrl = '/worklets/', workletFactory } = {}) {
    if (!audioEngine) throw new TypeError('TectonicAudioBridge requires the shared AudioEngine.');
    this.audioEngine = audioEngine;
    this.workletBaseUrl = `${String(workletBaseUrl).replace(/\/?$/, '/')}`;
    this.workletFactory = workletFactory;
    this.worklet = null;
    this.materialGrid = null;
    this.materialRevision = null;
    this._enabled = false;
    this._loading = false;
    this._error = null;
    this._volume = 1;
    this.destroyed = false;
    this.generation = 0;
    this.enablePromise = null;
    this.cleanupPromise = null;
    this.processorDiagnostics = null;
    this.diagnosticsWallStartMs = null;
    this.diagnostics = {
      materialSyncs: 0,
      routedFootEvents: 0,
      routedFeet: 0,
      directStrikes: 0,
      routedQuakes: 0,
      injectedImpulseEnergy: 0,
      events: 0,
      ignoredWhileDisabled: 0,
      dropped: 0,
      processorErrors: 0
    };
  }

  get enabled() { return this._enabled; }
  get loading() { return this._loading; }
  get error() { return this._error; }
  get volume() { return this._volume; }

  setVolume(value) {
    const num = Number(value);
    if (!Number.isFinite(num) || this.destroyed) return this._volume;
    this._volume = Math.max(0, Math.min(1, num));
    this.applyVolume();
    return this._volume;
  }

  applyVolume() {
    const gain = this.worklet?.gainNode?.gain;
    if (!gain) return;
    const target = OUTPUT_GAIN * this._volume;
    const now = this.audioEngine.context?.currentTime ?? 0;
    gain.cancelScheduledValues?.(now);
    gain.setValueAtTime?.(gain.value, now);
    if (gain.linearRampToValueAtTime) gain.linearRampToValueAtTime(target, now + 0.02);
    else gain.value = target;
  }

  syncMaterial(materialGrid, revision = null) {
    if (!materialGrid || !(materialGrid.B instanceof Float32Array)) return false;
    if (revision !== null && revision === this.materialRevision && this.materialGrid) return true;
    this.materialGrid = materialGrid;
    this.materialRevision = revision;
    this.diagnostics.materialSyncs += 1;
    if (this.worklet && !this._loading) {
      this.post('material', materialGrid);
    }
    return true;
  }

  setEnabled(enabled) {
    if (!enabled) {
      this.stop();
      return this.cleanupPromise || Promise.resolve(false);
    }
    if (this.destroyed) return Promise.resolve(false);
    if (this._enabled && this.enablePromise) return this.enablePromise;
    if (this._enabled && this.worklet && !this._loading) return Promise.resolve(true);

    const generation = ++this.generation;
    this._enabled = true;
    this._loading = true;
    this._error = null;
    const onMessage = (message) => this.handleWorkletMessage(message, generation);
    const onError = (error) => this.handleWorkletError(error, generation);
    const create = this.workletFactory
      ? this.workletFactory({
        audioEngine: this.audioEngine,
        workletBaseUrl: this.workletBaseUrl,
        onMessage,
        onError,
        gain: OUTPUT_GAIN * this._volume
      })
      : this.audioEngine.createWorklet(
        WORKLET_NAME,
        `${this.workletBaseUrl}${WORKLET_URL.split('/').pop()}`,
        {},
        onMessage,
        onError,
        { gain: OUTPUT_GAIN * this._volume, channels: 2 }
      );
    const pending = Promise.resolve(create).then((handle) => {
      if (this.destroyed || !this._enabled || generation !== this.generation) {
        handle?.disconnect?.();
        return false;
      }
      this.worklet = handle;
      this._loading = false;
      this.processorDiagnostics = null;
      this.diagnosticsWallStartMs = monotonicNowMs();
      if (this.materialGrid) this.post('material', this.materialGrid);
      return true;
    }).catch((error) => {
      if (!this.destroyed && generation === this.generation) {
        this._error = error?.message || String(error);
        this.stop();
      }
      return false;
    }).finally(() => {
      if (this.enablePromise === pending) this.enablePromise = null;
      if (generation === this.generation) this._loading = false;
    });
    this.enablePromise = pending;
    return pending;
  }

  handleFootContact(event, { responses = [] } = {}) {
    if (event?.type !== 'FOOT_CONTACT' || !Array.isArray(event.contacts) || !Array.isArray(responses)) {
      this.diagnostics.dropped += 1;
      return false;
    }
    const strength = Number(event.strength);
    if (!Number.isFinite(strength) || strength <= 0) {
      this.diagnostics.dropped += 1;
      return false;
    }
    this.diagnostics.events += 1;
    if (!this._enabled || this._loading || !this.worklet || this.destroyed) {
      this.diagnostics.ignoredWhileDisabled += 1;
      return false;
    }

    const groupStrength = Math.min(MAX_GROUP_STRENGTH, strength);
    const responseByLeg = new Map(responses.map((r) => [r?.legId, r]));
    const feet = [];
    for (const contact of event.contacts) {
      const response = responseByLeg.get(contact?.legId);
      if (!response || !validPoint(response.position)) continue;
      const transfer = Number(response.strengthTransfer ?? 1);
      const radius = clamp(Number(response.footprintRadius ?? 0.014), 0.008, 0.025);
      const hardness = clamp(Number(response.hardness ?? 0.2), 0, 1);
      feet.push({ response, transfer, radius, hardness });
    }
    if (!feet.length) return false;

    const perFootBase = groupStrength / Math.sqrt(feet.length);
    const norm = Math.sqrt(feet.reduce((sum, f) => sum + f.transfer ** 2, 0));
    const scale = Math.min(1, Math.sqrt(feet.length) / Math.max(norm, 1e-9));

    for (const foot of feet) {
      const strikeStrength = perFootBase * foot.transfer * scale;
      this.post('strike', {
        position: foot.response.position,
        strength: strikeStrength,
        footprintRadius: foot.radius,
        hardness: foot.hardness
      });
      this.diagnostics.directStrikes += 1;
      this.diagnostics.injectedImpulseEnergy += strikeStrength * strikeStrength;
    }
    this.diagnostics.routedFootEvents += 1;
    this.diagnostics.routedFeet += feet.length;
    return true;
  }

  handleQuake(quake) {
    if (!quake || !Number.isFinite(quake.x) || !Number.isFinite(quake.y)) return false;
    if (!this._enabled || this._loading || !this.worklet || this.destroyed) {
      return false;
    }
    this.post('quake', {
      x: quake.x,
      y: quake.y,
      slip: quake.slip,
      angle: quake.angle,
      brittle: quake.brittle
    });
    this.diagnostics.routedQuakes += 1;
    return true;
  }

  requestDiagnostics() {
    if (!this._enabled || this._loading || !this.worklet || this.destroyed) return false;
    this.post('diagnostics');
    return true;
  }

  getDiagnostics() {
    const processor = this.processorDiagnostics ? structuredClone(this.processorDiagnostics) : null;
    const wallSeconds = this.diagnosticsWallStartMs === null
      ? null
      : Math.max(0, (monotonicNowMs() - this.diagnosticsWallStartMs) / 1000);
    const renderedSeconds = processor?.physicsRate > 0
      ? processor.physicsSteps / processor.physicsRate
      : null;
    const audioWallRatio = renderedSeconds !== null && wallSeconds > 0
      ? renderedSeconds / wallSeconds
      : null;
    return {
      bridge: { ...this.diagnostics },
      processor,
      wallSeconds,
      renderedSeconds,
      audioWallRatio
    };
  }

  handleWorkletMessage(message, generation) {
    if (generation !== this.generation || !this._enabled || this.destroyed) return;
    if (message?.type === 'diagnostics' && message.payload) this.processorDiagnostics = message.payload;
  }

  handleWorkletError(error, generation) {
    if (generation !== this.generation || !this._enabled || this.destroyed) return;
    this.diagnostics.processorErrors += 1;
    this._error = error?.message || 'Tectonic audio processor failed.';
    this.stop();
  }

  post(type, payload = {}) {
    this.worklet?.node?.port?.postMessage({ type, payload });
  }

  stop() {
    this.generation += 1;
    this._enabled = false;
    this._loading = false;
    const worklet = this.worklet;
    this.worklet = null;
    this.processorDiagnostics = null;
    this.diagnosticsWallStartMs = null;
    if (!worklet) return;
    try { worklet.node?.port?.postMessage({ type: 'stop', payload: {} }); } catch { /* already closed */ }
    worklet.disconnect?.();
    const cleanup = Promise.resolve().finally(() => {
      if (this.cleanupPromise === cleanup) this.cleanupPromise = null;
    });
    this.cleanupPromise = cleanup;
  }

  async destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.stop();
    await this.cleanupPromise;
  }
}

function validPoint(point) {
  return point && Number.isFinite(point.x) && Number.isFinite(point.y)
    && point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1;
}
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
function monotonicNowMs() {
  return globalThis.performance?.now ? globalThis.performance.now() : Date.now();
}

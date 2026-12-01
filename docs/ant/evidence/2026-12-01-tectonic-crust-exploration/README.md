# ANT Tectonic — Piezo-Tectonic Crust, Stick-Slip Avalanches, and Bidirectional Acoustic Contagion (Pass 2)

Independent unconstrained generative-art pass (`research/ant-acoustic-crust-climate-20261201`) expanding beyond Pass 1 (`143b8a2c`). Production ANT on `main` (`ant-2026`) remains completely untouched.

## 1. Critiques of Pass 1 Addressed in Pass 2

1. **Spatial morphology bottleneck:** Pass 1 retained `AntController`'s `(0.5, 0.72)` central fountain + edge exit (`t ≈ 8 s`), producing central spoke rings (`4.35%` mineralized at `180 s`). Pass 2 (`TectonicController`) replaces edge exits with a continuous reflective basin (`ARENA_MARGIN = 0.055`, smooth natural turnover `75–120 s`), allowing colonies to loop, re-cross older crust, and accumulate intersecting stress belts.
2. **Sub-bass acoustic mud (`centroidAllHz = 44–64 Hz`):** Pass 1 integrated unipolar downward foot strikes and read raw displacement on `48×48 @ 6,000 Hz`. Pass 2 switches to `40×40 @ 9,000 Hz` (`TectonicSolver`, `static/worklets/tectonic-crust.worklet.js`) with stiffer plate dispersion (`maxT = 0.14`, `maxB = 0.028`, `bed = 0.0025..0.0145`), balanced flexural center-minus-ring strikes (`balanceScale = 0.92`), differential spatial curvature-velocity stereo pickups (`v[p] - 0.18 * sum4Neighbors`), and a `~165 Hz` 1-pole DC/sub-bass blocker (`alpha = 0.89`).
3. **Flat collective dynamics (`envCV = 0.19–0.23`):** Slow global-averaging climate modulation produced minimal temporal contrast. Pass 2 introduces three coupled nonlinear feedback loops:
   - **Elastic Strain & Stick-Slip Avalanches:** Traversed mineral stores shear strain (`STRAIN_FOOT_GAIN = 0.075`) plus resonance creep (`vibFatigueGain`) until crossing local integrity yield (`0.18 + 0.40 * c * (1 - 0.50 * q) * (1 - 0.45 * d)`), releasing stress (`92%` drop), damaging the fault cell, redistributing `avalancheTransfer = 0.72` stress to 4-neighbors, and firing a 3-step antisymmetric shear-dipole acoustic crack (`applyQuakeDipole`).
   - **Fast Vibrational Contagion & Exhaustion:** Pre-master PDE energy feeds `vibFast` (`tau = 60 ms`); sudden local tremor excites `arousal` (`+55%` top speed, `+85%` pheromone deposition multiplier), coupled to exertion drain vs recovery `vitality` (`resting < 0.18 -> > 0.50`).
   - **Piezo-Chemical Pheromone Desorption:** Sustained low-frequency tremor (`vibSlow`, `tau = 1.8 s`) exponentially desorbs nearby pheromone trails (`exp(-dt * piezoDesorptionGain * vs * 0.45)`), forcing active trail migration away from heavily fractured zones.

---

## 2. Calibrated Failed Attempts Prior to Final Run

Three broken intermediate parameterizations were caught during Step 1 unit testing and probe checks and fixed before running the Pass 2 suite:

1. **Zero-quake dormancy at `strainFootGain = 0.048`, `threshold = 0.22 + 0.52*c...`:** In initial `60–180 s` probes (`seed = 20261005`), `maxStrain` plateaued at `0.215` by `180 s` with `0` quakes and `jumps = 1`, while `VELOCITY_READOUT_GAIN = 11.5 / sqrt(3)` peaked at `-25 dBFS` (`0.0563`). Calibrating gain to `52 / sqrt(3)` and yield/loading thresholds unlocked punctuated faulting starting around `75–85 s`.
2. **High-frequency jackhammer chattering at residual strain `0.35 * threshold`:** An intermediate test with shallow stress drop and `vibFatigue = 0.28` spiraled into `122,699` slips across `61.7%` fractured area by `180 s`. Switching to a deep `92%` stress drop per slip (`strain *= 0.08`), firmer damaged threshold retention (`1 - 0.45 * d`), and moderated `vibFatigue = 0.085` produced cleaner `~5,200–8,600` punctuated slips across `~14–21%` active fault belts at `180 s`.
3. **Zero-crossing estimator vs DFT spectral centroid:** Measuring zero-crossings across a full 1 s tail or riding a slow envelope undercounted high-frequency plate overtones (`67–154 Hz`), whereas exact 4096-point DFT confirmed `273–506 Hz` centroid and `>99%` energy above `120 Hz`. Fixed plotting scales in Figures 04 and 05 were also revised once (`linear` -> `dBFS` in Fig 04; expanding upper PSD limit to `-5 dB` in Fig 05) after inspecting the first rendered PNGs revealed severe visual clipping.

---

## 3. Experimental Measurements

Data files: [tectonic-experiments.json](data/tectonic-experiments.json), [browser-verification.json](data/browser-verification.json). Reproduction script: [tectonic-experiments.js](../../../scripts/tectonic-experiments.js).

### A. Isolated Impulse Spectral Calibration (`48 kHz`, 2 s WAVs)

| Condition | RMS | Peak | Active Duration (`\|x\| > 1e-5`) | DFT Centroid (`<=4.5 kHz`) | `>120 Hz` Share | `>400 Hz` Share | Stereo Diff Ratio |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `isolated-foot-low-mineral` | `3.293e-4` | `0.0111` | `68.5 ms` | `300 Hz` | `98.30%` | `0.63%` | `1.0605` |
| `isolated-foot-sintered` | `1.927e-4` | `0.0057` | `429.4 ms` | `322 Hz` | `99.99%` | `21.91%` | `1.1545` |
| `isolated-quake-dipole` | `3.842e-4` | `0.0079` | `995.1 ms` | `639 Hz` | `100.00%` | `73.14%` | `0.9140` |

Sintering increases footstep ring sustain **6.27×** (`68.5 -> 429.4 ms`) and upper-band `>400 Hz` energy **34.8×** (`0.63% -> 21.91%`), while shear-dipole fracture snaps concentrate `73.14%` of their spectral power above `400 Hz` (`639 Hz` centroid). All clipped and non-finite counts were `0`.

### B. Controlled 4-Arm Ablations (`N = 3` matched seeds: `20261005`, `20261006`, `20261007`; `180 s`)

| Arm | Mineralized % | Fractured % | Quake Slips | Avalanches (Max Cascade) | Arousal (Jumps) | Trail Jaccard `120->180 s` | Audio ΔRMS (`late - early`) | Burstiness CV (`60–180 s`) | Dyn Range `P95/P10` | Centroid (Last 30 s) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `tectonic-full` | **56.09%** | **18.01%** | **7,215** | 1,534 (`32.7`) | `0.454` (`1,937`) | **0.1132** | **+4.41 dB** | **0.4714** | **10.58 dB** | **437 Hz** |
| `no-avalanche` (`strain=0`) | `55.11%` | `1.27%` | `0` | `0` (`0`) | `0.206` (`1,972`) | `0.1882` | `-0.17 dB` | `0.3063` | `7.71 dB` | `276 Hz` |
| `deaf-ants` (`vib->ant=0`) | `42.22%` | `2.23%` | **507** | `138` (`21.0`) | `0` (`0`) | `0.1513` | `+0.17 dB` | `0.3302` | `8.29 dB` | `291 Hz` |
| `no-piezo` (`desorp=0`) | `84.56%` | `73.96%` | `51,485` | `3,885` (`76.7`) | `0.859` (`1,500`) | **0.6135** | `+13.96 dB` | `0.7092` | `18.34 dB` | `772 Hz` |

*(Pass 1 3-seed baseline comparison from `stage2-climate-ablation.json` open-loop at `180 s`: mineralized `4.35%`, fractured `0.53%`, burstiness CV `0.2140`, dynamic range `5.52 dB`, `0` quakes.)*

**Key causal separations established across all 3 seeds:**
1. **Stick-slip avalanches build upper-band timbre and burstiness (`tectonic-full` vs `no-avalanche`):** Both form equal total crust (`56.09%` vs `55.11%`), yet removing elastic shear yield collapses fractured belts **14.1×** (`18.01% -> 1.27%`), removes acoustic intensity growth (`+4.41 dB` vs `-0.17 dB`), drops burstiness CV (`0.4714 -> 0.3063`), and flattens `>400 Hz` crystal harmonics (`43.89%` vs `5.15%`, centroid `437` vs `276 Hz`).
2. **Bidirectional sensory contagion amplifies geological slip activity 14.2× (`tectonic-full` vs `deaf-ants`):** Removing `vibToAntGain` keeps physics identical in isolation, yet cuts mineralized area (`56.09% -> 42.22%`), collapses fractures `8.1×` (`2.23%`), and suppresses total quake slips **14.2×** (`7,215 -> 507`). Vibration excites fast trampling & deposition, creating an organic colony-crust escalation loop.
3. **Piezo-chemical desorption enforces tectonic nomadism (`tectonic-full` vs `no-piezo`):** Setting `piezoDesorptionGain = 0` locks trail spatial overlap (`Jaccard 120->180 s = 0.6135` vs `0.1132`, **5.4× static lock-in**). Trapped on frozen highways, ants over-mineralize (`84.56%`), pulverize `73.96%` of the basin into `51,485` quakes (`6` pre-limiter clips on `seed 20261007`), and saturate arousal (`0.859`). Moderate piezo desorption delays runaway self-destruction by eroding hot trails and forcing migration.

### C. Falsification & Counterexamples (`seed = 20261005`, `180 s`)

| Regime | Parameter Perturbation | Outcome vs Baseline (`tectonic-full-s20261005`: min `59.47%`, frac `19.34%`, slips `8,574`, CV `0.4963`) |
| --- | --- | --- |
| `counter-supercritical` | `avalancheTransfer = 1.15` | **Runaway catastrophe:** at `t ≈ 94 s`, non-conservative cascades ignite **148,669,342 slips** (`maxCascadeSize = 38,506`), fracturing `28.55%` out of `28.59%` mineral (`99.86%` shattered), pushing audio `+40.54 dB` to `-2.4 dBFS` (`754,889` pre-limiter clips, `maxOutputAbs = 27.98`, `0` NaNs). |
| `counter-hyper-contagion` | `vibToAntGain = 4.5, vitalityFatigueEnabled = false` | **Stuck frenzy saturation:** `meanArousal = 0.9959` (`arousalJumps = 58` because agents never drop below `0.25` after ignition), `0%` rest, `+31.6%` foot contacts (`71,094`), shattering `73.84%` (`49,762` slips, `maxOutputAbs = 0.9947`). |
| `counter-sterile-piezo` | `piezoDesorptionGain = 9.0` | **Chemical sterilization:** trails dissolve immediately (`Jaccard = 0.0000`), reducing crust to sparse pockets (`min = 13.36%`, `frac = 0.31%`, `209` slips) and flat acoustic texture (`ΔRMS = +0.27 dB`, `CV = 0.3015`, `centroid = 243 Hz`). |

---

## 4. Browser Real-Time & Worklet Parity Verification

Verified in headless Google Chrome serving `npm run build` (`vite preview`) via [tectonic-browser-verify.js](../../../scripts/tectonic-browser-verify.js), with sample-level parity verified against `TectonicSolver` in [tectonic-crust.test.js](../../../tests/tectonic-crust.test.js) (`maxDiff < 1e-6`):

- **At `t = 63.35 s` (`s20261005` basin):** `mineralizedPct = 8.55%`, `quakes = 1`, live WebAudio `AnalyserNode` stereo RMS `L = 0.01132 / R = 0.00550`, `maxOutputAbs = 0.1881`, `audioWallRatio = 0.985`, `0` dropped frames.
- **At `t = 188.82 s` (mature fault activity):** `mineralizedPct = 68.31%`, `fracturedPct = 20.8%`, `totalQuakeSlips = 8,957` (`8,817` executed in worklet), `AnalyserNode` RMS `L = 0.00960 / R = 0.00772`, `maxOutputAbs = 0.4518`, **windowed `matureWindowAudioOverWall = 0.997` (`99.7%` realtime at `40×40 @ 9,000 Hz`)**.
- **Runtime health:** `0` `pageerror`, `0` `console.error`, `0` `processorerror`, `0` `nonFinite`, `0` `clipped`.

---

## 5. Honest Audit Limitations & Open Problems

An independent read-only audit of code, JSONs, and browser receipts surfaced four factual limitations that remain open:

1. **Late `300 s` crust saturation (`tectonic-full-300s-s20261005`):** Between `180 s` and `300 s`, slow `MINERAL_HALF_LIFE_S = 2400` allows cumulative mineralization to reach `84.56%` and fracture damage to climb from `19.34% -> 73.72%` (`63,887` slips, `3` pre-limiter clips with `maxOutputAbs = 1.3189`, centroid `684 Hz`). Piezo-desorption delays saturation across the first 3 minutes, but without true mechanical erosion / material turnover, the bounded `1×1` basin gradually approaches the heavily fractured regime by 5 minutes.
2. **Vitality exhaustion cycle mostly inactive below `180 s`:** Under baseline parameters, net arousal-weighted energy drain only slightly exceeds recovery, yielding `restingFraction_60_180 = 0.0002` across `tectonic-full` seeds (`0 / 0.0006 / 0`). Fatigue dormancy only engages significantly in sustained late saturation (`6.28%` during `180–300 s`), `no-piezo` (`6.51%`), or `counter-supercritical` (`16.34%`).
3. **Edge-quake boundary margin mismatch (`95` dropped packets in Chromium):** `TectonicCrustField.advanceTectonics` loops interior indices `1..78` (`nx, ny in [0.0127, 0.9873]`), whereas `TectonicSolver.applyQuakeDipole` and the worklet require `(0.03, 0.97)` to place a `±1` cell dipole on the `40×40` grid cleanly. In deterministic `s20261005`, `144 / 8,573` (`1.68%`) quakes up to `180 s` hit that perimeter margin; `TectonicAudioBridge.handleQuake` forwards them and the worklet rejects them silently (`processor.dropped = 95` out of `8,912` in Chrome). Filtering the `(0.03, 0.97)` guard in `TectonicAudioBridge` is trivial cleanup if Pass 2 stabilizes.
4. **Post-hoc experiment script metric defects (`tectonic-experiments.json`):**
   - `scripts/tectonic-experiments.js` inspected `ev.cells` instead of `ev.cascadeSize` and checked `avalancheHistory.length` after `controller.destroy()`, causing `multiCellCascadePct` to record `0` and `cascadeSizeHist` buckets `c1..c8_15` to record `0` in `tectonic-experiments.json`. All cascade means (`7,215` slips / `1,534` avalanches = `4.70` mean cascade) and `maxCascadeSize` remain exact; independent re-execution on `s20261005` established true multi-cell (`>= 2` cells) avalanche fractions of **`74.48%`** at `180 s` (`c1=439, c2_3=465, c4_7=435, c8_15=302, c16p=79`) and **`86.09%`** at `300 s`.
   - In `tectonic-full-300s-s20261005`, `restingFraction_60_180` and `late_120_180s` reflect `<= 180 s` bounds while `envCv100ms_60_180s` (`0.5733`) spans `60–300 s` and `centroidHz_last30s` (`684 Hz`) spans `270–300 s`.
   - Browser real-time speed (`0.997×`) was verified up to `188.8 s`, not at `300 s` slip densities.

---

## 6. Visual & Audio Evidence Gallery

### Figures

- [01-tectonic-evolution-300s.png](visual/01-tectonic-evolution-300s.png) — Fixed-scale `30 s -> 300 s` mineral, fracture damage, elastic strain, and migrating pheromone/ant overlays (`seed 20261005`).
- [02-ablation-causal-comparison.png](visual/02-ablation-causal-comparison.png) — 3-seed matched separation across `tectonic-full`, `no-avalanche`, `deaf-ants`, and `no-piezo`.
- [03-counterexample-failure-maps.png](visual/03-counterexample-failure-maps.png) — `t = 180 s` spatial states showing supercritical shattering, hyper-contagion hardening, and sterile-piezo trail erasure.
- [04-audio-waveform-envelope-180s.png](visual/04-audio-waveform-envelope-180s.png) — Fixed-scale `0–180 s` RMS dBFS envelopes and `165–180 s` stereo waveform bursts (`tectonic-full` vs `no-avalanche` vs counterexamples).
- [05-spectral-shift-verification.png](visual/05-spectral-shift-verification.png) — Isolated (`low-mineral` vs `sintered` vs `quake-dipole`) and closed-loop (`0–15 s`, `85–100 s`, `165–180 s`) fixed-scale `48 kHz` PSD evolution.
- Live headless Chromium UI + AudioWorklet captures: [browser-tectonic-60s.png](visual/browser-tectonic-60s.png), [browser-tectonic-180s.png](visual/browser-tectonic-180s.png), [browser-tectonic-fullpage-180s.png](visual/browser-tectonic-fullpage-180s.png).

### Listen (`48 kHz` Stereo WAVs in [audio/](audio/))

- Isolated mechanisms: [isolated-foot-low-mineral.wav](audio/isolated-foot-low-mineral.wav), [isolated-foot-sintered.wav](audio/isolated-foot-sintered.wav), [isolated-quake-dipole.wav](audio/isolated-quake-dipole.wav)
- Baseline progression (`seed 20261005`): [0–15 s](audio/tectonic-full-s20261005-000-015s.wav), [85–100 s](audio/tectonic-full-s20261005-085-100s.wav), [165–180 s](audio/tectonic-full-s20261005-165-180s.wav), [285–300 s](audio/tectonic-full-300s-s20261005-285-300s.wav)
- Late-stage (`165–180 s`) causal comparisons: [no-avalanche](audio/no-avalanche-s20261005-165-180s.wav), [deaf-ants](audio/deaf-ants-s20261005-165-180s.wav), [no-piezo](audio/no-piezo-s20261005-165-180s.wav), [counter-supercritical](audio/counter-supercritical-s20261005-165-180s.wav), [counter-hyper-contagion](audio/counter-hyper-contagion-s20261005-165-180s.wav), [counter-sterile-piezo](audio/counter-sterile-piezo-s20261005-165-180s.wav)

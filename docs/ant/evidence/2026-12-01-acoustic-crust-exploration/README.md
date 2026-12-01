# ANT Acoustic Crust & Pre-Master Acoustic Climate Exploration

**Date:** 2026-12-01  
**Branch:** `research/ant-acoustic-crust-climate-20261201` (branched from `main@cbdc65cd`)  
**Status:** Exploratory generative-art & physical-architecture prototype (isolated in dedicated research worktree; `main` production unchanged)

---

## 1. Problem Discovery: Baseline Bottlenecks on `main@cbdc65cd`

Before designing any new world mechanism, we audited current production ANT (`AntController` + `TrailPlateBirth` + `MaterialStratigraphy` + `SurfacePlateProcessor`) across the three canonical seeds (`20261005`, `20261006`, `20261007`) for 600 s at 60 Hz (`baseline-audit.json`). Three coupled audiovisual and computational bottlenecks emerged:

1. **95–151 s Opening Silence & Unrouted Contacts:**  
   Because `TrailPlateBirth` gates sound birth behind a 20 s persistence requirement on an unbroken `sourceAnnulus → observationBoundary` corridor, the first Plate and first audible strike waited until **95.017 s** (`20261005`), **151.017 s** (`20261006`), and **115.017 s** (`20261007`). Across the full 600 s runs, **41.2%–50.9%** of foot contacts occurred off exposed Plates (`unsupportedFeet`: 36,585 / 43,294 / 40,702 vs `directExposedStrikes`: 52,171 / 41,701 / 47,007).
2. **Material Parameter Saturation (<3% Natural Range):**  
   Across all 93 born Plates (37 + 23 + 33), `density` saturated at **`1.2000`** for **93/93** Plates (`meanSupport / 0.08 >= 1`), `stiffness` varied only **0.9056–0.9316** (<2.9%), and `damping` varied only **0.3522–0.3627** (<3.0%). This explains why the prior `2026-10-14` natural ERB-material study found NEGATIVE broad ERB separation.
3. **AudioWorklet Scaling Collapse (`0` Sleeping Layers):**  
   Profiling `SurfacePlateProcessor` on `20261005` (`0.5 s` bursts at `48,000 Hz`, single V8 realm):
   - `60 s`: `0` Plates, `0` nodes → `151.46×` realtime
   - `120 s`: `3` Plates, `461` nodes, `213` Z-links → `5.25×` realtime
   - `180 s`: `8` Plates, `1,524` nodes, `1,182` Z-links → **`1.00×` realtime**
   - `240 s`: `12` Plates, `2,857` nodes → **`0.57×`** (fails realtime)
   - `540 s`: `33` Plates, `10,359` nodes (`8,044` active), `12,745` Z-links, `0` sleeping layers → **`0.06×`**
   - `600 s`: `37` Plates, `11,650` nodes (`10,195` active), `14,680` Z-links, `0` sleeping layers → **`0.14×`**

---

## 2. Exploratory Architecture: Unified Acoustic Crust & Climate

Instead of discrete duplicated Plate grids, we built and tested an exploratory world where **formation and sound inhabit the same continuous medium** while preserving `main`'s movement, pheromone (`316×316` Gaussian G), tripod gait (`FOOT_CONTACT`), and recruitment rules:

- **`AcousticCrustField` (`96×96` formation, `48×48` material & climate):**
  - **Co-catalytic sintering (`mineral` $C \in [0, 1]$):** Foot compaction + pheromone binder gradually sinters loose ground into crust with $(1 - C)^2$ saturation damping so values remain spread across $[0.15, 0.91]$.
  - **Quench-vs-anneal imprinting (`quench` $Q \in [0, 1]$):** Fast surge consolidation imprints higher $Q$ (stiffer, lighter, lower-loss ceramic character); slow growth leaves lower $Q$ (denser, warmer, more damped stone character).
  - **Stride anisotropy tensor ($J_{xx}, J_{yy}, J_{xy}$):** Realized travel direction at each foot touchdown aligns a symmetric structure tensor; parallel and bidirectional traffic reinforces coherence $\alpha$, while perpendicular crossings generate **cross-shear micro-fracture (`damage` $D \in [0, 1]$)** with slow healing ($\tau_{1/2} = 110\text{ s}$).
- **Self-Adjoint `48×48` Heterogeneous Anisotropic PDE (`AcousticCrustSolver` & `static/worklets/acoustic-crust.worklet.js`):**
  - Strictly bounded `2,304` nodes at `6,000 Hz` (`100` physics steps per 60 Hz tick), 3 ms sinusoidal contact pulse (`18` steps) and 75 ms local recovery (`450` steps).
  - Bending uses self-adjoint $F_{\text{bend}} = -L(B L u)$ and tension uses harmonic-mean bond weights across 8 neighbors, guaranteeing symmetric positive semi-definiteness across arbitrary material jumps and fracture seams.
  - Percolation transition (`smoothstep(0.12, 0.55, integrity)`) drops damping from loose sand (`0.028/step`) to resonant crystal (`0.00045–0.0016/step`), while fractured junctions restore local scattering and loss (`+0.045 * D * C`).
- **Pre-Master Slow Acoustic Climate (`climate` $A \in [0, 1]$, $\tau = 1.5\text{ s}$):**
  - Integrated deterministically from physical PDE kinetic + bed-spring energy (`raw / (raw + 5e-7)`), completely independent of Audio On/Off, volume, or limiter output.

---

## 3. Experimental Findings, Failed Probes, and Counterexamples

### Stage 1: Open-Loop Formation, Fatigue Counterexamples, and Acoustics (`stage1-open-loop-results.json`)

| Arm (`600 s`, 3 seeds) | Mineralized Area (`%`) | Fractured Area (`%`) | Max Damage | Mineral Entropy (bits) | Quench p10–p90 | Largest Intact Share |
| --- | ---: | ---: | ---: | ---: | --- | ---: |
| `full-aniso` (`fatigueGain=1.0`) | 30.56–33.09% | 1.52–1.77% | 0.9408–0.9912 | 2.39–2.46 | 0.329–0.605 | 0.8304–0.8768 |
| `no-fatigue-counterexample` (`0.0`) | 32.17–32.36% | 0.00% | 0.0000 | 2.25–2.39 | 0.326–0.602 | 0.8406–0.8982 |
| `over-fatigue-counterexample` (`4.5`) | 31.16–33.83% | 3.55–4.62% | 0.9979–1.0000 | 2.37–2.46 | 0.329–0.590 | 0.8034–0.8198 |

- **Failed First Calibration (Recorded):** Initial Stage 1 parameters (`SHEAR_FATIGUE_RATE = 0.065`, `DAMAGE_HEAL_HALF_LIFE_S = 60`, linear `(1 - integrity)` damping) failed to produce meaningful cross-shear fractures (`0%` fractured area, `maxDamage = 0.0789`) and choked wave propagation on medium trails (`mineral ≈ 0.25–0.55`). Switching to `SHEAR_FATIGUE_RATE = 0.34`, `110 s` heal half-life, and percolation damping resolved both bottlenecks.
- **Acoustic Evolution & Probe Differentiation (`20261005`):**
  - **Opening audibility & constant runtime:** `0–15 s` live audio is already nonzero (`rmsL = 0.01083`, `rmsR = 0.009604`) with a sub-100 Hz sandy thud (`highBandEnergyShare = 0.0025`). By `285–300 s` and `585–600 s`, high-band (`>100 Hz`) flexural power grows **9.5× (`0.0238`)** and **44.3× (`0.1108`)** respectively (`+20` to `+25 dB` growth across 500–1100 Hz modal bands), while Node throughput stays flat at **`6.06–6.18×` realtime** (`0` non-finite, `0` clipped).
  - **Isolated 300 s probes (equal strike strength `0.045`):**
    - `loose` (`M=0.013`): `centroidAbove100Hz = 120.2 Hz`, `highBandEnergyShare = 0.0600`
    - `fractured` (`M=0.752, D=0.861`): `149.5 Hz`, `0.0956`
    - `annealed` (`M=0.520, Q=0.655`): `188.5 Hz`, `0.3215`
    - `highQuench` (`M=0.821, Q=0.799`): **`227.8 Hz`**, `dominantPeakAbove100Hz = 210.9 Hz`, `0.1870`
- **Honest Negative/Weak Finding on Trail Anisotropy in Live Mix:**  
  While standalone uniform corridor tests showed `+30 dB` waveguide anisotropy, on the evolved `20261005 @ 300 s` natural trail (`M=0.386, alpha=0.855`), anisotropic tension added only **`+0.52 dB`** relative propagation (`-1.39 dB` vs `-1.91 dB` isotropic ablation) and negligible aggregate stereo mix difference (`285–300 s` `centroidAllHz`: `44.7 Hz` vs `44.8 Hz`). Narrow 2–3 solver-cell trails lose waveguide contrast against surrounding high-loss sand and isotropic biharmonic bending.

### Stage 2: Closed-Loop Pre-Master Acoustic Climate (`stage2-climate-ablation.json`)

- **Failed First Stage 2 Probe (Recorded):** Using `halfSaturation = 2.5e-4` left `meanClimate = 0.0001` because actual PDE mechanical energy (`energyBuffer48`) measured `meanMedian = 1.99e-8`, `p95Median = 2.15e-8`, `maxMedian = 1.36e-6`, `maxMax = 5.14e-6`. Even at `0.0001`, RNG conditional branching (`if (random() < baseProb)`) triggered trajectory divergence on `20261005`. Recalibrating to `5e-7` produced clean `meanClimate = 0.0146–0.0196`, `maxClimate = 0.091–0.128`.

Across 3 matched seeds (`180 s`, full coupled `48×48 @ 6000 Hz` PDE every tick, `nonFinitePhysics = 0` across all 12 runs):
- **`climate-caution-pos0.8` (`+0.8`):** Increased `meanClimate` in **3/3 seeds** (`0.0187 / 0.0191 / 0.0196` vs open-loop `0.0148 / 0.0146 / 0.0161`, `+22%–31%`), lowered spatial occupancy entropy in **3/3 seeds** (`5.267 / 5.478 / 5.480` vs `5.538 / 5.486 / 5.514` bits), and triggered **localized collision jams** in 2/3 seeds (`blockedFrames = 4,561 / 36 / 1,896` vs `278 / 44 / 0`).
- **`climate-agitation-neg0.8` (`-0.8`):** Displaced spatial occupancy (`occL1 = 0.284–0.392`), kept `occEnt` higher (`5.500–5.608`), and avoided catastrophic hub jams (`blockedFrames = 268 / 284 / 444`).
- **`climate-to-crust-pos1.5` (`20261005`):** Nearly **doubled mineralized area** at 180 s (`9.16%` vs `4.89%`) via sub-threshold vibro-annealing around active corridors.
- **Over-Coupled Counterexamples (`±3.5`, `20261005`):** `+3.5` collapsed ant mobility into sluggish central clustering (`hesitationTicks = 24,872`, lowest `occEnt = 5.4187`, `population = 20`); `-3.5` induced high-speed collision thrashing (`blockedFrames = 2,324`).
- **Null Observation on Colony-Wide Acoustic Rhythm:** Acoustic envelope `CV` (`0.19–0.23`) and `dynamicRangeP95P10Db` (`4.84–5.91 dB`) stayed flat across all feedback arms; asynchronous colony traffic (`N ≈ 15–20`) averages out local hesitation modulations.

---

## 4. Real Browser & Unit Verification

- **Unit & Parity Tests (`tests/acoustic-crust.test.js`, `tests/lab.test.js`, `tests/model-contract.test.js`):**  
  `16/16` pass (`AcousticCrustSolver` matches `acoustic-crust.worklet.js` to `< 1e-6`, `Audio Off` vs `Audio On` state invariance exact, cross-shear fracture verified, `npm run build` succeeds). *(Note: On inherited `main`, 2 pre-existing legacy unit tests in `ant-controller.test.js:166` and `ant-renderer.test.js:170` already fail due to prior adoption commits that removed north spawn bias and hid pheromone overlay by default.)*
- **Live Chrome Headless Verification (`browser-verification.json`):**  
  Tested Vite production preview (`dist/`) in headless Chromium with real `AudioContext` + `AudioWorkletNode`:
  - `pageErrors = []`, `consoleErrors = []`, `processorErrors = []`, `nonFinite = 0`, `clipped = 0`
  - `63.38 s`: `analyserRmsL = 0.000549`, `analyserRmsR = 0.000692`, `audioWallRatio = 0.955`
  - `307.20 s` (`10.67%` crust, `0.99%` fractured): `analyserRmsL = 0.004418`, `analyserRmsR = 0.025987`, `maxOutputAbs = 0.3678`, `totalNodes = 2,304`, cumulative **`audioWallRatio = 0.989`** (`matureWindowAudioOverWall = 0.922` including 250 ms async diagnostics round-trip).

---

## 5. Artifact Inventory

- **Source Modules:** `src/lib/agents/ant/AcousticCrustField.js`, `src/lib/agents/ant/AcousticCrustController.js`, `src/lib/audio/AcousticCrustSolver.js`, `src/lib/audio/AcousticCrustAudioBridge.js`, `static/worklets/acoustic-crust.worklet.js`, `src/lib/renderers/AcousticCrustRenderer.js`, plus `ANT Crust` tab wiring in `src/main.js`, `src/demo/definitions.js`, `src/demo/documentViews.js`, `src/lib/index.js`.
- **Tests & Scripts:** `tests/acoustic-crust.test.js`, `scripts/ant-acoustic-crust-baseline-audit.js`, `scripts/ant-acoustic-crust-experiments.js`, `scripts/ant-acoustic-crust-climate-ablation.js`, `scripts/ant-acoustic-crust-browser-verify.js`, `scripts/ant-acoustic-crust-make-figures.py`.
- **Data, Audio & Figures (`docs/ant/evidence/2026-12-01-acoustic-crust-exploration/`):**
  - `baseline-audit.json`, `stage1-open-loop-results.json`, `stage2-climate-ablation.json`, `browser-verification.json`
  - `audio/*.wav` (4 isolated 300 s region probes + 4 live 15 s stereo renders)
  - `visual/fig1-crust-evolution-60-600s.png`, `visual/fig2-fatigue-counterexamples-600s.png`, `visual/fig3-acoustic-probes-and-live-spectra.png`, `visual/fig4-climate-ablation-comparison.png`, `visual/browser-crust-60s.png`, `visual/browser-crust-300s.png`, `visual/browser-crust-fullpage-300s.png`

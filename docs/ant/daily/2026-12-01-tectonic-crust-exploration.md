# 2026-12-01 — Pass 2 Unconstrained Exploration: Piezo-Tectonic World (ANT Tectonic)

## Starting question

In Pass 1 (`143b8a2c`), removing central hub exits was deferred to preserve baseline ant behavior, leaving a central radial spoke topology, slow-averaging open/closed-loop dynamics (`envCV = 0.21`), and displacement readout dominated by `<100 Hz` sub-bass bed resonance (`centroidAllHz = 44–64 Hz`). With Pass 2 constraints lifted on the isolated research branch (`research/ant-acoustic-crust-climate-20261201`), could a self-contained **piezo-tectonic ecosystem** generate migrating crust geometry, crisp high-band audio (`>300 Hz`), punctuated collective acoustic bursts, and provable bidirectional causal coupling?

## System implemented (clean commit boundaries)

- **Core Physics (`cdb02d7`):**
  - `TectonicCrustField` (`80×80`): mineralization + quench memory + shear strain accumulation + stick-slip avalanche stress redistribution (`avalancheTransfer = 0.72`) emitting shear-dipole rupture events + fast/slow pre-master vibration integration (`60 ms` / `1.8 s`).
  - `TectonicSolver` (`40×40 @ 9,000 Hz`): stiffer dispersive plate PDE + balanced flexural strikes (`balanceScale = 0.92`) + 3-step antisymmetric shear-dipole quake impulses + differential spatial curvature-velocity stereo readout + `~165 Hz` 1-pole sub-bass blocker.
  - `TectonicController`: smooth reflective `[0.055, 0.945]^2` basin (`75–120 s` natural turnover), piezo-chemical trail desorption (`vibSlow`), and fast vibration-arousal social contagion (`vibFast`) + exhaustion vitality tracking.
- **Experiments & Counterexamples (`ae66c7b`):**
  - `scripts/tectonic-experiments.js` & `scripts/tectonic-make-figures.py`: isolated calibration (`low-mineral` vs `sintered` vs `quake-dipole`), 4 arms × 3 seeds (`180 s`), 3 counterexamples (`180 s`), and `300 s` trajectory with 28 `48 kHz` WAV renders and 5 multi-panel PNG figures.
- **Web Integration & Browser Verification (`7d3da6c`):**
  - `static/worklets/tectonic-crust.worklet.js`, `TectonicAudioBridge`, `TectonicRenderer`, `ANT Tectonic` UI tab (`src/main.js`, `definitions.js`, `documentViews.js`), sample-exact worklet parity test (`maxDiff < 1e-6`), and live headless Chrome verification.

## Key discoveries, failures, and counterexamples

1. **Acoustic spectral shift & sustain contrast:** Isolated foot strikes on sintered crust held **6.27× longer sustain** (`429.4 ms` vs `68.5 ms`) and **34.8× higher `>400 Hz` energy** (`21.91%` vs `0.63%`) than bare sand, while isolated quake dipoles centered at `639 Hz` (`73.14% > 400 Hz`). Closed-loop colony `tectonic-full` reached `437 Hz` centroid at `180 s` (`99.60% > 120 Hz`, `0` clipping).
2. **Bidirectional amplification (`tectonic-full` vs `deaf-ants`):** Disconnecting vibration-to-ant arousal collapsed mineralization (`56.09% -> 42.22%`), fractures (`18.01% -> 2.23%`), and quake slips by **14.2×** (`7,215 -> 507`), proving colony agitation drives geological faulting rather than merely mirroring it.
3. **Piezo-chemical homeorhesis (`tectonic-full` vs `no-piezo`):** Removing acoustic pheromone desorption locked trails (`Jaccard 120->180 s` surged **5.4×** from `0.1132` to `0.6135`), trapping ants on stagnant highways that hyper-mineralized (`84.56%`), pulverized (`73.96%`), and fired `51,485` quakes.
4. **Punctuated burstiness (`tectonic-full` vs `no-avalanche`):** Removing elastic strain cascades kept total mineral nearly unchanged (`55.11%`) while cutting audio envelope CV (`0.4714 -> 0.3063`) and removing the `+4.41 dB` intensity evolution (`-0.17 dB`).
5. **Counterexamples & saturation failures:**
   - `counter-supercritical` (`avalancheTransfer = 1.15`) detonated at `t ≈ 94 s` into **148,669,342 slips** (`99.86%` mineral shattered, `+40.54 dB` jump).
   - `counter-hyper-contagion` (`vibToAntGain = 4.5, fatigue = false`) jammed arousal at `0.9959` (`58` crossings) and over-fractured `73.84%`.
   - `counter-sterile-piezo` (`piezoDesorptionGain = 9.0`) erased chemical corridors (`Jaccard = 0.0000`), leaving `13.36%` mineral and `0.31%` fracture.
   - **Late `300 s` self-saturation (open limit):** Without faster erosion/reworking, even `tectonic-full` climbed to `84.56%` mineral / `73.72%` fractured / `63,887` slips (`3` pre-limiter clips) by `300 s`; baseline `restingFraction_60_180` (`0.0002`) also under-engaged exhaustion before saturation.
6. **Live Chromium worklet performance:** `ANT Tectonic` sustained **`0.997×` realtime (`99.7%`)** at `188.8 s` (`40×40 @ 9,000 Hz`, stereo `AnalyserNode` active, `0` page/console/processor/NaN errors). Independent audit also logged `95` perimeter-margin dropped quakes (`x, y <= 0.03` or `>= 0.97`) and a script histogram key bug (`ev.cells` vs `ev.cascadeSize`) documented cleanly in the evidence README.

Full measurements, WAVs, figures, and audit caveats: [evidence README](../evidence/2026-12-01-tectonic-crust-exploration/README.md).

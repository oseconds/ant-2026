# 2026-12-01 — Exploratory Acoustic Crust & Pre-Master Acoustic Climate

## Starting question

Audited `main@cbdc65cd` across three 600 s seeds (`20261005`, `20261006`, `20261007`) to locate bottlenecks connecting material formation, sound, and world feedback:
- First Plate/sound latency was **95.017–151.017 s** (`41.2%–50.9%` of contacts off exposed Plates).
- All 93 born Plates saturated `density` at `1.2000`, with `<3%` `stiffness`/`damping` variation.
- `SurfacePlateProcessor` fell below `1.0×` realtime by `180 s` (`8` Plates, `1,524` nodes) and dropped to `0.06×–0.14×` at `540–600 s` (`0` sleeping layers).

## Experimental system

Built an isolated exploratory world (`ANT Crust`) in a dedicated branch/worktree (`research/ant-acoustic-crust-climate-20261201`), leaving `main` production ANT untouched:
- `AcousticCrustField` (`96×96`): co-catalytic chemical+mechanical sintering, quench-vs-anneal formation-rate memory, stride anisotropy tensor, and cross-shear micro-fracture fatigue.
- `AcousticCrustSolver` & `acoustic-crust.worklet.js` (`48×48` @ `6,000 Hz`, `2,304` fixed nodes): self-adjoint heterogeneous anisotropic Kirchhoff + harmonic-mean bond tension + bed-spring PDE.
- Deterministic pre-master `climate` field integrated from PDE energy (`tau = 1.5 s`), tested in Stage 2 ablations (`climateToAntGain ∈ {-3.5, -0.8, 0, +0.8, +3.5}`, `climateToCrustGain ∈ {0, +1.5}`).

## Key observations and failed/negative findings

1. **Failed initial parameters caught and fixed:** First Stage 1 run yielded `0%` fractured area (`maxDamage = 0.0789`) and linear `(1 - integrity)` damping choked waves on intermediate trails (`mineral ≈ 0.25–0.55`). First Stage 2 run used `halfSaturation = 2.5e-4` against actual PDE energy (`maxMedian = 1.36e-6`), producing `meanClimate = 0.0001`. Both were logged and recalibrated from measured state.
2. **Stage 1 supported:** Continuous open-loop crust eliminated the 95–151 s silent opening, scaled high-band (`>100 Hz`) flexural power **44×** (`0.0025 → 0.1108` from `0–15 s` to `585–600 s`), differentiated isolated region spectra (`120.2 Hz` loose → `149.5 Hz` fractured → `188.5 Hz` annealed → `227.8 Hz` quenched), and held constant **`6.06–6.18×` Node realtime** through `600 s`.
3. **Stage 1 weak/negative result:** On narrow evolved 2–3 cell trails, anisotropic tension added only `+0.52 dB` local propagation contrast and negligible whole-world stereo spectrum change (`44.7` vs `44.8 Hz`).
4. **Stage 2 mixed findings:** `climate-caution (+0.8)` raised `meanClimate` `+22–31%` across all 3 seeds and triggered localized jamming (`4,561` and `1,896` blocked frames in 2 seeds), while `agitation (-0.8)` shifted occupancy without extreme jams (`268–444`). Neither produced colony-wide acoustic envelope pulsing (`CV = 0.19–0.23`). `climate-to-crust (+1.5)` doubled mineralized area at 180 s (`9.16%` vs `4.89%`).
5. **Browser runtime verified:** Headless Chromium ran Vite `dist/` with live `AudioWorklet` at `307 s` (`audioWallRatio = 0.989` cumulative, `0` page/console/processor errors, `0` non-finite/clipped samples).

Full measurements, WAV audio, and figures: [evidence README](../evidence/2026-12-01-acoustic-crust-exploration/README.md).

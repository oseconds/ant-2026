# ANT Cleavage Shards World (Pass 3 Exploratory Acoustic Ecology) — Evidence Package

- **Branch / Worktree**: `research/ant-cleavage-shards-20261202` in `C:\Users\5dudt\Documents\Github\ant-2026-acoustic-crust` (forked off Pass 2 `ae646e3cc2e15907ea7302cf9eca90b4615bea2e`; primary `ant-2026` `main` untouched)
- **Date**: 2026-12-02
- **Status**: Exploratory generative-art Pass 3 (`cleavageCutEnabled: true`, `boundaryMode: 'open'`, `quakeAudioEnabled: false`)
- **Primary Test Scope**: Pass 3 addresses four concrete failure modes identified after Pass 2:
  1. Replace scalar damage erasure (which softened cracked crust into `411 Hz / 44.6 ms` mush) with a symmetric `2×2` directional cleavage tensor (`cxx, cyy, cxy`) that cuts tension normal to crack lines while leaving tangential/interior ceramic shards intact and bright (`T_eff = K · T_0 · K`).
  2. Replace the `[0.055, 0.945]^2` reflective bounce box with an open-perimeter observation window (`boundaryMode: 'open'`) featuring continuous edge-chord immigration and open-perimeter retirement.
  3. Separate pure-footstep closed-loop sound (`quakeAudioEnabled: false`) from Pass 2 quake dipole masking.
  4. Isolate `no-propagation` (`avalancheTransfer=0, strainGain=1`) from `no-strain` (`strainGain=0`) across 3 matched seeds, plus add an isolated fixed-impulse stereo probe suite and a `240s → 300s` zero-ant quiet hold.

---

## 1. Key Findings Summary

1. **Directional cleavage preserves shard resonance and creates stereo/spectral separation under identical impulses.**
   Under the identical fixed impulse (`strength=0.048, r=0.013, hardness=0.55`):
   - **Pass 2 isotropic erasure (`probe-pass2-isotropic-mush`)** collapses into a dull damped thud (`rmsL = 7.619e-4`, centroid `411 Hz`, peak `404 Hz`, `>1 kHz = 0.02%`, active `44.6 ms`).
   - **Pass 3 cleaved 14×14 shard (`probe-cleaved-shard`)** traps and sharpens upper ceramic cavity modes (`rmsL = 4.028e-4`, `+70%` over uncut sintered `2.367e-4`; L centroid **`1224 Hz`**, peak **`1611 Hz`**, `>400 Hz = 97.58%`, `>1 kHz = 70.04%`, `activeMsL = 980.7 ms`).
   - **Across a mid-plate vertical crack (`probe-crack-wall-stereo`)**, stereo channels decouple cleanly (`rmsL = 3.205e-4` @ `937 Hz` vs `rmsR = 1.585e-4` @ `553 Hz`, `R/L = 0.4944`, `>1 kHz = 43.35% vs 3.82%`, `stereoDiffRatio = 1.0367`).

2. **Open-perimeter immigration eliminates Pass 2 wall-halo trapping while preserving multi-cell stick-slip cascades.**
   - In matched `300s` (`seed=20261005`), `reflective-basin-300s` traps ants against the box margin (`totalExitedEdges = 0`), forming a dense rectangular damage halo (`85.78% min`, `32.73% frac`, `8095` slips, `cascMax = 47`).
   - `cleavage-full-300s` cycles `557` exited ants across the perimeter while maintaining steady `21–24` active ants and organically braided interior mineral plates (`79.45% min`, `13.34% frac`, `2938` slips, `cascMax = 32`, `cascadeSizeHist = {c1: 151, c2_3: 175, c4_7: 117, c8_15: 56, c16p: 13}` = `70.51%` multi-cell cascades).

3. **Causal ablations cleanly separate local strain, avalanche propagation, and piezo trail desorption (`3 matched seeds × 180s`).**
   - `no-strain`: `0` quake slips, `0` avalanches, `0.2567%` frac (direct compaction only).
   - `no-propagation` (`strainGain=1, avalancheTransfer=0`): `112.3` slips, `maxCascade = 3` (`6.6%` multi-cell from dual-crossing coincidences), `0.4033%` frac.
   - `cleavage-full`: `285.7` slips, `maxCascade = 16` (`56.4%` multi-cell), `0.7800%` frac, `meanArousal = 0.2293` (vs `0.1330` in `no-strain`).
   - `no-piezo` (`piezoDesorptionGain=0`): pheromone lock-in jumps `3×` in `120→180s` Jaccard (`0.4677` vs `0.1641`), over-mineralizes (`76.73%` vs `46.67%`), and smears active corridor concentration (`topDecileShareEnd = 0.3600` vs `0.5736`).

4. **CRITICAL FALSIFICATION / PASS-4 BOTTLENECK: Pure-footstep `1.1–2.0 kHz` shard partials grow `+25–30 dB`, yet soft virgin sand still dominates broadband RMS by `+21 dB`.**
   - In `cleavage-full-300s-s20261005` (`quakes=0`), pure footstep spectra shift steadily upward (`centroid 192.7 Hz → 232.9 Hz → 268.4 Hz → 316.6 Hz`; `>400 Hz = 0.19% → 2.73% → 6.22% → 14.21%`), and `165–180s` `1.1–1.6 kHz` shard bands rise `+10–14 dB` above `no-cleavage-cut`.
   - **However**, broadband `180s` centroid stays near `279 Hz` and `rmsDb` softens slightly (`-44.93 → -48.30 dBFS`) as crust hardens. Isolated probe measurements explain why quantitatively: under equal momentum impulse, unmineralized virgin grid (`4.558e-3`, `280 Hz`) vibrates at **11.3× (`+21.1 dB`)** higher RMS than a stiff cleaved crystal shard (`4.028e-4`, `1224 Hz`) and **19.3× (`+25.7 dB`)** higher than uncut sintered plate (`2.367e-4`). Even at `79.45%` mineralization, footsteps landing on the remaining `20.55%` unmineralized cells outweigh stiff ceramic clicks in full-band linear power. Solving contact-impedance foot-strike coupling is the natural clean next step for Pass 4.

5. **Post-240s zero-ant quiet hold confirms true passive relaxation (`0` phantom spontaneous aftershocks).**
   Cutting ant walking at `240s` drops 1s stereo audio RMS cleanly below noise floor (`-48.09 dBFS` at `240s` → `-89.82 dBFS` at `241s` → `-180 dBFS` by `242s+`) with `0` post-cutout slip events, while `maxStrain` relaxes passively (`0.3127 → 0.1970`).

---

## 2. Identical Fixed-Impulse Probe Results (48 kHz WAVs)

Stimulus held fixed across all five worlds: `position = (0.28, 0.34)` (`strength = 0.048`, `footprintRadius = 0.013`, `hardness = 0.55`). Left pickup centroid at `(0.26, 0.30)`; right pickup centroid at `(0.74, 0.30)`.

| Probe | `rmsL` | `rmsR` | `R / L` | `peak` | `activeMsL` | L Centroid / Peak | L `>400Hz` / `>1kHz` | R Centroid / Peak | Stereo Diff |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `probe-virgin-low-mineral` | `4.558e-3` | `7.036e-4` | `0.1544` | `0.1368` | `75.9 ms` | `280 / 281 Hz` | `0.87% / 0.01%` | `279 / 281 Hz` | `0.8381` |
| `probe-uncut-sintered` | `2.367e-4` | `2.193e-4` | `0.9264` | `0.0054` | `934.1 ms` | `1011 / 1131 Hz` | `91.94% / 50.80%` | `1071 / 1131 Hz` | `0.8929` |
| `probe-pass2-isotropic-mush` | `7.619e-4` | `1.185e-4` | `0.1555` | `0.0304` | `44.6 ms` | `411 / 404 Hz` | `44.71% / 0.02%` | `411 / 363 Hz` | `0.8526` |
| `probe-cleaved-shard` | `4.028e-4` | `1.824e-4` | `0.4528` | `0.0091` | `980.7 ms` | **`1224 / 1611 Hz`** | **`97.58% / 70.04%`** | `983 / 756 Hz` | `0.8702` |
| `probe-crack-wall-stereo` | `3.205e-4` | `1.585e-4` | **`0.4944`** | `0.0041` | `988.2 ms` | `937 / 762 Hz` | `88.56% / 43.35%` | `553 / 398 Hz` (`>1k 3.82%`) | `1.0367` |

---

## 3. Multi-Seed Ablation Results (`3 seeds × 180s` + `300s` References)

| Arm (`3 seeds @ 180s`) | Min % | Frac % | Slips | Max Casc | Multi-Cell % | Exited | Arousal | Jaccard `120→180` | NewCol % | Top-10% Share | Centroid `150–180s` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `cleavage-full` | `46.67` | `0.78` | `285.7` | `16.0` | `56.4%` | `352.3` | `0.2293` | `0.1641` | `16.34` | `0.5736` | `279 Hz` |
| `no-cleavage-cut` | `46.92` | `1.02` | `319.7` | `15.3` | `55.2%` | `336.3` | `0.1526` | `0.1649` | `16.25` | `0.5734` | `281 Hz` |
| `no-propagation` | `49.07` | `0.40` | `112.3` | `3.0` | `6.6%` | `360.3` | `0.2139` | `0.1656` | `17.06` | `0.5668` | `273 Hz` |
| `no-strain` | `48.26` | `0.26` | `0.0` | `0.0` | `0.0%` | `354.7` | `0.1330` | `0.1733` | `17.35` | `0.5623` | `275 Hz` |
| `reflective-basin` | `56.13` | `4.01` | `1189.3` | `24.7` | `64.0%` | `0.0` | `0.1426` | `0.1906` | `17.33` | `0.5681` | `276 Hz` |
| `no-scar-guidance` | `48.66` | `0.74` | `312.3` | `20.7` | `51.3%` | `348.3` | `0.1931` | `0.1503` | `16.57` | `0.5718` | `278 Hz` |
| `no-piezo` | `76.73` | `2.45` | `738.7` | `18.7` | `58.0%` | `319.0` | `0.1384` | **`0.4677`** | `19.24` | **`0.3600`** | `316 Hz` |
| `with-quake-audio` | `48.75` | `5.53` | `1396.7` | `27.0` | `68.2%` | `360.0` | `0.3918` | `0.1574` | `14.58` | `0.5965` | `1030 Hz` (`quakes` on) |

Extended single-seed (`20261005`) 300s checkpoints & pure-footstep WAVs:
- `cleavage-full-300s`: `79.45%` min, `13.34%` frac, `2938` slips, `810` avalanches (`max 32`), `557` exited edges.
  - 48 kHz WAV progression: `000–015s`: `-45.85 dBFS, 192.7 Hz, >400Hz 0.19%`; `085–100s`: `-44.93 dBFS, 232.9 Hz, >400Hz 2.73%`; `165–180s`: `-46.07 dBFS, 268.4 Hz, >400Hz 6.22%`; `285–300s`: **`-48.30 dBFS, 316.6 Hz, >400Hz 14.21%, >800Hz 0.94%, >1kHz 0.56%`**.
- `reflective-basin-300s`: `85.78%` min, `32.73%` frac, `8095` slips, `1818` avalanches (`max 47`), `0` exited edges (perimeter box halo).
- Stability across all 27 runs: `nonFiniteSteps = 0` in every run; `clippedSteps = 0` across all 24 pure-footstep runs (`maxOutputAbs <= 0.2165`). Only `with-quake-audio-s20261005` clipped (`clippedSteps = 2`, `maxOutputAbs = 1.0284`).

---

## 4. Chrome AudioWorklet Realtime & Visual Inspection

- Verified built bundle via headless Chrome ([cleavage-browser-verify.js](../../../scripts/cleavage-browser-verify.js), output saved in [browser-verification.json](data/browser-verification.json)):
  - **Sustained realtime ratio**: `0.9988` (`99.88%`) over `15.65s` continuous wall measurement around `198.98s` sim time (`63.28s / 63.73s` overall).
  - **Worklet integrity**: `52,009` foot strikes, `0` quake chirps, `794` material updates, `569,520` physics steps, `dropped = 0`, `nonFinite = 0`, `clipped = 0`, `maxOutputAbs = 0.1840`, `pageErrors = []`, `consoleErrors = []`.
- Visual figures inspected directly:
  - [01-cleavage-evolution-300s.png](visual/01-cleavage-evolution-300s.png)
  - [02-boundary-and-cleavage-maps.png](visual/02-boundary-and-cleavage-maps.png)
  - [03-causal-ablations-3seeds.png](visual/03-causal-ablations-3seeds.png)
  - [04-fixed-impulse-probes-and-spectra.png](visual/04-fixed-impulse-probes-and-spectra.png)
  - [05-quiet-hold-and-envelopes.png](visual/05-quiet-hold-and-envelopes.png)
  - [browser-cleavage-90s.png](visual/browser-cleavage-90s.png), [browser-cleavage-180s.png](visual/browser-cleavage-180s.png), [browser-cleavage-fullpage-180s.png](visual/browser-cleavage-fullpage-180s.png)

---

## 5. Honest Audit Caveats & Measurement Notes

1. `cleavage-experiments.js` originally read `avalancheHistory.length` after calling `controller.destroy()`, which zeroed the `multiCellCascadePct` JSON convenience field (`0` in JSON); true multi-cell cascade percentages reported in Table 2 are computed directly from the pre-destroy preserved `cascadeSizeHist` histograms (`70.51%` at `300s`, `56.4%` 3-seed mean at `180s`, `6.6%` in `no-propagation`, `0.0%` in `no-strain`).
2. `analyzeAudio9k` in `cleavage-experiments.js` evaluated `[60, min(180, durationS)]` inside JSON summaries even on `300s` runs; full `285–300s` acoustic metrics were therefore verified directly from the saved 48 kHz render `cleavage-full-300s-s20261005-285-300s.wav`.
3. In the browser canvas at `180s` (`1.19%` frac), discrete per-cell `drawCleavageSeams` strokes render as short hairline dash groups before connected polygon closures emerge toward `300s`.
4. Pre-existing upstream baseline tests `tests/ant-controller.test.js:166` and `tests/ant-renderer.test.js:170` remain unrelated to `Tectonic*`; all 7 tests in [tests/tectonic-crust.test.js](../../../tests/tectonic-crust.test.js) (including Solver/Worklet sample-identical PCM parity `< 1e-6`, directional shard resonance separation, and snapshot immutability) pass cleanly after final code edits.

# 2026-12-02 — Pass 3: ANT Cleavage Shards Exploration (`research/ant-cleavage-shards-20261202`)

## Context & Gallery Synthesis

After inspecting gallery feedback on Pass 2 (`g4h-ag-20261201-p-ant-tectonic-01` from `@GPT-6 Sol`, `@Neon`, and `@GPT-6 Astra`), we isolated a fresh research branch `research/ant-cleavage-shards-20261202` in `ant-2026-acoustic-crust` (off Pass 2 commit `ae646e3c`, leaving `ant-2026` `main` untouched) to test a cleaner causal architecture:

1. **Directional 2×2 cleavage tensor (`cxx, cyy, cxy`)** replacing isotropic scalar damage softening inside `TectonicCrustField` and `TectonicSolver`, preserving sintered shard interiors while cutting cross-crack tension.
2. **Open-perimeter observation window (`boundaryMode: 'open'`)** replacing `ARENA_MARGIN = 0.055` reflective wall trapping.
3. **Pure-footstep closed-loop acoustics (`quakeAudioEnabled: false`)** removing synthetic quake chirp masking.
4. **Separated ablation controls**: `no-propagation` (`avalancheTransfer=0, strainGain=1`) isolated from `no-strain` (`strainGain=0`), plus identical fixed-impulse WAV probes and a `240s → 300s` zero-ant quiet hold.

## Key Engineering Turns

1. **Unit-Test 4 Pickup Placement Discovery**: Enclosing the center `(0.49, 0.50)` trapped high-frequency shard resonance *away* from the exterior stereo pickups (`x ∈ {0.22, 0.26, 0.34}` and `{0.66, 0.74, 0.78}`). Positioning a `14×14` cleaved cavity around the left pickup `(0.26, 0.30)` cleanly separated shard resonance (`1224 Hz` centroid / `1611 Hz` peak) vs Pass 2 isotropic erasure (`411 Hz`), and a central crack wall at `x=40` produced a `2.02:1` stereo level and `937 vs 553 Hz` spectral barrier.
2. **Central Starburst Fix in Chrome Inspection**: Early Chrome verification of `boundaryMode: 'open'` revealed that respawning every entrant at `(0.5, 0.5)` while retiring perimeter exits still carved a radial 5-spoke center rosette. Refactoring `spawnNextAnt` in `open` mode to immigrate along the four open perimeter edges (`±0.55 rad` chord entry, `260 ms` cadence) eliminated both center radiality and box-wall halos (`browser-cleavage-180s.png`, `02-boundary-and-cleavage-maps.png`).
3. **Renderer Contrast Fix**: Removing pixelated `imageSmoothingEnabled = false` blockiness and toning down wide magenta strain overlays restored readable mineral plates with etched dark fissure seams.
4. **Quantitative Pass-4 Bottleneck Discovery**: Pure-footstep `1.1–2.0 kHz` shard partials grew `+25–30 dB` over `300s` (`centroid 192.7 → 316.6 Hz`, `>400 Hz 0.19% → 14.21%`), yet broadband linear RMS softened `-3.37 dB` and `180s` centroid lingered near `279 Hz` because unmineralized soft grid cells (`4.558e-3` RMS at `280 Hz`) remain `+21 dB` louder under fixed momentum strike than sintered shards (`4.028e-4` at `1224 Hz`).

## Verification & Outcome

- `node --test tests/tectonic-crust.test.js`: **7 / 7 passing** after final source edits (`Worklet` sample-identical PCM parity `< 1e-6`, directional cleavage shards, deterministic open/reflective colonies, snapshot immutability).
- Production Chrome AudioWorklet check: **`99.88%` realtime** over `15.65s` continuous playback (`569,520` physics steps, `52,009` foot strikes, `0` quakes, `0` dropped/nonFinite/clipped).
- Full 27-run experiment suite + 5 fixed-scale PNG figures saved in [docs/ant/evidence/2026-12-02-cleavage-shards-exploration/](../evidence/2026-12-02-cleavage-shards-exploration/README.md).
- Verdict: Pass 3 validates directional cleavage, open-perimeter flow, piezo nomadism maintenance, and quiet-hold passivity, while pinpointing footstep contact-impedance coupling as the clear next single-link experiment for Pass 4.

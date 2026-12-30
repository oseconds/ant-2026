# ANT · Physical Audio Lab

> Repeated ant routes become material, and material becomes sound again.

ANT is an ongoing work of **simulation-driven generative art** by [0seconds](https://oseconds.github.io/). Autonomous bodies, environmental memory, material formation and vibration become conditions for one another in an artificial world. The aim is not to reproduce ant biology faithfully, but to discover forms, changes and sounds that emerge from invented rules.

[Explore the ANT project and its lineage](https://oseconds.github.io/ant) · [Research archive](https://oseconds.github.io/ant/studies)

<img src="docs/ant/evidence/2026-10-05-surface-plates/bornsurface-600s-max-natural-layers.png" width="760" alt="Frozen material layers from a natural 600-second ANT simulation">

*Repeated routes leave material that can outlive the bodies that formed it.*

## This repository

This public repository contains the foundational ANT implementation: contact, trail memory, material deposition, stratigraphy and physical audio, together with the original independent String, Circular Plate and Solid Sphere studies. The project has since developed other worlds and works; the portfolio archive documents the wider family. This repository's `main` is a particular historical and technical baseline, not a claim that every later investigation is merged here.

ANT는 현실을 그대로 재현하기 위한 시뮬레이션이 아니라, 세계 내부의 규칙과 시간이 시각·청각적 경험을 만들어 내는 제너레이티브 아트 프로젝트다. 이 저장소는 초기 물질·음향 기반과 그 연구 기록을 보존한다.

## How the world works

```text
autonomous movement → chemical memory / pheromone
                     → gait / foot contact
                     → mechanical memory / SurfaceField
                     → repeated routes → frozen Plates
                     → material stratigraphy → physical vibration / sound
                     → conditions for subsequent movement
```

- **Bodies:** equal ants, movement-driven tripod gait and shared local signals.
- **Material:** repeated chemical and mechanical trails can become frozen Plates; subsequent overlap creates stratification rather than simply increasing age.
- **Sound:** actual contact excites the exposed material; layered bodies couple mechanically. Long-lived material and short-lived vibration are distinct.
- **Time:** the persistent-world concept extends beyond an individual ant's lifetime. A world may remain or change even when no ants are present; see the design contract below for the distinction between intent and implementation.
- **Observation:** the separately tested social graph reads proximity without influencing movement or material formation.

<img src="docs/ant/evidence/2026-10-05-integrated-refinement/natural-run-03m20.png" width="760" alt="ANT integrated simulation after three minutes and twenty seconds">

## Run locally

Node.js 20+.

```bash
npm install
npm run dev
```

Open the local Vite URL. AudioWorklet requires localhost or HTTPS; enable audio explicitly through `Audio On`.

```bash
npm test
npm run build
npm run test:browser
```

The browser tests require the applicable Playwright browser. Dense 20–30-Plate real-time audio remains a documented limitation of this baseline.

## Research and evidence

| Study | Where to read |
| --- | --- |
| Current architecture, adopted decisions and research boundaries | [ANT documentation](docs/ant/README.md) |
| Persistent world, time and circulation | [World-model design contract](docs/ant/world-model.md) |
| Creative direction: discovery rather than reproduction | [2026-11-02 direction](docs/ant/daily/2026-11-02-generative-art-direction.md) |
| Motion, contact and material formation | [Gait evidence](docs/ant/evidence/2026-10-05-gait/README.md) · [Surface Plates](docs/ant/evidence/2026-10-05-surface-plates/README.md) |
| Material stratigraphy and acoustic behavior | [Stratigraphy runtime](docs/ant/evidence/2026-10-06-stratigraphy-runtime/README.md) |
| Read-only proximity and temporal topology | [Social graph](docs/ant/evidence/2026-10-07-social-graph/README.md) · [S2c comparison](docs/ant/evidence/2026-10-08-s2c-incremental-value/README.md) |
| Experiments and development history | [Daily logs](docs/ant/daily/README.md) · [Evidence packages](docs/ant/evidence/) |
| Reusable physical audio library | [Library documentation](docs/physical-audio-lab.md) |

The evidence distinguishes adopted behavior, exploratory branches and unresolved hypotheses; a branch experiment is not automatically a production feature.

## Source layout

```text
src/lib/agents/ant/  behavior, fields, material birth, observers
src/lib/audio/       audio engine and ANT bridges
src/lib/models/      String / Plate / Sphere
src/lib/renderers/   rendering from simulation snapshots
static/worklets/     physical audio DSP processors
tests/               behavioral contracts and regression tests
scripts/             browser, evidence and replay harnesses
docs/ant/            research history and evidence
```

The core library is framework-independent; the web application uses Vite, p5 and Web Audio. See [AGENTS.md](AGENTS.md) for repository guidance.

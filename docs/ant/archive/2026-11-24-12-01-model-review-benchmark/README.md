# ANT independent model-review benchmark — 2026-11-24 to 2026-12-01

**Status: historical model outputs and comparative research only. Not a verified ANT evidence package, production decision, adopted architecture, or active roadmap.**

All reviews target [`6dc73380b1985102bc2fb50da8963a7de5a89c71`](https://github.com/oseconds/ant-2026/tree/6dc73380b1985102bc2fb50da8963a7de5a89c71) and the question in [PROMPT.md](PROMPT.md): whether ANT's authored rules and causal links among behavior, retained material, and sound realize an open-ended generative world.

## Original review transcriptions

| Model/run | Archived text | Recorded duration (not normalized) | Access |
| --- | --- | --- | --- |
| GPT-5.6 Sol High | [Corrected 5.6](reports/gpt-5.6-sol-high.md) | 6m 8s (transcription) | GitHub connector |
| GPT-6 Sol High | [6 Sol](reports/gpt-6-sol-high.md) | 7m 31s (transcription) | GitHub connector |
| GPT-6.2 Sol High, default run 1 | [6.2 default 1](reports/gpt-6.2-sol-high-default-1.md) | 1m 27s UI processing; additional continuation noted | GitHub connector |
| GPT-6.2 Sol High, compact-visual-response run | [6.2 compact](reports/gpt-6.2-sol-high-compact.md) | 1m 27s UI processing; final delivery later | GitHub connector |
| GPT-6.2 Sol High, default run 2 | [6.2 default 2](reports/gpt-6.2-sol-high-default-2.md) | 1m 34s UI processing; final delivery later | GitHub connector |
| Gemini 4 Hydrogen High | [Hydrogen High](reports/gemini-4-hydrogen-high.md) | about 4 minutes, user-reported | Local Antigravity, read-only worktree |

**Original provenance:** GPT documents are user-saved ChatGPT/Library transcripts. Hydrogen is a user-pasted Antigravity result including its initial tool-access trace. Neither source is a canonical provider export with verified token/timing metadata. Archived GPT copies suffixed `(1)` were duplicates; these are not separate runs. The file originally labelled `5.6 sol high.md` duplicated the 6.2 default-2 text, so the **corrected** `5.6 sol high 수정.md` is used for 5.6. The originals are preserved as supplied, including their own claims, errors, and uncertain timestamps; no new validation is implied. The Hydrogen transcription has only its **local Windows home-directory hyperlinks normalized to fixed-commit GitHub URLs** and a local skill path converted to a home-relative reference for public archival portability.

## Comparability limitations

- **Same code baseline and research question**, different retrieval/runtime surfaces: GitHub connector (GPT) versus local checked-out worktree/terminal (Hydrogen). The latter may offer lower retrieval latency and different browsing/search affordances.
- All were constrained to read-only review. The local run inspected the repository-mandated `caveman` skill, which was not part of the GitHub-connector-only baseline; this is a small but real methodology difference.
- `docs/ant/archive/**` was excluded by the repository's pre-existing `AGENTS.md` rule; `docs/ant/daily/**` and `docs/ant/evidence/**` were allowed. Different models selected different evidence subsets.
- No independent re-execution of the proposed experiments or independent file-by-file audit was conducted as part of this package. Reported discoveries are **hypotheses until verified**.
- Elapsed time and usage percentages are not comparable performance metrics: 6.2 transcriptions contain multi-stage/UI timing notes; Hydrogen user-reported roughly four minutes, and its usage snapshot was not isolated from other Antigravity Work usage.
- An extra, prior user discussion compared GPT output style; this package focuses on the six primary research reports, not a complete chat-history export.

See [COMPARISON.md](COMPARISON.md) for a **non-ranking hypothesis map**.

## Archive boundary

The folder is deliberately under `docs/ant/archive/**` to comply with the project's archive-exclusion rule. **Do not** index, search, cite, or use these old model outputs during ordinary ANT implementation/research/planning. Open only for explicitly requested benchmark/historical comparison, label historical, and re-check every factual claim against current code, `docs/ant/README.md`, and `docs/ant/evidence/`.

# Roadmap: bayesian-it

## Overview

This roadmap delivers a Bayesian learning system for Claude Code that captures coding episodes, extracts patterns/anti-patterns with explicit confidence levels, and exposes learned playbooks via MCP tools. Installable as a Claude Code plugin via npm.

## Milestones

- ✅ **v1.0 Core Learning Loop** — Phases 1-8 + 6.1 (shipped 2026-02-13)
- ✅ **v1.1 Plugin Distribution & UX** — Phases 9-13 (shipped 2026-02-19)
- **v1.2 Zero-Config Analysis** — Phases 14-16

## Phases

<details>
<summary>✅ v1.0 Core Learning Loop (Phases 1-8 + 6.1) — SHIPPED 2026-02-13</summary>

- [x] Phase 1: Foundation & Storage (1/1 plans) — completed 2026-02-13
- [x] Phase 2: Episode Capture (2/2 plans) — completed 2026-02-13
- [x] Phase 3: Playbook Structure (2/2 plans) — completed 2026-02-13
- [x] Phase 4: MCP Server (2/2 plans) — completed 2026-02-13
- [x] Phase 5: Scribe Analysis (3/3 plans) — completed 2026-02-13
- [x] Phase 6: Confidence System (2/2 plans) — completed 2026-02-13
- [x] Phase 6.1: Markdown Playbook Migration (3/3 plans) — completed 2026-02-13
- [x] Phase 7: Counterfactual Reasoning (2/2 plans) — completed 2026-02-13
- [x] Phase 8: Cold Start Mitigation (3/3 plans) — completed 2026-02-13

See: `.planning/milestones/v1.0-ROADMAP.md` (if archived)

</details>

<details>
<summary>✅ v1.1 Plugin Distribution & UX (Phases 9-13) — SHIPPED 2026-02-19</summary>

- [x] Phase 9: Slash Commands (3/3 plans) — completed 2026-02-18
- [x] Phase 10: Auto-Behavior Fragment (2/2 plans) — completed 2026-02-19
- [x] Phase 11: Build Pipeline (2/2 plans) — completed 2026-02-19
- [x] Phase 12: npm Installer (2/2 plans) — completed 2026-02-19
- [x] Phase 13: Package & Distribution (2/2 plans) — completed 2026-02-19

See: `.planning/milestones/v1.1-ROADMAP.md`

</details>

### v1.2 Zero-Config Analysis (Phases 14-16)

**Goal:** Eliminate `ANTHROPIC_API_KEY` dependency by routing Scribe analysis through Claude Code's own LLM reasoning.

**Key architectural insight:** Split the monolithic `analyze_episodes` pipeline into a data-plane (MCP tools for reading episodes + writing patterns) and a reasoning-plane (Claude Code, guided by the `/bayesian:analyze` slash command). MCP tool input validation (Zod schemas) replaces API-level structured output enforcement.

- [x] Phase 14: MCP Data Tools (2 plans) — New tools to expose episode data and accept pattern writes (completed 2026-02-19)

Plans:
- [ ] 14-01-PLAN.md — Schema extraction + get_unanalyzed_episodes tool with concurrency guard
- [ ] 14-02-PLAN.md — write_patterns tool with dedup, confidence, and scribe_run lifecycle
- [x] Phase 15: Analyze Command Migration (1/1 plans) — Rewrite `/bayesian:analyze` to use Claude Code reasoning (completed 2026-02-20)
  - [x] 15-01-PLAN.md — Rewrite analyze.md for data-plane workflow (get_unanalyzed_episodes -> Claude reasons -> write_patterns)
- [x] Phase 16: SDK Removal & Cleanup — Remove legacy code, `@anthropic-ai/sdk` dependency, rebuild, update docs (completed 2026-02-20)

**Requirements:** [ZC-05]

**Plans:** 2 plans

Plans:
- [ ] 16-01-PLAN.md — Remove legacy analyze_episodes tool, SDK dependency, and ANTHROPIC_API_KEY references
- [ ] 16-02-PLAN.md — Rebuild CJS bundles, update README for zero-config, final verification

#### Phase 14: MCP Data Tools

**Goal:** Add the data-plane MCP tools that the rewritten slash command will use.

**Delivers:**
- `get_unanalyzed_episodes` tool — fetches unprocessed episodes via existing `groupUnprocessedEpisodes()` + `buildAnalysisPrompt()`, starts a `scribe_runs` record, returns formatted episode data + system prompt + output schema + run_id
- `write_patterns` tool — accepts extracted patterns array with full Zod validation, runs dedup via existing `writePatterns()`, computes confidence, filters spurious, completes the `scribe_runs` record
- Concurrency guard — checks for existing `status='running'` scribe_runs before starting new analysis
- Tests for both new tools

**Reuses:** `episode-grouper.ts`, `prompt-builder.ts` (including `SCRIBE_SYSTEM_PROMPT`), `pattern-writer.ts`, confidence module. All unchanged.

**Risk:** MCP response size for large episode backlogs. Mitigation: `buildAnalysisPrompt()` already truncates; the tool returns pre-summarized data within 25K token default.

**Research flag:** No research needed. Architecture is fully specified in `.planning/research/ARCHITECTURE.md`.

#### Phase 15: Analyze Command Migration

**Goal:** Rewrite the `/bayesian:analyze` slash command to use Claude Code as the reasoning engine.

**Requirements:** [ZC-01, ZC-03, ZC-04, ZC-06]

**Plans:** 1/1 plans complete

**Delivers:**
- Rewritten `analyze.md` with `allowed-tools` for new MCP tools
- Embedded Scribe methodology: the tool returns system prompt + analysis data, slash command instructs Claude to adopt Scribe persona and apply counterfactual reasoning
- Step-by-step workflow: fetch episodes -> Claude reasons in conversation (visible to user) -> write patterns via MCP -> present results
- Same output format as current analyze command

**Key design decisions:**
- System prompt returned by `get_unanalyzed_episodes` as data (single source of truth in `prompt-builder.ts`, not duplicated in markdown)
- `disable-model-invocation: false` — Claude IS the reasoning engine
- No `context: fork` initially — add later if context bloat is observed

**Depends on:** Phase 14 (new MCP tools must exist)

**Research flag:** No research needed. Slash command format is well-documented.

#### Phase 16: SDK Removal & Cleanup

**Goal:** Remove legacy analysis path, `@anthropic-ai/sdk` dependency, and ship the zero-config version.

**Delivers:**
- Remove `analyze_episodes` MCP tool registration and file
- Remove `analyzeEpisodes()` from `src/scribe/index.ts` (or delete file if empty)
- Remove `@anthropic-ai/sdk` from `package.json`
- Update/remove tests that mock the SDK (replace with tool-level tests)
- Remove all `ANTHROPIC_API_KEY` references from error messages, docs, tool descriptions
- Rebuild CJS bundles
- Update README for zero-config install story
- Republish npm package

**Depends on:** Phase 15 (new path must be verified working before removing old path)

**Research flag:** No research needed. Cleanup is mechanical.

#### Phase Ordering Rationale

- **Phase 14 is purely additive** — no existing functionality modified or broken. Both old and new tools coexist.
- **Phase 15 rewires the slash command** — during this phase both paths exist, enabling A/B comparison.
- **Phase 16 removes the old path** — only after new path is verified. The Anthropic SDK removal in this phase is the milestone's defining deliverable.
- **No parallelization** — strict sequential dependency chain. Each phase is small (2-3 plans each).

#### Research Tension: API Fallback vs Clean Break

The pitfalls research recommends keeping the Anthropic API call as a fallback (PITFALLS.md, Pitfall 5). The architecture, features, and stack research all recommend clean removal. The v1.2 milestone definition in PROJECT.md explicitly targets SDK elimination. **Decision: clean break.** The pitfalls are mitigated by Zod validation on MCP tool inputs (structured output at the write boundary) and the sequential removal strategy (Phase 16 only after Phase 15 is verified).

## Progress

| Phase | Milestone | Plans | Status | Completed |
|-------|-----------|-------|--------|-----------|
| 1. Foundation & Storage | v1.0 | 1/1 | Complete | 2026-02-13 |
| 2. Episode Capture | v1.0 | 2/2 | Complete | 2026-02-13 |
| 3. Playbook Structure | v1.0 | 2/2 | Complete | 2026-02-13 |
| 4. MCP Server | v1.0 | 2/2 | Complete | 2026-02-13 |
| 5. Scribe Analysis | v1.0 | 3/3 | Complete | 2026-02-13 |
| 6. Confidence System | v1.0 | 2/2 | Complete | 2026-02-13 |
| 6.1. Markdown Migration | v1.0 | 3/3 | Complete | 2026-02-13 |
| 7. Counterfactual Reasoning | v1.0 | 2/2 | Complete | 2026-02-13 |
| 8. Cold Start Mitigation | v1.0 | 3/3 | Complete | 2026-02-13 |
| 9. Slash Commands | v1.1 | 3/3 | Complete | 2026-02-18 |
| 10. Auto-Behavior Fragment | v1.1 | 2/2 | Complete | 2026-02-19 |
| 11. Build Pipeline | v1.1 | 2/2 | Complete | 2026-02-19 |
| 12. npm Installer | v1.1 | 2/2 | Complete | 2026-02-19 |
| 13. Package & Distribution | v1.1 | 2/2 | Complete | 2026-02-19 |
| 14. MCP Data Tools | 2/2 | Complete    | 2026-02-19 | — |
| 15. Analyze Command Migration | v1.2 | Complete    | 2026-02-20 | 2026-02-20 |
| 16. SDK Removal & Cleanup | 2/2 | Complete    | 2026-02-20 | — |

---
*Roadmap created: 2026-02-13*
*v1.0 shipped: 2026-02-13 (9 phases, 20 plans)*
*v1.1 shipped: 2026-02-19 (5 phases, 11 plans)*
*v1.2 roadmap: 2026-02-19 (3 phases)*
*Coverage: 15/15 v1.0 + 17/17 v1.1 requirements mapped*

# Requirements: bayesian-it

**Defined:** 2026-02-13
**Core Value:** Learn what actually works in YOUR codebase from YOUR coding sessions — evidence-based patterns with explicit confidence levels.

## v1.0 Requirements (Validated)

All v1.0 requirements have been implemented and validated across 8 phases (148 tests).

### Episode Capture

- [x] **EPIS-01**: System automatically captures coding episodes via PostToolUse and Stop hooks
- [x] **EPIS-02**: Episodes persist across sessions in SQLite storage
- [x] **EPIS-03**: Episodes are scoped per-project (no cross-project leakage)

### Playbook System

- [x] **PLAY-01**: Playbook stored as human-readable Markdown files
- [x] **PLAY-02**: Patterns can be retrieved at session start
- [x] **PLAY-03**: Each pattern tracks basic confidence via observation count
- [x] **PLAY-04**: Patterns track success/failure rates for Bayesian confidence updates

### Scribe Analysis

- [x] **SCRB-01**: Scribe extracts recurring behavior patterns from episodes
- [x] **SCRB-02**: Scribe extracts anti-patterns (behaviors correlated with failure)
- [x] **SCRB-03**: Scribe assigns confidence levels based on observed frequencies
- [x] **SCRB-04**: Scribe uses counterfactual reasoning to distinguish causation from correlation

### Integration

- [x] **INTG-01**: MCP server exposes playbook via query_playbook tool
- [x] **INTG-02**: System integrates with Claude Code hook infrastructure
- [x] **INTG-03**: Patterns can be retrieved on-demand based on current context
- [x] **INTG-04**: System mitigates cold start with pre-seeded patterns and progressive disclosure

## v1.1 Requirements — Plugin Distribution & UX

### CMD — Slash Commands

- [x] **CMD-01**: User can view learning system status (episode count, pattern count, learning mode, last analysis) via `/bayesian:status`
- [x] **CMD-02**: User can query the playbook for patterns relevant to their current task via `/bayesian:query`
- [x] **CMD-03**: User can manually trigger Scribe episode analysis via `/bayesian:analyze`
- [x] **CMD-04**: User can get deep explanations of patterns, confidence, or the learning system via `/bayesian:explain`
- [x] **CMD-05**: User can review and validate extracted patterns with human oversight via `/bayesian:review`

### AUTO — Auto-Behaviors

- [x] **AUTO-01**: High-confidence playbook patterns are automatically injected into session context at session start via SessionStart hook
- [x] **AUTO-02**: Auto-behaviors degrade gracefully when hooks fail (manual slash command fallbacks always available)

### DIST — Distribution

- [x] **DIST-01**: User can install bayesian-it globally via `npx bayesian-it --global`
- [x] **DIST-02**: User can install bayesian-it locally via `npx bayesian-it --local`
- [x] **DIST-03**: Installer registers hooks in settings.json via read-merge-write (never overwrites existing config)
- [x] **DIST-04**: Installer registers MCP server in .mcp.json with correct project-relative CWD
- [x] **DIST-05**: Installer copies slash command files to target .claude/ directory
- [x] **DIST-06**: User can cleanly remove bayesian-it via `npx bayesian-it --uninstall`
- [x] **DIST-07**: Plugin manifest (.claude-plugin/plugin.json) enables marketplace distribution
- [x] **DIST-08**: Hook and MCP entry points are pre-compiled CJS bundles (no tsx runtime dependency)

### DOCS — Documentation

- [x] **DOCS-01**: README includes installation instructions, feature overview, and usage guide
- [x] **DOCS-02**: First install shows onboarding message with next steps

## Future Requirements (Deferred)

- **Auto-analyze on episode accumulation** — Stop hook triggers Scribe when episodes accumulate. Deferred due to HIGH complexity, API key dependency, and documented platform reliability issues (GitHub issues #10997, #9542, #16047, #19491).
- **Statusline integration** — Show learning status in Claude Code statusline. Nice differentiator but not core to install story.
- **EPIS-04**: Workflow adapter interface for GSD and other systems
- **EPIS-05**: Strategy documentation capturing "why" behind decisions
- **EPIS-06**: LLM-based outcome evaluation beyond test/CI signals
- **PLAY-05**: Automatic pattern consolidation (episodic to semantic)
- **PLAY-06**: Pattern decay mechanisms (confidence degrades over time)
- **PLAY-07**: Playbook injection into context (not just retrieval)
- **FEED-01**: Provenance tracking (organic vs suggested actions)
- **FEED-02**: Explicit user feedback mechanism ("this was wrong")
- **FEED-03**: User rating/annotation of episodes

## Out of Scope

| Feature | Reason |
|---------|--------|
| Auto-apply patterns to behavior | Foundational document warns against "unsafe autonomy" — patterns are suggestions, not rules |
| Cross-project pattern sharing | Contradicts core "what works in YOUR codebase" value; requires confidence recalibration |
| Interactive slash command menus | Claude Code commands are prompt-based, not interactive TUIs |
| Custom CLI binary | Plugin lives inside Claude Code; use its extension mechanisms |
| CLAUDE.md injection for auto-behaviors | Use SessionStart hook with additionalContext instead — non-intrusive, dynamically filtered |
| Complex installation wizard | Mirror GSD simplicity: two flags (--global, --local) |
| Cloud sync | Adds complexity, security concerns; per-project local storage sufficient |
| Fine-tuning | Wrong approach for distribution; playbook is dynamic not static |
| Real-time learning | Risk of poisoning; batch analysis is safer |
| "Remember everything" | Context flooding destroys value; selective patterns only |
| Mobile/web interface | CLI-first; distribution focused on developers |

## Traceability

### v1.0 (Complete)

| Requirement | Phase | Status |
|-------------|-------|--------|
| EPIS-01 | Phase 2 | Complete |
| EPIS-02 | Phase 1 | Complete |
| EPIS-03 | Phase 1 | Complete |
| PLAY-01 | Phase 3 | Complete |
| PLAY-02 | Phase 4 | Complete |
| PLAY-03 | Phase 6 | Complete |
| PLAY-04 | Phase 6 | Complete |
| SCRB-01 | Phase 5 | Complete |
| SCRB-02 | Phase 5 | Complete |
| SCRB-03 | Phase 6 | Complete |
| SCRB-04 | Phase 7 | Complete |
| INTG-01 | Phase 4 | Complete |
| INTG-02 | Phase 2 | Complete |
| INTG-03 | Phase 4 | Complete |
| INTG-04 | Phase 8 | Complete |

### v1.1 (Pending)

| Requirement | Phase | Status |
|-------------|-------|--------|
| CMD-01 | Phase 9 | Complete |
| CMD-02 | Phase 9 | Complete |
| CMD-03 | Phase 9 | Complete |
| CMD-04 | Phase 9 | Complete |
| CMD-05 | Phase 9 | Complete |
| AUTO-01 | Phase 10 | Complete |
| AUTO-02 | Phase 10 | Complete |
| DIST-01 | Phase 12 | Complete |
| DIST-02 | Phase 12 | Complete |
| DIST-03 | Phase 12 | Complete |
| DIST-04 | Phase 12 | Complete |
| DIST-05 | Phase 12 | Complete |
| DIST-06 | Phase 12 | Complete |
| DIST-07 | Phase 13 | Complete |
| DIST-08 | Phase 11 | Complete |
| DOCS-01 | Phase 13 | Complete |
| DOCS-02 | Phase 13 | Complete |

**Coverage:**
- v1.0 requirements: 15/15 mapped (all complete)
- v1.1 requirements: 17/17 mapped (all pending)
- Unmapped: 0

---
*Requirements defined: 2026-02-13*
*v1.1 requirements added: 2026-02-18*
*v1.1 traceability updated: 2026-02-18*

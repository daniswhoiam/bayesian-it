# Requirements: bayesian-it

**Defined:** 2026-02-13
**Core Value:** Learn what actually works in YOUR codebase from YOUR coding sessions — evidence-based patterns with explicit confidence levels.

## v1 Requirements

Requirements for initial release. Each maps to roadmap phases.

### Episode Capture

- [ ] **EPIS-01**: System automatically captures coding episodes via PostToolUse and Stop hooks
- [ ] **EPIS-02**: Episodes persist across sessions in SQLite/JSONL storage
- [ ] **EPIS-03**: Episodes are scoped per-project (no cross-project leakage)

### Playbook System

- [ ] **PLAY-01**: Playbook stored as human-readable Markdown files
- [ ] **PLAY-02**: Patterns can be retrieved at session start
- [ ] **PLAY-03**: Each pattern tracks basic confidence via observation count
- [ ] **PLAY-04**: Patterns track success/failure rates for Bayesian confidence updates

### Scribe Analysis

- [ ] **SCRB-01**: Scribe extracts recurring behavior patterns from episodes
- [ ] **SCRB-02**: Scribe extracts anti-patterns (behaviors correlated with failure)
- [ ] **SCRB-03**: Scribe assigns confidence levels based on observed frequencies
- [ ] **SCRB-04**: Scribe uses counterfactual reasoning to distinguish causation from correlation

### Integration

- [ ] **INTG-01**: MCP server exposes playbook via query_playbook tool
- [ ] **INTG-02**: System integrates with Claude Code hook infrastructure
- [ ] **INTG-03**: Patterns can be retrieved on-demand based on current context
- [ ] **INTG-04**: System mitigates cold start with pre-seeded patterns and progressive disclosure

## v2 Requirements

Deferred to future release. Tracked but not in current roadmap.

### Episode Enhancement

- **EPIS-04**: Workflow adapter interface for GSD and other systems
- **EPIS-05**: Strategy documentation capturing "why" behind decisions
- **EPIS-06**: LLM-based outcome evaluation beyond test/CI signals

### Playbook Enhancement

- **PLAY-05**: Automatic pattern consolidation (episodic to semantic)
- **PLAY-06**: Pattern decay mechanisms (confidence degrades over time)
- **PLAY-07**: Playbook injection into context (not just retrieval)

### Feedback System

- **FEED-01**: Provenance tracking (organic vs suggested actions)
- **FEED-02**: Explicit user feedback mechanism ("this was wrong")
- **FEED-03**: User rating/annotation of episodes

## Out of Scope

Explicitly excluded. Documented to prevent scope creep.

| Feature | Reason |
|---------|--------|
| Cross-project learning | Violates "YOUR codebase" core value; patterns are context-specific |
| Cloud sync | Adds complexity, security concerns; per-project local storage sufficient |
| Fine-tuning | Wrong approach for distribution; playbook is dynamic not static |
| Real-time learning | Risk of poisoning; batch analysis is safer |
| "Remember everything" | Context flooding destroys value; selective patterns only |
| Mobile/web interface | CLI-first; distribution focused on developers |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| EPIS-01 | Phase 2 | Pending |
| EPIS-02 | Phase 1 | Pending |
| EPIS-03 | Phase 1 | Pending |
| PLAY-01 | Phase 3 | Pending |
| PLAY-02 | Phase 4 | Pending |
| PLAY-03 | Phase 6 | Pending |
| PLAY-04 | Phase 6 | Pending |
| SCRB-01 | Phase 5 | Pending |
| SCRB-02 | Phase 5 | Pending |
| SCRB-03 | Phase 6 | Pending |
| SCRB-04 | Phase 7 | Pending |
| INTG-01 | Phase 4 | Pending |
| INTG-02 | Phase 2 | Pending |
| INTG-03 | Phase 4 | Pending |
| INTG-04 | Phase 8 | Pending |

**Coverage:**
- v1 requirements: 15 total
- Mapped to phases: 15
- Unmapped: 0

---
*Requirements defined: 2026-02-13*
*Last updated: 2026-02-13 after roadmap creation*

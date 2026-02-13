# Roadmap: bayesian-it

## Overview

This roadmap delivers a Bayesian learning system for Claude Code that captures coding episodes, extracts patterns/anti-patterns with explicit confidence levels, and exposes learned playbooks via MCP tools. The build starts with foundational storage, progresses through episode capture and playbook structure, then layers on the MCP server, Scribe analysis engine, confidence tracking, counterfactual reasoning, and cold start mitigation. Each phase delivers a coherent, verifiable capability that builds toward the full learning loop.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [x] **Phase 1: Foundation & Storage** - Per-project episode storage with SQLite/JSONL
- [x] **Phase 2: Episode Capture** - Automatic episode capture via Claude Code hooks
- [x] **Phase 3: Playbook Structure** - Agent-optimized structured playbook format
- [x] **Phase 4: MCP Server** - Expose playbook via query_playbook tool
- [x] **Phase 5: Scribe Analysis** - Pattern and anti-pattern extraction from episodes
- [x] **Phase 6: Confidence System** - Bayesian confidence tracking and updates
- [x] **Phase 7: Counterfactual Reasoning** - Distinguish causation from correlation
- [x] **Phase 8: Cold Start Mitigation** - Pre-seeded patterns and progressive disclosure

## Phase Details

### Phase 1: Foundation & Storage
**Goal**: Episodes persist across sessions in per-project storage
**Depends on**: Nothing (first phase)
**Requirements**: EPIS-02, EPIS-03
**Success Criteria** (what must be TRUE):
  1. Episode data persists after Claude Code session ends
  2. Episodes are stored in a project-specific location (.bayesian/)
  3. Different projects have isolated episode storage (no cross-project data)
  4. Storage format is human-inspectable (SQLite/JSONL readable with standard tools)
**Plans**: 1 plan

Plans:
- [x] 01-01-PLAN.md — Episode storage foundation (TypeScript project, Zod schemas, SQLite EpisodeStore)

### Phase 2: Episode Capture
**Goal**: System automatically captures coding episodes during Claude Code sessions
**Depends on**: Phase 1
**Requirements**: EPIS-01, INTG-02
**Success Criteria** (what must be TRUE):
  1. PostToolUse hook fires and records episode data
  2. Stop hook fires and finalizes episode when session ends
  3. Hooks do not noticeably slow down Claude Code operation
  4. Episodes contain task context, tool calls, and outcome signals
**Plans**: 2 plans

Plans:
- [x] 02-01-PLAN.md — Core capture logic with TDD (hook input types, capturePostToolUse, captureStop, unit tests)
- [x] 02-02-PLAN.md — Hook entry point and plugin configuration (stdin reader, hooks.json registration)

### Phase 3: Playbook Structure
**Goal**: Playbook exists as agent-optimized structured storage for efficient pattern retrieval
**Depends on**: Phase 1
**Requirements**: PLAY-01
**Success Criteria** (what must be TRUE):
  1. Playbook storage exists in .bayesian/ (SQLite table or structured JSON)
  2. Patterns are queryable by type, context, and confidence level
  3. Pattern entries have consistent schema (pattern, context, confidence, metadata)
  4. Agent can retrieve relevant patterns in a single query without parsing overhead
**Plans**: 2 plans

Plans:
- [x] 03-01-PLAN.md — Pattern types, Zod schemas, and PlaybookStore TDD implementation
- [x] 03-02-PLAN.md — Schema migration (v1->v2) and PlaybookStore integration into storage barrel

### Phase 4: MCP Server
**Goal**: Claude can query playbook patterns via MCP tool
**Depends on**: Phase 3
**Requirements**: INTG-01, PLAY-02, INTG-03
**Success Criteria** (what must be TRUE):
  1. MCP server starts and registers with Claude Code
  2. query_playbook tool appears in Claude's available tools
  3. Claude can retrieve patterns at session start
  4. Claude can request patterns relevant to current context
  5. Patterns returned include confidence information
**Plans**: 2 plans

Plans:
- [x] 04-01-PLAN.md — query_playbook MCP tool TDD implementation (tool registration, InMemoryTransport tests)
- [x] 04-02-PLAN.md — MCP server entry point and .mcp.json registration (stdio transport, graceful DB handling)

### Phase 5: Scribe Analysis
**Goal**: System extracts patterns and anti-patterns from accumulated episodes
**Depends on**: Phase 2, Phase 3
**Requirements**: SCRB-01, SCRB-02
**Success Criteria** (what must be TRUE):
  1. Scribe process can be triggered to analyze episodes
  2. Recurring successful behaviors are extracted as patterns
  3. Behaviors correlated with failure are extracted as anti-patterns
  4. Extracted patterns are written to playbook in structured format
**Plans**: 3 plans

Plans:
- [x] 05-01-PLAN.md — Scribe types, schema v3 migration (scribe_runs table), episode grouper TDD
- [x] 05-02-PLAN.md — Prompt builder and pattern writer TDD (analysis prompt construction, deduplication)
- [x] 05-03-PLAN.md — analyzeEpisodes pipeline, analyze_episodes MCP tool, server update

### Phase 6: Confidence System
**Goal**: Patterns track observation counts and success/failure rates
**Depends on**: Phase 5
**Requirements**: PLAY-03, PLAY-04, SCRB-03
**Success Criteria** (what must be TRUE):
  1. Each pattern tracks number of times observed
  2. Each pattern tracks success and failure counts
  3. Confidence level is calculated from observation data (not LLM-guessed)
  4. Confidence updates when new evidence arrives (Bayesian update)
  5. Query results are sorted/filtered by confidence
**Plans**: 2 plans

Plans:
- [x] 06-01-PLAN.md — Confidence module TDD (Wilson score, thresholds, computeConfidence, types)
- [x] 06-02-PLAN.md — Integration into pattern-writer pipeline and recalculateAll utility

### Phase 06.1: Markdown Playbook Migration (INSERTED)

**Goal:** Replace SQLite-backed PlaybookStore with Markdown file-backed implementation while preserving the PlaybookStore interface contract
**Depends on:** Phase 6
**Requirements:** PLAY-01
**Success Criteria** (what must be TRUE):
  1. Patterns are stored as individual Markdown files with YAML frontmatter in .bayesian/playbook/
  2. PlaybookStore interface (8 methods) works identically with the new backend
  3. All existing consumers (pattern-writer, confidence, MCP tools, scribe) work without modification
  4. SQLite patterns table is no longer created for new databases (existing tables retained)
  5. Full test suite passes with zero regressions
**Plans:** 3 plans

Plans:
- [x] 06.1-01-PLAN.md — Markdown serialization TDD (gray-matter, patternToMarkdown/markdownToPattern)
- [x] 06.1-02-PLAN.md — createMarkdownPlaybookStore TDD (full PlaybookStore implementation, file-backed)
- [x] 06.1-03-PLAN.md — Wiring (createStorage return type, MCP server, integration tests, schema v4)

### Phase 7: Counterfactual Reasoning
**Goal**: Scribe distinguishes causation from correlation in pattern extraction
**Depends on**: Phase 5
**Requirements**: SCRB-04
**Success Criteria** (what must be TRUE):
  1. Scribe prompts include counterfactual questions ("would outcome differ without this action")
  2. Patterns marked with causation confidence (not just correlation)
  3. Spurious patterns are filtered or flagged before playbook inclusion
**Plans**: 2 plans

Plans:
- [x] 07-01-PLAN.md — Causation types, spurious filtering logic, and pattern-writer extension (TDD)
- [x] 07-02-PLAN.md — Counterfactual prompt augmentation, LLM schema extension, and MCP query causation filter

### Phase 8: Cold Start Mitigation
**Goal**: New users get value before the system has learned from their sessions
**Depends on**: Phase 4, Phase 6
**Requirements**: INTG-04
**Success Criteria** (what must be TRUE):
  1. Fresh install includes pre-seeded patterns for common languages/frameworks
  2. System communicates "learning mode" status to user
  3. Patterns are surfaced progressively (only after 3+ confirming observations)
  4. Pre-seeded patterns are clearly distinguished from learned patterns
**Plans**: 3 plans

Plans:
- [x] 08-01-PLAN.md — Seed catalog and seeding mechanism (TDD)
- [x] 08-02-PLAN.md — Source provenance tagging in pattern-writer
- [x] 08-03-PLAN.md — MCP tool learning status, source field, and server seeding integration

## Progress

**Execution Order:**
Phases execute in numeric order: 1 -> 2 -> 3 -> 4 -> 5 -> 6 -> 7 -> 8

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Foundation & Storage | 1/1 | ✓ Complete | 2026-02-13 |
| 2. Episode Capture | 2/2 | ✓ Complete | 2026-02-13 |
| 3. Playbook Structure | 2/2 | ✓ Complete | 2026-02-13 |
| 4. MCP Server | 2/2 | ✓ Complete | 2026-02-13 |
| 5. Scribe Analysis | 3/3 | ✓ Complete | 2026-02-13 |
| 6. Confidence System | 2/2 | ✓ Complete | 2026-02-13 |
| 6.1. Markdown Playbook Migration | 3/3 | ✓ Complete | 2026-02-13 |
| 7. Counterfactual Reasoning | 2/2 | ✓ Complete | 2026-02-13 |
| 8. Cold Start Mitigation | 3/3 | ✓ Complete | 2026-02-13 |

---
*Roadmap created: 2026-02-13*
*Depth: comprehensive*
*Coverage: 15/15 v1 requirements mapped*

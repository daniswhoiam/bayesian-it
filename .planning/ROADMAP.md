# Roadmap: bayesian-it

## Overview

This roadmap delivers a Bayesian learning system for Claude Code that captures coding episodes, extracts patterns/anti-patterns with explicit confidence levels, and exposes learned playbooks via MCP tools. The build starts with foundational storage, progresses through episode capture and playbook structure, then layers on the MCP server, Scribe analysis engine, confidence tracking, counterfactual reasoning, and cold start mitigation. Each phase delivers a coherent, verifiable capability that builds toward the full learning loop.

## Milestones

- :white_check_mark: **v1.0 Core Learning Loop** - Phases 1-8 + 6.1 (shipped 2026-02-13)
- :white_check_mark: **v1.1 Plugin Distribution & UX** - Phases 9-13 (shipped 2026-02-19)

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

<details>
<summary>v1.0 Core Learning Loop (Phases 1-8 + 6.1) - SHIPPED 2026-02-13</summary>

- [x] **Phase 1: Foundation & Storage** - Per-project episode storage with SQLite/JSONL
- [x] **Phase 2: Episode Capture** - Automatic episode capture via Claude Code hooks
- [x] **Phase 3: Playbook Structure** - Agent-optimized structured playbook format
- [x] **Phase 4: MCP Server** - Expose playbook via query_playbook tool
- [x] **Phase 5: Scribe Analysis** - Pattern and anti-pattern extraction from episodes
- [x] **Phase 6: Confidence System** - Bayesian confidence tracking and updates
- [x] **Phase 6.1: Markdown Playbook Migration** - Replace SQLite playbook with Markdown files (INSERTED)
- [x] **Phase 7: Counterfactual Reasoning** - Distinguish causation from correlation
- [x] **Phase 8: Cold Start Mitigation** - Pre-seeded patterns and progressive disclosure

</details>

### v1.1 Plugin Distribution & UX (Phases 9-13)

- [x] **Phase 9: Slash Commands** - Five user-facing commands wrapping existing MCP tools (completed 2026-02-18)
- [x] **Phase 10: Auto-Behavior Fragment** - Session-start playbook injection via CLAUDE.md (completed 2026-02-19)
- [x] **Phase 11: Build Pipeline** - Pre-compiled CJS bundles eliminating tsx runtime dependency (completed 2026-02-19)
- [x] **Phase 12: npm Installer** - Global/local installation with hooks and MCP auto-registration (completed 2026-02-19)
- [x] **Phase 13: Package & Distribution** - Plugin manifest, documentation, and npm publishing (completed 2026-02-19)

## Phase Details

<details>
<summary>v1.0 Core Learning Loop (Phases 1-8 + 6.1) - SHIPPED 2026-02-13</summary>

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

</details>

### Phase 9: Slash Commands
**Goal**: Users can interact with the learning system through discoverable slash commands
**Depends on**: Nothing (v1.0 MCP tools already exist; commands are pure Markdown wrappers)
**Requirements**: CMD-01, CMD-02, CMD-03, CMD-04, CMD-05
**Success Criteria** (what must be TRUE):
  1. User can type `/bayesian:status` and see episode count, pattern count, learning mode, and last analysis timestamp
  2. User can type `/bayesian:query` with a task description and receive relevant playbook patterns for their current work
  3. User can type `/bayesian:analyze` and trigger Scribe analysis of accumulated episodes
  4. User can type `/bayesian:explain` and get a deep explanation of a specific pattern, confidence score, or how the learning system works
  5. User can type `/bayesian:review` and interactively validate or reject extracted patterns with human oversight
**Plans**: 3 plans

Plans:
- [x] 09-01-PLAN.md — New MCP tools: update_pattern (review persistence) and get_status (dashboard data)
- [ ] 09-02-PLAN.md — Slash commands: /bayesian:status, /bayesian:query, /bayesian:analyze
- [ ] 09-03-PLAN.md — Slash commands: /bayesian:explain, /bayesian:review

### Phase 10: Auto-Behavior Fragment
**Goal**: The learning system delivers value without any user action at session start
**Depends on**: Nothing (pure content; can run in parallel with Phase 9)
**Requirements**: AUTO-01, AUTO-02
**Success Criteria** (what must be TRUE):
  1. When a Claude Code session starts in a project with bayesian-it installed, high-confidence patterns are automatically queried and incorporated into the session context
  2. If the SessionStart hook or auto-query fails, the system degrades silently and all functionality remains available via manual slash commands
  3. The auto-injected context does not flood the conversation -- only high-confidence patterns are included, keeping the fragment under 500 characters of instructions
**Plans**: 2 plans

Plans:
- [ ] 10-01-PLAN.md — Core session-start injection logic with TDD (buildSessionContext, confidence-to-authority framing, budget enforcement)
- [ ] 10-02-PLAN.md — Hook entry point, hooks.json registration, and static CLAUDE.md awareness fragment

### Phase 11: Build Pipeline
**Goal**: Hook and MCP entry points are self-contained executables with fast startup
**Depends on**: Phase 9, Phase 10 (needs command files and CLAUDE.md fragment to include in build artifacts)
**Requirements**: DIST-08
**Success Criteria** (what must be TRUE):
  1. `hooks/dist/capture-episode.cjs` executes with `node` directly (no tsx dependency) and captures episodes identically to the current tsx-based hook
  2. `dist/mcp/index.cjs` starts the MCP server with `node` directly and all MCP tools (query_playbook, analyze_episodes) work identically
  3. `npm pack --dry-run` shows only intended distribution files (no .planning/, .claude/, .bayesian/, or other internal files)
  4. Hook startup time is under 100ms (vs current ~500ms with tsx)
**Plans**: 2 plans

Plans:
- [ ] 11-01-PLAN.md — esbuild build script, npm scripts, and package.json files whitelist
- [ ] 11-02-PLAN.md — Wire hooks.json and .mcp.json to CJS bundles, verify correctness and startup performance

### Phase 12: npm Installer
**Goal**: Users can install and uninstall bayesian-it with a single command
**Depends on**: Phase 9, Phase 10, Phase 11 (installer copies all built artifacts)
**Requirements**: DIST-01, DIST-02, DIST-03, DIST-04, DIST-05, DIST-06
**Success Criteria** (what must be TRUE):
  1. Running `npx bayesian-it --global` installs hooks, MCP server, commands, and CLAUDE.md fragment to the global Claude Code configuration
  2. Running `npx bayesian-it --local` installs hooks, MCP server, commands, and CLAUDE.md fragment to the current project
  3. Installer appends hook entries to existing settings.json without overwriting other plugins' hooks (read-merge-write)
  4. Installer registers MCP server in .mcp.json with correct project-relative CWD (`${CLAUDE_PROJECT_DIR}`)
  5. Running the installer a second time produces an identical configuration (idempotent)
  6. Running `npx bayesian-it --uninstall` cleanly removes all bayesian-it entries from settings.json, .mcp.json, and CLAUDE.md without affecting other plugins
**Plans**: 2 plans

Plans:
- [ ] 12-01-PLAN.md — Core installer script (bin/install.js) with --global and --local install, settings.json merge, MCP registration, CLAUDE.md injection
- [ ] 12-02-PLAN.md — Uninstall handler and end-to-end verification of install/uninstall flows

### Phase 13: Package & Distribution
**Goal**: bayesian-it is a published npm package that users can discover, install, and start using immediately
**Depends on**: Phase 12 (installer must be complete and tested)
**Requirements**: DIST-07, DOCS-01, DOCS-02
**Success Criteria** (what must be TRUE):
  1. `.claude-plugin/plugin.json` manifest exists with correct metadata, enabling future marketplace distribution
  2. README includes installation instructions (`npx bayesian-it --global`), feature overview (what it learns, how), and usage guide (all 5 commands documented)
  3. First-time install displays an onboarding message explaining what bayesian-it does and suggesting next steps (try `/bayesian:status`, start coding to capture episodes)
**Plans**: 2 plans

Plans:
- [x] 13-01-PLAN.md — Package metadata, plugin manifest, LICENSE, installer onboarding message
- [x] 13-02-PLAN.md — README rewrite for npm consumers, npm pack verification

## Progress

**Execution Order:**
Phases execute in numeric order. Phases 9 and 10 can run in parallel (both pure Markdown content). Phase 11 can start in parallel with 9-10 (build config only).

| Phase | Milestone | Plans Complete | Status | Completed |
|-------|-----------|----------------|--------|-----------|
| 1. Foundation & Storage | v1.0 | 1/1 | Complete | 2026-02-13 |
| 2. Episode Capture | v1.0 | 2/2 | Complete | 2026-02-13 |
| 3. Playbook Structure | v1.0 | 2/2 | Complete | 2026-02-13 |
| 4. MCP Server | v1.0 | 2/2 | Complete | 2026-02-13 |
| 5. Scribe Analysis | v1.0 | 3/3 | Complete | 2026-02-13 |
| 6. Confidence System | v1.0 | 2/2 | Complete | 2026-02-13 |
| 6.1. Markdown Playbook Migration | v1.0 | 3/3 | Complete | 2026-02-13 |
| 7. Counterfactual Reasoning | v1.0 | 2/2 | Complete | 2026-02-13 |
| 8. Cold Start Mitigation | v1.0 | 3/3 | Complete | 2026-02-13 |
| 9. Slash Commands | v1.1 | Complete    | 2026-02-18 | - |
| 10. Auto-Behavior Fragment | 2/2 | Complete    | 2026-02-19 | - |
| 11. Build Pipeline | 2/2 | Complete    | 2026-02-19 | - |
| 12. npm Installer | 2/2 | Complete    | 2026-02-19 | - |
| 13. Package & Distribution | 2/2 | Complete    | 2026-02-19 | - |

---
*Roadmap created: 2026-02-13*
*v1.1 phases added: 2026-02-18*
*Depth: comprehensive*
*Coverage: 15/15 v1.0 requirements mapped, 17/17 v1.1 requirements mapped*

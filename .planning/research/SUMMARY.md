# Project Research Summary

**Project:** Bayesian-IT (Bayesian Learning System for Agentic Coding)
**Domain:** Claude Code Plugin with Learning/Memory System
**Researched:** 2026-02-13
**Confidence:** MEDIUM

## Executive Summary

Building a Bayesian learning system for Claude Code requires creating a plugin that captures coding episodes via hooks, stores patterns in human-readable Markdown, and exposes learned playbooks through an MCP server. The domain is emerging (no established solutions), but the underlying components—Claude Code plugins, MCP servers, and file-based storage—are well-documented. The core value proposition is explicit confidence tracking that distinguishes "worked once" from "always works," which no existing tool provides.

The recommended approach is a phased build starting with foundational storage and episode capture, followed by basic MCP tooling, then the Scribe analysis engine for pattern extraction. The architecture uses event sourcing for episodes (append-only JSONL), lazy-loaded MCP server, and a workflow adapter pattern to support GSD integration without coupling to it. Hooks must be fast and minimal (write and exit); analysis happens asynchronously in the Scribe process.

The most critical risks are: (1) spurious pattern extraction—learning correlations instead of causation, (2) context window poisoning as playbooks grow, and (3) confidence miscalibration leading to overconfident bad advice. All three must be addressed in Phase 1-2 architecture decisions, not retrofitted later. Additionally, cold start bootstrapping failure is a significant UX risk—users will abandon if the system provides no value for weeks.

## Key Findings

### Recommended Stack

The stack centers on TypeScript/Node.js 22 LTS, which is required by the Claude Code plugin system. Core dependencies are the MCP TypeScript SDK (v1.26.x) for tool exposure, Claude Agent SDK (v0.2.x) for LLM-powered analysis, and Zod 4.x for schema validation. Storage uses better-sqlite3 for episodes (ACID guarantees, fast sync writes for hooks) and Markdown files for playbooks (human-readable, version-controllable).

**Core technologies:**
- **Node.js 22 LTS / TypeScript 5.5+**: Runtime requirement for Claude Code plugins and MCP SDK type inference
- **@modelcontextprotocol/sdk 1.26.x**: Official SDK for MCP server implementation with Zod-based tool definitions
- **@anthropic-ai/claude-agent-sdk 0.2.x**: LLM analysis for pattern extraction and playbook generation
- **better-sqlite3 11.x**: Synchronous SQLite for fast episode writes in hooks; ACID guarantees prevent data loss
- **tsx**: TypeScript execution for hooks without compilation overhead

### Expected Features

**Must have (table stakes):**
- Episode capture with task/strategy/outcome schema
- Cross-session persistence (learnings survive restarts)
- Codebase scoping (project isolation)
- Human-readable storage (Markdown)
- Pattern retrieval at session start
- Basic confidence tracking (observation count)

**Should have (differentiators):**
- Bayesian confidence levels (full implementation with success/failure tracking)
- Anti-pattern extraction (not just what worked, but what failed)
- Playbook generation (actionable guidance, not memory dump)
- Strategy documentation (capture the "why" not just the "what")

**Defer (v2+):**
- Automatic pattern consolidation (episodic to semantic)
- Feedback loop integration (outcome-based confidence updates)
- Pattern decay mechanisms
- Uncertainty quantification

### Architecture Approach

The system uses a three-process architecture: Hooks (short-lived, capture episodes), MCP Server (long-running, serve playbook queries), and Scribe (background, analyze patterns). Hooks write append-only JSONL to storage and exit immediately—never block Claude Code. The MCP server lazy-loads playbook data with file-watching for updates. The Scribe process runs asynchronously (triggered by hooks or scheduled) to analyze episodes and update the playbook. A workflow adapter interface allows GSD integration while keeping the core system workflow-agnostic.

**Major components:**
1. **Hook System**: Captures Claude Code events (PostToolUse, Stop), writes raw episodes to JSONL storage
2. **MCP Server**: Exposes playbook via `query_playbook` tool; uses stdio transport, lazy-loaded cache
3. **Storage Layer**: File-based abstraction for episodes (SQLite) and playbook (Markdown/JSON)
4. **Scribe Process**: Background pattern analysis, Bayesian confidence updates, playbook generation
5. **Workflow Adapter**: Interface for GSD and other workflows to enrich episode context

### Critical Pitfalls

1. **Spurious Pattern Extraction** — Require 3+ independent observations before pattern elevation; use counterfactual reasoning in extraction prompts; track pattern "survival rate"

2. **Context Window Poisoning** — Design for on-demand retrieval, not static injection; hard limit of 5-10 rules maximum; implement confidence-weighted selection

3. **Confidence Miscalibration** — Never trust LLM-verbalized confidence; implement outcome-based calibration; display ranges not point estimates; track predicted vs. actual success rates

4. **Cold Start Bootstrapping** — Pre-seed with language/framework best practices; implement progressive disclosure (only surface patterns after 5+ confirming observations); communicate "learning mode" explicitly

5. **Feedback Loop Amplification** — Track provenance (organic vs. suggested actions); weight organic observations higher; build explicit "this was wrong" feedback mechanism

## Implications for Roadmap

Based on research, suggested phase structure:

### Phase 1: Foundation (Storage + Types + Basic Hooks)
**Rationale:** Storage and type definitions are dependencies for everything else. Basic hooks can be built immediately after because they only need storage to write to. This phase establishes the data foundation.
**Delivers:** Episode storage schema, file-based storage layer, PostToolUse/Stop hooks that capture raw episodes
**Addresses:** Episode capture, cross-session persistence, codebase scoping, human-readable storage (all P1 features)
**Avoids:** Episode boundary confusion (establish clear episode model early); technical debt from coupling storage to specific format
**Stack:** Node.js 22, TypeScript 5.5, better-sqlite3, tsx for hooks

### Phase 2: Basic MCP Server + Playbook Structure
**Rationale:** MCP server can be built in parallel with Scribe once storage exists. Start with manually-seeded playbook to validate the query interface before automation exists.
**Delivers:** Working MCP server with `query_playbook` tool; playbook storage structure; Claude can query patterns
**Addresses:** Pattern retrieval at session start (P1)
**Avoids:** Context window poisoning (design retrieval-first from day one); monolithic MCP server anti-pattern
**Stack:** @modelcontextprotocol/sdk 1.26.x, Zod 4.x

### Phase 3: Workflow Adapter + Hook Enrichment
**Rationale:** Once basic capture and query work, enrich episodes with workflow context. GSD adapter is first-class but interface allows other workflows.
**Delivers:** Workflow adapter interface, GSD adapter implementation, enriched episode capture
**Implements:** Workflow adapter architecture pattern
**Addresses:** Strategy documentation (P2) via workflow context

### Phase 4: Scribe Analysis Engine
**Rationale:** Requires solid episode data to analyze. This is where the Bayesian learning happens—must have good data flowing first.
**Delivers:** Pattern extraction, confidence calculation, playbook generation
**Addresses:** Basic confidence tracking (P1), Bayesian confidence levels (P2), anti-pattern extraction (P2), playbook generation (P2)
**Avoids:** Spurious pattern extraction (build counterfactual reasoning in); confidence miscalibration (track outcomes from start)
**Stack:** @anthropic-ai/claude-agent-sdk 0.2.x for LLM analysis

### Phase 5: Integration + Cold Start Mitigation
**Rationale:** End-to-end testing after all components exist. Cold start mitigation requires understanding what patterns are actually useful from Phase 4 learnings.
**Delivers:** End-to-end working system; pre-seeded patterns; progressive disclosure UX
**Addresses:** Cold start bootstrapping (defer pattern surfacing until 5+ observations)
**Avoids:** Cold start abandonment (communicate learning state)

### Phase 6: Feedback Mechanisms + Maintenance
**Rationale:** Feedback loops and staleness handling are enhancements that require a working system to improve.
**Delivers:** Explicit feedback collection, provenance tracking, pattern decay, staleness detection
**Addresses:** Feedback loop integration (P3), pattern decay (P3)
**Avoids:** Feedback loop amplification (tag by provenance); knowledge drift (implement decay)

### Phase Ordering Rationale

- **Storage before everything**: All components depend on persisting and reading data. This is the true foundation.
- **Hooks before MCP**: Hooks generate data; MCP consumes it. Can test MCP with seeded data, but hooks should work first.
- **Adapters after basic hooks**: Don't over-engineer until basic capture works. Adapters enrich, not enable.
- **Scribe after data flows**: Pattern extraction is useless without good episode data. Timing also allows learning from early hook/storage issues.
- **Feedback last**: This is refinement. Need a working system to know what feedback to collect.

The build order aligns with the architecture research recommendation: Storage+Types (P1) -> Basic Hooks (P2) -> MCP Server (P3) -> Adapter Interface (P4) -> Integrate Adapters (P5) -> Scribe (P6) -> Integration (P7). I've compressed this into 6 phases for roadmap manageability.

### Research Flags

Phases likely needing deeper research during planning:
- **Phase 4 (Scribe):** Pattern extraction is the novel part with sparse documentation. Needs research on Bayesian update algorithms, counterfactual reasoning prompts, and calibration techniques.
- **Phase 6 (Feedback):** Provenance tracking and decay mechanisms are research-level problems. Review Mem0 implementation for reference.

Phases with standard patterns (skip research-phase):
- **Phase 1 (Foundation):** Well-documented—Claude Code hooks, better-sqlite3, file storage are all standard patterns.
- **Phase 2 (MCP Server):** MCP SDK has excellent documentation and examples. Standard server pattern.
- **Phase 3 (Adapters):** Classic adapter pattern; GSD file structures are known.

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Based on official Claude Code, MCP SDK, and Agent SDK documentation |
| Features | MEDIUM | Based on competitor analysis and research papers; user expectations inferred from Claude Code Session Memory patterns |
| Architecture | MEDIUM | Hooks and MCP well-documented; Scribe/analysis patterns are novel combinations |
| Pitfalls | MEDIUM | Synthesized from multiple research papers and domain analysis; specific to this domain |

**Overall confidence:** MEDIUM

The integration points (hooks, MCP) are high-confidence, but the learning system itself (pattern extraction, confidence calibration) is novel with limited precedent.

### Gaps to Address

- **Bayesian update algorithm specifics:** Research identified the need but not the exact implementation. Phase 4 planning should research Beta distributions, Thompson Sampling, or simpler observation counting.
- **Counterfactual reasoning prompts:** Need to develop and test extraction prompts that ask "would outcome differ without this action" during Phase 4 implementation.
- **Episode boundary heuristics:** Research flags this as critical but doesn't specify thresholds. Collect data in Phase 1, tune heuristics in Phase 4.
- **Pre-seeding strategy:** What patterns to pre-seed for cold start? Defer to Phase 5 planning after seeing real extraction results.
- **Playbook retrieval vs. injection:** Research strongly recommends retrieval-first, but exact relevance scoring approach needs Phase 2 planning research.

## Sources

### Primary (HIGH confidence)
- [Claude Code Plugins Docs](https://code.claude.com/docs/en/plugins) — Plugin structure, manifest format
- [Claude Code Hooks Reference](https://code.claude.com/docs/en/hooks) — Hook events, JSON schemas, decision control
- [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) — v1.26.0, tool definitions, transport
- [Claude Agent SDK TypeScript](https://github.com/anthropics/claude-agent-sdk-typescript) — v0.2.39, LLM analysis patterns
- [Context Rot Research](https://research.trychroma.com/context-rot) — Context window limitations, retrieval-first design
- [LLM Confidence Calibration](https://arxiv.org/html/2502.11028v1) — Calibration methods, overconfidence patterns

### Secondary (MEDIUM confidence)
- [Claude Code Memory Docs](https://code.claude.com/docs/en/memory) — Session Memory patterns, competitor baseline
- [Mem0 Platform](https://mem0.ai/) — Memory layer features, decay mechanisms
- [arXiv: Agentic Memory](https://arxiv.org/abs/2601.01885) — Episodic/semantic/procedural memory taxonomy
- [The 80% Problem in Agentic Coding](https://addyo.substack.com/p/the-80-problem-in-agentic-coding) — Agentic coding failure modes
- [better-sqlite3 GitHub](https://github.com/WiseLibs/better-sqlite3) — Sync SQLite for Node.js

### Tertiary (LOW confidence)
- [Awesome Claude Code Plugins](https://github.com/ccplugins/awesome-claude-code-plugins) — Plugin patterns, needs validation
- [claude-mem GitHub](https://github.com/thedotmack/claude-mem) — Third-party reference implementation

---
*Research completed: 2026-02-13*
*Ready for roadmap: yes*

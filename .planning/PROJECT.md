# bayesian-it

## What This Is

A Claude Code plugin that learns from past coding sessions to build and maintain a natural-language strategy playbook. The system captures episodes (structured task runs), analyzes patterns correlated with success/failure, and feeds those patterns back into future agent behavior — creating a Bayesian-inspired learning loop where the playbook represents the "posterior" of what works in a given codebase.

## Core Value

The system learns what actually works in YOUR codebase from YOUR coding sessions — not generic heuristics, but evidence-based patterns with explicit confidence levels.

## Current Milestone: v1.1 Plugin Distribution & UX

**Goal:** Make bayesian-it a polished, installable Claude Code plugin with slash commands, auto-behaviors, and npm distribution — modeled after the GSD plugin.

**Target features:**
- 5 slash commands (status, analyze, query, review, explain)
- Auto-behaviors (session-start playbook injection, auto-analyze on episode accumulation)
- npm installer (npx bayesian-it --global/--local) with GSD-style setup
- Documentation, usage guide, and onboarding flow

## Requirements

### Validated

- ✓ Automatic episode capture via Claude Code hooks — v1.0
- ✓ Episode storage per-project (structured task + strategy + decisions + outcome) — v1.0
- ✓ Automatic outcome detection (test results, CI status, commit success) — v1.0
- ✓ LLM-based episode evaluation for quality/success assessment — v1.0
- ✓ Scribe process that analyzes episodes and extracts patterns/anti-patterns — v1.0
- ✓ Confidence assignment based on observed frequencies (Very High / High / Medium / Low) — v1.0
- ✓ Playbook document with patterns organized by confidence tier — v1.0
- ✓ Playbook consumption: on-demand lookup via MCP tools — v1.0
- ✓ Flexible Scribe triggers (on-demand, batch) — v1.0
- ✓ Counterfactual reasoning (causation vs correlation filtering) — v1.0
- ✓ Cold start mitigation (pre-seeded patterns, learning status) — v1.0

### Active

- [ ] Slash commands for user interaction (status, analyze, query, review, explain)
- [ ] Auto-query playbook at session start with high-confidence pattern injection
- [ ] Auto-analyze trigger when new episodes accumulate
- [ ] npm installer with global/local modes (GSD-style)
- [ ] CLAUDE.md integration for auto-behaviors
- [ ] Documentation (README, usage guide, onboarding)
- [ ] Edge case handling and graceful failures

### Out of Scope

- User rating/annotation of episodes — defer to v2
- Global playbook across projects — per-project only for now
- Mobile/web interface — CLI-first
- Real-time streaming analysis — batch processing sufficient
- Multi-agent coordination — single agent workflows only

## Context

**Inspiration:** Bayesian reasoning applied to agentic coding. Episodes are evidence, patterns are hypotheses, the playbook is the posterior.

**Target users:** Developers using Claude Code (or similar agentic coding tools) who want their agent to learn from past sessions.

**Plugin model:** Mirrors GSD — hooks for capture, MCP server for tools, skills/commands for user interaction, npm package for distribution.

**Episode structure:** Requires structured tasks (phases, features, tickets) rather than raw sessions. Integrates with workflow systems like GSD via adapters.

**v1.0 status:** Core engine complete (8 phases, 148 tests). Episode capture, storage, scribe analysis, MCP tools, confidence system, counterfactual reasoning, and cold start all working. Missing: user-facing polish, slash commands, installer, documentation.

## Constraints

- **Stack**: TypeScript/Node — consistent with Claude Code ecosystem and GSD
- **Storage**: Per-project in a dotfile directory (.bayesian/)
- **Integration**: Must work as Claude Code plugin (hooks, MCP, skills)
- **Distribution**: npm package, installable via npx
- **Model**: Follow GSD plugin architecture for commands, hooks, installer

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Per-project storage | Patterns are codebase-specific; global playbook would mix contexts | ✓ Good |
| Workflow-agnostic with adapters | Broader distribution, not locked to GSD | ✓ Good |
| Automatic + LLM outcome detection | Reduces friction, user ratings can come later | ✓ Good |
| Both injected + on-demand consumption | Research question; need both to experiment | ✓ Good |
| Full loop in v1 | Cohesive product, all components needed for value | ✓ Good |
| Markdown playbook over SQLite | Human-readable, git-diffable, Claude-native | ✓ Good |
| Mirror GSD plugin model | Proven architecture, user already familiar with it | — Pending |

---
*Last updated: 2026-02-18 after v1.1 milestone start*

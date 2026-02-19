# bayesian-it

## What This Is

A Claude Code plugin that learns from past coding sessions to build and maintain a natural-language strategy playbook. The system captures episodes (structured task runs), analyzes patterns correlated with success/failure, and feeds those patterns back into future agent behavior — creating a Bayesian-inspired learning loop where the playbook represents the "posterior" of what works in a given codebase. Installable via `npx claude-bayesian-playbook` with five slash commands, automatic session-start pattern injection, and a polished npm distribution.

## Core Value

The system learns what actually works in YOUR codebase from YOUR coding sessions — not generic heuristics, but evidence-based patterns with explicit confidence levels.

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
- ✓ Slash commands for user interaction (status, analyze, query, review, explain) — v1.1
- ✓ Auto-query playbook at session start with high-confidence pattern injection — v1.1
- ✓ npm installer with global/local modes (GSD-style) — v1.1
- ✓ CLAUDE.md integration for auto-behaviors — v1.1
- ✓ Documentation (README, usage guide, onboarding) — v1.1
- ✓ Graceful degradation when hooks fail — v1.1

## Current Milestone: v1.2 Zero-Config Analysis

**Goal:** Eliminate the ANTHROPIC_API_KEY dependency by routing Scribe analysis through Claude Code's own LLM, making the plugin truly zero-config.

**Target changes:**
- Restructure `/bayesian:analyze` to use Claude Code as the reasoning engine
- Add MCP tools for episode data access and pattern writing
- Remove direct Anthropic SDK dependency from the analysis path

### Active

(Defining requirements)

### Out of Scope

- User rating/annotation of episodes — defer to v2
- Global playbook across projects — per-project only for now
- Mobile/web interface — CLI-first
- Real-time streaming analysis — batch processing sufficient
- Multi-agent coordination — single agent workflows only
- Auto-analyze on episode accumulation — deferred due to Stop hook platform reliability issues
- Statusline integration — nice but not core to install story

## Context

**Inspiration:** Bayesian reasoning applied to agentic coding. Episodes are evidence, patterns are hypotheses, the playbook is the posterior.

**Target users:** Developers using Claude Code (or similar agentic coding tools) who want their agent to learn from past sessions.

**Plugin model:** Mirrors GSD — hooks for capture, MCP server for tools, slash commands for user interaction, npm package for distribution.

**Episode structure:** Requires structured tasks (phases, features, tickets) rather than raw sessions. Integrates with workflow systems like GSD via adapters.

**Current state:** v1.1 shipped (2026-02-19). Full learning loop plus polished plugin distribution. 13 phases across 2 milestones, ~6,000 LOC TypeScript, 148+ tests. Published as `claude-bayesian-playbook` on npm.

**Known issues:**
- better-sqlite3 native addon may fail on Node 24+ or machines without build tools
- SessionStart hook has documented platform issues (Windows hang, timeout, first-run failure) — designed as enhancement with manual fallbacks

## Constraints

- **Stack**: TypeScript/Node — consistent with Claude Code ecosystem and GSD
- **Storage**: Per-project in a dotfile directory (.bayesian/)
- **Integration**: Must work as Claude Code plugin (hooks, MCP, skills)
- **Distribution**: npm package (`claude-bayesian-playbook`), installable via npx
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
| Mirror GSD plugin model | Proven architecture, user already familiar with it | ✓ Good |
| Confidence-to-authority framing | very_high=directive, high=observational for session injection | ✓ Good |
| 500-char budget for session injection | Prevents context flooding while still delivering value | ✓ Good |
| Skip auto-analyze Stop hook | HIGH complexity, API key dependency, platform reliability issues | ✓ Good (deferred) |
| Bundle all deps except better-sqlite3 | Pure JS bundled inline; only native addon external | ✓ Good |
| Installer uses .cjs extension | Project type:module needs CJS for zero-dependency npx starts | ✓ Good |
| Filter-not-overwrite for hook removal | Preserves other plugins' entries through uninstall | ✓ Good |
| Strip-shebang esbuild plugin | Source shebangs leak into CJS bundles; plugin strips them | ✓ Good |

---
*Last updated: 2026-02-19 after v1.2 milestone start*

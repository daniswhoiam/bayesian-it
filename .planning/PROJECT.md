# bayesian-it

## What This Is

A Claude Code plugin that learns from past coding sessions to build and maintain a natural-language strategy playbook. The system captures episodes (structured task runs), analyzes patterns correlated with success/failure, and feeds those patterns back into future agent behavior — creating a Bayesian-inspired learning loop where the playbook represents the "posterior" of what works in a given codebase.

## Core Value

The system learns what actually works in YOUR codebase from YOUR coding sessions — not generic heuristics, but evidence-based patterns with explicit confidence levels.

## Requirements

### Validated

(None yet — ship to validate)

### Active

- [ ] Automatic episode capture via Claude Code hooks
- [ ] Episode storage per-project (structured task + strategy + decisions + outcome)
- [ ] Automatic outcome detection (test results, CI status, commit success)
- [ ] LLM-based episode evaluation for quality/success assessment
- [ ] Scribe process that analyzes episodes and extracts patterns/anti-patterns
- [ ] Confidence assignment based on observed frequencies (Very High / High / Medium / Low)
- [ ] Playbook document with patterns organized by confidence tier
- [ ] Playbook consumption: core patterns injected into context
- [ ] Playbook consumption: on-demand lookup via MCP/tools
- [ ] Flexible Scribe triggers (after episode, on-demand, batch)
- [ ] Workflow-agnostic episode definition with adapter interface
- [ ] GSD adapter for episode boundaries

### Out of Scope

- User rating/annotation of episodes — defer to v2
- Global playbook across projects — per-project only for now
- Mobile/web interface — CLI-first
- Real-time streaming analysis — batch processing sufficient
- Multi-agent coordination — single agent workflows only

## Context

**Inspiration:** Bayesian reasoning applied to agentic coding. Episodes are evidence, patterns are hypotheses, the playbook is the posterior.

**Target users:** Developers using Claude Code (or similar agentic coding tools) who want their agent to learn from past sessions.

**Plugin model:** Similar to GSD — hooks for capture, MCP server for tools, skills for commands.

**Episode structure:** Requires structured tasks (phases, features, tickets) rather than raw sessions. Integrates with workflow systems like GSD via adapters.

**Research question:** Optimal balance between always-injected playbook context vs on-demand retrieval. This will require experimentation.

## Constraints

- **Stack**: TypeScript/Node — consistent with Claude Code ecosystem and GSD
- **Storage**: Per-project in a dotfile directory (e.g., `.bayesian/`)
- **Integration**: Must work as Claude Code plugin (hooks, MCP, skills)
- **Distribution**: Package for others to install and use

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Per-project storage | Patterns are codebase-specific; global playbook would mix contexts | — Pending |
| Workflow-agnostic with adapters | Broader distribution, not locked to GSD | — Pending |
| Automatic + LLM outcome detection | Reduces friction, user ratings can come later | — Pending |
| Both injected + on-demand consumption | Research question; need both to experiment | — Pending |
| Full loop in v1 | Cohesive product, all components needed for value | — Pending |

---
*Last updated: 2026-02-13 after initialization*

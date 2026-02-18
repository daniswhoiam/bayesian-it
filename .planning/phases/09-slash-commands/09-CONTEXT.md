# Phase 9: Slash Commands - Context

**Gathered:** 2026-02-18
**Status:** Ready for planning

<domain>
## Phase Boundary

Five user-facing slash commands (`/bayesian:status`, `/bayesian:query`, `/bayesian:analyze`, `/bayesian:explain`, `/bayesian:review`) implemented as Markdown files in `.claude/commands/bayesian/`. Each command wraps existing MCP tools (query_playbook, analyze_episodes) and storage APIs into discoverable, user-friendly interfaces. No new backend capabilities — purely prompt-driven wrappers.

</domain>

<decisions>
## Implementation Decisions

### Output presentation — /bayesian:status
- Detailed dashboard breakdown: episode count, pattern count, learning mode, last analysis timestamp
- Pattern distribution table by context type (showing pattern and anti-pattern counts per context)
- Confidence level distribution (very_high / high / medium / low counts)
- Recent analysis history (last 2-3 runs with what changed)

### Output presentation — /bayesian:query
- Actionable list format: each pattern as a numbered item with title, confidence badge, rule, and source summary
- Focus on what to DO, not deep evidence details
- Include observation count and success rate inline
- Source indicator (learned vs pre-seeded)

### Output presentation — /bayesian:analyze
- Summary of changes after analysis completes: episodes processed count, new patterns, updated patterns, new anti-patterns
- List new patterns by name with confidence level and context type
- List updated patterns showing confidence change (e.g., "high → very_high")

### Output presentation — visual style
- Each command formats naturally for its purpose (no forced uniformity)
- Status uses dashboard layout, query uses numbered list, analyze uses change summary
- No shared branding header required — command-appropriate formatting

### Review workflow — /bayesian:review
- Batch list presentation: show all reviewable patterns at once as a numbered list with title and confidence
- User picks which patterns to act on from the list (can examine individually before deciding)
- Three actions: Approve, Reject, Skip
- No edit action — user can reject and let the Scribe re-extract if needed
- Rejected patterns are soft-deleted: marked as rejected in metadata but kept in storage, can resurface if new evidence supports them
- Default scope: unreviewed patterns only. Accepts an "all" argument to show everything including previously approved patterns

### Explain depth — /bayesian:explain
- Scope: individual patterns only (not system concepts like "what is confidence?" or "how does the Scribe work?")
- Full narrative depth: rule, evidence summary, observation count/success rate, confidence breakdown (Wilson score, threshold, upgrade history), causation assessment with counterfactual reasoning, source provenance, extraction date
- The mockup approved as reference: confidence section shows score, threshold, and upgrade history; causation section explains causal link; evidence section provides context

### Claude's Discretion
- How /bayesian:explain receives input (free text search vs list-then-pick vs hybrid)
- Whether /bayesian:explain shows related patterns after the main explanation (based on whether related patterns exist)
- Command argument parsing for all five commands (what flags/arguments each accepts beyond what was discussed)
- Exact Markdown formatting, heading levels, and whitespace

</decisions>

<specifics>
## Specific Ideas

- Status dashboard mockup (approved): Mode line, episode/pattern counts, pattern distribution table, confidence distribution, recent analysis history
- Query list mockup (approved): Numbered items with bold title, [confidence] badge, rule line, source with observation count
- Analyze summary mockup (approved): Episodes processed, new/updated counts, then named lists of changes showing confidence transitions
- Explain narrative mockup (approved): Confidence section with Wilson score and threshold, causation section with counterfactual, evidence section with extraction context, source provenance
- Commands follow GSD's proven pattern: Markdown files in `.claude/commands/bayesian/` with YAML frontmatter (name, description, allowed-tools)

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 09-slash-commands*
*Context gathered: 2026-02-18*

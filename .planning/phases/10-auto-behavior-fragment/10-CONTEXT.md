# Phase 10: Auto-Behavior Fragment - Context

**Gathered:** 2026-02-18
**Status:** Ready for planning

<domain>
## Phase Boundary

Automatically inject high-confidence learned patterns into Claude Code sessions at startup via SessionStart hook, and provide a static CLAUDE.md fragment installed once by the installer. The system delivers value without user action. Episode capture, pattern analysis, and slash commands are delivered by other phases.

**Locked decisions from prior phases:**
- SessionStart hook uses `additionalContext` (not file modification) for dynamic injection
- CLAUDE.md fragment is for installer-time static setup only
- Auto-analyze via Stop hook is deferred (out of scope for v1.1)

</domain>

<decisions>
## Implementation Decisions

### Pattern selection
- Only inject patterns with **high or very_high confidence** — conservative threshold
- Inject **all qualifying patterns** without project-relevance filtering (playbook is already project-scoped via .bayesian/)
- Start with a **conservative budget** — researcher should investigate optimal token/character budget for system context injection and its cost implications
- Both patterns and anti-patterns eligible — Claude's discretion on mix
- Configurable threshold deferred to future version

### Injected content format
- **Flat list** — no grouping by type, simple bullet points to stay within budget
- **Confidence expressed through framing authority** — high-confidence patterns use directive tone ("Always use X"), lower confidence uses observational tone ("This codebase tends to X"). No explicit confidence labels shown
- Preamble and exact phrasing — Claude's discretion based on what produces best adherence
- **Research needed:** Investigate which framing patterns work best for coding agents to understand and follow. Confidence-to-authority mapping is a key research question

### CLAUDE.md static fragment
- **Minimal awareness by default** — researcher should study other Claude Code plugins' CLAUDE.md patterns for conventions
- **Explain auto-injection** — fragment should mention that patterns are automatically surfaced at session start so users understand the system is working
- **No proactive suggestions** — no "you have N unanalyzed episodes" nudges in v1.1
- Command listing approach — Claude's discretion based on plugin conventions
- Configurable behavioral nudges deferred to future version (user could choose at install time)

### Degradation behavior
- When playbook is empty (fresh install, no patterns yet) — **skip silently**, no injection
- Failure visibility, timeout, and success confirmation — Claude's discretion
- Core principle: auto-behavior is an enhancement; all functionality remains available via manual /bayesian:* commands

### Claude's Discretion
- Whether to include both patterns and anti-patterns in injection, or patterns only
- Preamble text (if any) before the pattern list
- Failure logging approach (silent vs file log)
- Whether a hard timeout on hook query is needed
- Success feedback visibility (silent vs brief count)
- How to list commands in CLAUDE.md fragment (all 5 vs /bayesian:help reference)

</decisions>

<specifics>
## Specific Ideas

- "The confidence level should determine the authority of the injected pattern" — high confidence = directive framing, lower confidence = observational framing. This is the core insight for how patterns should read.
- Research should look at how other plugins handle CLAUDE.md fragments — follow established conventions rather than inventing new patterns
- Token cost implications of injection should be researched before committing to a budget number

</specifics>

<deferred>
## Deferred Ideas

- **Configurable confidence threshold** — user sets minimum confidence for auto-injection (future version setting)
- **Configurable behavioral nudges** — user chooses at install time what level of proactivity they want from CLAUDE.md instructions
- **Proactive analyze suggestion** — Claude suggests /bayesian:analyze when enough episodes accumulate (noted for next version discussion)
- **User-controllable injection budget** — let user set max patterns or character budget

</deferred>

---

*Phase: 10-auto-behavior-fragment*
*Context gathered: 2026-02-18*

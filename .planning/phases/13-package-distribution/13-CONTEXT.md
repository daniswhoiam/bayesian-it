# Phase 13: Package & Distribution - Context

**Gathered:** 2026-02-19
**Status:** Ready for planning

<domain>
## Phase Boundary

Prepare bayesian-it for npm publishing as `claude-bayesian-playbook`. Create plugin manifest, README documentation, onboarding message, and package configuration. Actual npm publish is out of scope — prepare everything so the user can publish manually.

</domain>

<decisions>
## Implementation Decisions

### Onboarding message
- Displayed immediately after `npx` install completes (terminal output, not session injection)
- Minimal & functional tone — just the facts, no enthusiasm
- Briefly lists what was installed: hooks, MCP server, 5 slash commands
- Suggests two next steps: try `/bayesian:status` to confirm it works, then just code normally (episodes capture automatically)
- 3-5 lines max

### README structure & depth
- Primary audience: Claude Code users (assumes familiarity with Claude Code)
- Concept overview paragraph explaining the learning loop, followed by feature list with slash commands
- Include a brief "How it works" section explaining episodes → scribe → patterns → playbook cycle — builds trust
- Command documentation depth: Claude's Discretion (table with one-liners vs section per command)

### Plugin manifest & metadata
- npm package name: `claude-bayesian-playbook`
- Rename package.json `name` field to `claude-bayesian-playbook` (not just publishConfig)
- Description: Claude's Discretion — write the most effective npm search description
- Minimal `.claude-plugin/plugin.json` — name, version, description only (no marketplace/category fields)
- License: MIT

### npm publishing scope
- Version: 0.1.0 (signals early/beta, room to iterate)
- Publishing approach: Claude's Discretion — prepare everything, actual publish is manual
- Prepare npm pack + verify, don't run `npm publish` in automation

### Claude's Discretion
- npm description wording
- Slash command documentation depth in README (table vs sections)
- Whether to do dry-run verification or just pack
- Exact onboarding message wording within the constraints above

</decisions>

<specifics>
## Specific Ideas

No specific requirements — open to standard approaches within the decisions above.

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>

---

*Phase: 13-package-distribution*
*Context gathered: 2026-02-19*

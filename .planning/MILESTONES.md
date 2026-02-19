# Milestones: bayesian-it

## v1.0 — Core Learning Loop

**Completed:** 2026-02-13
**Phases:** 1–8 (plus 6.1 insertion)
**Summary:** Full Bayesian learning system — episode capture, storage, scribe analysis, MCP tools, confidence tracking, counterfactual reasoning, and cold start mitigation.

**Validated:**
- Episode capture via Claude Code hooks (PostToolUse + Stop)
- Per-project SQLite episode storage with Markdown playbook
- Scribe analysis engine (pattern/anti-pattern extraction via LLM)
- MCP server with query_playbook and analyze_episodes tools
- Wilson score confidence system with Bayesian updates
- Counterfactual reasoning (causation vs correlation filtering)
- Cold start mitigation (12 pre-seeded patterns, learning status)

**Stats:** 148 tests, 8 phases, ~20 plans completed

**Last phase:** 8 (Cold Start Mitigation)

## v1.1 — Plugin Distribution & UX

**Completed:** 2026-02-19
**Phases:** 9–13 (5 phases, 11 plans)
**Summary:** Transformed bayesian-it from a developer engine into a polished, installable Claude Code plugin with slash commands, auto-behaviors, build pipeline, npm installer, and distribution packaging.

**Key accomplishments:**
- Five slash commands (/bayesian:status, query, analyze, explain, review) backed by 2 new MCP tools (update_pattern, get_status)
- Session-start hook with confidence-to-authority framing auto-injects high-confidence patterns into every session
- esbuild CJS bundles replacing tsx runtime (10x startup improvement: 400ms to 40ms)
- npx installer with --global/--local/--uninstall modes, read-merge-write settings handling
- Published as claude-bayesian-playbook with plugin manifest, MIT license, and npm consumer-facing README

**Stats:** 17 requirements satisfied, 52 commits, 2-day execution
**Git range:** feat(09-01) → docs(v1.1)

---


# Project State

## Project Reference

See: .planning/PROJECT.md (updated 2026-02-18)

**Core value:** Learn what actually works in YOUR codebase from YOUR coding sessions — evidence-based patterns with explicit confidence levels.
**Current focus:** Phase 13 — Onboarding (v1.1 Plugin Distribution & UX)

## Current Position

Phase: 13 of 13 (Package Distribution) -- PHASE COMPLETE -- v1.1 COMPLETE
Plan: 2 of 2
Status: Phase 13 complete (package metadata, README, npm pack verified)
Last activity: 2026-02-19 -- Plan 13-02 complete (README rewrite for npm consumers, npm pack verification)

Progress: [################################] 100% (v1.0 complete, v1.1 complete)

## Performance Metrics

**Velocity:**
- Total plans completed: 31 (v1.0: 20, v1.1: 11)
- Average duration: 3min
- Total execution time: ~1 hour 17min

**By Phase:**

| Phase | Plans | Total | Avg/Plan |
|-------|-------|-------|----------|
| 1 - Foundation & Storage | 1 | 3min | 3min |
| 2-8 - (v1.0 remaining) | 19 | ~57min | ~3min |
| 9 - Slash Commands | 3 | 8min | 3min |
| 10 - Auto-Behavior Fragment | 2 | 5min | 2.5min |
| 11 - Build Pipeline | 2 | 5min | 2.5min |
| 12 - npm Installer | 2 | 6min | 3min |
| 13 - Package Distribution | 2 | 4min | 2min |

**Recent Trend:**
- v1.0 velocity: ~3min per plan
- Trend: Stable

*Updated after each plan completion*

## Accumulated Context

### Decisions

Decisions are logged in PROJECT.md Key Decisions table.
Recent decisions affecting current work:

- **Mirror GSD plugin model** — Follow GSD's proven architecture for commands, hooks, installer, CLAUDE.md integration. (2026-02-18)
- **CLAUDE.md injection via SessionStart hook** — Use additionalContext, not file modification, for auto-behaviors. CLAUDE.md fragment is for installer-time setup only. (2026-02-18)
- **Skip auto-analyze Stop hook for v1.1** — Deferred due to HIGH complexity and documented platform reliability issues. (2026-02-18)
- **Follow existing MCP tool pattern** — New tools use same registration signature as query-playbook.ts for consistency. (2026-02-18)
- **Direct SQL for scribe_runs in get_status** — Consistent with analyze-episodes approach, avoids adding a new store interface. (2026-02-18)
- **get_status + query_playbook for status dashboard** — get_status for counts/runs, query_playbook for distribution analysis. (2026-02-18)
- **Context_type keyword matching for query command** — Detect known keywords before falling back to broad search. (2026-02-18)
- **Hybrid pattern lookup for explain** — Argument search with fallback numbered list selection. (2026-02-18)
- **In-prompt Wilson score computation** — Computed from raw counts, not stored in pattern metadata. (2026-02-18)
- **Soft-delete for rejected patterns** — review_status metadata field via update_pattern, not physical removal. (2026-02-18)
- **Confidence-to-authority framing** — very_high=directive (Always/Never), high=observational (tends to/has problems when) for session-start injection. (2026-02-19)
- **500-char budget with greedy line addition** — Preamble + lines added until next would exceed 500 chars; very_high patterns prioritized. (2026-02-19)
- **Strip negative prefixes on anti-patterns** — "Do not"/"Avoid" stripped before "Never" framing to avoid double negation. (2026-02-19)
- **SessionStart first in hooks.json** — Placed before PostToolUse/Stop for chronological readability. (2026-02-19)
- **Strip-shebang esbuild plugin** — Source shebangs leak into CJS bundles; onLoad plugin strips them so only banner shebang appears. (2026-02-19)
- **Bundle all deps except better-sqlite3** — Pure JS deps bundled inline for self-contained distribution; only native addon external. (2026-02-19)
- **Installer uses .cjs extension** — Project has type:module so .js files are ESM. Installer needs CJS require() for zero-dependency npx cold starts. (2026-02-19)
- **better-sqlite3 installed in target dir** — npm install --production inside bayesian-it/ directory ensures native module compiled for user's platform/Node version. (2026-02-19)
- **Filter-not-overwrite for hook removal** — removeHooks uses Array.filter() per event key, preserving other plugins' entries through uninstall. (2026-02-19)
- **Empty hook arrays preserved on uninstall** — Other plugins may expect hook event keys to exist even if empty. (2026-02-19)
- **Auto-detect installation scope** — --uninstall without --global/--local checks both paths, errors if ambiguous. (2026-02-19)
- **Minimal plugin manifest** — Only name, version, description in plugin.json; no author/repo/keywords fields. (2026-02-19)
- **Placeholder copyright holder** — 'bayesian-it contributors' in LICENSE; user can update before publish. (2026-02-19)
- **Remove MCP Tools table from README** — Internal implementation detail; users interact via slash commands. (2026-02-19)
- **ASCII-safe diagram in README** — Used + and | chars instead of Unicode box-drawing for wider terminal compatibility. (2026-02-19)

### Pending Todos

None yet.

### Roadmap Evolution

- v1.0 complete (8 phases + 6.1 insertion, 148 tests)
- v1.1 roadmap created: 5 phases (9-13), 17 requirements

### Blockers/Concerns

- **better-sqlite3 native addon** — May fail on Node 24+, machines without build tools. No clean solution for v1.1; mitigation is documentation and `engines` field.
- **SessionStart hook reliability** — Documented platform issues (Windows hang, 2.5-hour timeout, first-run failure). Auto-behaviors designed as enhancements with manual fallbacks.

## Session Continuity

Last session: 2026-02-19
Stopped at: Completed 13-02-PLAN.md (Phase 13 complete, v1.1 milestone complete)
Resume file: .planning/phases/13-package-distribution/13-02-SUMMARY.md

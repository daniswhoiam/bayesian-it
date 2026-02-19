---
phase: 11-build-pipeline
plan: 02
subsystem: infra
tags: [hooks-json, mcp-json, cjs-wiring, tsx-removal, startup-performance]

# Dependency graph
requires:
  - phase: 11-build-pipeline
    plan: 01
    provides: CJS bundles for hooks and MCP server
provides:
  - hooks.json wired to CJS bundles via node (no tsx runtime dependency)
  - .mcp.json wired to CJS MCP server bundle
  - Verified bundle correctness and 10x startup improvement
affects: [12-installer-config]

# Tech tracking
tech-stack:
  added: []
  patterns: [node-cjs-hook-execution, node-cjs-mcp-server]

key-files:
  created: []
  modified: [hooks/hooks.json, .mcp.json]

key-decisions:
  - "No new decisions required - straightforward config update following Plan 01 outputs"

patterns-established:
  - "Hook commands use node + CLAUDE_PLUGIN_ROOT + hooks/dist/*.cjs pattern"
  - "MCP server uses node + dist/mcp/index.cjs (no npx wrapper)"

requirements-completed: [DIST-08]

# Metrics
duration: 2min
completed: 2026-02-19
---

# Phase 11 Plan 02: CJS Bundle Wiring Summary

**hooks.json and .mcp.json rewired from npx tsx to node CJS bundles with 10x startup improvement (40ms vs 400ms)**

## Performance

- **Duration:** 2 min
- **Started:** 2026-02-19T15:57:24Z
- **Completed:** 2026-02-19T15:59:17Z
- **Tasks:** 2
- **Files modified:** 2

## Accomplishments
- All three hook commands (SessionStart, PostToolUse, Stop) switched from `npx tsx` to `node` with CJS bundle paths
- MCP server entry switched from `npx tsx src/mcp/index.ts` to `node dist/mcp/index.cjs`
- Hook startup time reduced from ~400ms (tsx) to ~40ms (CJS) -- 10x improvement
- All 179 existing tests pass with no regressions
- npm pack produces clean 12-file distribution

## Task Commits

Each task was committed atomically:

1. **Task 1: Update hooks.json and .mcp.json to use CJS bundles** - `29cf9ce` (feat)
2. **Task 2: Verify bundle correctness and startup performance** - verification only, no file changes

## Files Created/Modified
- `hooks/hooks.json` - All three hook commands updated from `npx tsx *.ts` to `node hooks/dist/*.cjs`
- `.mcp.json` - bayesian-playbook server updated from `npx tsx src/mcp/index.ts` to `node dist/mcp/index.cjs`

## Decisions Made
None - followed plan as specified. Config updates were straightforward path swaps.

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None - all bundles executed correctly on first attempt, all verifications passed.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Plugin is now fully tsx-free at runtime: all hooks and MCP server run via `node` + CJS bundles
- Distribution package (npm pack) is clean with 12 files totaling 310kB compressed
- Ready for Phase 12 (installer configuration) which will set up the plugin installation flow

## Self-Check: PASSED

All files verified present. All commits verified in git log.

---
*Phase: 11-build-pipeline*
*Completed: 2026-02-19*

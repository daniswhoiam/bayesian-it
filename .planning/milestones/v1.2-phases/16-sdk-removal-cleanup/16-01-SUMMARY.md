---
phase: 16-sdk-removal-cleanup
plan: 01
subsystem: mcp
tags: [anthropic-sdk, zero-config, cleanup, mcp-tools]

# Dependency graph
requires:
  - phase: 14-data-plane-tools
    provides: "get_unanalyzed_episodes and write_patterns MCP tools as SDK replacement"
  - phase: 15-analyze-command-migration
    provides: "Verified data-plane workflow works end-to-end"
provides:
  - "Codebase free of @anthropic-ai/sdk dependency"
  - "No ANTHROPIC_API_KEY requirement in source code"
  - "MCP server with 5 tools: query_playbook, update_pattern, get_status, get_unanalyzed_episodes, write_patterns"
affects: [16-02-cleanup]

# Tech tracking
tech-stack:
  added: []
  patterns: ["data-plane analysis via Claude Code reasoning instead of SDK calls"]

key-files:
  created: []
  modified:
    - src/mcp/index.ts
    - src/mcp/tools/get-unanalyzed-episodes.ts
    - src/scribe/schema.ts
    - package.json
    - package-lock.json

key-decisions:
  - "Updated schema.ts JSDoc to remove legacy pipeline reference (auto-fix, not in original plan)"

patterns-established:
  - "Zero-config pattern: all LLM reasoning delegated to Claude Code via data-plane tools"

requirements-completed: [ZC-05]

# Metrics
duration: 2min
completed: 2026-02-20
---

# Phase 16 Plan 01: SDK Removal Summary

**Removed @anthropic-ai/sdk dependency and legacy analyze_episodes pipeline, achieving zero-config (no ANTHROPIC_API_KEY required)**

## Performance

- **Duration:** 2 min
- **Started:** 2026-02-20T16:38:59Z
- **Completed:** 2026-02-20T16:40:53Z
- **Tasks:** 2
- **Files modified:** 5 (3 deleted, 2 modified + package.json/lock)

## Accomplishments
- Deleted legacy analyze_episodes MCP tool, analyzeEpisodes pipeline, and integration tests (3 files, 442 lines removed)
- Uninstalled @anthropic-ai/sdk from dependencies
- Zero references to @anthropic-ai/sdk or ANTHROPIC_API_KEY remain in source code
- All 188 tests pass across 17 test files

## Task Commits

Each task was committed atomically:

1. **Task 1: Remove legacy analyze_episodes tool and analyzeEpisodes pipeline** - `dcd03b1` (feat)
2. **Task 2: Remove @anthropic-ai/sdk dependency and clean ANTHROPIC_API_KEY references** - `051fba6` (feat)

## Files Created/Modified
- `src/mcp/tools/analyze-episodes.ts` - DELETED: legacy MCP tool wrapper for SDK-based analysis
- `src/scribe/index.ts` - DELETED: analyzeEpisodes() function importing @anthropic-ai/sdk
- `src/scribe/__tests__/scribe.integration.test.ts` - DELETED: tests for legacy pipeline
- `src/mcp/index.ts` - Removed analyze_episodes import and registration, updated tool list JSDoc
- `src/mcp/tools/get-unanalyzed-episodes.ts` - Updated JSDoc to remove ANTHROPIC_API_KEY mention
- `src/scribe/schema.ts` - Updated JSDoc to remove legacy pipeline reference
- `package.json` - Removed @anthropic-ai/sdk dependency
- `package-lock.json` - Updated lockfile (4 packages removed)

## Decisions Made
- Updated schema.ts JSDoc comment to remove reference to the deleted analyzeEpisodes pipeline (auto-fix, not explicitly in plan but necessary for clean grep verification)

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Updated schema.ts JSDoc referencing deleted pipeline**
- **Found during:** Task 1 (Remove legacy analyze_episodes)
- **Issue:** schema.ts JSDoc referenced "analyzeEpisodes pipeline" which no longer exists, causing grep verification to fail
- **Fix:** Updated JSDoc to reference MCP data-plane tools instead
- **Files modified:** src/scribe/schema.ts
- **Verification:** `grep analyzeEpisodes src/` returns zero matches
- **Committed in:** dcd03b1 (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (1 bug - stale JSDoc reference)
**Impact on plan:** Minimal. Comment-only change necessary for verification to pass. No scope creep.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required. This is the defining change: ANTHROPIC_API_KEY is no longer needed.

## Next Phase Readiness
- SDK fully removed, ready for 16-02 (final cleanup and verification)
- All remaining scribe modules (episode-grouper, prompt-builder, pattern-writer, schema, types) intact and used by data-plane tools
- 188 tests passing provides confidence for further cleanup

## Self-Check: PASSED

- 16-01-SUMMARY.md: FOUND
- Commit dcd03b1: FOUND
- Commit 051fba6: FOUND
- analyze-episodes.ts: CONFIRMED DELETED
- scribe/index.ts: CONFIRMED DELETED
- scribe.integration.test.ts: CONFIRMED DELETED

---
*Phase: 16-sdk-removal-cleanup*
*Completed: 2026-02-20*

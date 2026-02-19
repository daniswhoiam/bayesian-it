---
phase: 14-mcp-data-tools
plan: 01
subsystem: mcp
tags: [mcp, scribe, schema, concurrency-guard, data-plane]

# Dependency graph
requires:
  - phase: 06-confidence-system
    provides: scribe pipeline (episode-grouper, prompt-builder, pattern-writer)
provides:
  - Shared ExtractedPatternsSchema and EXTRACTED_PATTERNS_JSON_SCHEMA in src/scribe/schema.ts
  - get_unanalyzed_episodes MCP tool with concurrency guard
affects: [14-02-PLAN, write_patterns tool, zero-config analysis workflow]

# Tech tracking
tech-stack:
  added: []
  patterns: [mcp-tool-registration, concurrency-guard-via-scribe-runs, schema-extraction-for-sharing]

key-files:
  created:
    - src/scribe/schema.ts
    - src/mcp/tools/get-unanalyzed-episodes.ts
    - src/mcp/tools/__tests__/get-unanalyzed-episodes.test.ts
  modified:
    - src/scribe/index.ts
    - src/mcp/index.ts

key-decisions:
  - "Extracted schema to dedicated module for dual consumption by Anthropic SDK pipeline and MCP data-plane"
  - "Concurrency guard queries scribe_runs table for 'running' status before creating new run"

patterns-established:
  - "Schema sharing: Zod + JSON Schema co-located in src/scribe/schema.ts for import by any consumer"
  - "Concurrency guard pattern: check for running scribe_run before starting new analysis"

requirements-completed: [get_unanalyzed_episodes tool, concurrency guard, schema extraction]

# Metrics
duration: 3min
completed: 2026-02-19
---

# Phase 14 Plan 01: MCP Data Tools - Schema Extraction & Get Unanalyzed Episodes Summary

**Shared ExtractedPatternsSchema module and get_unanalyzed_episodes MCP tool with concurrency guard, force mode, and 6-case test suite**

## Performance

- **Duration:** 3 min
- **Started:** 2026-02-19T19:38:45Z
- **Completed:** 2026-02-19T19:41:40Z
- **Tasks:** 2
- **Files modified:** 5

## Accomplishments
- Extracted ExtractedPatternsSchema and EXTRACTED_PATTERNS_JSON_SCHEMA to shared src/scribe/schema.ts module
- Implemented get_unanalyzed_episodes MCP tool returning formatted episodes, system prompt, output schema, and run tracking ID
- Concurrency guard prevents overlapping analysis runs via scribe_runs status check
- force=true parameter bypasses last-processed timestamp filter for re-analysis
- 6 test cases covering tool listing, happy path, empty state, concurrency, force mode, and null DB

## Task Commits

Each task was committed atomically:

1. **Task 1: Extract shared schema to src/scribe/schema.ts and update imports** - `f63c5b5` (refactor)
2. **Task 2: Implement get_unanalyzed_episodes MCP tool with concurrency guard, register it, and write tests** - `990c2e2` (feat)

## Files Created/Modified
- `src/scribe/schema.ts` - Shared Zod and JSON Schema for LLM structured output (new)
- `src/scribe/index.ts` - Updated to import from schema.ts instead of inline definitions
- `src/mcp/tools/get-unanalyzed-episodes.ts` - New MCP tool implementation (new)
- `src/mcp/tools/__tests__/get-unanalyzed-episodes.test.ts` - 6 test cases (new)
- `src/mcp/index.ts` - Registered get_unanalyzed_episodes tool on MCP server

## Decisions Made
- Extracted schema to dedicated module rather than re-exporting from index.ts, keeping the original analyzeEpisodes pipeline decoupled from the new MCP data-plane
- Concurrency guard checks scribe_runs table for 'running' status, reusing existing table rather than adding new state

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- get_unanalyzed_episodes tool is registered and functional, providing the data-fetch half of the new architecture
- Ready for Plan 02 (write_patterns tool) which will consume the output schema and complete the data-plane workflow
- Shared schema module enables both old Anthropic-powered pipeline and new MCP tools to reference the same definitions

## Self-Check: PASSED

All 4 created/modified source files verified on disk. Both task commits (f63c5b5, 990c2e2) verified in git history.

---
*Phase: 14-mcp-data-tools*
*Completed: 2026-02-19*

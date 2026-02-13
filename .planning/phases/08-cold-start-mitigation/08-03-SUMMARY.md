# Phase 8, Plan 03 Summary — MCP Integration for Cold Start

## What Was Built

### Task 1: Learning Status and Source Provenance in query_playbook

**Files modified:** `src/mcp/tools/query-playbook.ts`, `src/mcp/__tests__/query-playbook.test.ts`

- Changed query_playbook response format from flat JSON array to `{ learning_status, patterns }` object
- Added `source` field to each pattern (`'pre-seeded'` or `'learned'`), defaulting to `'learned'` for pre-Phase 8 patterns
- Added `learning_status` object computed from ALL patterns (not just filtered subset):
  - `mode`: `'learning'` when no learned patterns exist, `'active'` when at least one learned pattern exists
  - `learned_patterns`, `pre_seeded_patterns`, `total_patterns`: count fields
  - `message`: human-readable status description
- Updated tool description to document new response fields
- Updated all existing tests for new response format (flat array -> `{ learning_status, patterns }`)
- Added 5 new tests: active mode, learning mode, source field, default source, empty result with learning_status

### Task 2: seedPlaybook Integration in MCP Server Startup

**Files modified:** `src/mcp/index.ts`

- Added `import { seedPlaybook } from '../seeds/index.js'` (resolves after Plan 01 merge)
- Called `seedPlaybook(playbookDir)` in both code paths (existing DB and fresh install)
- Wrapped in try-catch so seeding failure never prevents server startup

## Test Results

- 126 tests passing across 12 test files (zero regressions)
- Typecheck passes for all files except `src/mcp/index.ts` which imports `../seeds/index.js` (created by Plan 01, resolves after merge)

## Dependencies

- **Plan 01** provides `src/seeds/index.ts` with `seedPlaybook()` and `src/seeds/catalog.ts` with seed patterns
- **Plan 02** provides source provenance tagging in the pattern-writer

## Commits

1. `728f7a7` — feat(mcp): add learning_status and source provenance to query_playbook
2. `409b011` — feat(mcp): integrate seedPlaybook into MCP server startup

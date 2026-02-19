---
phase: 11-build-pipeline
plan: 01
subsystem: infra
tags: [esbuild, cjs, bundling, npm-pack, build-pipeline]

# Dependency graph
requires:
  - phase: 10-auto-behavior-fragment
    provides: hook entry points and MCP server to bundle
provides:
  - esbuild build script producing CJS bundles from TypeScript
  - npm build:bundle script with typecheck pre-step
  - files whitelist controlling npm pack distribution
affects: [12-installer-config]

# Tech tracking
tech-stack:
  added: [esbuild]
  patterns: [cjs-bundling, strip-shebang-plugin, files-whitelist]

key-files:
  created: [scripts/build.ts]
  modified: [package.json]

key-decisions:
  - "Strip-shebang esbuild plugin to prevent source shebangs from leaking into CJS bundles"
  - "Bundle all deps inline except better-sqlite3 (native addon) for self-contained distribution"

patterns-established:
  - "esbuild CJS bundling: shared options with per-target entryPoints and outdir"
  - "files whitelist in package.json for distribution control"

requirements-completed: [DIST-08]

# Metrics
duration: 3min
completed: 2026-02-19
---

# Phase 11 Plan 01: Build Pipeline Summary

**esbuild CJS bundling for hooks and MCP server with strip-shebang plugin and npm pack whitelist**

## Performance

- **Duration:** 3 min
- **Started:** 2026-02-19T15:51:16Z
- **Completed:** 2026-02-19T15:54:14Z
- **Tasks:** 2
- **Files modified:** 2

## Accomplishments
- Build script produces three self-contained CJS bundles (capture-episode, session-start, MCP index)
- All bundles have correct `#!/usr/bin/env node` shebang via banner + strip-shebang plugin
- npm pack output reduced from 100+ files to 12 whitelisted distribution files
- better-sqlite3 is the only external require; all other deps bundled inline

## Task Commits

Each task was committed atomically:

1. **Task 1: Install esbuild and create build script** - `046b73b` (feat)
2. **Task 2: Add npm scripts and files whitelist to package.json** - `9399176` (feat)

## Files Created/Modified
- `scripts/build.ts` - esbuild build script with strip-shebang plugin, produces hooks/dist/*.cjs and dist/mcp/index.cjs
- `package.json` - Added build:bundle/prebuild:bundle scripts and files whitelist

## Decisions Made
- **Strip-shebang plugin** - Source entry points have `#!/usr/bin/env npx tsx` shebangs that leak into CJS bundles alongside the banner shebang. Added an esbuild onLoad plugin to strip source shebangs so only the banner `#!/usr/bin/env node` appears in output.
- **Bundle everything except better-sqlite3** - All pure JS dependencies (@anthropic-ai/sdk, @modelcontextprotocol/sdk, zod, gray-matter, uuid) bundled inline for self-contained distribution. Only the native addon (better-sqlite3) is external.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Fixed duplicate shebangs in CJS bundles**
- **Found during:** Task 1 (build script creation)
- **Issue:** Source .ts files have `#!/usr/bin/env npx tsx` shebangs. esbuild's banner adds `#!/usr/bin/env node` but the source shebang is also preserved, resulting in two shebangs with the wrong one first.
- **Fix:** Added a `strip-shebang` esbuild plugin that removes `#!` lines from source files during the onLoad phase.
- **Files modified:** scripts/build.ts
- **Verification:** All three output bundles start with exactly one `#!/usr/bin/env node` line.
- **Committed in:** 046b73b (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (1 bug)
**Impact on plan:** Essential correctness fix. Without it, hook bundles would fail to execute via `node` due to wrong shebang.

## Issues Encountered
None beyond the shebang deviation documented above.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- CJS bundles ready for hooks.json path updates (Plan 02)
- Build pipeline established for future entry point additions
- npm pack produces clean distribution for installer phase (Phase 12)

## Self-Check: PASSED

All files verified present. All commits verified in git log.

---
*Phase: 11-build-pipeline*
*Completed: 2026-02-19*

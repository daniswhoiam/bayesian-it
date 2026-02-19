---
phase: 12-npm-installer
plan: 01
subsystem: infra
tags: [npm-installer, cli, settings-merge, mcp-registration, claude-md-injection, idempotent-install]

# Dependency graph
requires:
  - phase: 11-build-pipeline
    plan: 02
    provides: CJS bundles for hooks and MCP server wired to node
  - phase: 09-slash-commands
    plan: 03
    provides: Slash command .md files in .claude/commands/bayesian/
  - phase: 10-auto-behavior-fragment
    plan: 02
    provides: CLAUDE.md fragment in .claude-plugin/CLAUDE.md
provides:
  - bin/install.cjs installer script with --global and --local modes
  - npx bayesian-it command via package.json bin field
  - Read-merge-write settings.json hook registration
  - Read-merge-write .mcp.json MCP server registration
  - CLAUDE.md fragment injection with HTML comment delimiters
  - better-sqlite3 native dependency installation in target directory
affects: [12-npm-installer-plan-02, 13-onboarding]

# Tech tracking
tech-stack:
  added: []
  patterns: [read-merge-write-settings, idempotent-hook-registration, cjs-installer-script, html-comment-fragment-delimiters]

key-files:
  created: [bin/install.cjs]
  modified: [package.json]

key-decisions:
  - "Used .cjs extension instead of .js because project has type:module in package.json"
  - "better-sqlite3 installed via npm install in target bayesian-it directory with minimal package.json"
  - "Global hooks use absolute paths, local hooks use relative paths for correct CWD resolution"

patterns-established:
  - "Installer uses read-merge-write for settings.json and .mcp.json to preserve other plugins"
  - "Idempotency via hasBayesianEntry() check before hook/MCP registration"
  - "CLAUDE.md fragment delimited by HTML comments for idempotent injection/removal"
  - "backupFile() creates timestamped .bak-bayesian-{timestamp} before any config write"

requirements-completed: [DIST-01, DIST-02, DIST-03, DIST-04, DIST-05]

# Metrics
duration: 3min
completed: 2026-02-19
---

# Phase 12 Plan 01: npm Installer Script Summary

**Plain JS installer (bin/install.cjs) with --global/--local modes, read-merge-write settings.json/MCP registration, CLAUDE.md fragment injection, and better-sqlite3 native dep installation**

## Performance

- **Duration:** 3 min
- **Started:** 2026-02-19T16:35:44Z
- **Completed:** 2026-02-19T16:38:55Z
- **Tasks:** 2
- **Files modified:** 2

## Accomplishments
- Complete 448-line installer script with arg parsing, directory resolution, file copying, and configuration merging
- Read-merge-write pattern for settings.json preserves other plugins (GSD, claude-mem) while registering 3 hook events
- MCP server registration in .mcp.json with ${CLAUDE_PROJECT_DIR} CWD for project-scoped operation
- CLAUDE.md fragment injection with HTML comment delimiters for idempotent install/reinstall
- better-sqlite3 native dependency installed locally in target directory via npm install
- package.json bin field enables `npx bayesian-it` command

## Task Commits

Each task was committed atomically:

1. **Task 1: Create bin/install.cjs with complete install flow** - `cae9908` (feat)
2. **Task 2: Update package.json bin field and files whitelist** - `c3cffad` (chore)

## Files Created/Modified
- `bin/install.cjs` - Complete installer script (448 lines) with --global, --local, --uninstall modes, read-merge-write settings merge, MCP registration, CLAUDE.md injection, better-sqlite3 install
- `package.json` - Added bin field (bayesian-it -> bin/install.cjs) and bin/ to files whitelist

## Decisions Made
- Used `.cjs` extension instead of `.js` -- project has `"type": "module"` in package.json, so `.js` files are treated as ESM. The installer uses `require()` (CJS) for zero-dependency compatibility with npx cold starts.
- better-sqlite3 installed via `npm install --production` inside the target `bayesian-it/` directory with a minimal `package.json` -- ensures the native module is compiled for the user's exact platform/Node version.
- Global hooks use absolute paths (`node "/path/to/session-start.cjs"`), local hooks use relative paths (`node ".claude/bayesian-it/hooks/dist/session-start.cjs"`) -- global hooks run from arbitrary CWD so absolute paths are required.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Renamed install.js to install.cjs for CJS compatibility**
- **Found during:** Task 1 (Create bin/install.js)
- **Issue:** Project has `"type": "module"` in package.json, so `.js` files are treated as ESM. The installer uses `require()` (CJS), causing `ReferenceError: require is not defined in ES module scope`.
- **Fix:** Renamed `bin/install.js` to `bin/install.cjs`. Updated all references in Task 2 accordingly.
- **Files modified:** bin/install.cjs (renamed from bin/install.js)
- **Verification:** `node bin/install.cjs --help` runs correctly, `node -c bin/install.cjs` passes syntax check
- **Committed in:** cae9908 (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (1 blocking)
**Impact on plan:** File extension change was necessary for CJS compatibility. No scope creep. Plan referenced `bin/install.js` but `.cjs` is the correct extension for this project's module configuration.

## Issues Encountered
None beyond the .cjs deviation documented above.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Installer script complete and verified for both global and local modes
- package.json bin field enables `npx bayesian-it` invocation
- Ready for Plan 02 (uninstall flow) which will implement `--uninstall` flag
- Ready for Phase 13 (onboarding) which builds on the installer's success output

## Self-Check: PASSED

All files verified present. All commits verified in git log.

---
*Phase: 12-npm-installer*
*Completed: 2026-02-19*

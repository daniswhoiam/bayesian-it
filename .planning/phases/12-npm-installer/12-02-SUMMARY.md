---
phase: 12-npm-installer
plan: 02
subsystem: infra
tags: [npm-installer, cli, uninstall, settings-cleanup, mcp-cleanup, claude-md-cleanup]

# Dependency graph
requires:
  - phase: 12-npm-installer
    plan: 01
    provides: bin/install.cjs with install flow, readSettings/writeSettings/backupFile helpers
provides:
  - Complete --uninstall handler in bin/install.cjs
  - removeHooks() for filtering bayesian-it entries from settings.json
  - removeMcp() for deleting bayesian-playbook from .mcp.json
  - removeFragment() for stripping CLAUDE.md HTML comment delimited content
  - Auto-detection of global vs local installation when --uninstall used alone
affects: [13-onboarding]

# Tech tracking
tech-stack:
  added: []
  patterns: [filter-not-overwrite-hook-removal, html-comment-fragment-removal, auto-detect-installation-scope]

key-files:
  created: []
  modified: [bin/install.cjs]

key-decisions:
  - "Hook removal uses Array.filter() to preserve other plugins' entries, not settings overwrite"
  - "Empty hook arrays left in place after removal -- other plugins may expect the key to exist"
  - "CLAUDE.md deleted entirely if empty after fragment removal, preserved otherwise"
  - "Auto-detection checks both global and local paths, errors if both or neither exist"

patterns-established:
  - "Uninstall mirrors install: backup-before-write on every config modification"
  - "removeHooks iterates all hook event keys dynamically, not hardcoded to SessionStart/PostToolUse/Stop"
  - "Fragment removal via regex between HTML comment delimiters with trailing newline collapse"

requirements-completed: [DIST-06]

# Metrics
duration: 3min
completed: 2026-02-19
---

# Phase 12 Plan 02: Uninstall Handler Summary

**Complete --uninstall flow that removes bayesian-it files, settings.json hook entries (via filter), .mcp.json server entry, and CLAUDE.md fragment while preserving other plugins**

## Performance

- **Duration:** 3 min
- **Started:** 2026-02-19T16:41:58Z
- **Completed:** 2026-02-19T16:44:32Z
- **Tasks:** 2
- **Files modified:** 1

## Accomplishments
- Replaced --uninstall stub with complete 150+ line uninstall flow covering files, hooks, MCP, and CLAUDE.md
- Hook removal uses filter pattern to preserve other plugins (GSD, claude-mem) in settings.json
- MCP removal deletes only bayesian-playbook key, leaving other servers intact
- CLAUDE.md fragment removal handles cleanup of extra blank lines and deletes file if empty
- Auto-detection of installation scope when --global/--local not specified
- End-to-end verified: install, idempotent re-install, uninstall, and preserve-other-plugins scenarios all pass

## Task Commits

Each task was committed atomically:

1. **Task 1: Add uninstall handler to bin/install.cjs** - `e8e5edb` (feat)
2. **Task 2: End-to-end install and uninstall verification** - `56f1ab9` (test)

## Files Created/Modified
- `bin/install.cjs` - Added removeHooks(), removeMcp(), removeFragment(), uninstall(), detectInstallation() functions; updated arg parser to route --uninstall flag

## Decisions Made
- Hook removal uses `Array.filter()` per event key rather than overwriting the entire hooks object -- preserves other plugins' entries even for hook events not used by bayesian-it
- Empty hook event arrays left in place after filtering (e.g., `"SessionStart": []`) because other plugins may depend on the key existing
- CLAUDE.md is deleted entirely if it becomes empty/whitespace after fragment removal, but preserved with content if non-bayesian content remains
- Auto-detection when neither --global nor --local specified: checks both paths, requires exactly one to exist, errors with guidance if ambiguous

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered
None.

## User Setup Required
None - no external service configuration required.

## Next Phase Readiness
- Complete installer with both install and uninstall flows ready
- Phase 12 (npm-installer) fully complete: install, idempotent re-install, and clean uninstall all verified
- Ready for Phase 13 (onboarding) which builds on the installer's success output

## Self-Check: PASSED

All files verified present. All commits verified in git log.

---
*Phase: 12-npm-installer*
*Completed: 2026-02-19*

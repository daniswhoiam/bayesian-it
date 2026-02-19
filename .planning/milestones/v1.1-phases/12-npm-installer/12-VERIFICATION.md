---
phase: 12-npm-installer
verified: 2026-02-19T17:50:00Z
status: passed
score: 6/6 must-haves verified
re_verification: false
---

# Phase 12: npm Installer Verification Report

**Phase Goal:** Users can install and uninstall bayesian-it with a single command
**Verified:** 2026-02-19T17:50:00Z
**Status:** passed
**Re-verification:** No — initial verification

## Goal Achievement

### Observable Truths (from ROADMAP.md Success Criteria)

| # | Truth | Status | Evidence |
|---|-------|--------|----------|
| 1 | Running `npx bayesian-it --global` installs hooks, MCP server, commands, and CLAUDE.md fragment to global Claude Code configuration | VERIFIED | `install()` function in bin/install.cjs L312-405 copies hooks/dist, dist/mcp, .claude/commands/bayesian, writes settings.json and .mcp.json; global path resolved via `getGlobalDir()` using `~/.claude` or `$CLAUDE_CONFIG_DIR` |
| 2 | Running `npx bayesian-it --local` installs hooks, MCP server, commands, and CLAUDE.md fragment to the current project | VERIFIED | Same `install()` function with `isGlobal=false` targeting `process.cwd()/.claude`; confirmed via live smoke test — all files copied, settings.json and CLAUDE.md written |
| 3 | Installer appends hook entries to existing settings.json without overwriting other plugins' hooks (read-merge-write) | VERIFIED | `readSettings()` L99-108 reads existing JSON; `hasBayesianEntry()` L115-123 guards duplicates; `registerHooks()` L135-198 pushes only if not present; `writeSettings()` L110-113 serializes with 2-space indent; smoke test confirmed context7 and other entries survive |
| 4 | Installer registers MCP server in .mcp.json with correct project-relative CWD (`${CLAUDE_PROJECT_DIR}`) | VERIFIED | `registerMcp()` L204-234 writes `cwd: '${CLAUDE_PROJECT_DIR}'` at L228; idempotency check at L218 skips if `bayesian-playbook` key exists |
| 5 | Running the installer a second time produces an identical configuration (idempotent) | VERIFIED | `hasBayesianEntry()` guard prevents hook duplication; MCP `if (mcp.mcpServers[MCP_SERVER_NAME])` guard at L218; `injectFragment()` L255-259 regex-removes existing fragment before re-injecting; smoke test re-run confirmed "already registered (skipped)" for all three hooks and MCP |
| 6 | Running `npx bayesian-it --uninstall` cleanly removes all bayesian-it entries from settings.json, .mcp.json, and CLAUDE.md without affecting other plugins | VERIFIED | `removeHooks()` L411-427 uses `Array.filter()` per event key; `removeMcp()` L429-447 deletes only `bayesian-playbook` key; `removeFragment()` L449-480 uses regex between HTML delimiters; smoke test confirmed context7 MCP entry survived uninstall |

**Score:** 6/6 truths verified

### Required Artifacts

| Artifact | Expected | Status | Details |
|----------|----------|--------|---------|
| `bin/install.cjs` | Complete installer script with --global, --local, --uninstall flags | VERIFIED | 621 lines (exceeds 200-line minimum), shebang present, valid CJS syntax (`node -c` passes), all flags implemented. Note: PLAN specified `bin/install.js` but correctly renamed to `.cjs` because `"type":"module"` in package.json requires CJS files to use `.cjs` extension. |
| `package.json` | `bin` field mapping `bayesian-it` to `bin/install.cjs` | VERIFIED | `"bin": { "bayesian-it": "bin/install.cjs" }` present at L14-16; `"bin/"` in `files` array at L18 |

### Key Link Verification

| From | To | Via | Status | Details |
|------|----|-----|--------|---------|
| `bin/install.cjs` | `hooks/dist/` | `copyDir()` copies hook bundles to target | WIRED | L327-331: `copyDir(PKG_ROOT/hooks/dist, bayesianDir/hooks/dist)` — source files `session-start.cjs` and `capture-episode.cjs` confirmed present |
| `bin/install.cjs` | `settings.json` | `readSettings / writeSettings` read-merge-write | WIRED | L356-360: `backupFile`, `readSettings`, `registerHooks`, `writeSettings` called in sequence; pattern `readSettings|writeSettings|settings.hooks` confirmed at L99, L110, L136 |
| `bin/install.cjs` | `.mcp.json` | `registerMcp()` with `${CLAUDE_PROJECT_DIR}` | WIRED | L364-366: `backupFile(mcpPath)`, `registerMcp(mcpPath, bayesianDir, isGlobal)` called; `mcpServers|bayesian-playbook|CLAUDE_PROJECT_DIR` all present at L214-228 |
| `bin/install.cjs uninstall()` | `settings.json` | `removeHooks()` via filter | WIRED | L511-521: `removeHooks(settings)` called; `filter` pattern at L416; confirmed `removeHooks` function exists at L411 |
| `bin/install.cjs uninstall()` | `.mcp.json` | `delete mcpServers['bayesian-playbook']` | WIRED | `removeMcp()` at L429; `delete mcp.mcpServers[MCP_SERVER_NAME]` at L441; confirmed via smoke test — `bayesian-playbook` key removed while `context7` preserved |
| `package.json bin` | `bin/install.cjs` | `npx bayesian-it` invokes installer | WIRED | `"bin": { "bayesian-it": "bin/install.cjs" }` in package.json; `npm pack --dry-run` shows `bin/install.cjs` (18.9kB) in tarball |

### Requirements Coverage

| Requirement | Source Plan | Description | Status | Evidence |
|-------------|-------------|-------------|--------|----------|
| DIST-01 | 12-01-PLAN.md | User can install globally via `npx bayesian-it --global` | SATISFIED | `install(true)` path resolves to `getGlobalDir()` = `~/.claude`; `--global` arg parsed at L568 |
| DIST-02 | 12-01-PLAN.md | User can install locally via `npx bayesian-it --local` | SATISFIED | `install(false)` path resolves to `process.cwd()/.claude`; confirmed via smoke test |
| DIST-03 | 12-01-PLAN.md | Installer registers hooks in settings.json via read-merge-write (never overwrites existing config) | SATISFIED | `readSettings` + `hasBayesianEntry` guard + `writeSettings` pattern; live smoke test confirmed preservation of other hook events |
| DIST-04 | 12-01-PLAN.md | Installer registers MCP server in .mcp.json with correct project-relative CWD | SATISFIED | `cwd: '${CLAUDE_PROJECT_DIR}'` written at L228; both global (absolute path) and local (relative path) MCP args handled at L221-224 |
| DIST-05 | 12-01-PLAN.md | Installer copies slash command files to target .claude/ directory | SATISFIED | L342-345: `copyDir(PKG_ROOT/.claude/commands/bayesian, targetDir/commands/bayesian)`; all 5 command .md files present in source |
| DIST-06 | 12-02-PLAN.md | User can cleanly remove bayesian-it via `npx bayesian-it --uninstall` | SATISFIED | `uninstall()` function at L482-536 covers: `fs.rmSync` for bayesianDir, `removeHooks`, `removeMcp`, `removeFragment`; smoke test confirmed complete cleanup |

**Orphaned requirements check:** DIST-07 (Phase 13, Pending) and DIST-08 (Phase 11, Complete) are not claimed by Phase 12 plans and correctly belong to other phases. No orphaned requirements for Phase 12.

### Anti-Patterns Found

| File | Line | Pattern | Severity | Impact |
|------|------|---------|----------|--------|
| `bin/install.cjs` | 104, 107 | `return {}` | Info | Expected — `readSettings()` returns empty object for missing/corrupt settings.json; this is correct defensive behavior, not a stub |

No blocker or warning anti-patterns found. The `return {}` instances are intentional and correct.

### Human Verification Required

The following items pass automated checks but benefit from human verification:

#### 1. Global install path resolution

**Test:** Run `npx bayesian-it --global` on a machine where `~/.claude/` exists with other plugins already configured
**Expected:** Files appear in `~/.claude/bayesian-it/`, hooks added to `~/.claude/settings.json` alongside existing GSD or other plugin hooks without removal
**Why human:** Cannot safely modify `~/.claude/settings.json` in a verification context; global path varies by machine

#### 2. better-sqlite3 native compilation on fresh machine

**Test:** Run `npx bayesian-it --local` on a machine that has never installed better-sqlite3
**Expected:** `npm install --production` inside `bayesian-it/` completes; native `.node` binary compiled for the host platform; hooks execute without "Cannot find module" errors
**Why human:** Native compilation depends on build tools (python, node-gyp) that vary per machine; smoke test ran on a machine where better-sqlite3 was already cached

#### 3. End-to-end Claude Code hook execution after install

**Test:** Run `npx bayesian-it --local` in a project, then open Claude Code and start/end a session
**Expected:** `session-start.cjs` and `capture-episode.cjs` execute without errors; Claude Code does not show hook failure warnings
**Why human:** Cannot invoke Claude Code programmatically during verification

#### 4. MCP server connectivity after install

**Test:** After `npx bayesian-it --local`, open Claude Code and verify `bayesian-playbook` MCP server connects
**Expected:** MCP server listed as connected; `query_playbook` tool available in Claude Code
**Why human:** Requires Claude Code desktop app to be running

### Gaps Summary

No gaps. All six success criteria are verified against the actual codebase.

**Key finding:** The PLAN specified `bin/install.js` but the implementation correctly uses `bin/install.cjs`. This deviation was documented in the SUMMARY as an auto-fixed issue — the `.cjs` extension is required because `package.json` declares `"type": "module"`, which would treat `.js` files as ESM. The package.json `bin` field correctly references `bin/install.cjs`. The PLAN's artifact path is stale but the implementation is correct.

---

## Verification Details

### Source Artifacts Confirmed Present

- `bin/install.cjs` — 621 lines, CJS, shebang `#!/usr/bin/env node`
- `hooks/dist/session-start.cjs` — present
- `hooks/dist/capture-episode.cjs` — present
- `dist/mcp/index.cjs` — present
- `.claude/commands/bayesian/analyze.md` — present
- `.claude/commands/bayesian/explain.md` — present
- `.claude/commands/bayesian/query.md` — present
- `.claude/commands/bayesian/review.md` — present
- `.claude/commands/bayesian/status.md` — present
- `.claude-plugin/CLAUDE.md` — present (fragment source)

### npm Pack Tarball Contents Confirmed

`npm pack --dry-run` shows all required files in the tarball:
- `bin/install.cjs` (18.9kB)
- `hooks/dist/session-start.cjs` (257.0kB)
- `hooks/dist/capture-episode.cjs` (260.6kB)
- `dist/mcp/index.cjs` (1.1MB)
- `.claude/commands/bayesian/*.md` (5 files)
- `.claude-plugin/CLAUDE.md`

### Git Commits Verified

All commits referenced in SUMMARY files confirmed in git log:
- `cae9908` — feat(12-01): create installer script with global/local modes
- `c3cffad` — chore(12-01): add bin field and files whitelist for installer
- `e8e5edb` — feat(12-02): add uninstall handler to bin/install.cjs
- `56f1ab9` — test(12-02): verify install/uninstall end-to-end in temp directory

### Live Smoke Test Results

Ran `node bin/install.cjs --local` in the project directory:
- All files copied to `.claude/bayesian-it/`
- `settings.json` written with all three hook events (SessionStart, PostToolUse, Stop)
- MCP server detected as already present (idempotency confirmed on second run)
- CLAUDE.md fragment injected with `<!-- bayesian-it:start -->` delimiter

Ran `node bin/install.cjs --uninstall --local`:
- `.claude/bayesian-it/` directory removed
- `.claude/commands/bayesian/` directory removed
- `settings.json` hooks filtered (context7 unaffected)
- `bayesian-playbook` key removed from `.mcp.json` (context7 preserved)
- `CLAUDE.md` deleted (was empty after fragment removal)

Project restored to pre-test state after verification.

---

_Verified: 2026-02-19T17:50:00Z_
_Verifier: Claude (gsd-verifier)_

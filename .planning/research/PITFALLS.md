# Domain Pitfalls: Plugin Distribution, Slash Commands, Installer & Auto-Behaviors

**Domain:** Converting a working Claude Code plugin into an installable npm package with slash commands, auto-behaviors, and global/local install support
**Researched:** 2026-02-18
**Confidence:** HIGH (verified against reference implementation GSD, Claude Code docs, and npm ecosystem documentation)

---

## Critical Pitfalls

Mistakes that cause broken installs, lost user data, or system-level failures.

---

### Pitfall 1: npm Package Ships Project-Internal Files (No `files` Field)

**What goes wrong:**
Running `npm publish` includes `.claude/`, `.planning/`, `.gsd/`, `gsd-ralph/`, `scripts/`, `.mcp.json`, personal settings, and hundreds of kilobytes of planning documents in the published package. Users who install get all your internal project scaffolding, and the package is 10-50x larger than needed.

**Why it happens:**
The current `package.json` has no `files` field and no `.npmignore`. npm falls back to `.gitignore` to decide what to exclude. But `.gitignore` excludes `dist/` (the built output you actually need to ship) while including everything else. This is the exact opposite of what you want. Verified: `npm pack --dry-run` on the current repo confirms `.claude/settings.local.json`, `.planning/phases/`, and all GSD workflow files would be included.

**Consequences:**
- Published package contains sensitive project configuration
- Users see confusing internal files in `node_modules/bayesian-it/`
- Package size balloons from ~50KB to 500KB+
- `.claude/settings.local.json` with your personal permissions leaks to every user

**Prevention:**
Add explicit `files` field to `package.json`:
```json
{
  "files": [
    "dist/",
    "hooks/",
    "commands/",
    "templates/",
    "bin/"
  ]
}
```
Verify with `npm pack --dry-run` before every publish. Create a CI check that fails if package size exceeds threshold.

**Detection:**
- Run `npm pack --dry-run` and check output for unexpected files
- Package size >100KB is suspicious for a tool this size (excluding native deps)

**Phase to address:** Phase 1 (npm packaging) -- must be the very first thing configured.

---

### Pitfall 2: `better-sqlite3` Native Module Breaks User Installs

**What goes wrong:**
Users run `npx bayesian-it --global` and get compilation errors because `better-sqlite3` requires a C++ toolchain (Python, node-gyp, make/gcc). This is the single biggest friction point for npm-distributed tools with native dependencies.

**Why it happens:**
`better-sqlite3` is a native C++ addon that must be compiled per-platform. Prebuilt binaries exist for Node 18/20/22 on common platforms, but fail when: (a) user has a Python virtual environment active, (b) user is on Node 24/25 (prebuilds not available), (c) user is on an unusual architecture (ARM Linux), (d) user lacks build tools. This is a well-documented and actively-discussed issue (WiseLibs/better-sqlite3#1367). The Claude Code team itself encountered this exact problem and ultimately switched to a self-contained binary to avoid it.

**Consequences:**
- Install fails with cryptic C++ compilation errors
- Users with Python venvs active get silent failures
- Node 24+ users cannot install at all without workarounds
- Support burden becomes dominated by "can't install" issues

**Prevention:**
1. **Pin Node.js engine requirement** to LTS versions (18/20/22) in `package.json` `engines` field
2. **Document the native dependency requirement** prominently in README
3. **Test install on clean environments** (Docker containers without build tools)
4. **Consider `optionalDependencies`** pattern: make `better-sqlite3` optional and fail gracefully with clear message
5. **Long-term: evaluate Node.js built-in SQLite** (experimental but dependency-free) or **sql.js** (pure JS, WASM-based, no compilation)
6. **Add `preinstall` check** that verifies build tools exist before attempting install

**Detection:**
- Install errors mentioning `node-gyp`, `prebuild-install`, `CopyablePersistentTraits`, or Python
- Users reporting install works on macOS but fails on Linux or vice versa

**Phase to address:** Phase 1 (npm packaging) -- blocking issue that determines install success rate.

---

### Pitfall 3: Installer Corrupts Existing `~/.claude/settings.json`

**What goes wrong:**
The installer overwrites or badly merges the user's existing `settings.json`, destroying their custom hooks, permissions, and plugin configurations. This is catastrophic because the user loses their entire Claude Code setup.

**Why it happens:**
Claude Code `settings.json` is a shared resource. Multiple tools write to it (GSD, claude-mem, user custom hooks). Naive approaches -- overwriting the whole file, or doing shallow merges -- lose data. The merge semantics are subtle: `hooks` arrays should be appended to, `permissions.allow` arrays should be unioned, but other keys might need replacement. There is currently no standard merge protocol and no plugin lifecycle hooks (anthropics/claude-code#11240, still unimplemented).

**Consequences:**
- User loses all existing hooks from other tools
- Permission allow/deny lists get overwritten
- StatusLine configuration disappears
- Other plugins stop working
- User must manually reconstruct their settings from backup

**Prevention:**
1. **Read-merge-write, never overwrite**: Always read existing file, deep-merge only the keys you need, write back
2. **Append to arrays, don't replace**: For `hooks.PostToolUse`, `hooks.Stop`, `hooks.SessionStart` -- append your entries, don't replace the array
3. **Use unique identifiers** in hook commands so you can detect "already installed" state
4. **Create backup before modifying**: Copy `settings.json` to `settings.json.bak-bayesian-TIMESTAMP` before any write
5. **Implement idempotent install**: Running installer twice produces the same result (no duplicate hook entries)
6. **Test against settings.json with existing GSD hooks**: The most common real-world scenario

**Detection:**
- After install, verify GSD hooks still present in `settings.json`
- After install, verify `statusLine` configuration unchanged
- Idempotency test: install twice, check file is identical both times

**Phase to address:** Phase 2 (installer CLI) -- the installer is the riskiest piece of the whole milestone.

---

### Pitfall 4: MCP Server `process.cwd()` Returns Wrong Directory After Global Install

**What goes wrong:**
The MCP server uses `process.cwd()` to find the project root and locate `.bayesian/` storage. After global install, `process.cwd()` returns the user's home directory or the npm global directory instead of the project being worked on. The MCP server creates `.bayesian/episodes.db` in the wrong location, or fails to find existing data.

**Why it happens:**
The current MCP server code (`src/mcp/index.ts` line 25) does `const projectRoot = process.cwd()`. When Claude Code spawns an MCP server, the working directory depends on how the server is configured. Global MCP servers may not inherit the project working directory. The hook entry point (`hooks/capture-episode.ts`) correctly uses `input.cwd` from Claude Code's stdin JSON, but the MCP server has no equivalent mechanism.

**Consequences:**
- Episodes get stored in wrong directory
- Playbook queries return empty results because they read from wrong `.bayesian/`
- Multiple projects silently share a single database (cross-contamination)
- Data appears to "disappear" when switching projects

**Prevention:**
1. **Never rely on `process.cwd()` for project root in MCP servers**: MCP servers may be spawned with any CWD
2. **Accept project root as MCP server argument**: Pass it via `args` in the MCP config
3. **Use environment variable fallback**: `process.env.CLAUDE_PROJECT_DIR` or similar
4. **The `.mcp.json` approach**: Configure the MCP server per-project with explicit `cwd` in the spawn config
5. **Validate the resolved path**: Check that `.bayesian/` or `.git/` exists at the resolved root before proceeding

**Detection:**
- MCP server creating `.bayesian/` in unexpected locations
- `query_playbook` returning empty when playbook has patterns
- Episodes from different projects appearing in same database

**Phase to address:** Phase 1 (npm packaging) -- must change before packaging the MCP server for distribution.

---

### Pitfall 5: Hook Entry Point Shebang Breaks After npm Install

**What goes wrong:**
The hook entry point `hooks/capture-episode.ts` uses `#!/usr/bin/env npx tsx` as its shebang. After npm install (especially global), `npx tsx` may not resolve correctly, or the TypeScript source file may not be where the shebang expects it. The hook silently fails, and no episodes are captured.

**Why it happens:**
Multiple compounding issues: (a) The hook is a `.ts` file requiring `tsx` runtime, but `tsx` may not be installed globally. (b) `npx tsx` has startup overhead (500ms-2s) that runs on EVERY hook invocation (every tool use). (c) After compilation, the hook should be a `.js` file with `#!/usr/bin/env node`, not a `.ts` file needing `tsx`. (d) The hook path in `settings.json` will be an absolute path to the installed package location, which differs between global and local installs.

**Consequences:**
- Complete data loss: no episodes captured means no learning
- Silent failure: hooks are designed to never crash, so broken hooks just do nothing
- Performance: `npx tsx` adds 1-2 seconds to every tool use even when working correctly
- Users don't realize the system isn't learning until they try to query the playbook

**Prevention:**
1. **Ship compiled JS hooks, not TS source**: The `bin` entry and hook scripts must be compiled `.js` files with `#!/usr/bin/env node`
2. **Eliminate `tsx` runtime dependency**: Hooks must run with plain `node`, no compilation step at runtime
3. **Use absolute paths in hook configuration**: The installer must resolve and write absolute paths
4. **Test hook execution independently**: Verify hooks work when invoked from any directory
5. **Add a health check command**: `/bayesian:health` that verifies hooks are firing

**Detection:**
- No new episodes after install (check `.bayesian/episodes.db` row count)
- Hook errors in Claude Code debug output (`--debug hooks`)
- `tsx` not found errors in system logs

**Phase to address:** Phase 1 (npm packaging) -- hooks are the data collection backbone.

---

### Pitfall 6: SessionStart Auto-Behaviors Are Unreliable

**What goes wrong:**
Session-start query (auto-querying the playbook at conversation start) and auto-analyze features silently fail, fire at wrong times, or cause hangs. Users experience inconsistent behavior where sometimes they get playbook context and sometimes they don't.

**Why it happens:**
Claude Code's `SessionStart` hook system has multiple documented reliability issues:
- Hooks don't execute on first run with marketplace plugins (#10997)
- Hooks cause infinite hang on Windows (#9542)
- Hook output not injected into new conversations (#10373)
- Hooks run before plugins are loaded (#19491)
- All hooks stop firing after ~2.5 hours in session (#16047)
- Hooks sometimes require `--debug` flag to execute (#10401)

This is a systemic platform issue, not something bayesian-it can fix.

**Consequences:**
- Auto-behaviors work intermittently, confusing users
- Users learn they can't rely on automatic features
- Windows users may experience hangs
- Long sessions lose auto-behavior entirely

**Prevention:**
1. **Make all auto-behaviors optional and clearly labeled**: Never make core functionality depend on SessionStart
2. **Provide manual fallback for every auto-behavior**: If session-start query fails, `/bayesian:query` must work
3. **Use lightweight, fast hooks**: SessionStart hooks should complete in <100ms (no LLM calls, no heavy I/O)
4. **Test on multiple platforms**: Especially Windows where issues are most severe
5. **Design for graceful degradation**: System should work perfectly without any auto-behaviors
6. **Document known limitations**: Tell users auto-behaviors are best-effort, not guaranteed
7. **Consider slash command trigger instead**: `/bayesian:start` is more reliable than auto-trigger

**Detection:**
- Users reporting "sometimes it works, sometimes it doesn't"
- Windows users reporting hangs
- Hook output not appearing in conversation context

**Phase to address:** Phase 3 (auto-behaviors) -- defer to last, and design as enhancement, not requirement.

---

## Moderate Pitfalls

Issues that cause confusion, poor UX, or maintenance burden but aren't system-breaking.

---

### Pitfall 7: ESM/CJS Module Confusion in Published Package

**What goes wrong:**
The package has `"type": "module"` and compiles to ESM, but some consumers (hooks, older Node.js, some npm patterns) expect CJS. The `bin` entry point fails with `ERR_REQUIRE_ESM` in certain environments.

**Prevention:**
- Set `bin` field to point to a `.cjs` wrapper or compiled `.js` with proper ESM handling
- Use `tsconfig.json` `module: "NodeNext"` (already set correctly)
- Test the `bin` entry point with both `node dist/bin/cli.js` and `npx bayesian-it`
- Consider shipping dual CJS/ESM if hooks need CJS compatibility

**Phase to address:** Phase 1 (npm packaging).

---

### Pitfall 8: Global vs Local Install Path Confusion

**What goes wrong:**
The installer supports `--global` and `--local` flags but the resulting file layout, path references in `settings.json`, and MCP server configuration differ fundamentally between the two modes. One mode works, the other has subtle path resolution bugs.

**Prevention:**
- Design and test both install modes from the start, not as an afterthought
- Global: files go to `~/.claude/`, paths are absolute, MCP config goes in `~/.claude.json`
- Local: files go to `.claude/`, paths are relative to project, MCP config goes in `.mcp.json`
- The GSD reference implementation uses `--global` for `~/.claude/` and `--local` for `./.claude/` -- follow this pattern exactly
- Create integration tests that verify both modes end-to-end

**Phase to address:** Phase 2 (installer CLI).

---

### Pitfall 9: Slash Command Files Reference Hardcoded Absolute Paths

**What goes wrong:**
Slash command markdown files contain absolute paths like `@/Users/daniswhoiam/.claude/get-shit-done/workflows/...` that break on other users' machines. After npm install, the absolute paths point to the package author's filesystem, not the installer's.

**Prevention:**
- Use `$ARGUMENTS` and environment variable substitution in slash commands where possible
- The installer must template slash command files, replacing placeholder paths with actual install location
- Use `$HOME` or `$CLAUDE_PROJECT_DIR` prefixes instead of hardcoded paths
- Test slash commands on a fresh machine / different user account
- GSD solves this by having the installer rewrite paths at install time

**Phase to address:** Phase 2 (installer CLI) -- slash commands are created at install time.

---

### Pitfall 10: Installer Doesn't Support Uninstall / Leaves Orphans

**What goes wrong:**
User installs bayesian-it, decides to remove it, but there's no `--uninstall` flag. Hook entries remain in `settings.json`, MCP server config remains, slash command files remain. Claude Code shows errors for missing hooks on every session.

**Prevention:**
- Implement `--uninstall` flag from the start (GSD has this: `npx get-shit-done-cc --claude --global --uninstall`)
- Track what was installed (write a manifest file like `.claude/bayesian-it-manifest.json`)
- Uninstall removes only what was installed (don't nuke entire `settings.json`)
- Clean up: hook entries, MCP config, slash command files, CLAUDE.md modifications
- Claude Code has no plugin lifecycle hooks (unimplemented feature request #11240), so this must be manual

**Phase to address:** Phase 2 (installer CLI).

---

### Pitfall 11: CLAUDE.md Instructions Conflict with Existing Content

**What goes wrong:**
The installer appends bayesian-it instructions to the project or global `CLAUDE.md`, but the content conflicts with existing instructions, creates duplicate sections on re-install, or gets so long it causes context budget issues.

**Prevention:**
- Use clearly delimited sections: `<!-- bayesian-it:start -->` ... `<!-- bayesian-it:end -->`
- Check for existing bayesian-it section before adding (idempotent)
- Keep instructions minimal (under 500 characters) -- reference external files for details
- Never modify CLAUDE.md silently -- show the user what will be added
- Prefer a separate file (`BAYESIAN.md`) referenced from CLAUDE.md over inline content

**Phase to address:** Phase 2 (installer CLI).

---

## Minor Pitfalls

Issues that cause friction but have straightforward fixes.

---

### Pitfall 12: Hook Performance Degrades with PostToolUse Volume

**What goes wrong:**
The PostToolUse hook fires on every single tool use. If the hook has any latency (opening SQLite, writing, closing), it adds perceptible delay to every Claude Code action.

**Prevention:**
- Hook must complete in <50ms (benchmark this)
- Open database once and reuse connection (not open/close per hook call)
- Consider batching writes (write to temp file, flush periodically)
- The current implementation opens AND closes the database on every invocation -- this must change for distribution

**Phase to address:** Phase 1 (npm packaging) -- performance must be acceptable before distribution.

---

### Pitfall 13: Version Update Breaks Existing Installs

**What goes wrong:**
User updates bayesian-it from v1.1.0 to v1.2.0. The update changes hook paths, command file structure, or settings.json format. Existing install breaks because old paths still referenced.

**Prevention:**
- Use VERSION file (like GSD does) to detect installed version
- Implement migration logic in installer for breaking changes
- The SessionStart hook can check for version mismatch (GSD's `gsd-check-update.js` pattern)
- Never change installed file paths between minor versions

**Phase to address:** Phase 2 (installer CLI) -- design for updatability from the start.

---

### Pitfall 14: Slash Commands Load Too Much Context

**What goes wrong:**
Five slash command files with detailed instructions exceed the Claude Code skill description character budget (2% of context window, ~16,000 characters fallback). Some commands get excluded silently.

**Prevention:**
- Keep each slash command file under 2,000 characters
- Use `description` frontmatter for Claude's skill selection (must be concise)
- Move detailed instructions to reference files loaded only when the command runs
- Monitor with `/context` command for skill exclusion warnings
- Set `SLASH_COMMAND_TOOL_CHAR_BUDGET` env var if needed

**Phase to address:** Phase 3 (slash commands).

---

## Phase-Specific Warnings

| Phase Topic | Likely Pitfall | Mitigation |
|-------------|---------------|------------|
| npm packaging | Package ships internal files; native module breaks installs | `files` field in package.json; test on clean env; pin Node LTS |
| npm packaging | Hook shebang breaks; MCP server CWD wrong | Ship compiled JS; pass project root as arg |
| Installer CLI | settings.json corruption; no uninstall | Read-merge-write pattern; backup before modify; manifest tracking |
| Installer CLI | Path resolution differs global vs local | Template paths at install time; test both modes |
| Slash commands | Context budget exceeded; hardcoded paths | Keep files small; use `$HOME` variables; template at install |
| Auto-behaviors | SessionStart unreliable; platform issues | Make optional; provide manual fallback; design as enhancement |
| CLAUDE.md | Duplicate content; conflicts; too long | Delimited sections; idempotent check; minimal inline content |

---

## Integration Risk Matrix

How bayesian-it's new features interact with the existing ecosystem.

| Your Feature | Existing System | Risk Level | Specific Concern |
|--------------|----------------|------------|------------------|
| Hook entries in settings.json | GSD hooks (SessionStart, StatusLine) | HIGH | Overwriting GSD's hooks array destroys GSD functionality |
| MCP server config | Existing `.mcp.json` with context7 | MEDIUM | Must merge, not replace; duplicate server names cause errors |
| Slash commands in `.claude/commands/` | GSD's 30+ slash commands | LOW | Namespace collision unlikely if using `bayesian:` prefix |
| CLAUDE.md modifications | Existing CLAUDE.md content | MEDIUM | Appending without delimiter makes removal impossible |
| `.bayesian/` directory | `.gitignore` management | LOW | Already handled in v1.0, but installer must verify |
| PostToolUse hooks | GSD's PostToolUse hooks (if any) | MEDIUM | Multiple hooks on same event must not conflict |

---

## "Looks Done But Isn't" Checklist for v1.1

Things that appear complete but are missing critical pieces.

- [ ] **npm packaging:** Package publishes successfully but ships internal files -- verify with `npm pack --dry-run`
- [ ] **Installer runs once:** Works on fresh machine but fails on second run (not idempotent) -- test install twice
- [ ] **Global install works:** Global install succeeds but MCP server can't find project data -- test with real project
- [ ] **Hooks fire:** Hooks registered in settings.json but don't actually execute -- verify with `--debug hooks`
- [ ] **Slash commands load:** Commands in `.claude/commands/` but exceed context budget -- check with `/context`
- [ ] **Auto-behaviors trigger:** SessionStart hook registered but output never reaches conversation -- test new session
- [ ] **Uninstall cleans up:** Uninstall removes files but leaves settings.json entries -- verify settings are clean
- [ ] **Cross-platform:** Works on macOS but hooks hang on Windows -- test on both platforms

---

## Recovery Strategies

When pitfalls occur despite prevention, how to recover.

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Package ships internal files | LOW | Publish new version with `files` field; `npm unpublish` old if within 72hrs |
| Native module install failure | MEDIUM | Document workarounds; consider switching to sql.js; ship prebuilt binaries |
| settings.json corrupted | HIGH | Claude Code keeps 5 backups; restore from backup; re-run other tool installers |
| Wrong CWD for MCP server | MEDIUM | Add project root argument; re-configure MCP server; migrate misplaced data |
| Hooks silently broken | MEDIUM | Add health check command; fix hook path; users must re-capture lost episodes |
| SessionStart unreliable | LOW | Already designed as optional; document manual alternatives |

---

## Sources

- [Claude Code Hooks Reference](https://code.claude.com/docs/en/hooks) - HIGH confidence (official docs)
- [Claude Code Slash Commands](https://code.claude.com/docs/en/slash-commands) - HIGH confidence (official docs)
- [Claude Code MCP Configuration](https://code.claude.com/docs/en/mcp) - HIGH confidence (official docs)
- [Claude Code Settings Reference](https://claudefa.st/blog/guide/settings-reference) - MEDIUM confidence (community guide)
- [SessionStart hooks don't execute on first run - #10997](https://github.com/anthropics/claude-code/issues/10997) - HIGH confidence (bug report with reproduction)
- [SessionStart hooks cause infinite hang on Windows - #9542](https://github.com/anthropics/claude-code/issues/9542) - HIGH confidence (bug report)
- [Hooks stop executing after ~2.5 hours - #16047](https://github.com/anthropics/claude-code/issues/16047) - HIGH confidence (bug report)
- [SessionStart hooks run before plugins loaded - #19491](https://github.com/anthropics/claude-code/issues/19491) - HIGH confidence (bug report)
- [Plugin Lifecycle Hooks feature request - #11240](https://github.com/anthropics/claude-code/issues/11240) - HIGH confidence (closed as duplicate of #9394)
- [better-sqlite3 CLI distribution issues - #1367](https://github.com/WiseLibs/better-sqlite3/issues/1367) - HIGH confidence (resolved by switching to binary)
- [TypeScript ESM/CJS npm publishing challenges](https://lirantal.com/blog/typescript-in-2025-with-esm-and-cjs-npm-publishing) - HIGH confidence (detailed analysis)
- [npm `--global`/`--local` deprecation](https://community.latenode.com/t/getting-npm-deprecation-warning-about-global-and-local-flags-how-to-resolve/27150) - MEDIUM confidence (community discussion)
- [GSD installer source code](https://www.npmjs.com/package/get-shit-done-cc) - HIGH confidence (reference implementation, locally verified)
- [GSD hooks implementation](~/.claude/hooks/) - HIGH confidence (locally verified files)
- [Settings merging feature request - #11626](https://github.com/anthropics/claude-code/issues/11626) - MEDIUM confidence (community issue)
- [MCP servers in .mcp.json not loading - #5037](https://github.com/anthropics/claude-code/issues/5037) - HIGH confidence (bug report)

---
*Pitfalls research for: bayesian-it v1.1 -- plugin distribution, slash commands, installer, auto-behaviors*
*Researched: 2026-02-18*

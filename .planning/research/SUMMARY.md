# Project Research Summary

**Project:** bayesian-it v1.1 — Plugin Distribution & UX
**Domain:** Claude Code plugin distribution, slash commands, npm packaging, auto-behaviors
**Researched:** 2026-02-18
**Confidence:** HIGH

## Executive Summary

bayesian-it v1.0 is a fully working Bayesian learning engine (148 tests, 8 phases complete) that captures episodes, extracts patterns with Scribe, and surfaces them via MCP tools. v1.1's goal is to transform this from a developer-only tool into a proper Claude Code plugin that any user can install with `npx bayesian-it --global`. Research confirms this transformation is achievable with zero new runtime dependencies — the Claude Code plugin system (slash commands, skills, hooks, CLAUDE.md) is entirely Markdown and JSON. The only new tooling is `esbuild` at build time, following the exact pattern used by the GSD reference implementation (`get-shit-done-cc`).

The recommended implementation path is additive: slash commands first (pure Markdown, no code), then CLAUDE.md auto-behaviors (pure content), then the build pipeline (esbuild CJS bundles of existing source), then the npm installer. This ordering allows each phase to be tested independently and avoids the riskiest work (the installer) until all artifacts it needs to copy actually exist. All five slash commands are thin wrappers over existing MCP tools — they require no new engine work. Everything in `src/` remains unchanged.

The single largest risk is the `better-sqlite3` native C++ dependency, which can fail to compile on non-LTS Node.js versions, machines without build tools, and in Python virtual environments. This is a known issue with no clean solution for v1.1 — the mitigation is documenting it prominently, pinning Node LTS in `engines`, and testing on clean environments. The second largest risk is the installer corrupting the user's existing `~/.claude/settings.json` by overwriting rather than merging hook arrays. Both risks are well-understood and preventable with the patterns documented by the GSD reference implementation.

## Key Findings

### Recommended Stack

The v1.0 stack (TypeScript, MCP SDK, better-sqlite3, Zod, gray-matter, Vitest) is entirely unchanged for v1.1. Every slash command, skill, and the CLAUDE.md fragment are plain Markdown files — zero new runtime libraries. The one build-time addition is `esbuild@^0.24.0`, which bundles the hook entry point and MCP server into self-contained CJS files. This eliminates the `tsx` runtime dependency for end users (saves 300-500ms per hook invocation) and is verified against GSD's actual `package.json` and `bin/gsd-tools.cjs` (189KB single-file bundle).

**Core technologies:**
- TypeScript + tsc: compile src/ to dist/ (ESM modules) — proven, unchanged from v1.0
- esbuild `^0.24.0`: bundle dist/ into CJS bundles for distribution — NEW, build-time only; no user-facing dependency
- better-sqlite3 `^12.0.0`: episode storage — unchanged; native addon must be externalized from esbuild bundles
- MCP SDK `@modelcontextprotocol/sdk ^1.26.0`: stdio MCP server — unchanged
- Vitest `^3.0.0`: testing — unchanged; covers all new installer logic

**Critical version constraints:**
- Node.js `>=18` required (better-sqlite3 prebuilds available for 18/20/22; Node 24 prebuilds may lag behind)
- Claude Code `>= 1.0.33` required for `${CLAUDE_PLUGIN_ROOT}` environment variable and plugin manifest support

### Expected Features

v1.1 adds a user interaction layer (commands + auto-behaviors) and a distribution layer (installer + npm) on top of the unchanged v1.0 engine. Full details in `FEATURES.md`.

**Must have (table stakes):**
- Slash commands for core actions — without commands, the plugin is invisible; users must remember MCP tool names
- npm installer (`npx bayesian-it --global/--local`) — manual setup is a non-starter for distribution
- Hooks auto-registration via installer — users cannot manually edit settings.json
- MCP server auto-registration via installer — replaces current manual `.mcp.json` editing
- Uninstaller (`--uninstall` flag) — required for clean removal; orphaned hooks cause errors on every session
- Silent, non-blocking hooks — already true in v1.0; must remain true after packaging

**Should have (differentiators):**
- SessionStart auto-query — zero-friction value; playbook patterns injected at session start without user action
- `/bayesian:status` command — dashboard showing episode count, pattern count, confidence distribution, last analysis
- `/bayesian:explain` command — deep transparency into why a pattern was extracted; builds user trust
- `/bayesian:review` command — human-in-the-loop validation of Scribe extractions
- Plugin marketplace manifest (`.claude-plugin/plugin.json`) — enables future `claude plugin install` flow; trivially cheap to create

**Defer to v2+:**
- Auto-analyze on episode accumulation (async Stop hook) — HIGH complexity, API key dependency, documented platform reliability issues
- Statusline integration — nice differentiator but not core to the install story
- Cross-project pattern sharing — contradicts per-project design principle; requires confidence recalibration

**Anti-features (explicitly excluded):**
- Auto-applying patterns to behavior — "unsafe autonomy" per foundational document; patterns are suggestions, not rules
- Full CLAUDE.md replacement at install time — destroys existing user content; use delimited section append instead
- Complex installation wizard with interactive prompts — keep it two flags: `--global` and `--local`

### Architecture Approach

v1.1 adds two new layers on top of the frozen v1.0 engine without touching `src/`. The user interaction layer consists of 5 Markdown slash command files and a CLAUDE.md fragment that instruct Claude to invoke existing MCP tools. The distribution layer consists of a pre-compiled CJS bundle (esbuild), a plain-JS installer, and npm package configuration. All communication between the new layers and the v1.0 engine goes through the existing MCP tool boundary (`query_playbook`, `analyze_episodes`) — no direct imports from `src/`.

**Major components:**
1. Slash Commands (`commands/bayesian/*.md`) — 5 Markdown prompt files; instruct Claude to call existing MCP tools; no code whatsoever
2. CLAUDE.md Fragment (`templates/CLAUDE.md.fragment`) — delimited section injected at install; instructs Claude to auto-query playbook at session start; uses `<!-- bayesian-it:start/end -->` delimiters for idempotent update and clean uninstall
3. CJS Bundles (`hooks/dist/capture-episode.cjs`, `dist/mcp/index.cjs`) — esbuild output; self-contained, no tsx needed, ~50ms startup vs 500ms for tsx
4. Installer Script (`bin/install.js`) — plain JavaScript (no TypeScript, no dependencies); reads-merges-writes settings.json; copies pre-compiled files; handles global/local/uninstall modes with backup before modify
5. npm Package Config — `files` field (explicit allowlist), `bin` field (`npx bayesian-it`), `prepublishOnly` build script, `engines.node >= 18`

**Key patterns:**
- Slash commands are MCP tool wrappers — never contain business logic; instructions are probabilistic (LLM-executed), so keep them simple
- CLAUDE.md modifications use `<!-- bayesian-it:start/end -->` delimiters for idempotent install/uninstall
- Installer always reads-merges-writes; appends to hook arrays, never replaces; backs up before modifying
- MCP server registered per-project in `.mcp.json` with `cwd: "${CLAUDE_PROJECT_DIR}"` — never rely on `process.cwd()` after global install
- Hook scripts reference absolute paths written by installer, not relative paths that break across CWD changes

### Critical Pitfalls

Full details with prevention checklists in `PITFALLS.md`.

1. **npm package ships internal files** — No `files` field means `.planning/`, `.claude/settings.local.json`, GSD workflows all publish. Prevention: add `files` allowlist to package.json as the very first packaging step; gate every publish on `npm pack --dry-run` output review.

2. **`better-sqlite3` breaks user installs** — Native C++ addon fails on Node 24+, Python venv active, missing build tools; documented in WiseLibs/better-sqlite3#1367. Prevention: pin `engines.node >= 18`; document requirement prominently; test on clean Docker containers without build tools.

3. **Installer corrupts `~/.claude/settings.json`** — Overwriting instead of merging destroys GSD hooks, permissions, and other plugin configurations. Prevention: read-merge-write pattern; append to hook arrays, never replace; backup to `settings.json.bak-bayesian-TIMESTAMP` before any write; idempotency test (install twice yields identical result).

4. **MCP server `process.cwd()` returns wrong directory** — Global install causes MCP server to operate on wrong project, mixing episode data across projects. Prevention: pass project root via `cwd: "${CLAUDE_PROJECT_DIR}"` in `.mcp.json`; validate `.bayesian/` or `.git/` exists at resolved root before operating.

5. **Hook shebang breaks after install** — Current `npx tsx` shebang adds 500ms per tool use and requires tsx installed globally; hook silently does nothing on failure. Prevention: pre-compile to CJS; invoke with `node` directly; installer writes absolute path to hook script in settings.json.

6. **SessionStart hooks are platform-unreliable** — Documented Claude Code issues: don't execute on first run (issue #10997), hang on Windows (#9542), stop firing after 2.5 hours (#16047), run before plugins are loaded (#19491). Prevention: design all auto-behaviors as optional enhancements with manual slash command fallbacks; never make core functionality depend on SessionStart.

## Implications for Roadmap

The dependency chain is strict: content before build, build before installer, installer before publish. Phases 1 and 2 can proceed in parallel since both are pure Markdown content with no code dependencies. Phase 3 can also start in parallel since it only touches build configuration.

### Phase 1: Slash Commands

**Rationale:** Slash commands are 5 Markdown files that wrap existing MCP tools. Zero code required. They can be written, manually tested (by copying to `~/.claude/commands/bayesian/`), and iterated immediately. Creates visible, user-facing value before any packaging work begins. All 5 commands depend only on existing v1.0 MCP tools which are already working.

**Delivers:** `/bayesian:status`, `/bayesian:query`, `/bayesian:analyze`, `/bayesian:explain`, `/bayesian:review` in `commands/bayesian/`

**Addresses:** "Slash commands for core actions" (table stakes), closes the "plugin is invisible without commands" gap

**Avoids:** Business logic in command files (anti-pattern — LLM execution is probabilistic); hardcoded absolute paths (use `$ARGUMENTS` and MCP tool calls only, no file references)

**Research flag:** Well-documented pattern (official Claude Code slash commands docs + GSD 31-command reference). Skip `/gsd:research-phase`.

### Phase 2: CLAUDE.md Auto-Behavior Fragment

**Rationale:** Parallel with Phase 1. The CLAUDE.md fragment is pure content — one Markdown template file. It defines the session-start auto-query behavior that makes bayesian-it feel "always on." Creating it now, before the installer exists, allows manual testing (copy-paste into project CLAUDE.md to validate that Claude actually queries the playbook at session start).

**Delivers:** `templates/CLAUDE.md.fragment` with `<!-- bayesian-it:start/end -->` delimiters; instructs Claude to auto-query playbook at session start with `min_confidence=high` and silently incorporate results

**Addresses:** "Auto-query playbook at session start" (differentiator), zero-effort value delivery

**Avoids:** Full CLAUDE.md replacement (anti-pattern); context budget overrun (keep fragment under 500 chars of inline instructions; reference MCP tool, not inline patterns)

**Research flag:** Well-documented. Standard CLAUDE.md injection pattern. Skip `/gsd:research-phase`.

### Phase 3: Build Pipeline

**Rationale:** Must come after Phases 1-2 (artifacts to include) and before the installer (which copies the built outputs). This phase is purely build configuration: add esbuild, write `scripts/build-hooks.js`, update `package.json` with `files` field and `prepublishOnly` script, configure esbuild to bundle hook and MCP entry points into CJS, verify bundles execute correctly.

**Delivers:** `hooks/dist/capture-episode.cjs` (pre-compiled hook, ~50ms startup), `dist/mcp/index.cjs` (pre-compiled MCP server), `package.json` `files` allowlist configured and verified with `npm pack --dry-run`, `prepublishOnly` build automation

**Addresses:** Hook startup performance (eliminates 500ms tsx overhead), tsx runtime elimination, package content control

**Avoids:** Bundling `better-sqlite3` (must be listed as `external` in esbuild config — native addon cannot be inlined); shipping internal project files (add `files` field before anything else); ESM/CJS confusion (compile to `format: 'cjs'` explicitly with `platform: 'node'`)

**Research flag:** Well-documented. esbuild docs are definitive; GSD's `scripts/build-hooks.js` is the direct reference. Skip `/gsd:research-phase`.

### Phase 4: npm Installer

**Rationale:** The installer copies outputs from Phases 1-3 to the user's `.claude/` directory. Must come after all artifacts exist. This is the riskiest phase — it modifies shared system files (settings.json, .mcp.json, CLAUDE.md). Requires the most careful testing: read-merge-write for settings.json, idempotency on second run, correct behavior for both `--global` and `--local` modes, clean `--uninstall`.

**Delivers:** `bin/install.js` (plain JavaScript, no deps, no TypeScript); `--global`, `--local`, `--uninstall` flag handling; hooks.json merging (append, not replace); `.mcp.json` merging; CLAUDE.md fragment injection; `.bayesian/` directory initialization on first install; VERSION file for update detection; `.gitignore` entry for `.bayesian/`

**Addresses:** "npm installer" (table stakes), "Hooks auto-registration" (table stakes), "MCP server auto-registration" (table stakes), "Uninstaller" (table stakes)

**Avoids:** settings.json corruption (read-merge-write + backup to `settings.json.bak-bayesian-TIMESTAMP`); wrong MCP cwd (use `${CLAUDE_PROJECT_DIR}` in generated `.mcp.json`); no-uninstall orphans (implement `--uninstall` from the start); non-idempotent installs (running installer twice must produce identical settings)

**Research flag:** No `/gsd:research-phase` needed, but implementer should study GSD's installer source (`~/.claude/get-shit-done/bin/`) before writing code — edge cases for settings merging are numerous and the GSD source is the definitive reference.

### Phase 5: npm Package Configuration and Distribution

**Rationale:** Final packaging, documentation update, and publication. Depends on all previous phases being complete and tested end-to-end. Includes `package.json` `bin` field, `files` field final verification, `engines` constraint, `prepublishOnly` script wiring, README update for npm install flow, and `.claude-plugin/plugin.json` plugin manifest (trivially cheap to create alongside, enables future marketplace distribution).

**Delivers:** Published `bayesian-it@1.1.0` npm package; working `npx bayesian-it --global` on a clean machine; `.claude-plugin/plugin.json` plugin manifest; updated README with installation instructions; verified `npm pack --dry-run` output as publish gate

**Addresses:** npm distribution (table stakes), plugin marketplace enablement (differentiator, cheap to add)

**Avoids:** Publishing internal files (Pitfall 1 — `npm pack --dry-run` verification before every publish); native module failures (Pitfall 2 — document in README, pin `engines.node >= 18`)

**Research flag:** Well-documented (npm docs + Claude Code plugin docs). Skip `/gsd:research-phase`. Run `npm pack --dry-run` and test `npx bayesian-it --global` on a clean Docker container as pre-publish verification.

### Phase Ordering Rationale

- **Content before code:** Slash commands and CLAUDE.md fragment are pure Markdown — fastest to write and easiest to manually test. They validate the UX before any build/install work begins.
- **Build before distribute:** The installer copies pre-compiled CJS artifacts. Those artifacts must exist and be verified working before the installer can reference them.
- **Installer before publish:** The npm package is only ready once the installer works correctly in both global and local modes.
- **Parallelization:** Phases 1 and 2 can run in parallel (both pure content, zero code dependencies). Phase 3 (build pipeline) can also start in parallel with 1-2 since it only touches build configuration, not command content.
- **Risk isolation:** The installer (Phase 4) is isolated as its own phase because it is the riskiest piece — it modifies shared system files. Keeping it separate allows focused testing of the read-merge-write logic.

### Research Flags

**Standard patterns — skip `/gsd:research-phase`:**
- Phase 1 (Slash Commands) — official Claude Code slash commands docs are comprehensive; GSD provides 31 working examples
- Phase 2 (CLAUDE.md Fragment) — straightforward content authoring with clear delimiter pattern
- Phase 3 (Build Pipeline) — esbuild docs + GSD's `scripts/build-hooks.js` are definitive references
- Phase 5 (npm Package) — npm docs + Claude Code plugin manifest docs cover everything

**Requires careful implementation — use GSD source as the research:**
- Phase 4 (Installer) — no `/gsd:research-phase` needed, but implementer should study GSD's installer source (`~/.claude/get-shit-done/bin/`) before writing code; settings merging edge cases are numerous

**Deferred features — validate platform reliability before implementing:**
- Auto-analyze Stop hook — HIGH complexity + documented SessionStart/Stop hook reliability issues (issues #10997, #9542, #16047, #19491); not included in v1.1 phases; add as Phase 6 only after SessionStart platform issues are resolved upstream

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | Verified against GSD package.json (inspected locally), official Claude Code docs, existing v1.0 codebase. esbuild choice is definitive. |
| Features | HIGH | Official Claude Code docs for command/skill format verified 2026-02-18. GSD reference implementation inspected locally (`~/.claude/get-shit-done/`). |
| Architecture | HIGH | Based on direct inspection of installed GSD plugin, official Claude Code docs, and existing v1.0 source. Layer separation is clear. |
| Pitfalls | HIGH | Most pitfalls sourced from real Claude Code GitHub issues with reproductions. better-sqlite3 risk documented in WiseLibs/better-sqlite3#1367. |

**Overall confidence:** HIGH

The research is grounded in official documentation, a locally-installed reference implementation (GSD), and real GitHub issue reports — not inference. The main uncertainties are platform-specific (hook reliability on Windows, better-sqlite3 on Node 24+) rather than design uncertainties.

### Gaps to Address

- **`better-sqlite3` on Node 24+:** No clean solution for v1.1. Mitigation is documentation and `engines` field. If install failure rate is high post-launch, evaluate Node.js built-in SQLite (`node:sqlite`, available as experimental in Node 22.5+) as a migration path for v1.2.

- **SessionStart hook reliability:** Documented platform issues (Windows hang, 2.5-hour timeout, first-run failure) mean auto-behaviors cannot be guaranteed. Designed as enhancements with manual fallbacks, but the user experience when auto-behaviors silently fail needs documentation clarity.

- **Installer idempotency edge cases:** The read-merge-write pattern is specified but not yet validated against all real-world settings.json configurations (GSD + claude-mem + user custom hooks all present simultaneously). Plan explicit integration test cases before Phase 4 execution.

- **Plugin marketplace vs. npm as primary path:** Both paths are validated, but the Claude Code marketplace ecosystem is newer. For v1.1, npm is primary; marketplace manifest is a cheap add-on. If marketplace adoption grows, v1.2 can promote it.

## Sources

### Primary (HIGH confidence)

- [Claude Code Plugins Reference](https://code.claude.com/docs/en/plugins-reference) — Plugin manifest schema, CLAUDE_PLUGIN_ROOT, component directories, caching
- [Claude Code Slash Commands](https://code.claude.com/docs/en/slash-commands) — Command file format, YAML frontmatter, argument-hint, disable-model-invocation, namespacing
- [Claude Code Hooks Reference](https://code.claude.com/docs/en/hooks) — All hook events, async hooks, additionalContext, stdin JSON schema, exit codes
- [Claude Code Plugin Marketplaces](https://code.claude.com/docs/en/plugin-marketplaces) — marketplace.json, npm/github source types
- [Claude Code MCP Configuration](https://code.claude.com/docs/en/mcp) — .mcp.json per-project MCP server registration
- GSD plugin locally installed (`~/.claude/get-shit-done/`) — package.json, bin/gsd-tools.cjs (189KB esbuild bundle), commands/gsd/*.md (31 commands), hooks/ — direct inspection of v1.20.4

### Secondary (MEDIUM confidence)

- [get-shit-done-cc on npm](https://www.npmjs.com/package/get-shit-done-cc) — Install/uninstall flags, global/local modes
- [Awesome Claude Code](https://github.com/hesreallyhim/awesome-claude-code) — Community plugin ecosystem patterns

### Issue Tracker (HIGH confidence — real bug reports with reproductions)

- [SessionStart hooks don't execute on first run #10997](https://github.com/anthropics/claude-code/issues/10997)
- [SessionStart hooks hang on Windows #9542](https://github.com/anthropics/claude-code/issues/9542)
- [Hooks stop firing after 2.5 hours #16047](https://github.com/anthropics/claude-code/issues/16047)
- [SessionStart hooks run before plugins load #19491](https://github.com/anthropics/claude-code/issues/19491)
- [Plugin lifecycle hooks unimplemented #11240](https://github.com/anthropics/claude-code/issues/11240)
- [better-sqlite3 CLI distribution issues #1367](https://github.com/WiseLibs/better-sqlite3/issues/1367)

---
*Research completed: 2026-02-18*
*Ready for roadmap: yes*

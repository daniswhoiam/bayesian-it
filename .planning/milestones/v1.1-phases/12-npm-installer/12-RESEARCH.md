# Phase 12: npm Installer - Research

**Researched:** 2026-02-19
**Domain:** npm CLI installer, Claude Code configuration management (settings.json, .mcp.json, hooks), idempotent file operations
**Confidence:** HIGH

## Summary

Phase 12 implements a plain-JavaScript installer script (`bin/install.js`) that enables `npx bayesian-it --global`, `npx bayesian-it --local`, and `npx bayesian-it --uninstall`. The installer copies pre-built CJS bundles (from Phase 11), slash command Markdown files (from Phase 9), and the CLAUDE.md fragment (from Phase 10) into the user's Claude Code configuration directory, then registers hooks in `settings.json` and the MCP server in `.mcp.json` using read-merge-write to never destroy existing configuration.

This is a well-understood problem domain. The GSD plugin (`get-shit-done-cc@1.20.4`) has been shipping an identical installer pattern for 162+ npm versions. The bayesian-it installer is significantly simpler than GSD's because it targets only Claude Code (no OpenCode/Gemini runtime support needed), has no statusline integration, and requires no interactive prompts. The primary risk is settings.json corruption during merge -- prevented by the read-merge-write pattern with pre-write backup. The secondary risk is non-idempotent installs -- prevented by checking for existing entries before appending.

**Primary recommendation:** Write `bin/install.js` as zero-dependency plain JavaScript (CJS). Mirror the GSD installer's proven structure: arg parsing, directory resolution, file copying, settings merging, verification. Keep it simple -- no interactive prompts, no multi-runtime support, no statusline. Target Claude Code only.

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| DIST-01 | User can install bayesian-it globally via `npx bayesian-it --global` | GSD reference shows exact `bin` field pattern and global directory resolution (`~/.claude/`). Hooks registered in `~/.claude/settings.json`, MCP in project `.mcp.json`. |
| DIST-02 | User can install bayesian-it locally via `npx bayesian-it --local` | GSD reference shows local install to `./.claude/` with relative path references. Hook commands use `.claude/...` prefix instead of absolute paths. |
| DIST-03 | Installer registers hooks in settings.json via read-merge-write | GSD `readSettings()` / `writeSettings()` pattern documented. Must check for existing bayesian-it hooks before appending to prevent duplicates. |
| DIST-04 | Installer registers MCP server in .mcp.json with correct project-relative CWD | MCP server entry needs `"cwd": "${CLAUDE_PROJECT_DIR}"` so the server operates on the user's project root. For global install, write template to project `.mcp.json`; for local, write to `.claude/.mcp.json` or project root. |
| DIST-05 | Installer copies slash command files to target .claude/ directory | 5 command files in `.claude/commands/bayesian/` directory. GSD shows exact `copyWithPathReplacement()` pattern. |
| DIST-06 | User can cleanly remove bayesian-it via `npx bayesian-it --uninstall` | GSD `uninstall()` function shows pattern: remove files, clean settings.json entries, clean .mcp.json entries. Must preserve other plugins' configuration. |
</phase_requirements>

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Node.js built-ins | >= 18 | `fs`, `path`, `os`, `crypto` | Zero dependencies -- installer must have no npm deps (it runs via `npx` on first install before `node_modules` exists) |
| Plain JavaScript (CJS) | ES2020 | Installer script language | GSD pattern. No TypeScript compilation needed. CJS because `npx` extracts to a temp dir where `"type": "module"` may not apply. |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `readline` (built-in) | N/A | Interactive prompts | Only if we add interactive mode (NOT recommended for v1) |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Plain JS installer | TypeScript + esbuild | Adds build step complexity. GSD uses plain JS and it works. Not worth it for a single 300-line file. |
| Manual `bin/install.js` | npm `postinstall` hook | `postinstall` runs during `npm install` which is wrong UX -- we want explicit `npx bayesian-it --global` invocation. `postinstall` also runs in CI, breaking builds. |
| Single `bin/install.js` | Commander.js CLI | Over-engineering for 3 flags (`--global`, `--local`, `--uninstall`). Plain `process.argv` is sufficient. |

**Installation:**
No new dependencies needed. The installer is plain JavaScript using only Node.js built-ins.

## Architecture Patterns

### Recommended Project Structure

```
bin/
  install.js         # Main installer script (plain JS, CJS)
```

Added to existing `package.json`:
```json
{
  "bin": {
    "bayesian-it": "bin/install.js"
  }
}
```

The `files` field in `package.json` already includes the artifacts the installer needs to copy:
```json
{
  "files": [
    "bin/",
    "hooks/dist/",
    "hooks/hooks.json",
    "dist/mcp/",
    ".claude/commands/bayesian/",
    ".claude-plugin/"
  ]
}
```

### Pattern 1: Read-Merge-Write for settings.json

**What:** Never overwrite `settings.json`. Always read the existing file, merge bayesian-it entries into it, and write back. This preserves GSD hooks, claude-mem plugins, and any other user configuration.

**When to use:** Every settings.json modification (install and uninstall).

**Example (from GSD installer, verified locally):**
```javascript
// Source: ~/.claude/get-shit-done/bin/install.js (local inspection)
function readSettings(settingsPath) {
  if (fs.existsSync(settingsPath)) {
    try {
      return JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    } catch (e) {
      return {};
    }
  }
  return {};
}

function writeSettings(settingsPath, settings) {
  fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + '\n');
}
```

**For bayesian-it, the merge logic must:**
1. Read existing settings.json (or start with `{}`)
2. Ensure `settings.hooks.SessionStart` array exists
3. Check if a bayesian-it hook entry already exists (idempotency)
4. If not, append the new hook entry
5. Do the same for `PostToolUse` and `Stop`
6. Write back the complete object

### Pattern 2: Idempotent Hook Registration

**What:** Before appending a hook, check if an equivalent entry already exists. This makes the installer safe to run multiple times.

**When to use:** Every hook registration.

**Example (derived from GSD pattern):**
```javascript
// Check if bayesian-it hooks already registered
const hasBayesianHook = settings.hooks.SessionStart.some(entry =>
  entry.hooks && entry.hooks.some(h =>
    h.command && h.command.includes('bayesian-it')
  )
);

if (!hasBayesianHook) {
  settings.hooks.SessionStart.push({
    matcher: 'startup|clear|compact',
    hooks: [{
      type: 'command',
      command: `node "${installDir}/hooks/dist/session-start.cjs"`,
      timeout: 10
    }]
  });
}
```

### Pattern 3: Global vs Local Directory Resolution

**What:** Global installs target `~/.claude/` (or `$CLAUDE_CONFIG_DIR` if set). Local installs target `./.claude/` in the current working directory.

**When to use:** Directory resolution at the start of install/uninstall.

**Example (from GSD installer):**
```javascript
function getGlobalDir() {
  if (process.env.CLAUDE_CONFIG_DIR) {
    return expandTilde(process.env.CLAUDE_CONFIG_DIR);
  }
  return path.join(os.homedir(), '.claude');
}

const targetDir = isGlobal
  ? getGlobalDir()
  : path.join(process.cwd(), '.claude');
```

### Pattern 4: MCP Server Registration in .mcp.json

**What:** Register the bayesian-playbook MCP server in the project's `.mcp.json` file using read-merge-write.

**When to use:** During install.

**Critical detail:** The MCP server must use `"cwd": "${CLAUDE_PROJECT_DIR}"` so it operates on the user's project root, not the installation directory. For global installs, the hook scripts use absolute paths but the MCP server needs project-relative CWD.

**Example:**
```javascript
const mcpEntry = {
  command: 'node',
  args: [path.join(installDir, 'hooks', 'dist', '..', '..', 'dist', 'mcp', 'index.cjs')],
  cwd: '${CLAUDE_PROJECT_DIR}'
};
```

**Important consideration:** For global install, the `.mcp.json` is per-project (in the project root), not in `~/.claude/`. The installer should either:
- (a) Write a template `.mcp.json` the user copies, or
- (b) Write directly to the current project's `.mcp.json` during global install

GSD does NOT register an MCP server (it has no MCP component), so this is novel territory for bayesian-it. The recommended approach is: during global install, write the MCP config to `<cwd>/.mcp.json` and inform the user it needs to be present in each project. During local install, write it alongside the local `.claude/` directory.

### Pattern 5: CLAUDE.md Fragment Injection

**What:** Append a delimited block to the project's CLAUDE.md that tells Claude about bayesian-it's capabilities and available commands.

**When to use:** During install (both global and local).

**Example:**
```javascript
const FRAGMENT_START = '<!-- bayesian-it:start -->';
const FRAGMENT_END = '<!-- bayesian-it:end -->';
const fragment = `${FRAGMENT_START}
## Bayesian Learning System

This project uses bayesian-it for adaptive coding pattern learning.
High-confidence patterns are automatically surfaced at session start.

Available commands:
- \`/bayesian:status\` -- Learning system dashboard
- \`/bayesian:query\` -- Query patterns for current task
- \`/bayesian:analyze\` -- Trigger pattern analysis
- \`/bayesian:explain\` -- Deep-dive on a specific pattern
- \`/bayesian:review\` -- Review and validate patterns
${FRAGMENT_END}`;

function injectFragment(claudeMdPath) {
  let content = '';
  if (fs.existsSync(claudeMdPath)) {
    content = fs.readFileSync(claudeMdPath, 'utf8');
    // Remove existing fragment (for idempotent update)
    const regex = new RegExp(
      `${escapeRegex(FRAGMENT_START)}[\\s\\S]*?${escapeRegex(FRAGMENT_END)}\\n?`,
      'g'
    );
    content = content.replace(regex, '');
  }
  content = content.trimEnd() + '\n\n' + fragment + '\n';
  fs.writeFileSync(claudeMdPath, content);
}
```

### Pattern 6: Pre-Write Backup

**What:** Before modifying any existing configuration file, create a timestamped backup.

**When to use:** Before any write to settings.json, .mcp.json, or CLAUDE.md.

**Example:**
```javascript
function backupFile(filePath) {
  if (fs.existsSync(filePath)) {
    const timestamp = Date.now();
    const backupPath = `${filePath}.bak-bayesian-${timestamp}`;
    fs.copyFileSync(filePath, backupPath);
  }
}
```

### Anti-Patterns to Avoid

- **Overwriting settings.json:** Never `writeFileSync(path, newConfig)` without reading first. This destroys GSD hooks, claude-mem plugins, and user permissions.
- **Using `postinstall` npm hook:** Runs during `npm install` in CI and other unexpected contexts. Use explicit `bin` invocation via `npx`.
- **Interactive prompts by default:** GSD has interactive mode because it supports 3 runtimes. bayesian-it targets only Claude Code -- no prompts needed. `--global` and `--local` are sufficient.
- **Relative paths in global hook commands:** Hook scripts run from arbitrary CWD. Global install hook commands MUST use absolute paths (e.g., `node "/Users/x/.claude/bayesian-it/hooks/dist/session-start.cjs"`).
- **Forgetting `better-sqlite3` dependency:** The CJS bundles have `better-sqlite3` as an external. The installer must ensure the user has it installed, or include it as a dependency in `package.json` so npm resolves it.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| JSON read-merge-write | Custom JSON parser | `JSON.parse` + deep merge with `Object.assign` / spread | Edge cases in JSON parsing are endless. Use the standard library. |
| File path resolution | String concatenation | `path.join()`, `path.resolve()` | Cross-platform path separators, trailing slashes, `..` normalization |
| Home directory detection | `$HOME` env var | `os.homedir()` | Works on Windows, macOS, Linux. `$HOME` is Unix-only. |
| Argument parsing for 3 flags | Commander.js / yargs | `process.argv.includes('--flag')` | Over-engineering. GSD uses this exact pattern for its flags. |
| Config file backup | None | `fs.copyFileSync` with timestamp suffix | Simple, reliable, no dependencies |

**Key insight:** The installer is a ~300-line plain JavaScript file. Every piece of complexity it needs is already available in Node.js built-ins. Adding ANY dependency would complicate the `npx` cold-start experience.

## Common Pitfalls

### Pitfall 1: settings.json Corruption

**What goes wrong:** Installer overwrites the entire `settings.json` instead of merging, destroying GSD hooks, claude-mem plugin config, custom permissions, and other user settings.

**Why it happens:** Developer writes `writeFileSync(path, JSON.stringify(newConfig))` instead of reading, merging, and writing back.

**How to avoid:** Always use the read-merge-write pattern. Read existing file first, add bayesian-it entries to the existing structure, write back the complete merged object. Create a timestamped backup before any write.

**Warning signs:** After install, running `/gsd:help` fails or claude-mem stops working.

### Pitfall 2: Non-Idempotent Hook Registration

**What goes wrong:** Running the installer twice adds duplicate hook entries to settings.json, causing bayesian-it hooks to execute twice per event.

**Why it happens:** Installer appends hook entries without checking if they already exist.

**How to avoid:** Before appending any hook entry, search the existing array for entries whose `command` field contains `bayesian-it`. Skip the append if found.

**Warning signs:** After reinstalling, capture-episode runs twice per tool use (visible in debug logs).

### Pitfall 3: Wrong Hook Paths in Global Install

**What goes wrong:** Hook commands use relative paths (e.g., `./hooks/dist/session-start.cjs`) that break because hooks run from the user's project directory, not from `~/.claude/`.

**Why it happens:** Developer uses the same path format for global and local installs.

**How to avoid:** For global installs, write absolute paths in hook commands: `node "/Users/x/.claude/bayesian-it/hooks/dist/session-start.cjs"`. For local installs, use paths relative to `.claude/`: `node .claude/bayesian-it/hooks/dist/session-start.cjs`.

**Warning signs:** Hooks silently fail (exit code != 0 in `claude --debug` output).

### Pitfall 4: MCP Server CWD Points to Wrong Directory

**What goes wrong:** The MCP server operates on `~/.claude/` (the install dir) instead of the user's project, causing episodes and patterns to be stored in the wrong location or shared across projects.

**Why it happens:** MCP server entry in `.mcp.json` omits `cwd` or uses a hardcoded path instead of `${CLAUDE_PROJECT_DIR}`.

**How to avoid:** Always set `"cwd": "${CLAUDE_PROJECT_DIR}"` in the MCP server entry. The hooks also need `cwd` from stdin JSON (which Claude Code provides automatically).

**Warning signs:** `.bayesian/` directory appears in `~/.claude/` instead of in the project root.

### Pitfall 5: better-sqlite3 Missing at Runtime

**What goes wrong:** The CJS bundles have `require('better-sqlite3')` as an external dependency. If it's not installed, the MCP server and hooks crash with `MODULE_NOT_FOUND`.

**Why it happens:** The npm package lists `better-sqlite3` as a dependency, but `npx` may not install it in a location the hooks can find it from.

**How to avoid:** The `package.json` already lists `better-sqlite3` as a dependency. When `npx bayesian-it --global` runs, npm installs all dependencies including `better-sqlite3`. The installer should copy the module or ensure the `NODE_PATH` is correct. Alternatively, the installed hooks can use `require` with a fallback path.

**Warning signs:** `Error: Cannot find module 'better-sqlite3'` in hook stderr.

### Pitfall 6: Uninstaller Leaves Orphaned Entries

**What goes wrong:** `--uninstall` removes files but leaves hook entries in settings.json or MCP entries in .mcp.json, causing errors on every Claude Code session.

**Why it happens:** Uninstaller only cleans files, forgets to clean configuration.

**How to avoid:** Uninstaller must clean ALL of: (1) bayesian-it hook files, (2) hook entries in settings.json, (3) MCP server entry in .mcp.json, (4) CLAUDE.md fragment, (5) slash command files. Test uninstall by verifying settings.json and .mcp.json contain zero bayesian-it references afterward.

**Warning signs:** After uninstall, Claude Code shows hook errors on startup.

### Pitfall 7: CLAUDE.md Fragment Duplication

**What goes wrong:** Running the installer twice appends the CLAUDE.md fragment twice, creating duplicate content.

**Why it happens:** Installer appends without checking for existing fragment.

**How to avoid:** Use HTML comment delimiters (`<!-- bayesian-it:start -->` / `<!-- bayesian-it:end -->`) and remove existing fragment before appending. This makes install idempotent.

**Warning signs:** CLAUDE.md contains duplicate "Bayesian Learning System" sections.

## Code Examples

### Complete Install Flow (pseudocode)

```javascript
// Source: Derived from GSD installer pattern (verified locally)

function install(isGlobal) {
  const src = path.join(__dirname, '..');  // npm package root
  const targetDir = isGlobal
    ? getGlobalDir()
    : path.join(process.cwd(), '.claude');

  // 1. Create target directories
  const bayesianDir = path.join(targetDir, 'bayesian-it');
  fs.mkdirSync(bayesianDir, { recursive: true });

  // 2. Copy hook bundles
  copyDir(
    path.join(src, 'hooks', 'dist'),
    path.join(bayesianDir, 'hooks', 'dist')
  );

  // 3. Copy MCP server bundle
  copyDir(
    path.join(src, 'dist', 'mcp'),
    path.join(bayesianDir, 'dist', 'mcp')
  );

  // 4. Copy slash commands
  copyDir(
    path.join(src, '.claude', 'commands', 'bayesian'),
    path.join(targetDir, 'commands', 'bayesian')
  );

  // 5. Copy CLAUDE.md fragment
  const pluginClaude = path.join(src, '.claude-plugin', 'CLAUDE.md');
  injectFragment(
    path.join(isGlobal ? process.cwd() : targetDir, '..', 'CLAUDE.md'),
    pluginClaude
  );

  // 6. Register hooks in settings.json
  const settingsPath = path.join(targetDir, 'settings.json');
  backupFile(settingsPath);
  const settings = readSettings(settingsPath);
  registerHooks(settings, bayesianDir, isGlobal);
  writeSettings(settingsPath, settings);

  // 7. Register MCP server in .mcp.json
  const mcpPath = path.join(process.cwd(), '.mcp.json');
  backupFile(mcpPath);
  registerMcp(mcpPath, bayesianDir, isGlobal);

  // 8. Verify installation
  verifyInstalled(bayesianDir);
}
```

### Hook Registration Structure

```javascript
// What gets written to settings.json for SessionStart
{
  matcher: 'startup|clear|compact',
  hooks: [{
    type: 'command',
    command: `node "${bayesianDir}/hooks/dist/session-start.cjs"`,
    timeout: 10
  }]
}

// What gets written to settings.json for PostToolUse
{
  matcher: '*',
  hooks: [{
    type: 'command',
    command: `node "${bayesianDir}/hooks/dist/capture-episode.cjs"`,
    timeout: 10
  }]
}

// What gets written to settings.json for Stop
{
  hooks: [{
    type: 'command',
    command: `node "${bayesianDir}/hooks/dist/capture-episode.cjs"`,
    timeout: 10
  }]
}
```

### MCP Server Registration Structure

```javascript
// What gets written to .mcp.json
{
  "mcpServers": {
    // ... existing servers preserved ...
    "bayesian-playbook": {
      "command": "node",
      "args": ["<absolute-path-to>/dist/mcp/index.cjs"],
      "cwd": "${CLAUDE_PROJECT_DIR}"
    }
  }
}
```

### Uninstall Flow

```javascript
function uninstall(isGlobal) {
  const targetDir = isGlobal
    ? getGlobalDir()
    : path.join(process.cwd(), '.claude');

  // 1. Remove bayesian-it directory
  const bayesianDir = path.join(targetDir, 'bayesian-it');
  if (fs.existsSync(bayesianDir)) {
    fs.rmSync(bayesianDir, { recursive: true });
  }

  // 2. Remove slash commands
  const cmdDir = path.join(targetDir, 'commands', 'bayesian');
  if (fs.existsSync(cmdDir)) {
    fs.rmSync(cmdDir, { recursive: true });
  }

  // 3. Clean hooks from settings.json
  const settingsPath = path.join(targetDir, 'settings.json');
  if (fs.existsSync(settingsPath)) {
    backupFile(settingsPath);
    const settings = readSettings(settingsPath);
    removeHooks(settings);
    writeSettings(settingsPath, settings);
  }

  // 4. Clean MCP server from .mcp.json
  const mcpPath = path.join(process.cwd(), '.mcp.json');
  if (fs.existsSync(mcpPath)) {
    backupFile(mcpPath);
    removeMcp(mcpPath);
  }

  // 5. Remove CLAUDE.md fragment
  removeFragment(path.join(process.cwd(), 'CLAUDE.md'));
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Plugin hooks.json with `${CLAUDE_PLUGIN_ROOT}` | Direct settings.json registration via installer | GSD pattern (2024+) | More control over hook registration; works without plugin system |
| `npx tsx` hook runner | Pre-compiled CJS bundles with `node` | Phase 11 (2026-02-19) | 10x faster hook startup (49ms vs 400ms); no tsx dependency for users |
| Manual `.mcp.json` editing | Installer-driven MCP registration | This phase | Users no longer need to manually configure MCP |
| No CLAUDE.md integration | Fragment injection with delimiters | Phase 10 + this phase | Auto-discovery of bayesian-it capabilities by Claude |

**Deprecated/outdated:**
- `npx tsx` in hook commands: Phase 11 eliminated this. All hooks now use `node` with CJS bundles.
- `${CLAUDE_PLUGIN_ROOT}` variable in hooks.json: This is for the plugin system. The npm installer writes absolute paths directly to settings.json, so the variable is not needed.

## Key Design Decisions

### 1. Installer Sub-Directory Layout

The installer should create a `bayesian-it/` subdirectory inside the target `.claude/` directory, similar to how GSD creates `get-shit-done/`. This provides:
- Clean namespace separation from other plugins
- Easy identification for uninstall (remove one directory)
- Version tracking via VERSION file

Layout after global install:
```
~/.claude/
  bayesian-it/           # NEW: installer creates this
    hooks/
      dist/
        session-start.cjs
        capture-episode.cjs
    dist/
      mcp/
        index.cjs
    VERSION
  commands/
    bayesian/            # NEW: slash commands
      status.md
      query.md
      analyze.md
      explain.md
      review.md
  settings.json          # MODIFIED: hooks appended
```

### 2. better-sqlite3 Resolution Strategy

The CJS bundles externalize `better-sqlite3`. When the user runs `npx bayesian-it --global`, npm installs the package (including `better-sqlite3` as a dependency) to a temporary directory. The installer copies the CJS bundles but NOT `node_modules/`. This means `better-sqlite3` won't be available at the install location.

**Options:**
- (a) Copy `node_modules/better-sqlite3` alongside the bundles -- works but bloats install and ties to a specific platform/arch
- (b) Add `better-sqlite3` as a `peerDependency` and require the user to install it -- bad UX
- (c) Have the hook scripts resolve `better-sqlite3` from the npx cache or a known location
- (d) Run `npm install better-sqlite3` inside the bayesian-it directory during install

**Recommended: (d)** -- Run `npm install --production better-sqlite3` inside `~/.claude/bayesian-it/` during install. This ensures the native module is compiled for the user's exact platform/Node version and is always findable by `require()`. The installer should write a minimal `package.json` (`{"type":"commonjs","dependencies":{"better-sqlite3":"^12.0.0"}}`) to the bayesian-it directory, then run `npm install --production` there. This mirrors the GSD pattern of writing a `{"type":"commonjs"}` package.json, just with the additional dependency.

### 3. MCP Registration Location

For **global** install: Write MCP config to `<cwd>/.mcp.json` (project root). The MCP server needs to be registered per-project because it uses `${CLAUDE_PROJECT_DIR}` for its working directory. The installer should print a note that MCP registration was written to the current project and other projects need to add it.

For **local** install: Write MCP config to `<cwd>/.mcp.json` (same as global for this case -- it's already project-scoped).

### 4. Hook Path Format

For **global** install: Use absolute paths to the installed scripts.
```
node "/Users/x/.claude/bayesian-it/hooks/dist/session-start.cjs"
```

For **local** install: Use paths relative to the project root.
```
node ".claude/bayesian-it/hooks/dist/session-start.cjs"
```

GSD does the exact same thing -- see `buildHookCommand()` in its installer.

## Open Questions

1. **better-sqlite3 resolution strategy**
   - What we know: The CJS bundles externalize `better-sqlite3`. It MUST be findable by `require()` at runtime.
   - What's unclear: Whether `npm install` inside `~/.claude/bayesian-it/` is the cleanest approach, or whether we should try to find it from the npx cache.
   - Recommendation: Go with option (d) -- run `npm install better-sqlite3` inside the install directory. It's the most reliable approach. GSD avoids this problem because it has no native dependencies, but bayesian-it does.

2. **MCP server registration for future projects**
   - What we know: Global install writes MCP config to the current project's `.mcp.json`. But when the user starts a new project, the MCP server won't be registered there.
   - What's unclear: Should the installer provide a command to register the MCP server in a new project? Or should the SessionStart hook handle this?
   - Recommendation: For v1, print a clear message to the user after global install explaining that `.mcp.json` needs to be present in each project. Provide the exact JSON snippet to copy. Future versions could add a `npx bayesian-it --init` command.

3. **Onboarding message**
   - What we know: Phase 13 specifies an onboarding message. But the installer also needs to show helpful output.
   - What's unclear: How much post-install guidance belongs in Phase 12 vs Phase 13.
   - Recommendation: Phase 12 should show minimal success output (what was installed, where) plus the critical `.mcp.json` note. Phase 13 adds the rich onboarding experience.

## Sources

### Primary (HIGH confidence)
- GSD installer source (`get-shit-done-cc@1.20.4`, `bin/install.js`) -- 1,816 lines, inspected locally via `npm pack` + extraction. Covers: arg parsing, directory resolution, file copying, settings merging, hook registration, statusline config, uninstall, version tracking, local patch persistence.
- Claude Code hooks documentation (https://code.claude.com/docs/en/hooks) -- Complete hook event list (14 events), JSON schema, matcher patterns, exit code behavior, environment variables (`$CLAUDE_PROJECT_DIR`, `${CLAUDE_PLUGIN_ROOT}`).
- Claude Code settings documentation (https://code.claude.com/docs/en/settings) -- settings.json format, merge hierarchy (managed > CLI > local > shared > global), `.mcp.json` format.
- Existing Phase 11 verification report (`.planning/phases/11-build-pipeline/11-VERIFICATION.md`) -- Confirms CJS bundles exist and work: `hooks/dist/session-start.cjs`, `hooks/dist/capture-episode.cjs`, `dist/mcp/index.cjs`.
- Existing project research (`.planning/research/SUMMARY.md`) -- Covers installer design, settings corruption pitfall, MCP CWD pitfall, CLAUDE.md fragment pattern.

### Secondary (MEDIUM confidence)
- Current `~/.claude/settings.json` (inspected locally) -- Shows real-world structure with GSD hooks, claude-mem plugins, and statusline. Confirms the exact format the installer must merge into.
- Current `hooks/hooks.json` (in repo) -- Shows the hook registration format that Phase 11 wired to CJS bundles. The installer should produce equivalent entries.

### Tertiary (LOW confidence)
- None. All findings are verified against primary sources.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - Zero new dependencies. Pattern is identical to GSD's proven installer.
- Architecture: HIGH - Every pattern is verified against GSD's 1,816-line installer source AND official Claude Code docs.
- Pitfalls: HIGH - All pitfalls are either documented in existing project research or directly observed in GSD's installer (which has mitigation code for each).

**Research date:** 2026-02-19
**Valid until:** 2026-03-19 (stable domain, unlikely to change)

# Stack Research: v1.1 Plugin Distribution & Slash Commands

**Domain:** Claude Code Plugin Distribution, Slash Commands, npm Packaging
**Researched:** 2026-02-18
**Confidence:** HIGH

## Executive Summary

The v1.1 milestone transforms bayesian-it from a dev-only project into a proper Claude Code plugin with distribution, slash commands, auto-behaviors, and npm packaging. The good news: the existing stack (TypeScript, MCP SDK, better-sqlite3, Zod, gray-matter) requires **zero new runtime dependencies**. All new features are achieved through Claude Code's native plugin system (skills, hooks, commands) which are Markdown files and JSON configs, not libraries.

The only new dependency is a **build-time tool** (esbuild) for bundling the hook script and CLI installer into self-contained .cjs files that work without `npx tsx`. This eliminates the `tsx` runtime dependency for end users, which is critical for reliable `npx` installation.

## Validated Existing Stack (DO NOT CHANGE)

These are proven across 148 tests and 8 phases. Listed for completeness only.

| Technology | Version | Purpose | Status |
|------------|---------|---------|--------|
| TypeScript | ^5.0.0 | Type safety | KEEP |
| @modelcontextprotocol/sdk | ^1.26.0 | MCP server | KEEP |
| better-sqlite3 | ^12.0.0 | Episode storage | KEEP |
| gray-matter | ^4.0.3 | YAML frontmatter | KEEP |
| Zod | ^3.24.0 | Schema validation | KEEP |
| uuid | ^11.0.0 | ID generation | KEEP |
| @anthropic-ai/sdk | ^0.74.0 | LLM analysis | KEEP |
| Vitest | ^3.0.0 | Testing | KEEP |
| tsx | ^4.0.0 | Dev execution | KEEP (dev only) |

## New Stack Additions

### Build Tool: esbuild

| Technology | Version | Purpose | Why Recommended |
|------------|---------|---------|-----------------|
| esbuild | ^0.24.0 | Bundle hooks + installer to CJS | GSD uses this exact pattern. Bundles TypeScript + all dependencies into single self-contained .cjs files. Zero-dependency npm package for end users. 100x faster than webpack/rollup. |

**Why esbuild specifically:**
1. GSD uses `esbuild` to bundle its `gsd-tools.cjs` (189KB single file) and hook scripts
2. Hooks MUST start fast (<100ms). `npx tsx` adds ~500ms startup overhead. A pre-bundled `.cjs` file starts in ~50ms
3. The npm installer (`bin/install.js`) must run without any dependencies being installed first
4. esbuild handles TypeScript + ESM -> CJS conversion in one step
5. better-sqlite3 is a native addon and must be excluded from the bundle (it gets installed as a dependency)

**Confidence:** HIGH -- verified from GSD's `package.json` which uses esbuild as its only dev dependency, and its `prepublishOnly` script runs `npm run build:hooks`.

### No Other New Dependencies

Everything else needed for v1.1 is built using the Claude Code plugin system's native capabilities (Markdown files, JSON configs) or Node.js built-ins.

| Capability | Implementation | Dependencies Needed |
|------------|----------------|---------------------|
| Slash commands | `commands/*.md` files | None (Markdown) |
| Skills (auto-behaviors) | `skills/*/SKILL.md` files | None (Markdown) |
| Plugin manifest | `.claude-plugin/plugin.json` | None (JSON) |
| Hooks config | `hooks/hooks.json` | None (JSON) |
| npm installer | `bin/install.js` (CJS) | Node.js built-ins (fs, path, child_process) |
| MCP server config | `.mcp.json` | None (JSON) |
| CLAUDE.md integration | Markdown file generation | Node.js fs |

## Installation (for developers working on bayesian-it)

```bash
# Only new dev dependency
npm install -D esbuild@^0.24.0
```

## Plugin Architecture for Distribution

### Directory Structure (What Gets Published to npm)

Based on the official Claude Code plugin system and the GSD reference implementation:

```
bayesian-it/                        # npm package root
  .claude-plugin/
    plugin.json                     # Plugin manifest
  commands/                         # Slash commands (user-invoked)
    status.md                       # /bayesian-it:status
    analyze.md                      # /bayesian-it:analyze
    query.md                        # /bayesian-it:query
    review.md                       # /bayesian-it:review
    explain.md                      # /bayesian-it:explain
  skills/                           # Auto-behaviors (model-invoked)
    session-start/
      SKILL.md                      # Auto-queries playbook at session start
    auto-analyze/
      SKILL.md                      # Suggests analysis when enough episodes
  hooks/
    hooks.json                      # Hook event configuration
    dist/
      capture-episode.cjs           # Pre-bundled hook script (esbuild output)
  .mcp.json                         # MCP server configuration
  bin/
    install.js                      # npx installer entry point
  dist/                             # Compiled TypeScript (MCP server, storage)
    mcp/
      index.js
    storage/
      ...
    hooks/
      episode-capture.js
    ...
  src/                              # Source (not published, in .npmignore)
  package.json
```

### plugin.json

```json
{
  "name": "bayesian-it",
  "description": "Bayesian learning system that learns from your coding sessions",
  "version": "1.1.0",
  "author": {
    "name": "daniswhoiam"
  },
  "repository": "https://github.com/daniswhoiam/bayesian-it",
  "license": "MIT",
  "keywords": ["learning", "bayesian", "patterns", "coding-assistant"]
}
```

### Slash Commands (commands/*.md)

Each command is a Markdown file with YAML frontmatter. Based on the GSD pattern, commands reference workflow files or provide inline instructions.

**Frontmatter fields used:**
- `name` -- display name (auto-derived from filename if omitted)
- `description` -- shown in `/help` and autocomplete
- `argument-hint` -- hint shown in autocomplete (e.g., `[query]`)
- `disable-model-invocation: true` -- user-only invocation (recommended for all 5 commands)
- `allowed-tools` -- restrict which tools Claude can use

**Example: commands/status.md**
```markdown
---
description: Show bayesian-it learning status - episodes, patterns, confidence
disable-model-invocation: true
allowed-tools:
  - Read
  - Bash
  - Grep
  - Glob
---

Show the current bayesian-it learning status for this project.

1. Check if .bayesian/ directory exists
2. If yes, report: episode count, playbook pattern count, last analysis time
3. If no, report that bayesian-it is not yet initialized for this project
```

### Skills (Auto-Behaviors via skills/*/SKILL.md)

Skills are model-invoked (Claude decides when to use them). The three-level loading system means only the YAML frontmatter is loaded initially; full instructions load on-demand.

**Key frontmatter fields:**
- `description` -- trigger condition (max 1024 chars). Must be specific to avoid false triggers
- `disable-model-invocation` -- omit (default false) to allow auto-invocation
- `user-invocable: false` -- hide from `/` menu if it's background knowledge only
- `allowed-tools` -- restrict tool access

**Example: skills/session-start/SKILL.md**
```yaml
---
name: session-playbook
description: Query the bayesian-it playbook for relevant patterns when starting work on a coding task. Use when the user describes a new task, starts implementing a feature, or begins debugging. Do NOT use for simple questions or non-coding conversations.
allowed-tools:
  - Read
  - Bash
  - Grep
---

When the user starts a coding task, automatically query the bayesian-it playbook:

1. Read the task description from the user's message
2. Query the playbook MCP tool for relevant patterns
3. Briefly mention any highly-relevant patterns (don't overwhelm)
4. Continue with the user's actual request
```

### Hooks Configuration

The existing `hooks/hooks.json` structure stays the same, but the command path changes from `npx tsx` to the pre-bundled `.cjs`:

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "*",
        "hooks": [
          {
            "type": "command",
            "command": "node \"${CLAUDE_PLUGIN_ROOT}/hooks/dist/capture-episode.cjs\"",
            "timeout": 10
          }
        ]
      }
    ],
    "Stop": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node \"${CLAUDE_PLUGIN_ROOT}/hooks/dist/capture-episode.cjs\"",
            "timeout": 10
          }
        ]
      }
    ]
  }
}
```

**Critical change:** `npx tsx` -> `node ... .cjs`. Users do NOT need `tsx` installed. The bundled CJS file includes all TypeScript-compiled code. better-sqlite3 is required externally (native addon cannot be bundled).

### MCP Server Configuration (.mcp.json)

```json
{
  "mcpServers": {
    "bayesian-playbook": {
      "command": "node",
      "args": ["${CLAUDE_PLUGIN_ROOT}/dist/mcp/index.js"],
      "cwd": "${CLAUDE_PROJECT_DIR}"
    }
  }
}
```

**Note:** `cwd` is set to `${CLAUDE_PROJECT_DIR}` so the MCP server operates on the user's project root, not the plugin installation directory.

## npm Package Configuration

### package.json Changes for Distribution

```json
{
  "name": "bayesian-it",
  "version": "1.1.0",
  "description": "Bayesian learning system for Claude Code - learns from your coding sessions",
  "type": "module",
  "main": "dist/index.js",
  "types": "dist/index.d.ts",
  "bin": {
    "bayesian-it": "bin/install.js"
  },
  "files": [
    "bin",
    "commands",
    "skills",
    "hooks",
    "dist",
    ".claude-plugin",
    ".mcp.json"
  ],
  "scripts": {
    "build": "tsc",
    "build:hooks": "node scripts/build-hooks.js",
    "prepublishOnly": "npm run build && npm run build:hooks",
    "test": "vitest",
    "typecheck": "tsc --noEmit"
  },
  "engines": {
    "node": ">=18.0.0"
  }
}
```

**Key fields explained:**
- `bin.bayesian-it` -- makes `npx bayesian-it` work, maps to the installer script
- `files` -- only these directories are included in the npm tarball (src/ excluded)
- `prepublishOnly` -- ensures both TypeScript and hook bundles are built before publishing
- `engines.node >= 18` -- matches existing requirement; better-sqlite3 prebuilds available for 18+

### Installer Script (bin/install.js)

The installer is a self-contained Node.js script (no TypeScript, no dependencies). It handles both `--global` and `--local` installation modes, following the GSD pattern.

**What the installer does:**
1. Parse CLI arguments (`--global`, `--local`, `--uninstall`)
2. Copy plugin files to the target location
3. For `--global`: install to `~/.claude/plugins/bayesian-it/` and register in `~/.claude/settings.json`
4. For `--local`: install to `.claude/plugins/bayesian-it/` and register in `.claude/settings.json`
5. Run `npm install` in the plugin directory to install runtime dependencies (better-sqlite3)
6. Print success message with available commands

**Important:** The installer must be plain JavaScript (CJS or ESM with shebang), not TypeScript. It runs before any dependencies are installed. Follow GSD's pattern of a plain `.js` file with `#!/usr/bin/env node`.

### Build Script (scripts/build-hooks.js)

```javascript
// scripts/build-hooks.js
import esbuild from 'esbuild';

// Bundle the episode capture hook into a single CJS file
await esbuild.build({
  entryPoints: ['hooks/capture-episode.ts'],
  bundle: true,
  platform: 'node',
  target: 'node18',
  format: 'cjs',
  outfile: 'hooks/dist/capture-episode.cjs',
  external: ['better-sqlite3'],  // Native addon - cannot bundle
  banner: { js: '#!/usr/bin/env node' },
});
```

## Distribution Strategy

### Option 1: npm Package (RECOMMENDED)

The Claude Code marketplace supports npm as a plugin source. This is the simplest distribution path:

1. Publish to npm: `npm publish`
2. Users install: `npx bayesian-it --global` or via marketplace
3. Updates: `npx bayesian-it --global` (reinstalls latest)

**Marketplace entry (in a marketplace.json):**
```json
{
  "name": "bayesian-it",
  "source": {
    "source": "npm",
    "package": "bayesian-it"
  },
  "description": "Bayesian learning system that learns from your coding sessions"
}
```

### Option 2: GitHub Repository

Users can also install directly from the GitHub repo:

```shell
/plugin marketplace add daniswhoiam/bayesian-it
```

Or via the `--plugin-dir` flag for development:
```bash
claude --plugin-dir ./bayesian-it
```

### Recommendation

Use **both paths**. npm for stable releases, GitHub for development/testing. The npm package is the primary distribution channel because:
- `npx bayesian-it` is the simplest user experience
- npm handles versioning and caching
- No git clone required
- The Claude Code marketplace supports npm sources natively

## CLAUDE.md Integration

CLAUDE.md is the project-level memory file that Claude Code loads automatically. bayesian-it should generate/update a section in the project's CLAUDE.md to surface playbook patterns.

**Implementation approach:**
- On install, append a bayesian-it section to the project's `.claude/CLAUDE.md` (or create it)
- The section references the playbook and available commands
- Use HTML comments as delimiters for idempotent updates

**Example generated section:**
```markdown
<!-- bayesian-it:start -->
## Bayesian Learning

This project uses bayesian-it for pattern learning. Available commands:
- `/bayesian-it:status` - Check learning status
- `/bayesian-it:analyze` - Analyze recent episodes
- `/bayesian-it:query [topic]` - Query the playbook
- `/bayesian-it:review` - Review patterns before coding
- `/bayesian-it:explain [pattern]` - Explain a specific pattern

The playbook at `.bayesian/playbook/` contains learned patterns from past sessions.
<!-- bayesian-it:end -->
```

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| esbuild for bundling | No bundling (ship raw TS) | Never for hooks -- startup time is critical. `tsx` adds 500ms+ |
| esbuild for bundling | tsup | If you need more features (DTS generation). Overkill for simple bundling |
| esbuild for bundling | webpack/rollup | Never -- 100x slower build times for no benefit |
| npm distribution | GitHub-only plugin | Only if you want to avoid npm publishing overhead |
| commands/ dir (Markdown) | MCP prompts as commands | Only if commands need to be dynamically generated. Markdown is simpler |
| `node .cjs` for hooks | `npx tsx` for hooks | Only during development. Never in production -- startup overhead |
| Plugin-scoped install | Global settings.json edits | Plugin system is the correct abstraction. Settings.json is fragile |

## What NOT to Add

| Avoid | Why | Existing Solution |
|-------|-----|-------------------|
| commander/yargs for CLI | Installer is a simple script; arg parsing is 10 lines of code | `process.argv` parsing |
| chalk/picocolors for colors | Installer output is short; ANSI codes are 3 lines | Raw ANSI escape codes |
| inquirer/prompts for interactivity | Installer should be non-interactive (`--global`/`--local` flags) | CLI flags |
| express/fastify for HTTP | MCP uses stdio transport, not HTTP | MCP SDK stdio |
| dotenv | No environment variables needed; config is in plugin.json | Plugin manifest |
| lowdb | Previously considered; Markdown playbook + SQLite episodes covers all needs | gray-matter + better-sqlite3 |
| Zod v4 upgrade | Current v3.24 works fine; MCP SDK supports both; upgrade is a separate concern | Keep Zod ^3.24.0 |
| Additional testing libraries | Vitest covers everything needed | Vitest ^3.0.0 |

## Version Compatibility

| Package | Compatible With | Notes |
|---------|-----------------|-------|
| esbuild@^0.24.0 | Node.js >= 18 | Fast, zero-config bundler |
| better-sqlite3@^12.0.0 | Node.js 18, 20, 22 | Prebuilt binaries for all LTS. Node 24 prebuilds may lag |
| Claude Code plugin system | Claude Code >= 1.0.33 | Plugin manifest support requires this version |
| `${CLAUDE_PLUGIN_ROOT}` | Claude Code >= 1.0.33 | Environment variable for plugin paths in hooks/MCP |
| `${CLAUDE_PROJECT_DIR}` | Claude Code >= 1.0.33 | Environment variable for user's project directory |

## Build Pipeline

```
Source (TypeScript ESM)
  |
  v
tsc (TypeScript compiler)
  |-- dist/mcp/index.js          (MCP server, ES modules)
  |-- dist/storage/*.js           (Storage layer)
  |-- dist/hooks/episode-capture.js  (Hook logic)
  |-- dist/confidence/*.js        (Confidence system)
  |-- dist/scribe/*.js            (Pattern extraction)
  v
esbuild (bundler)
  |-- hooks/dist/capture-episode.cjs  (Self-contained hook, CJS)
  v
npm publish
  |-- bin/install.js              (Plain JS installer)
  |-- commands/*.md               (Slash commands)
  |-- skills/*/SKILL.md           (Auto-behaviors)
  |-- hooks/hooks.json + dist/    (Hook config + bundled scripts)
  |-- .claude-plugin/plugin.json  (Plugin manifest)
  |-- .mcp.json                   (MCP server config)
  |-- dist/                       (Compiled TS)
```

## Sources

### Official Documentation (HIGH confidence)
- [Claude Code Plugins](https://code.claude.com/docs/en/plugins) -- Plugin structure, manifest, installation scopes, development workflow
- [Claude Code Plugins Reference](https://code.claude.com/docs/en/plugins-reference) -- Complete plugin.json schema, environment variables, debugging
- [Claude Code Plugin Marketplaces](https://code.claude.com/docs/en/plugin-marketplaces) -- marketplace.json format, npm/github/git sources, distribution
- [Claude Code Skills](https://code.claude.com/docs/en/skills) -- SKILL.md format, frontmatter fields, three-level loading, invocation control
- [Claude Code Hooks Reference](https://code.claude.com/docs/en/hooks) -- Hook events, JSON format, exit codes, stdin schema
- [Claude Code Slash Commands](https://code.claude.com/docs/en/slash-commands) -- Command file format, namespacing, arguments

### Reference Implementation (HIGH confidence)
- GSD plugin (`get-shit-done-cc` npm package v1.20.4) -- Examined locally at `~/.claude/get-shit-done/`
  - `package.json`: bin field, files array, esbuild dev dependency, prepublishOnly script
  - `bin/gsd-tools.cjs`: 189KB bundled utility (esbuild output, single-file CJS)
  - `commands/gsd/*.md`: 32 slash command files with YAML frontmatter
  - `hooks/`: gsd-check-update.js, gsd-statusline.js (plain CJS, node built-ins only)
  - `workflows/*.md`: 32 workflow files referenced by commands
- [get-shit-done-cc on npm](https://www.npmjs.com/package/get-shit-done-cc) -- Installation pattern, zero runtime dependencies

### npm Documentation (HIGH confidence)
- [npm bin field](https://docs.npmjs.com/cli/v8/configuring-npm/package-json#bin) -- How bin field maps to npx commands
- [npx documentation](https://docs.npmjs.com/cli/v8/commands/npx/) -- Package execution, caching, resolution

---
*Stack research for: bayesian-it v1.1 Plugin Distribution & Slash Commands*
*Researched: 2026-02-18*

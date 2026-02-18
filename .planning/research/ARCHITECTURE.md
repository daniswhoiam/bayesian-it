# Architecture Research: v1.1 Plugin Distribution & UX

**Domain:** Claude Code plugin distribution, slash commands, auto-behaviors
**Researched:** 2026-02-18
**Confidence:** HIGH (based on actual GSD plugin analysis, Claude Code official docs, existing v1.0 codebase review)

## System Overview

v1.1 adds three architectural layers on top of the existing v1.0 engine: a user interaction layer (slash commands), an auto-behavior layer (CLAUDE.md directives), and a distribution layer (npm installer). The v1.0 engine (hooks, MCP, storage, scribe, confidence, seeds) remains unchanged.

```
┌─────────────────────────────────────────────────────────────────────┐
│                     Distribution Layer (NEW)                         │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐               │
│  │  npm package  │  │  bin/install  │  │   VERSION    │              │
│  │  (bayesian-it)│  │   .js/.cjs   │  │   tracking   │              │
│  └──────┬───────┘  └──────┬───────┘  └──────────────┘               │
│         │  npx             │  copies files to .claude/               │
├─────────┴──────────────────┴────────────────────────────────────────┤
│                     User Interaction Layer (NEW)                     │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐               │
│  │  /bayesian:* │  │  CLAUDE.md   │  │  hooks.json  │               │
│  │  slash cmds  │  │  auto-behav  │  │  (merged)    │               │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘               │
│         │ invokes          │ injects          │ registers             │
├─────────┴──────────────────┴──────────────────┴─────────────────────┤
│                     v1.0 Engine (EXISTING - unchanged)               │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐  │
│  │  Hooks   │ │   MCP    │ │  Scribe  │ │Confidence│ │  Seeds   │  │
│  │ (capture)│ │ (server) │ │(analysis)│ │ (Wilson) │ │(cold-st) │  │
│  └────┬─────┘ └────┬─────┘ └────┬─────┘ └────┬─────┘ └──────────┘  │
│       │             │            │             │                     │
├───────┴─────────────┴────────────┴─────────────┴────────────────────┤
│                     Storage Layer (EXISTING)                         │
│  ┌─────────────────┐  ┌─────────────────────┐                       │
│  │  .bayesian/     │  │  .bayesian/playbook/ │                      │
│  │  episodes.db    │  │  {id}.md files       │                      │
│  └─────────────────┘  └─────────────────────┘                       │
└─────────────────────────────────────────────────────────────────────┘
```

## New vs Modified Components

### New Components

| Component | Purpose | Location | Depends On |
|-----------|---------|----------|------------|
| **Slash Commands** | User-invokable workflows (5 commands) | `.claude/commands/bayesian/` | MCP tools (existing) |
| **CLAUDE.md Fragment** | Auto-behaviors injected at session start | Project root `CLAUDE.md` section | MCP tools (existing) |
| **Installer Script** | `npx bayesian-it` copies files to target | `bin/install.js` in npm package | Nothing (standalone) |
| **CLI Entry Point** | npm `bin` field routes `npx bayesian-it` | `bin/bayesian-it.cjs` | Installer |
| **Bundled Hook Script** | Pre-compiled hook for distribution | `dist/hooks/capture-episode.cjs` | Existing hook logic |
| **Bundled MCP Entry** | Pre-compiled MCP server for distribution | `dist/mcp/index.cjs` | Existing MCP logic |

### Modified Components (Build/Config Only)

| Component | Change | Rationale |
|-----------|--------|-----------|
| **package.json** | Add `bin` field, `files` field, build scripts | npm distribution |
| **tsconfig.json** | May need separate config for CJS bundle | Hooks/MCP need to run as standalone |
| **.mcp.json** | Template version for installer | Installer writes project-specific .mcp.json |
| **hooks.json** | Template version for installer | Installer writes project-specific hooks |

### Unchanged Components

Everything in `src/` remains unchanged. The slash commands and CLAUDE.md layer interact only through existing MCP tools (`query_playbook`, `analyze_episodes`) -- they do not import source code directly.

## Recommended Project Structure

### Source Repository (Development)

```
bayesian-it/
├── src/                           # EXISTING - v1.0 engine (unchanged)
│   ├── confidence/                # Wilson score confidence
│   ├── hooks/                     # Episode capture logic
│   │   ├── episode-capture.ts
│   │   └── types.ts
│   ├── mcp/                       # MCP server + tools
│   │   ├── index.ts
│   │   └── tools/
│   ├── scribe/                    # Pattern extraction engine
│   ├── seeds/                     # Pre-seeded catalog
│   └── storage/                   # SQLite + Markdown stores
├── commands/                      # NEW - slash command definitions
│   └── bayesian/                  # Namespace under /bayesian:*
│       ├── status.md              # /bayesian:status
│       ├── analyze.md             # /bayesian:analyze
│       ├── query.md               # /bayesian:query
│       ├── review.md              # /bayesian:review
│       └── explain.md             # /bayesian:explain
├── templates/                     # NEW - files the installer copies
│   ├── CLAUDE.md.fragment         # CLAUDE.md section to inject/append
│   ├── hooks.json                 # Hook registration template
│   └── mcp.json                   # MCP server registration template
├── bin/                           # NEW - distribution entry points
│   ├── bayesian-it.cjs            # npx entry: parses --global/--local
│   └── install.js                 # Core installer logic
├── hooks/                         # EXISTING - hook entry point
│   ├── capture-episode.ts
│   └── hooks.json
├── dist/                          # Build output (gitignored)
├── package.json
├── tsconfig.json
└── tsconfig.build.json            # NEW - separate config for CJS bundle
```

### Installed Structure (User's Project)

After `npx bayesian-it --local`:

```
target-project/
├── .claude/
│   ├── commands/
│   │   └── bayesian/              # Slash commands (copied)
│   │       ├── status.md
│   │       ├── analyze.md
│   │       ├── query.md
│   │       ├── review.md
│   │       └── explain.md
│   └── bayesian-it/               # Plugin core (copied)
│       ├── hooks/
│       │   └── capture-episode.cjs  # Compiled hook script
│       ├── mcp/
│       │   └── index.cjs           # Compiled MCP server entry
│       ├── node_modules/           # Bundled dependencies (or installed)
│       └── VERSION                 # Version tracking for updates
├── .mcp.json                      # MCP server registration (merged/created)
├── CLAUDE.md                      # Auto-behavior section appended
└── .bayesian/                     # Runtime data (created on first use)
    ├── episodes.db
    └── playbook/
        └── *.md
```

After `npx bayesian-it --global`:

```
~/.claude/
├── commands/
│   └── bayesian/                  # Slash commands (global scope)
│       ├── status.md
│       ├── analyze.md
│       ├── query.md
│       ├── review.md
│       └── explain.md
├── bayesian-it/                   # Plugin core (global)
│   ├── hooks/
│   │   └── capture-episode.cjs
│   ├── mcp/
│   │   └── index.cjs
│   ├── node_modules/
│   └── VERSION
├── hooks.json                     # Hook registration (merged)
└── settings.json                  # MCP server entry (merged)
```

### Structure Rationale

- **`commands/bayesian/`:** Namespaced under `bayesian/` so slash commands appear as `/bayesian:status`, avoiding collisions with other plugins (e.g., GSD uses `/gsd:*`).
- **`.claude/bayesian-it/`:** Self-contained plugin directory mirrors GSD's `.claude/get-shit-done/` pattern. Contains compiled code and dependencies so the plugin works without requiring the user to run `npm install` in their project.
- **Templates vs Compiled:** Slash commands are plain Markdown (copied as-is). Hook and MCP scripts need compilation because they import from `src/` which uses ESM/TypeScript. The installer copies pre-compiled CJS bundles.
- **`CLAUDE.md.fragment`:** Not a full CLAUDE.md replacement. The installer reads existing CLAUDE.md (if any), checks for bayesian-it section, and appends or updates only the bayesian-it block.

## Architectural Patterns

### Pattern 1: Slash Commands as MCP Tool Wrappers

**What:** Each slash command is a thin Markdown file that instructs Claude to call existing MCP tools (`query_playbook`, `analyze_episodes`) with specific parameters and format the output for the user.

**When to use:** Always. Slash commands should not contain business logic -- they are prompt templates that invoke MCP tools.

**Trade-offs:**
- Pros: No code duplication, commands stay in sync with MCP tools, easy to modify without rebuilding
- Cons: Slash command behavior depends on Claude following instructions (probabilistic), less precise than programmatic CLI

**Example:**
```markdown
---
name: bayesian:status
description: Show learning system status and recent patterns
---

Use the `query_playbook` MCP tool to check the current state of the Bayesian
learning system for this project.

1. Call query_playbook with no filters to get learning_status
2. Report:
   - Learning mode (learning vs active)
   - Total patterns (learned vs pre-seeded)
   - Top 3 highest-confidence patterns (title + confidence)
3. If no patterns exist, explain the system is waiting for coding sessions

Format output as a concise status report. Do not show raw JSON.
```

### Pattern 2: CLAUDE.md Auto-Behavior Injection

**What:** A section in CLAUDE.md that instructs Claude to automatically query the playbook at session start and trigger analysis when episodes accumulate, without the user explicitly invoking slash commands.

**When to use:** Always installed. This is the passive learning loop -- the user gets value without remembering to invoke commands.

**Trade-offs:**
- Pros: Zero-effort value delivery, playbook patterns influence every session automatically
- Cons: Adds to CLAUDE.md context budget, probabilistic compliance (Claude may not always follow), could feel intrusive if patterns are low quality

**Example CLAUDE.md fragment:**
```markdown
<!-- bayesian-it:start -->
## Bayesian Learning System

At the START of each session, use the `query_playbook` MCP tool with
min_confidence="high" to retrieve high-confidence patterns for this project.
Silently incorporate relevant patterns into your approach. Do not announce
that you are doing this unless asked.

When you notice you have completed 10+ tool uses in a session without analysis,
consider mentioning that `/bayesian:analyze` is available to extract new patterns.
<!-- bayesian-it:end -->
```

**Key design decision:** Use HTML comments as delimiters (`<!-- bayesian-it:start -->` / `<!-- bayesian-it:end -->`) so the installer can find, update, or remove the section idempotently without affecting the rest of the user's CLAUDE.md.

### Pattern 3: Copy-Based Installer (GSD Model)

**What:** The npm package includes pre-compiled files. The installer script copies them to the target `.claude/` directory (local or global), merges hooks/MCP config into existing settings files, and tracks the installed version.

**When to use:** This is the only distribution model. The installer runs via `npx bayesian-it`.

**Trade-offs:**
- Pros: No runtime npm dependencies in user project, works offline after install, familiar pattern (GSD users already understand this)
- Cons: Updates require re-running installer, pre-compiled bundles increase package size, must handle merge conflicts with existing hooks/MCP config

**Critical implementation detail:** The installer must handle three config merging scenarios:

1. **hooks.json** -- Merge bayesian-it hooks into existing hooks (GSD or other plugins may already have hooks)
2. **.mcp.json** -- Add `bayesian-playbook` server entry alongside existing servers (like `context7`)
3. **CLAUDE.md** -- Append bayesian-it section without disrupting existing content

### Pattern 4: CJS Bundle for Hook/MCP Scripts

**What:** The TypeScript source is compiled into self-contained CommonJS bundles (using esbuild or tsup) that include all dependencies inline. These bundles are what the installer copies.

**When to use:** For any code that Claude Code executes directly (hooks and MCP server).

**Trade-offs:**
- Pros: No `node_modules` needed at install target, single file = fast hook execution, no import resolution overhead
- Cons: Larger file size per bundle, must rebuild on every change, debugging compiled code is harder

**Why CJS over ESM:** Hook scripts are invoked by Claude Code as `npx tsx` or `node` commands. CJS bundles work universally with `node` without requiring `--experimental-modules` or `type: "module"` in the target project. The GSD plugin uses `.cjs` for its tools for the same reason.

**Bundler choice:** Use `esbuild` because it is already widely used in the Node/TypeScript ecosystem, produces small bundles, handles `better-sqlite3` native addon externalization, and builds in milliseconds. The `tsup` wrapper is also viable but adds unnecessary abstraction.

```bash
# Example build command
esbuild src/hooks/capture-episode-entry.ts \
  --bundle --platform=node --format=cjs \
  --external:better-sqlite3 \
  --outfile=dist/hooks/capture-episode.cjs

esbuild src/mcp/index.ts \
  --bundle --platform=node --format=cjs \
  --external:better-sqlite3 \
  --outfile=dist/mcp/index.cjs
```

**Note on `better-sqlite3`:** This is a native Node.js addon (uses N-API). It cannot be bundled into a single JS file. The installer must either:
- (a) Bundle it as external and require the user to have it installed (add to npm `dependencies` so `npx` installs it), or
- (b) Run `npm install better-sqlite3` inside `.claude/bayesian-it/` during install.

Option (a) is simpler because `npx` handles dependency installation automatically.

## Data Flow

### Slash Command Flow

```
User types /bayesian:status
    |
    v
Claude reads commands/bayesian/status.md
    |
    v
Claude follows prompt instructions
    |
    v
Claude calls MCP tool (query_playbook)
    |
    v
MCP server reads .bayesian/playbook/*.md
    |
    v
Claude formats response for user
```

### Auto-Behavior Flow (Session Start)

```
Claude Code starts session
    |
    v
Claude reads CLAUDE.md (automatic)
    |
    v
Finds bayesian-it section with auto-query instruction
    |
    v
Claude calls query_playbook(min_confidence="high")
    |
    v
MCP server returns high-confidence patterns
    |
    v
Claude silently incorporates into approach
    |
    v
(No visible output to user -- passive behavior)
```

### Auto-Behavior Flow (Episode Accumulation)

```
Claude Code session progresses
    |
    v
PostToolUse hooks fire, episodes accumulate in .bayesian/episodes.db
    |
    v
Claude reaches natural stopping point
    |
    v
CLAUDE.md instruction suggests mentioning /bayesian:analyze
    |
    v
User optionally runs /bayesian:analyze
    |
    v
Claude calls analyze_episodes MCP tool
    |
    v
Scribe processes unprocessed episodes
    |
    v
New patterns written to .bayesian/playbook/
```

### Installation Flow

```
User runs: npx bayesian-it --local
    |
    v
npm downloads package, runs bin/bayesian-it.cjs
    |
    v
Installer detects target directory (./.claude/ or ~/.claude/)
    |
    v
Check for existing installation (VERSION file)
    |
    +-- If exists: compare versions, prompt for update
    |
    v
Copy pre-compiled files:
    |
    +-- commands/bayesian/*.md -> .claude/commands/bayesian/
    +-- dist/hooks/*.cjs       -> .claude/bayesian-it/hooks/
    +-- dist/mcp/*.cjs         -> .claude/bayesian-it/mcp/
    +-- VERSION                -> .claude/bayesian-it/VERSION
    |
    v
Merge configuration:
    |
    +-- hooks.json: merge bayesian-it hooks into existing
    +-- .mcp.json: add bayesian-playbook server entry
    +-- CLAUDE.md: append bayesian-it section (idempotent)
    |
    v
Install native dependencies (better-sqlite3, gray-matter)
    |
    v
Report success + next steps
```

### Uninstall Flow

```
User runs: npx bayesian-it --local --uninstall
    |
    v
Remove installed files:
    +-- .claude/commands/bayesian/   (entire directory)
    +-- .claude/bayesian-it/         (entire directory)
    |
    v
Unmerge configuration:
    +-- hooks.json: remove bayesian-it hooks entries
    +-- .mcp.json: remove bayesian-playbook server entry
    +-- CLAUDE.md: remove bayesian-it section (between delimiters)
    |
    v
Report success
Note: .bayesian/ data directory is NOT removed (user data)
```

## Key Integration Points

### Claude Code Integration Surface

| Integration | Mechanism | File(s) | Notes |
|-------------|-----------|---------|-------|
| **Episode Capture** | PostToolUse + Stop hooks | hooks.json, capture-episode.cjs | EXISTING, unchanged in v1.1 |
| **MCP Tools** | stdio MCP server | .mcp.json, mcp/index.cjs | EXISTING, unchanged in v1.1 |
| **Slash Commands** | `.claude/commands/bayesian/*.md` | 5 markdown files | NEW in v1.1 |
| **Auto-Behaviors** | CLAUDE.md section | Project-root CLAUDE.md | NEW in v1.1 |
| **Permissions** | settings.json / settings.local.json | Not modified by installer | User manages manually |

### Config Merging Strategy

The installer must handle these merge scenarios safely:

**hooks.json merge:**
```json
// Before (user has GSD hooks)
{
  "hooks": {
    "PostToolUse": [
      { "matcher": "*", "hooks": [{ "type": "command", "command": "gsd-hook ..." }] }
    ]
  }
}

// After (bayesian-it hooks added alongside)
{
  "hooks": {
    "PostToolUse": [
      { "matcher": "*", "hooks": [{ "type": "command", "command": "gsd-hook ..." }] },
      { "matcher": "*", "hooks": [{ "type": "command", "command": "node \"${CLAUDE_PLUGIN_ROOT}/bayesian-it/hooks/capture-episode.cjs\"", "timeout": 10 }] }
    ],
    "Stop": [
      { "hooks": [{ "type": "command", "command": "node \"${CLAUDE_PLUGIN_ROOT}/bayesian-it/hooks/capture-episode.cjs\"", "timeout": 10 }] }
    ]
  }
}
```

**Critical:** Use `$CLAUDE_PLUGIN_ROOT` (or resolve to absolute path during install) so hooks find the compiled scripts regardless of cwd.

**.mcp.json merge:**
```json
// Before
{
  "mcpServers": {
    "context7": { "command": "npx", "args": ["-y", "@upstash/context7-mcp@latest"] }
  }
}

// After
{
  "mcpServers": {
    "context7": { "command": "npx", "args": ["-y", "@upstash/context7-mcp@latest"] },
    "bayesian-playbook": {
      "command": "node",
      "args": [".claude/bayesian-it/mcp/index.cjs"]
    }
  }
}
```

## Anti-Patterns

### Anti-Pattern 1: Business Logic in Slash Commands

**What people do:** Write complex conditional logic, data processing, or pattern matching inside slash command Markdown files.

**Why it's wrong:** Slash commands are prompt templates executed by Claude's LLM -- they are probabilistic, not deterministic. Complex logic will be inconsistently executed.

**Do this instead:** Put all logic in MCP tools. Slash commands should only instruct Claude to call MCP tools with specific parameters and format the output.

### Anti-Pattern 2: Full npm install at Target

**What people do:** Copy `package.json` and run `npm install` inside the user's `.claude/` directory during installation.

**Why it's wrong:** Slow install (downloading hundreds of packages), brittle (network-dependent), version conflicts with user's own project dependencies, bloats `.claude/` directory.

**Do this instead:** Pre-compile into CJS bundles with dependencies inlined. Only externalize native addons (`better-sqlite3`) that cannot be bundled. Install native addons explicitly and quickly.

### Anti-Pattern 3: Replacing User's CLAUDE.md

**What people do:** Overwrite the entire CLAUDE.md with a template that includes bayesian-it instructions.

**Why it's wrong:** Destroys user's existing project context, coding standards, and other plugin instructions.

**Do this instead:** Use delimited sections (`<!-- bayesian-it:start -->` / `<!-- bayesian-it:end -->`) and only append/update the bayesian-it block. Read existing CLAUDE.md first, check for existing section, update in place or append.

### Anti-Pattern 4: Hooks That Import TypeScript Directly

**What people do:** Use `npx tsx` to run TypeScript hook scripts directly (as the current v1.0 hooks do).

**Why it's wrong for distribution:** Requires `tsx` to be installed, adds startup latency on every hook invocation (~200-500ms for tsx JIT compilation), and the user's project may not have a compatible TypeScript configuration.

**Do this instead:** Pre-compile hooks to CJS and invoke with `node` directly. This starts in ~50ms instead of ~300ms. The current `npx tsx` approach is fine during development but must not ship to end users.

### Anti-Pattern 5: Global MCP Server with Project-Specific Data

**What people do:** Register a single global MCP server that tries to serve playbook data from whatever project the user is currently in.

**Why it's wrong:** MCP servers are started with a fixed cwd. A global server would need to detect project switching at runtime, handle multiple concurrent projects, and manage file watchers across directories.

**Do this instead:** Register the MCP server per-project in `.mcp.json`. Each project gets its own MCP server instance that starts with the correct cwd and reads from the correct `.bayesian/` directory. This is already how v1.0 works and should remain unchanged.

## Scaling Considerations

| Concern | Single Project | 5+ Projects | Notes |
|---------|---------------|-------------|-------|
| Hook startup time | <100ms target | Same | CJS bundle per-project, not shared |
| MCP server memory | ~20-30MB | ~20-30MB per project | Each project runs its own instance |
| Playbook file count | <100 patterns | <100 patterns | Markdown files, no scalability concern |
| Episode DB size | <50MB for 6 months | Same per project | SQLite WAL mode, write-efficient |
| Installer speed | <5 seconds | <5 seconds | File copy + config merge, no npm install |

### Scaling Priorities

1. **First concern: Hook latency.** Every tool use triggers a hook. Must be <100ms. CJS bundle with `node` (not `npx tsx`) solves this.
2. **Second concern: Installer idempotency.** Users will run the installer multiple times (updates, reinstalls). Must be safe to re-run without data loss or config corruption.

## Build Order Implications

Based on component dependencies and the principle of building what can be tested independently first:

```
Phase 1: Slash Commands (no deps on new code -- pure Markdown)
    |
Phase 2: CLAUDE.md Fragment (no deps -- pure content)
    |
Phase 3: Build Pipeline (esbuild CJS bundles from existing src/)
    |
Phase 4: Installer Script (copies Phase 1-3 outputs)
    |
Phase 5: npm Package Config (package.json, files, bin)
    |
Phase 6: Testing + Documentation
```

**Phase ordering rationale:**
- Phases 1-2 are content-only (Markdown files), can be written and tested manually immediately
- Phase 3 requires no new source code, only build configuration changes
- Phase 4 depends on Phases 1-3 having defined what files to copy and where
- Phase 5 depends on Phase 4 to know the installer entry point
- Phase 6 validates everything end-to-end

**Parallelizable:** Phases 1 and 2 can run in parallel. Phase 3 can start in parallel with 1-2 since it only touches build config, not content.

## Sources

- [Claude Code Slash Commands](https://code.claude.com/docs/en/slash-commands) - Official documentation on custom command creation and YAML frontmatter (HIGH confidence)
- [Claude Code Hooks Reference](https://code.claude.com/docs/en/hooks) - Official documentation on hook events, matchers, and JSON configuration (HIGH confidence)
- [Claude Code MCP Configuration](https://code.claude.com/docs/en/mcp) - Official documentation on .mcp.json project-level MCP server registration (HIGH confidence)
- [CLAUDE.md Configuration](https://code.claude.com/docs/en/overview) - Official documentation on CLAUDE.md auto-loading behavior (HIGH confidence)
- [get-shit-done-cc npm package](https://www.npmjs.com/package/get-shit-done-cc) - Reference implementation of Claude Code plugin distribution via npm (HIGH confidence -- directly analyzed installed files)
- GSD plugin local analysis (`~/.claude/get-shit-done/`, `~/.claude/commands/gsd/`) - Direct inspection of installed GSD structure, commands, and bin scripts (HIGH confidence)
- Existing bayesian-it v1.0 source code (all files in `src/`, `hooks/`, `.mcp.json`) - Direct inspection of current architecture (HIGH confidence)

---
*Architecture research for: bayesian-it v1.1 Plugin Distribution & UX*
*Researched: 2026-02-18*

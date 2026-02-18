# Feature Landscape: v1.1 Plugin Distribution & UX

**Domain:** Claude Code plugin distribution, slash commands, auto-behaviors, npm packaging
**Researched:** 2026-02-18
**Confidence:** HIGH (based on official Claude Code docs + verified GSD reference implementation)

## Table Stakes

Features users expect when a Claude Code plugin ships as an installable package. Missing any of these makes the product feel like source code, not a plugin.

| Feature | Why Expected | Complexity | Depends On |
|---------|--------------|------------|------------|
| **Slash commands for core actions** | GSD has 31 commands. Claude Code's plugin system expects `commands/` or `skills/` directories. Users expect to type `/bayesian:something` and get results. Without commands, the plugin is invisible -- users must remember MCP tool names. | LOW | Existing MCP tools (query_playbook, analyze_episodes) |
| **npm installer** | Users expect `npx bayesian-it` to work. GSD uses `npx get-shit-done-cc --global`. Manual setup (clone repo, edit .mcp.json, edit settings.json, add hooks) is a non-starter for distribution. | MEDIUM | Package.json restructure, bin entry, install script |
| **Hooks configuration via installer** | PostToolUse + Stop hooks for episode capture must be configured automatically. Users should not manually edit settings.json. GSD's installer handles hooks.json, .mcp.json, and commands/ directory setup. | LOW | npm installer |
| **MCP server auto-registration** | The bayesian-playbook MCP server must be registered in .mcp.json automatically during install. Currently requires manual configuration pointing to the source repo path. | LOW | npm installer |
| **Global and local install modes** | GSD supports `--global` (to `~/.claude/`) and `--local` (to `./.claude/`). Users need both: global for personal use across projects, local for team-shared configuration. | MEDIUM | npm installer |
| **Silent, non-blocking hooks** | Hooks must never block Claude Code, even on errors. Current implementation already does this (`catch {}` + `process.exit(0)`). Must remain true after packaging. | LOW | Already built in v1.0 |
| **Uninstaller** | GSD supports `--uninstall` to cleanly remove hooks, commands, MCP config. Users expect to be able to remove a plugin without manual cleanup. | LOW | npm installer |
| **Documentation (README + usage guide)** | Users need to know what the plugin does, how to install, and how to use it. README already exists but needs updating for npm install flow. | LOW | None |

## Differentiators

Features that make bayesian-it stand out from other Claude Code plugins and memory systems. Not expected, but valued.

| Feature | Value Proposition | Complexity | Depends On |
|---------|-------------------|------------|------------|
| **Auto-query playbook at session start** | Zero-friction value delivery. User starts a session and immediately gets high-confidence patterns injected into context via a SessionStart hook. No manual `/bayesian:query` needed. This is the "it just works" moment. | MEDIUM | SessionStart hook, query_playbook MCP tool |
| **Auto-analyze when episodes accumulate** | System gets smarter without user action. A Stop hook checks episode count since last analysis and triggers Scribe when threshold is reached. Users see new patterns appearing in their playbook without ever running `/bayesian:analyze`. | HIGH | Stop hook, analyze_episodes MCP tool, threshold logic, ANTHROPIC_API_KEY availability |
| **`/bayesian:status` command** | Dashboard-like overview: episode count, pattern count (learned vs pre-seeded), learning mode status, last analysis timestamp, playbook health. No other memory plugin shows you "how much has the system learned about your project?" | LOW | Episode store count, playbook store queries |
| **`/bayesian:explain` command** | Explain what a specific pattern means, why it was extracted, and what evidence supports it. Deep transparency -- the user can interrogate any playbook entry. Unique to Bayesian approach. | LOW | Playbook store, pattern metadata |
| **`/bayesian:review` command** | Let user review and validate patterns the Scribe extracted. Accept, reject, or modify patterns with human oversight. Closes the human-in-the-loop gap from the foundational document. | MEDIUM | Playbook store read/write, user interaction flow |
| **Plugin marketplace distribution** | Claude Code now has a formal plugin system with `.claude-plugin/plugin.json` manifests and marketplace.json. Publishing to a marketplace enables `claude plugin install bayesian@marketplace` -- one command install without npm at all. | LOW | Plugin manifest creation, marketplace listing |
| **Statusline integration** | GSD shows context usage and current task in Claude Code's statusline. Bayesian-it could show learning status (e.g., "12 patterns / 47 episodes") at a glance. | LOW | statusLine config in settings.json, stdout script |

## Anti-Features

Features to explicitly NOT build in v1.1. Some are tempting but premature; others conflict with design principles.

| Anti-Feature | Why Avoid | What to Do Instead |
|--------------|-----------|-------------------|
| **Auto-apply patterns to behavior** | The foundational document warns against "unsafe autonomy." Patterns should be _suggestions_ Claude considers, not hard rules that modify behavior. Auto-applying creates silent failures when patterns are wrong. | Inject patterns as context at session start. Claude reads and considers them but retains agency. Mark as "recommendations" not "rules." |
| **SessionStart playbook injection via CLAUDE.md** | Tempting because CLAUDE.md is auto-loaded. But CLAUDE.md modifications are visible to users and may conflict with existing content. Also, CLAUDE.md can't be dynamically filtered. | Use a SessionStart hook that calls query_playbook and returns additionalContext. Dynamically filters to high-confidence patterns. Does not modify files. |
| **Interactive slash command menus** | Claude Code slash commands are prompt-based, not interactive TUIs. You cannot build multi-step interactive flows within a single command. GSD commands route to workflows but each is a single prompt injection. | Each command is a single, focused prompt. If multi-step interaction is needed, the command prompt instructs Claude to ask follow-up questions. |
| **Custom CLI binary** | Building a standalone `bayesian` CLI adds complexity. The plugin lives inside Claude Code; it should use Claude Code's extension mechanisms (commands, hooks, MCP). | Use `npx bayesian-it` only for install/uninstall. All runtime interaction via Claude Code slash commands and MCP tools. |
| **Cross-project pattern sharing** | Tempting for v1.1 but contradicts core value proposition ("what works in YOUR codebase"). Cross-project patterns would require confidence recalibration and risk importing irrelevant guidance. | Per-project only. Document the design decision. Consider opt-in pattern migration in v2. |
| **Automatic CLAUDE.md injection** | Modifying the user's CLAUDE.md to add bayesian-it instructions. This is intrusive and may conflict with existing content from other plugins or user preferences. | Use the plugin's own commands/skills system. Plugin descriptions are loaded into Claude's context automatically. |
| **Complex installation wizard** | GSD keeps install simple: `npx get-shit-done-cc --global`. No interactive prompts during install. bayesian-it should do the same. | Two modes: `npx bayesian-it --global` and `npx bayesian-it --local`. That's it. |

## Feature Specifications

### Slash Commands (5 total)

All commands live in `commands/` directory (or `skills/` for the newer format). They are Markdown files with YAML frontmatter. The plugin name prefix (`bayesian:`) comes from the plugin name in `plugin.json` when distributed as a plugin, or from the directory name when using `~/.claude/commands/bayesian/`.

#### `/bayesian:status`

**Purpose:** Show learning system health and statistics.
**Complexity:** LOW
**Depends on:** EpisodeStore.count(), PlaybookStore.findRelevant(), scribe_runs table
**Frontmatter:**
```yaml
name: bayesian:status
description: Show bayesian-it learning system status and statistics
disable-model-invocation: true
```
**Output:** Episode count, pattern count (learned vs pre-seeded), learning mode, last analysis timestamp, days since install, patterns per confidence tier.

#### `/bayesian:analyze`

**Purpose:** Manually trigger Scribe episode analysis.
**Complexity:** LOW (wraps existing analyze_episodes MCP tool)
**Depends on:** analyze_episodes MCP tool, ANTHROPIC_API_KEY
**Frontmatter:**
```yaml
name: bayesian:analyze
description: Analyze accumulated episodes and extract new patterns
disable-model-invocation: true
```
**Note:** This is essentially a user-friendly wrapper around the existing MCP tool call with a formatted prompt that explains what's happening.

#### `/bayesian:query`

**Purpose:** Query the playbook for specific patterns.
**Complexity:** LOW (wraps existing query_playbook MCP tool)
**Depends on:** query_playbook MCP tool
**Frontmatter:**
```yaml
name: bayesian:query
description: Query the playbook for patterns relevant to your current task
argument-hint: "[context-type or topic]"
```
**Note:** Unlike status, this one should allow model invocation -- Claude should be able to query the playbook on its own when relevant.

#### `/bayesian:review`

**Purpose:** Review and validate extracted patterns with human oversight.
**Complexity:** MEDIUM
**Depends on:** PlaybookStore read + write capability
**Frontmatter:**
```yaml
name: bayesian:review
description: Review patterns and provide human feedback to improve the playbook
disable-model-invocation: true
```
**Interaction:** Claude reads patterns, presents them for review, and the user can accept, reject, or suggest modifications. Claude then updates the pattern Markdown files.

#### `/bayesian:explain`

**Purpose:** Deep-dive explanation of a specific pattern or the system overall.
**Complexity:** LOW
**Depends on:** PlaybookStore, pattern metadata
**Frontmatter:**
```yaml
name: bayesian:explain
description: Explain a pattern, the learning system, or how confidence works
argument-hint: "[pattern-name or 'system' or 'confidence']"
```

### Auto-Behaviors (2 total)

#### Session-Start Playbook Injection

**Mechanism:** SessionStart hook (command type)
**What it does:** On session start, queries playbook for high-confidence patterns and returns them as `additionalContext` in the hook's JSON output. Claude sees the patterns as context but they don't appear in CLAUDE.md.
**Complexity:** MEDIUM
**Key design decisions:**
- Filter to `min_confidence: 'high'` and `causation_filter: 'exclude_spurious'` to avoid flooding context
- Limit to 5-10 patterns maximum to stay within context budgets
- Include learning_status message so Claude knows the system's maturity level
- Script must complete in under 5 seconds (SessionStart hook timeout)
- On first run (no DB), gracefully return empty context or seed patterns only

**Implementation:** Node.js script that opens the SQLite DB, queries the markdown playbook store, formats results, and outputs JSON with `additionalContext` field.

#### Auto-Analyze on Episode Accumulation

**Mechanism:** Stop hook (command type, async: true)
**What it does:** After each session stop, checks if enough unanalyzed episodes have accumulated since the last Scribe run. If threshold is reached and ANTHROPIC_API_KEY is available, triggers analysis in the background.
**Complexity:** HIGH
**Key design decisions:**
- Threshold: 20 unanalyzed episodes (configurable via environment variable)
- Must be async to avoid blocking Claude Code shutdown
- Must check ANTHROPIC_API_KEY availability before attempting analysis
- Must handle concurrent access to SQLite safely (WAL mode already enabled)
- Should log to stderr, not stdout, to avoid polluting hook output
- Failure must be silent -- user should not see errors if API key is missing or API call fails
- Rate limit: no more than one auto-analysis per 24 hours

**Implementation:** Node.js script that checks scribe_runs table for last run, counts episodes since, and spawns analysis if threshold met. Uses async hook (`"async": true`) so it does not block the session.

### npm Installer

**Binary:** `npx bayesian-it`
**Flags:** `--global` / `-g`, `--local` / `-l`, `--uninstall`
**Complexity:** MEDIUM

**Install actions (mirroring GSD):**
1. Copy `commands/` directory to target (global: `~/.claude/commands/bayesian/`, local: `.claude/commands/bayesian/`)
2. Copy `hooks/` scripts to target
3. Merge hook configuration into settings.json (PostToolUse, Stop, SessionStart hooks)
4. Add MCP server entry to .mcp.json (bayesian-playbook server)
5. Create `.bayesian/` directory and run seed if first install
6. Add `.bayesian/` to .gitignore
7. Print success message with next steps

**Uninstall actions:**
1. Remove `commands/bayesian/` directory
2. Remove bayesian-it hooks from settings.json
3. Remove bayesian-playbook from .mcp.json
4. Leave `.bayesian/` data intact (user's learned data is valuable)

**Key consideration:** The MCP server command must point to the installed package location, not a dev source tree. In npm distribution, this means `npx bayesian-it-server` or a bundled entry point, not `npx tsx src/mcp/index.ts`.

### Plugin Marketplace Distribution (alternative to npm)

**Complexity:** LOW (additive, not blocking)
**Manifest:** `.claude-plugin/plugin.json`
**Components:** commands/, hooks/hooks.json, .mcp.json

Claude Code's plugin system can distribute all components natively. A `marketplace.json` in a GitHub repo enables `claude plugin install bayesian@marketplace-name`. This is complementary to npm install -- both can coexist.

**Advantage over npm:** Native to Claude Code. No npm install needed. Automatic updates via marketplace. Version management via plugin.json.
**Disadvantage vs npm:** Requires user to add marketplace first. Newer ecosystem, less established than npm.

**Recommendation:** Build both. The plugin manifest is trivially cheap to create and enables future marketplace distribution. npm remains the primary install path for v1.1.

## Feature Dependencies

```
[Existing v1.0 core]
    |
    +-- query_playbook MCP tool ──> /bayesian:query command
    |                            ──> /bayesian:status command
    |                            ──> SessionStart auto-injection hook
    |
    +-- analyze_episodes MCP tool ──> /bayesian:analyze command
    |                              ──> Stop auto-analyze hook
    |
    +-- PlaybookStore ──> /bayesian:review command
    |                  ──> /bayesian:explain command
    |
    +-- EpisodeStore ──> /bayesian:status command
    |
    v
[npm installer] ──> registers hooks
                ──> registers MCP server
                ──> copies commands
                ──> creates .bayesian/

[Plugin manifest] ──parallel──> [marketplace distribution]
    (independent of npm installer; can be built alongside)
```

### Dependency Notes

- **All slash commands depend on existing v1.0 infrastructure.** No new engine work needed. Commands are thin wrappers around existing MCP tools and storage layers.
- **Auto-behaviors depend on hook system understanding.** SessionStart and Stop hooks are well-documented in Claude Code; the challenge is reliable, fast, silent execution.
- **npm installer is independent of commands.** Commands work without the installer (manual setup). Installer just automates placement.
- **Plugin manifest is independent of npm.** Can be created at any time. Enables marketplace distribution as a bonus.
- **Auto-analyze depends on auto-query.** If the SessionStart hook exists, the Stop hook should too for consistency. But they can be built and tested independently.

## MVP Recommendation for v1.1

### Phase 1: Slash Commands (build first)

Prioritize:
1. `/bayesian:status` -- immediate user visibility into the system
2. `/bayesian:query` -- user-invokable version of existing MCP tool
3. `/bayesian:analyze` -- user-invokable version of existing MCP tool
4. `/bayesian:explain` -- educational, builds user trust

Defer `/bayesian:review` to Phase 2 -- requires playbook write operations and a multi-step interaction flow.

### Phase 2: Auto-Behaviors

5. SessionStart playbook injection hook -- highest-value auto-behavior
6. Stop auto-analyze hook (async) -- system gets smarter without user action

### Phase 3: Distribution

7. npm installer with --global/--local/--uninstall
8. Plugin manifest (.claude-plugin/plugin.json)
9. README and documentation updates

### Phase 4: Polish

10. `/bayesian:review` command
11. Statusline integration (optional differentiator)
12. Error handling edge cases

**Rationale:** Commands first because they are simple, testable, and give users immediate value. Auto-behaviors second because they require more careful testing (hook reliability, timeout handling, async behavior). Distribution third because you need the commands and hooks to exist before the installer can place them.

## Sources

**HIGH Confidence (Official Claude Code documentation, verified 2026-02-18):**
- [Claude Code Skills Reference](https://code.claude.com/docs/en/slash-commands) -- Skill/command format, frontmatter, arguments, discovery, namespacing
- [Claude Code Plugins Reference](https://code.claude.com/docs/en/plugins-reference) -- Plugin manifest schema, component directories, caching, CLAUDE_PLUGIN_ROOT
- [Claude Code Plugin Marketplaces](https://code.claude.com/docs/en/plugin-marketplaces) -- marketplace.json schema, source types, distribution
- [Claude Code Hooks Reference](https://code.claude.com/docs/en/hooks) -- All hook events, JSON input/output, async hooks, decision control, SessionStart additionalContext

**HIGH Confidence (Verified against installed reference implementation):**
- GSD plugin (`get-shit-done-cc` npm package) -- 31 commands, installer pattern, hooks, statusline. Verified by inspecting `~/.claude/commands/gsd/`, `~/.claude/hooks/`, and `~/.claude/settings.json` on this machine.

**MEDIUM Confidence (Multiple sources agree):**
- [get-shit-done-cc on npm](https://www.npmjs.com/package/get-shit-done-cc) -- Install/uninstall flags, global/local modes
- [Awesome Claude Code](https://github.com/hesreallyhim/awesome-claude-code) -- Community plugin ecosystem patterns

---
*Feature research for: bayesian-it v1.1 Plugin Distribution & UX*
*Researched: 2026-02-18*

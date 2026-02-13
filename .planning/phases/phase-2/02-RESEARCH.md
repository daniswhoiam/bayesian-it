# Phase 2: Episode Capture - Research

**Researched:** 2026-02-13
**Domain:** Claude Code hooks infrastructure for automatic episode capture
**Confidence:** HIGH

## Summary

Phase 2 implements automatic episode capture by integrating with Claude Code's hook infrastructure. The hook system provides well-documented lifecycle events -- `PostToolUse` fires after every successful tool call, and `Stop` fires when Claude finishes responding. Both events deliver structured JSON on stdin containing session context, tool details, and results. The hook script reads this JSON, constructs an Episode record, and writes it to the SQLite database built in Phase 1.

The recommended approach uses a single TypeScript hook script executed via `npx tsx`, configured in the plugin's `hooks/hooks.json`. The script reads stdin synchronously (`fs.readFileSync(0, 'utf8')`), parses the JSON, generates a UUIDv7, and inserts the episode using the existing `createStorage()` + `createEpisodeStore()` from Phase 1. The `PostToolUse` hook captures each tool execution as a `tool_use` event, while the `Stop` hook captures session completion as a `stop` event. Both hooks must execute quickly (under 200ms) to avoid noticeable delays in Claude Code operation.

**Primary recommendation:** Write a single TypeScript hook script (`hooks/capture-episode.ts`) that handles both `PostToolUse` and `Stop` events via the `hook_event_name` field in stdin JSON. Use `npx tsx` for execution. Register both events in `hooks/hooks.json` pointing to the same script. Use the existing Phase 1 storage layer (better-sqlite3 synchronous API) for fast writes.

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| [better-sqlite3](https://github.com/WiseLibs/better-sqlite3) | 12.x | Episode storage (from Phase 1) | Already installed. Synchronous API is ideal for hooks -- no async overhead, writes complete before process exits. |
| [uuid](https://www.npmjs.com/package/uuid) | 11.x | UUIDv7 episode IDs (from Phase 1) | Already installed. UUIDv7 provides timestamp-sortable unique identifiers. |
| [zod](https://zod.dev/) | 3.24.x | Validation (from Phase 1) | Already installed. Validates episode data before SQLite insert. |
| [tsx](https://tsx.is/) | 4.x | TypeScript execution | Already a dev dependency. Compiles TypeScript in ~20ms via esbuild. Used as `npx tsx` in hook commands. |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| [@mizunashi_mana/claude-code-hook-sdk](https://www.npmjs.com/package/@mizunashi_mana/claude-code-hook-sdk) | latest | Type definitions for hook inputs | Optional. Provides TypeScript interfaces for all hook event inputs (PostToolUseHookInput, StopHookInput, etc.) and Zod schemas for validation. Consider using if type safety for hook inputs is desired, but not required -- we can define our own minimal types. |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `npx tsx` for hook execution | Pre-compiled `node dist/hooks/capture-episode.js` | Pre-compiled avoids tsx startup (~20ms) but requires build step before hooks work. tsx is simpler for development. Can optimize later if perf matters. |
| `npx tsx` for hook execution | Bash script with `jq` | Bash+jq is faster to start but cannot import the TypeScript storage layer. Would need to shell out to sqlite3 CLI or duplicate storage logic. |
| Single hook script for both events | Separate scripts per event | Separate scripts duplicate storage initialization code. Single script with event routing is cleaner and DRY. |
| `@mizunashi_mana/claude-code-hook-sdk` | Own type definitions | SDK adds a dependency but provides tested, comprehensive types. Own types are lighter but need maintenance. |

**Installation:**
```bash
# No new production dependencies needed -- all from Phase 1
# Optional: for hook input type safety
npm install -D @mizunashi_mana/claude-code-hook-sdk
```

## Architecture Patterns

### Recommended Project Structure

```
bayesian-it/
  hooks/
    hooks.json              # Plugin hook configuration (PostToolUse + Stop)
    capture-episode.ts      # Single hook script handling both events
  src/
    storage/                # (Phase 1 - already exists)
      index.ts              # createStorage(), createEpisodeStore()
      episodes.ts           # EpisodeStore implementation
      schema.ts             # Zod schemas
      types.ts              # Episode types
    hooks/                  # Hook business logic (testable)
      episode-capture.ts    # Core capture logic, imported by hooks/capture-episode.ts
      types.ts              # Hook input type definitions
```

### Pattern 1: Single Hook Script with Event Routing

**What:** One TypeScript file handles all hook events. Reads `hook_event_name` from stdin JSON and routes to the appropriate handler.

**When to use:** When multiple hook events share initialization logic (storage setup, project path resolution).

**Why:** Avoids duplicating database initialization across multiple scripts. The storage layer opens the database, ensures schema exists, and prepares statements -- doing this once per script is more efficient than maintaining separate scripts.

**Example:**
```typescript
// hooks/capture-episode.ts
import { readFileSync } from 'node:fs';
import { capturePostToolUse, captureStop } from '../src/hooks/episode-capture.js';

// Read stdin synchronously -- hooks receive JSON on stdin
const input = JSON.parse(readFileSync(0, 'utf8'));

switch (input.hook_event_name) {
  case 'PostToolUse':
    capturePostToolUse(input);
    break;
  case 'Stop':
    captureStop(input);
    break;
}

// Exit 0 -- allow Claude to continue (no blocking)
process.exit(0);
```

### Pattern 2: Thin Hook Entry Point, Testable Core Logic

**What:** The hook script (`hooks/capture-episode.ts`) is a thin entry point that reads stdin and delegates to a pure function in `src/hooks/episode-capture.ts`. The core logic is importable and testable without stdin.

**When to use:** Always. Hooks are hard to test because they read from stdin. Separating I/O from logic enables unit testing.

**Example:**
```typescript
// src/hooks/episode-capture.ts -- testable, no stdin dependency
import { v7 as uuidv7 } from 'uuid';
import { createStorage, createEpisodeStore } from '../storage/index.js';
import type { Episode } from '../storage/types.js';

interface PostToolUseInput {
  session_id: string;
  cwd: string;
  tool_name: string;
  tool_input: Record<string, unknown>;
  tool_response: Record<string, unknown>;
}

interface StopInput {
  session_id: string;
  cwd: string;
  stop_hook_active: boolean;
}

export function capturePostToolUse(input: PostToolUseInput): void {
  const db = createStorage({ projectRoot: input.cwd });
  const store = createEpisodeStore(db);

  const episode: Episode = {
    id: uuidv7(),
    session_id: input.session_id,
    timestamp: Date.now(),
    event_type: 'tool_use',
    payload: {
      tool_name: input.tool_name,
      tool_input: input.tool_input,
      tool_output: input.tool_response,
      context: {
        project_path: input.cwd,
      },
    },
  };

  store.insert(episode);
  db.close();
}

export function captureStop(input: StopInput): void {
  const db = createStorage({ projectRoot: input.cwd });
  const store = createEpisodeStore(db);

  const episode: Episode = {
    id: uuidv7(),
    session_id: input.session_id,
    timestamp: Date.now(),
    event_type: 'stop',
    payload: {
      context: {
        project_path: input.cwd,
      },
      metadata: {
        stop_hook_active: input.stop_hook_active,
      },
    },
  };

  store.insert(episode);
  db.close();
}
```

### Pattern 3: Plugin hooks.json Configuration

**What:** Register hooks in `hooks/hooks.json` using the plugin hooks format. Use `${CLAUDE_PLUGIN_ROOT}` for script paths.

**When to use:** For plugin distribution. Plugin hooks merge automatically with user/project hooks when the plugin is enabled.

**Example:**
```json
{
  "description": "Bayesian episode capture hooks",
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "*",
        "hooks": [
          {
            "type": "command",
            "command": "npx tsx \"${CLAUDE_PLUGIN_ROOT}/hooks/capture-episode.ts\"",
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
            "command": "npx tsx \"${CLAUDE_PLUGIN_ROOT}/hooks/capture-episode.ts\"",
            "timeout": 10
          }
        ]
      }
    ]
  }
}
```

### Anti-Patterns to Avoid

- **Doing analysis in hooks:** Hooks must be fast. Never run pattern analysis, LLM calls, or expensive computation inside hooks. Hooks write raw episode data only; analysis happens in later phases (Scribe process).

- **Opening database without closing:** Hook scripts are short-lived processes. Always call `db.close()` after writing. Failing to close can leave WAL files in inconsistent state.

- **Using async I/O in hooks unnecessarily:** better-sqlite3 is synchronous by design. Don't wrap in async/await or promises -- it adds overhead with no benefit for hooks.

- **Hardcoding project path:** Never use `process.cwd()` as the project path. Always use the `cwd` field from the hook input JSON -- this is the canonical project directory provided by Claude Code.

- **Capturing full file contents in tool_input/tool_output:** Tool inputs (like Write content) and outputs can be very large. For Phase 2 (MVP), capture them as-is. If storage grows too fast, add truncation/summarization in a later iteration.

- **Blocking Claude with `decision: "block"`:** PostToolUse hooks cannot block (the tool already ran). Stop hooks CAN block (preventing Claude from stopping). Episode capture hooks should NEVER block -- always exit 0 with no decision field.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Reading hook stdin | Custom stream parsing | `readFileSync(0, 'utf8')` | Synchronous stdin read is the standard pattern for CLI tools. Works reliably on all platforms. |
| UUID generation | Custom ID generators | `uuid` package v7 | UUIDv7 is timestamp-sortable, collision-resistant, already a project dependency. |
| Hook type definitions | Custom type guessing | Official hook docs schemas or `@mizunashi_mana/claude-code-hook-sdk` | The official docs define exact JSON schemas for each hook event. SDK provides TypeScript interfaces. |
| Database init per hook call | Singleton/caching | `createStorage()` (Phase 1) | Each hook invocation is a separate process. There's no state to cache between invocations. Call createStorage(), write, close. |

**Key insight:** Hooks are separate process invocations, not long-running services. Each hook call starts a fresh Node.js process, reads stdin, does its work, and exits. There is no shared state between hook invocations. This means database connections cannot be cached across calls -- each call opens, writes, closes.

## Common Pitfalls

### Pitfall 1: Hook Slowing Down Claude Code

**What goes wrong:** Hook takes too long, causing noticeable delay on every tool call. Users perceive Claude as "laggy."

**Why it happens:** tsx cold start (~20ms) + database open + schema check + write + close. If any step is slow (e.g., first-time directory creation, schema migration), the hook adds perceptible latency.

**How to avoid:**
- Set a short timeout (10 seconds) in hooks.json so broken hooks don't hang forever.
- Profile the hook script end-to-end. Target <100ms total execution time.
- The better-sqlite3 synchronous API is fast (single insert typically <1ms after connection).
- Consider pre-compiling TypeScript (`node dist/hooks/capture-episode.js`) if tsx startup becomes a bottleneck. This eliminates the ~20ms compilation overhead.
- Use WAL mode (already set in Phase 1 storage init) to prevent reader/writer blocking.

**Warning signs:** Users reporting slowness; hook timeout errors in `claude --debug` output.

### Pitfall 2: Project Path Resolution

**What goes wrong:** Episodes are written to the wrong `.bayesian/` directory, or database fails to open because the path is incorrect.

**Why it happens:** Assuming `process.cwd()` is the project root. In hook scripts, `process.cwd()` may be different from the project root depending on how Claude Code invokes the hook.

**How to avoid:** Always use the `cwd` field from the hook's stdin JSON. This is the canonical project directory provided by Claude Code. The `createStorage({ projectRoot: input.cwd })` pattern handles this correctly.

**Warning signs:** `.bayesian/` appearing in unexpected locations; database "file not found" errors.

### Pitfall 3: Stop Hook Infinite Loop

**What goes wrong:** Stop hook blocks Claude from stopping (by returning `decision: "block"`), which causes Claude to continue, which triggers another Stop, which blocks again, creating an infinite loop.

**Why it happens:** Stop hooks have the power to prevent Claude from stopping. If the hook always blocks, Claude can never finish.

**How to avoid:** Episode capture hooks should NEVER return a decision. Always exit 0 with no stdout, or with `{}` as stdout. Check the `stop_hook_active` field -- if `true`, Claude is already continuing due to a Stop hook, and you should be extra careful not to block again.

**Warning signs:** Claude Code sessions that never end; `stop_hook_active: true` in repeated Stop hook calls.

### Pitfall 4: Large Payloads Bloating Storage

**What goes wrong:** Some tool calls produce very large inputs or outputs (e.g., reading a 2000-line file, writing large files). Storing these verbatim causes rapid database growth.

**Why it happens:** The hook captures `tool_input` and `tool_response` as-is from the stdin JSON. For tools like Read or Write, these can contain entire file contents.

**How to avoid:** For Phase 2 (MVP), accept this tradeoff -- capture everything. In future iterations, add payload size limits (e.g., truncate tool_input/tool_output to 10KB) or summarization. The JSON payload column in SQLite handles variable sizes well.

**Warning signs:** `.bayesian/episodes.db` growing to hundreds of MB; slow queries.

### Pitfall 5: Hook Registration in Wrong Location

**What goes wrong:** Hooks defined in `.claude/settings.json` instead of `hooks/hooks.json` -- or vice versa. Plugin hooks and project hooks have different scoping rules.

**Why it happens:** Confusion between plugin hooks (`hooks/hooks.json` at plugin root) and project hooks (`.claude/settings.json` or `.claude/settings.local.json`).

**How to avoid:** For plugin distribution, use `hooks/hooks.json` with `${CLAUDE_PLUGIN_ROOT}`. For development/testing, use `.claude/settings.local.json` (gitignored). The plugin manifest (`plugin.json`) can also override the hooks path.

**Warning signs:** Hooks not firing; hooks showing as `[Plugin]` vs `[Project]` in `/hooks` menu.

### Pitfall 6: Missing `matcher` vs Wildcard `matcher`

**What goes wrong:** Omitting `matcher` for PostToolUse means the hook fires on ALL tool calls (which is what we want). But some events don't support matchers at all.

**Why it happens:** `Stop` does not support matchers -- it always fires. Adding a `matcher` to `Stop` is silently ignored. `PostToolUse` supports matchers on tool name.

**How to avoid:** For episode capture, use `"matcher": "*"` on PostToolUse (capture all tools). Omit `matcher` on Stop (it doesn't support matchers). The official docs clearly state: "UserPromptSubmit and Stop don't support matchers and always fire on every occurrence."

**Warning signs:** Hook configuration working for PostToolUse but not for Stop; unexpected tool filtering.

## Code Examples

Verified patterns from official sources:

### Reading Stdin in Hook Scripts (TypeScript)

```typescript
// Source: Node.js fs docs + Claude Code hooks reference
// readFileSync(0) reads from file descriptor 0 (stdin)
import { readFileSync } from 'node:fs';

const rawInput = readFileSync(0, 'utf8');
const input = JSON.parse(rawInput);

// input now contains the hook event JSON
// Common fields: session_id, transcript_path, cwd, permission_mode, hook_event_name
// PostToolUse adds: tool_name, tool_input, tool_response, tool_use_id
// Stop adds: stop_hook_active
```

### PostToolUse Input Schema

```typescript
// Source: Claude Code hooks reference (https://code.claude.com/docs/en/hooks)
interface PostToolUseInput {
  // Common fields (all hook events)
  session_id: string;
  transcript_path: string;
  cwd: string;
  permission_mode: 'default' | 'plan' | 'acceptEdits' | 'dontAsk' | 'bypassPermissions';
  hook_event_name: 'PostToolUse';

  // PostToolUse-specific fields
  tool_name: string;          // e.g., 'Bash', 'Edit', 'Write', 'Read', 'Glob', 'Grep'
  tool_input: Record<string, unknown>;   // Tool-specific parameters
  tool_response: Record<string, unknown>; // Tool execution result
  tool_use_id: string;        // Unique identifier for this tool call
}
```

### Stop Input Schema

```typescript
// Source: Claude Code hooks reference (https://code.claude.com/docs/en/hooks)
interface StopInput {
  // Common fields (all hook events)
  session_id: string;
  transcript_path: string;
  cwd: string;
  permission_mode: string;
  hook_event_name: 'Stop';

  // Stop-specific fields
  stop_hook_active: boolean;  // true if Claude is already continuing due to a Stop hook
}
```

### Complete Hook Script (End-to-End)

```typescript
#!/usr/bin/env npx tsx
// hooks/capture-episode.ts
// Source: Synthesized from Claude Code hooks reference + Phase 1 storage API

import { readFileSync } from 'node:fs';
import { v7 as uuidv7 } from 'uuid';
import { createStorage, createEpisodeStore } from '../src/storage/index.js';
import type { Episode } from '../src/storage/types.js';

try {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  const db = createStorage({ projectRoot: input.cwd });
  const store = createEpisodeStore(db);

  let episode: Episode;

  if (input.hook_event_name === 'PostToolUse') {
    episode = {
      id: uuidv7(),
      session_id: input.session_id,
      timestamp: Date.now(),
      event_type: 'tool_use',
      payload: {
        tool_name: input.tool_name,
        tool_input: input.tool_input,
        tool_output: input.tool_response,
        context: { project_path: input.cwd },
      },
    };
  } else if (input.hook_event_name === 'Stop') {
    episode = {
      id: uuidv7(),
      session_id: input.session_id,
      timestamp: Date.now(),
      event_type: 'stop',
      payload: {
        context: { project_path: input.cwd },
        metadata: { stop_hook_active: input.stop_hook_active },
      },
    };
  } else {
    process.exit(0); // Unknown event, ignore
  }

  store.insert(episode);
  db.close();
} catch {
  // Silently exit on errors -- never block Claude
  // Errors only visible in claude --debug verbose mode
}

process.exit(0);
```

### hooks.json Configuration for Plugin

```json
{
  "description": "Bayesian learning system - automatic episode capture",
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "*",
        "hooks": [
          {
            "type": "command",
            "command": "npx tsx \"${CLAUDE_PLUGIN_ROOT}/hooks/capture-episode.ts\"",
            "timeout": 10,
            "statusMessage": "Recording episode..."
          }
        ]
      }
    ],
    "Stop": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "npx tsx \"${CLAUDE_PLUGIN_ROOT}/hooks/capture-episode.ts\"",
            "timeout": 10,
            "statusMessage": "Finalizing episode..."
          }
        ]
      }
    ]
  }
}
```

### Testing Pattern for Hook Logic

```typescript
// Source: Standard testing pattern for hooks
// src/hooks/__tests__/episode-capture.test.ts
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { capturePostToolUse, captureStop } from '../episode-capture.js';
import { createEpisodeStore } from '../../storage/episodes.js';

describe('capturePostToolUse', () => {
  let db: Database.Database;

  beforeEach(() => {
    // Use in-memory database for fast tests
    db = new Database(':memory:');
    // ... init schema
  });

  afterEach(() => {
    db.close();
  });

  it('creates a tool_use episode from PostToolUse input', () => {
    const input = {
      session_id: 'test-session',
      cwd: '/tmp/test-project',
      tool_name: 'Edit',
      tool_input: { file_path: '/tmp/test-project/src/app.ts', old_string: 'foo', new_string: 'bar' },
      tool_response: { success: true },
    };

    capturePostToolUse(input);

    const store = createEpisodeStore(db);
    const episodes = store.findBySession('test-session');
    expect(episodes).toHaveLength(1);
    expect(episodes[0].event_type).toBe('tool_use');
    expect(episodes[0].payload.tool_name).toBe('Edit');
  });
});
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Bash scripts with `jq` for hooks | TypeScript with `tsx` or pre-compiled JS | 2025+ | Type safety, reuse of storage modules, better error handling |
| Custom stdin parsing per hook | Standardized `readFileSync(0, 'utf8')` | Standard practice | Reliable, works on all platforms, synchronous |
| Separate scripts per hook event | Single script with event routing | Emerging pattern | DRY, shared initialization, easier maintenance |
| Exit code 2 for all signaling | JSON stdout for rich control | 2025 Claude Code updates | Finer-grained control (decisions, context injection, etc.) |
| Hooks in `.claude/settings.json` only | Plugin `hooks/hooks.json` with `${CLAUDE_PLUGIN_ROOT}` | 2025 plugin system | Portable, distributable, proper scoping |

**Deprecated/outdated:**
- **Top-level `decision`/`reason` for PreToolUse:** Use `hookSpecificOutput.permissionDecision` instead. PostToolUse and Stop still use top-level `decision`/`reason`.
- **`ts-node` for hook execution:** Significantly slower startup than `tsx`. Use `tsx` or pre-compiled JS.

## Open Questions

1. **Pre-compiled vs tsx for production hooks**
   - What we know: tsx adds ~20ms startup overhead. Pre-compiled JS avoids this but requires a build step.
   - What's unclear: Whether 20ms is noticeable when hooks fire on every tool call (could be 50+ times per session).
   - Recommendation: Start with tsx for simplicity. Profile in real usage. If latency is noticeable, switch to pre-compiled JS with a build script. The code is identical either way -- just changes the `command` in hooks.json.

2. **Payload size management**
   - What we know: Some tool calls produce very large inputs/outputs (file reads, writes). Claude Code does not truncate before passing to hooks.
   - What's unclear: How large typical payloads are in practice. Whether SQLite handles very large JSON blobs efficiently.
   - Recommendation: Capture everything in Phase 2. Measure actual database growth over real sessions. Add truncation/summarization in a later phase if needed.

3. **Error handling strategy**
   - What we know: Hook errors should never block Claude. Exit code 0 allows continuation. Stderr is shown in verbose mode only.
   - What's unclear: How to surface persistent errors (e.g., database corruption) without disrupting the user.
   - Recommendation: Wrap entire hook in try/catch. Log errors to stderr (visible with `claude --debug`). Consider a separate error log file in `.bayesian/` for debugging.

4. **`cwd` vs dedicated project path**
   - What we know: Hook input provides `cwd` as the current working directory. For most cases, this is the project root.
   - What's unclear: Edge cases where `cwd` might differ from the intended project root (e.g., monorepos, subprojects, symlinked directories).
   - Recommendation: Use `cwd` from hook input for Phase 2. If edge cases arise, add project root detection logic (walk up to find `.git` or `package.json`) in a later iteration.

5. **Database connection per hook invocation**
   - What we know: Each hook call is a separate process. better-sqlite3 opens the database file, performs the write, and the process exits.
   - What's unclear: Whether frequent open/close cycles cause any SQLite performance issues or WAL checkpoint problems.
   - Recommendation: This is how better-sqlite3 is designed to work. WAL mode handles concurrent access well. SQLite checkpoints happen automatically. No concerns expected for typical usage (dozens of tool calls per session, not thousands).

## Sources

### Primary (HIGH confidence)
- [Claude Code Hooks Reference](https://code.claude.com/docs/en/hooks) - Complete hook event documentation, JSON input/output schemas, decision control, lifecycle, configuration format, matcher patterns, async hooks, prompt hooks
- [Claude Code Plugins Reference](https://code.claude.com/docs/en/plugins-reference) - Plugin directory structure, hooks.json format, `${CLAUDE_PLUGIN_ROOT}`, manifest schema, component locations
- [claude-code-hook-sdk (Context7)](https://context7.com/mizunashi-mana/claude-code-hook-sdk) - TypeScript interfaces for hook inputs, `runHook()` helper, Zod validation schemas, comprehensive logging examples

### Secondary (MEDIUM confidence)
- [claude-mem plugin](https://github.com/thedotmack/claude-mem) (local analysis of installed v9.0.5) - Reference implementation of a real Claude Code plugin using PostToolUse and Stop hooks with `bun` execution. Demonstrates: hook configuration patterns, multiple hooks per event, timeout settings, worker-service architecture
- [claude-code-typescript-hooks](https://github.com/bartolli/claude-code-typescript-hooks) - TypeScript hook patterns with SHA256 caching for <5ms subsequent runs. Demonstrates PostToolUse with `Write|Edit` matcher
- [claude-code-hooks-mastery](https://github.com/disler/claude-code-hooks-mastery) - Hook patterns and observability examples
- [tsx performance](https://tsx.is/faq) - tsx uses esbuild for ~20ms compilation, 20-30x faster than ts-node
- [better-sqlite3 docs](https://github.com/WiseLibs/better-sqlite3) - Synchronous API, WAL mode, prepared statements

### Tertiary (LOW confidence)
- [Claude Code hooks performance issue #3523](https://github.com/anthropics/claude-code/issues/3523) - Hook duplication bug causing multiple simultaneous executions. Fixed, but demonstrates importance of idempotent hooks.
- [Node.js stdin reading patterns](https://gist.github.com/miguelmota/4cdaa19a78f5684caa5146d93bdc57c1) - `readFileSync(0, 'utf8')` as standard synchronous stdin pattern

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - No new dependencies needed. Phase 1 stack (better-sqlite3, uuid, zod) plus tsx (already installed) handles everything.
- Architecture: HIGH - Claude Code hooks are well-documented with official reference. The hook lifecycle, JSON schemas, and configuration format are thoroughly specified.
- Pitfalls: HIGH - Common issues (performance, path resolution, Stop loops, payload size) are well-documented in official docs and community resources.

**Research date:** 2026-02-13
**Valid until:** 60+ days (Claude Code hooks API is stable; no breaking changes expected)

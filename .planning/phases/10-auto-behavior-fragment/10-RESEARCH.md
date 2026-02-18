# Phase 10: Auto-Behavior Fragment - Research

**Researched:** 2026-02-18
**Domain:** Claude Code SessionStart hooks, additionalContext injection, CLAUDE.md plugin conventions
**Confidence:** HIGH (architecture patterns verified from official docs and codebase), MEDIUM (framing/authority mapping based on community practice)

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- Only inject patterns with **high or very_high confidence** -- conservative threshold
- Inject **all qualifying patterns** without project-relevance filtering (playbook is already project-scoped via .bayesian/)
- Start with a **conservative budget** -- researcher should investigate optimal token/character budget for system context injection and its cost implications
- Both patterns and anti-patterns eligible -- Claude's discretion on mix
- Configurable threshold deferred to future version
- **Flat list** -- no grouping by type, simple bullet points to stay within budget
- **Confidence expressed through framing authority** -- high-confidence patterns use directive tone ("Always use X"), lower confidence uses observational tone ("This codebase tends to X"). No explicit confidence labels shown
- Preamble and exact phrasing -- Claude's discretion based on what produces best adherence
- **Research needed:** Investigate which framing patterns work best for coding agents to understand and follow. Confidence-to-authority mapping is a key research question
- **Minimal awareness by default** for CLAUDE.md -- researcher should study other Claude Code plugins' CLAUDE.md patterns for conventions
- **Explain auto-injection** -- fragment should mention that patterns are automatically surfaced at session start so users understand the system is working
- **No proactive suggestions** -- no "you have N unanalyzed episodes" nudges in v1.1
- Command listing approach -- Claude's discretion based on plugin conventions
- Configurable behavioral nudges deferred to future version
- When playbook is empty (fresh install, no patterns yet) -- **skip silently**, no injection
- Failure visibility, timeout, and success confirmation -- Claude's discretion
- Core principle: auto-behavior is an enhancement; all functionality remains available via manual /bayesian:* commands
- SessionStart hook uses `additionalContext` (not file modification) for dynamic injection
- CLAUDE.md fragment is for installer-time static setup only
- Auto-analyze via Stop hook is deferred (out of scope for v1.1)

### Claude's Discretion
- Whether to include both patterns and anti-patterns in injection, or patterns only
- Preamble text (if any) before the pattern list
- Failure logging approach (silent vs file log)
- Whether a hard timeout on hook query is needed
- Success feedback visibility (silent vs brief count)
- How to list commands in CLAUDE.md fragment (all 5 vs /bayesian:help reference)

### Deferred Ideas (OUT OF SCOPE)
- **Configurable confidence threshold** -- user sets minimum confidence for auto-injection (future version setting)
- **Configurable behavioral nudges** -- user chooses at install time what level of proactivity they want from CLAUDE.md instructions
- **Proactive analyze suggestion** -- Claude suggests /bayesian:analyze when enough episodes accumulate (noted for next version discussion)
- **User-controllable injection budget** -- let user set max patterns or character budget
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| AUTO-01 | High-confidence playbook patterns are automatically injected into session context at session start via SessionStart hook | SessionStart hook in `hooks/hooks.json` runs a script that reads patterns from `.bayesian/playbook/` via `createMarkdownPlaybookStore`, filters to high/very_high confidence, formats as flat bullet list with authority-mapped framing, and outputs JSON with `hookSpecificOutput.additionalContext`. Existing `PlaybookStore.findRelevant({ minConfidence: 'high' })` API supports the query directly. |
| AUTO-02 | Auto-behaviors degrade gracefully when hooks fail (manual slash command fallbacks always available) | Hook script wraps all logic in try/catch, exits 0 on any error (matching existing `capture-episode.ts` pattern). Empty playbook returns early with exit 0 (no output = no injection). All five `/bayesian:*` slash commands remain functional regardless of hook success. |
</phase_requirements>

## Summary

Phase 10 adds two components: (1) a SessionStart hook that queries the playbook at session start and injects high-confidence patterns into Claude's context via `additionalContext`, and (2) a static CLAUDE.md fragment installed once that provides minimal awareness of the bayesian-it system and its commands.

The SessionStart hook is the core technical challenge. The hook script will read the playbook directory, filter patterns by confidence level (high/very_high), format them as a flat bullet list with confidence-to-authority framing (directive for very_high, observational for high), and return structured JSON to Claude Code. The existing `PlaybookStore.findRelevant()` API already supports the exact query needed. The hook follows the established project pattern from `hooks/capture-episode.ts` -- a thin TypeScript entry point that imports core logic, wraps everything in try/catch, and never crashes.

**CRITICAL BUG WARNING:** There are two known open bugs affecting SessionStart hooks. Issue #10373 (SessionStart hooks not working for new conversations) means hook output is discarded on first session start -- only `/clear`, `/compact`, and resume trigger context injection. Issue #16538 (Plugin hooks don't surface additionalContext) means hooks defined in plugin `hooks.json` execute but their `additionalContext` is not injected into Claude's context. The workaround is to define hooks in user/project settings files rather than plugin hooks.json. **Since bayesian-it already uses project-level hooks in `hooks/hooks.json`, it is affected by the plugin hook bug.** The mitigation is to also register the SessionStart hook in `.claude/settings.local.json` or instruct the installer to write to project settings. However, since bayesian-it is not yet packaged as a formal plugin (no `plugin.json`), the hooks in `hooks/hooks.json` may already work as project-level hooks depending on how they are loaded. This needs validation during implementation.

**Primary recommendation:** Add a SessionStart hook entry to the existing `hooks/hooks.json` that runs a new `hooks/session-start.ts` script. The script queries `createMarkdownPlaybookStore` for patterns with `minConfidence: 'high'`, formats them as a flat bullet list with authority-graded framing, and outputs `additionalContext` JSON. Add the CLAUDE.md fragment as a static file at the project root (appended to existing CLAUDE.md if present) during installer setup. Budget: 500 characters for the injected pattern text (approximately 5-7 patterns at ~70-80 chars each), aligning with the success criteria.

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Claude Code hooks | v2.1+ | SessionStart lifecycle hook | Built-in platform feature for session startup injection |
| `gray-matter` | ^4.0.3 | Parse pattern YAML frontmatter from playbook files | Already used by `src/storage/markdown.ts` |
| `better-sqlite3` | ^12.0.0 | Database access (optional, for episode count) | Already used by existing hooks |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `tsx` | ^4.0.0 | Run TypeScript hook scripts without build step | Already used by `capture-episode.ts` |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Reading playbook files directly | MCP tool call to `query_playbook` | MCP server is a separate process -- hooks cannot call MCP tools directly. Must read playbook files via storage layer. |
| TypeScript hook script | Bash script calling `node` | TypeScript allows reuse of existing storage layer code. Bash would require reimplementing playbook reading. |
| `additionalContext` JSON output | Plain stdout text | `additionalContext` is injected as system context (higher adherence). Plain stdout is shown as hook output in transcript. `additionalContext` is the documented, preferred approach. |

**Installation:** No new dependencies needed. All required packages are already in `package.json`.

## Architecture Patterns

### Recommended Project Structure
```
hooks/
├── hooks.json              # Existing: PostToolUse + Stop hooks
│                           # ADD: SessionStart hook entry
├── capture-episode.ts      # Existing: episode capture
└── session-start.ts        # NEW: pattern injection at session start

src/
├── hooks/
│   ├── session-start.ts    # NEW: core injection logic
│   ├── types.ts            # EXTEND: add SessionStartInput type
│   └── episode-capture.ts  # Existing
└── storage/
    └── playbook.ts         # Existing: createMarkdownPlaybookStore (reuse)

CLAUDE.md                   # EXTEND: add static awareness fragment
```

### Pattern 1: SessionStart Hook Entry Point
**What:** A thin TypeScript script that reads stdin, queries the playbook, formats patterns, and outputs JSON.
**When to use:** The `hooks/session-start.ts` entry point.
**Example:**
```typescript
// hooks/session-start.ts - Entry point
// Source: Follows existing hooks/capture-episode.ts pattern
#!/usr/bin/env npx tsx
import { readFileSync } from 'node:fs';
import { buildSessionContext } from '../src/hooks/session-start.js';

try {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  const result = buildSessionContext(input);
  if (result) {
    process.stdout.write(JSON.stringify(result));
  }
} catch {
  // Silently swallow all errors -- never block Claude Code
}
process.exit(0);
```

### Pattern 2: Core Injection Logic
**What:** Business logic that queries the playbook, filters by confidence, and formats output.
**When to use:** The `src/hooks/session-start.ts` module.
**Example:**
```typescript
// src/hooks/session-start.ts - Core logic
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createMarkdownPlaybookStore } from '../storage/index.js';
import { STORAGE_DIR, PLAYBOOK_DIR } from '../storage/index.js';
import type { Pattern } from '../storage/types.js';

interface SessionStartOutput {
  hookSpecificOutput: {
    hookEventName: 'SessionStart';
    additionalContext: string;
  };
}

export function buildSessionContext(
  input: { cwd: string; source: string },
): SessionStartOutput | null {
  const playbookDir = join(input.cwd, STORAGE_DIR, PLAYBOOK_DIR);
  if (!existsSync(playbookDir)) return null;

  const store = createMarkdownPlaybookStore(playbookDir);
  const patterns = store.findRelevant({ minConfidence: 'high' });

  // Also filter out spurious patterns
  const filtered = patterns.filter(p => {
    const label = p.metadata?.causation_label as string | undefined;
    return label !== 'spurious';
  });

  if (filtered.length === 0) return null;

  const text = formatPatterns(filtered);
  if (text.length === 0) return null;

  return {
    hookSpecificOutput: {
      hookEventName: 'SessionStart',
      additionalContext: text,
    },
  };
}
```

### Pattern 3: Confidence-to-Authority Framing
**What:** Map confidence levels to linguistic authority in injected text.
**When to use:** When formatting patterns for injection.
**Example:**
```typescript
function formatPattern(p: Pattern): string {
  const prefix = p.pattern_type === 'anti_pattern' ? 'Avoid' : '';
  if (p.confidence === 'very_high') {
    // Directive tone
    return p.pattern_type === 'anti_pattern'
      ? `- Never ${p.rule.charAt(0).toLowerCase()}${p.rule.slice(1)}`
      : `- Always ${p.rule.charAt(0).toLowerCase()}${p.rule.slice(1)}`;
  } else {
    // Observational tone (high confidence)
    return p.pattern_type === 'anti_pattern'
      ? `- This codebase has problems when ${p.rule.charAt(0).toLowerCase()}${p.rule.slice(1)}`
      : `- This codebase tends to ${p.rule.charAt(0).toLowerCase()}${p.rule.slice(1)}`;
  }
}

function formatPatterns(patterns: Pattern[]): string {
  const lines = patterns.map(formatPattern);
  // Budget enforcement: 500 chars max
  let result = '';
  for (const line of lines) {
    if ((result + line + '\n').length > 500) break;
    result += line + '\n';
  }
  return result.trim();
}
```

### Pattern 4: hooks.json SessionStart Entry
**What:** Add SessionStart to the existing hooks.json alongside PostToolUse and Stop.
**When to use:** The `hooks/hooks.json` configuration.
**Example:**
```json
{
  "hooks": {
    "SessionStart": [
      {
        "matcher": "startup|clear|compact",
        "hooks": [
          {
            "type": "command",
            "command": "npx tsx \"${CLAUDE_PLUGIN_ROOT}/hooks/session-start.ts\"",
            "timeout": 10
          }
        ]
      }
    ],
    "PostToolUse": [ ... ],
    "Stop": [ ... ]
  }
}
```

### Pattern 5: CLAUDE.md Static Fragment
**What:** Minimal awareness text appended to the project's CLAUDE.md by the installer.
**When to use:** One-time installer setup.
**Example:**
```markdown
## Bayesian Learning System

This project uses bayesian-it for adaptive coding pattern learning. High-confidence patterns are automatically surfaced at session start.

Available commands:
- `/bayesian:status` -- Learning system dashboard
- `/bayesian:query` -- Query patterns for current task
- `/bayesian:analyze` -- Trigger pattern analysis
- `/bayesian:explain` -- Deep-dive on a specific pattern
- `/bayesian:review` -- Review and validate patterns
```

### Anti-Patterns to Avoid
- **Calling MCP tools from hooks:** Hooks run as shell commands, not within the MCP server process. They cannot invoke `query_playbook` directly. Must use the storage layer (file-based playbook reading) instead.
- **Modifying CLAUDE.md dynamically:** The locked decision is "CLAUDE.md fragment is for installer-time static setup only." Never modify CLAUDE.md from hooks at runtime.
- **Blocking session start on failure:** SessionStart hooks that fail will show stderr to the user and degrade the experience. Always exit 0, even on errors.
- **Including low/medium confidence patterns:** The decision locks injection to high/very_high only. Including lower confidence would violate the conservative threshold and flood the context.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Playbook querying | Custom file reading + parsing | `createMarkdownPlaybookStore(playbookDir).findRelevant()` | Already handles YAML frontmatter parsing, confidence filtering, sorting by confidence DESC |
| Character budget enforcement | Estimated token counting | Simple character counting with 500-char limit | Token estimation adds complexity; character count aligns with success criteria specification |
| Pattern confidence filtering | Custom sorting/filtering | `store.findRelevant({ minConfidence: 'high' })` | Already returns patterns at 'high' and 'very_high' levels, sorted correctly |
| Causation filtering | Custom metadata inspection | Check `metadata.causation_label !== 'spurious'` | Same filter logic used in `query-playbook.ts` |

**Key insight:** The entire data access layer already exists. The hook is a thin formatting layer on top of `PlaybookStore.findRelevant()`.

## Common Pitfalls

### Pitfall 1: Plugin Hook additionalContext Bug
**What goes wrong:** `additionalContext` from hooks defined in plugin `hooks.json` is silently dropped -- Claude never receives the context.
**Why it happens:** Known bug (GitHub issue #16538, confirmed on Claude Code v2.1.45 as of 2026-02-18). Plugin hook stdout is captured but not routed to the model context pipeline. Only hooks defined in user/project settings files (`~/.claude/settings.json`, `.claude/settings.json`, `.claude/settings.local.json`) work correctly.
**How to avoid:** If bayesian-it is distributed as a plugin, the installer MUST also register the SessionStart hook in the user's settings file (user or local scope), not only in the plugin's `hooks/hooks.json`. Alternatively, since bayesian-it currently uses project-level `hooks/hooks.json` (not a plugin), verify whether project-level hooks work by testing on the current Claude Code version. If they do NOT work, the installer must copy the hook entry to `.claude/settings.local.json`.
**Warning signs:** Hook script executes (verified by file logging side effects) but Claude has no awareness of the injected context.

### Pitfall 2: SessionStart Not Firing on New Sessions
**What goes wrong:** SessionStart hooks execute but their output is discarded when starting a brand-new conversation. Works on `/clear`, `/compact`, and `--resume`.
**Why it happens:** Known bug (GitHub issue #10373, open since October 2025, confirmed still present in early 2026). The `qz("startup")` function is never called for new interactive sessions.
**How to avoid:** Cannot be avoided at the application level. This is a Claude Code platform bug. Mitigations: (1) document that the first session may not get pattern injection, (2) suggest users run `/clear` to trigger injection, (3) rely on CLAUDE.md static fragment as fallback awareness. The `/clear` and `/compact` matchers DO work, so the hook fires correctly after the first turn.
**Warning signs:** Patterns not visible in first session but appear after `/clear`.

### Pitfall 3: Exceeding Character Budget
**What goes wrong:** Too many high-confidence patterns cause the injected context to become large, consuming excessive context window budget.
**Why it happens:** A mature playbook could have 20+ high-confidence patterns.
**How to avoid:** Enforce a hard 500-character limit in the formatting function. Patterns are already sorted by confidence DESC (very_high before high). The formatter should accumulate patterns until the budget is exhausted, then stop. Very_high patterns get priority by sort order.
**Warning signs:** `additionalContext` string exceeds 500 characters.

### Pitfall 4: Timeout on Playbook Read
**What goes wrong:** Reading many markdown files from `.bayesian/playbook/` takes too long and the hook times out.
**Why it happens:** `readAllPatterns()` reads every `.md` file synchronously. A large playbook could have 50+ files.
**How to avoid:** Set a reasonable timeout (10 seconds, matching existing hooks). The synchronous file reads for <100 small markdown files should complete in <100ms on any modern filesystem. If performance becomes an issue in the future, add a lazy filtered reader that stops after finding enough high-confidence patterns.
**Warning signs:** Hook timeout errors in verbose mode (`Ctrl+O`).

### Pitfall 5: Confusing Directive and Observational Framing
**What goes wrong:** Pattern rules are not written to work with authority-mapping prefixes ("Always...", "This codebase tends to..."), resulting in grammatically awkward injected text.
**Why it happens:** Existing pattern rules (e.g., "Write failing tests before implementing new functionality") are complete sentences, not designed to follow "Always" or "This codebase tends to."
**How to avoid:** The formatter must be smart about how it prepends authority markers. Options: (1) Use the rule as-is if it already starts with a verb (just add "Always" or "This codebase tends to"), (2) For rules starting with "Do not" or "Avoid", map to "Never" for very_high, or (3) Truncate/rephrase rules that don't fit the pattern. Implementation should test with real seed patterns to ensure readability.
**Warning signs:** Injected text reads awkwardly, e.g., "Always Write failing tests before..." (double capital).

## Code Examples

### Complete SessionStart Output Format
```json
{
  "hookSpecificOutput": {
    "hookEventName": "SessionStart",
    "additionalContext": "Learned patterns for this project:\n- Always write failing tests before implementing new functionality\n- Always reproduce the bug before attempting a fix\n- This codebase tends to refactor with passing tests\n- Never test private methods or internal state directly"
  }
}
```
Source: Official Claude Code hooks documentation (https://code.claude.com/docs/en/hooks)

### Existing Hook Pattern (for consistency reference)
```typescript
// hooks/capture-episode.ts -- existing pattern to follow
try {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  switch (input.hook_event_name) {
    case 'PostToolUse':
      capturePostToolUse(input);
      break;
    case 'Stop':
      captureStop(input);
      break;
  }
} catch {
  // Silently swallow all errors -- never block Claude Code
}
process.exit(0);
```
Source: `/Users/daniswhoiam/Projects/bayesian-it/hooks/capture-episode.ts`

### Playbook Query for High-Confidence Patterns
```typescript
// Direct reuse of existing API
const store = createMarkdownPlaybookStore(playbookDir);
const patterns = store.findRelevant({ minConfidence: 'high' });
// Returns patterns with confidence 'high' or 'very_high'
// Sorted by confidence DESC then observation_count DESC
```
Source: `/Users/daniswhoiam/Projects/bayesian-it/src/storage/playbook.ts`

### hooks.json Configuration Reference (claude-mem plugin)
```json
{
  "hooks": {
    "SessionStart": [
      {
        "matcher": "startup|clear|compact",
        "hooks": [
          {
            "type": "command",
            "command": "node \"${CLAUDE_PLUGIN_ROOT}/scripts/context-hook.js\"",
            "timeout": 60
          }
        ]
      }
    ]
  }
}
```
Source: `/Users/daniswhoiam/.claude/plugins/cache/thedotmack/claude-mem/10.2.5/hooks/hooks.json`

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Plain stdout from SessionStart hooks | `hookSpecificOutput.additionalContext` JSON | Claude Code 2.1.0 (Jan 2026) | Context is silently injected without user-visible messages; cleaner UX |
| CLAUDE.md as only injection mechanism | Hooks + CLAUDE.md layered approach | Community pattern, 2025-2026 | CLAUDE.md content is loaded with "may or may not be relevant" disclaimer; hook injection bypasses this disclaimer and gets treated as system context |
| Plugin-only hooks | User/project settings hooks | Bug workaround, Jan 2026+ | Plugin hooks don't surface additionalContext; workaround is settings-level hooks |

**Deprecated/outdated:**
- Plain stdout for SessionStart context injection (replaced by `hookSpecificOutput.additionalContext` JSON format in Claude Code 2.1.0)
- `decision` and `reason` at top level for PreToolUse (replaced by `hookSpecificOutput.permissionDecision` -- not relevant to this phase but noted for completeness)

## Discretion Recommendations

Based on research findings, here are recommendations for the areas left to Claude's discretion:

### Include Both Patterns and Anti-Patterns
**Recommendation:** Include both. Anti-patterns framed with authority ("Never test private methods directly") are as valuable as positive patterns. The existing seed catalog already includes anti-patterns at high confidence. The "Never" prefix for anti-patterns is clear and actionable.

### Preamble Text
**Recommendation:** Use a brief preamble: `"Learned patterns for this project:"`. This is short (4 tokens), establishes provenance (these are learned, not generic), and sets up the bullet list. Do not use longer preambles -- every character competes with pattern budget.

### Failure Logging
**Recommendation:** Silent failure (catch + ignore). This matches the established pattern in `capture-episode.ts` where all errors are swallowed. Adding file-based logging would create I/O operations that could themselves fail, adding complexity for minimal diagnostic value. If debugging is needed, users can run `claude --debug` to see hook execution details.

### Timeout
**Recommendation:** 10-second timeout (matching existing hooks). The operation is: read ~100 small markdown files, filter, format text. This should complete in <200ms. A 10-second timeout is generous but prevents hangs from unexpected filesystem issues.

### Success Feedback
**Recommendation:** Silent operation. The `additionalContext` approach inherently provides no user-visible feedback -- the patterns are silently added to Claude's context. This aligns with the phase goal of "delivering value without user action." Users who want to verify can run `/bayesian:status`.

### Command Listing in CLAUDE.md
**Recommendation:** List all 5 commands with one-line descriptions. This serves as a quick reference without needing to discover commands. Keep the format compact. Other plugins (claude-mem) embed context directly in CLAUDE.md files; the official plugin structure does not define a CLAUDE.md convention, so the project should follow what serves users best. Five one-line commands at approximately 50 chars each consume ~250 characters -- well within a reasonable static budget.

## Token Budget Analysis

### Context Window Implications

The success criteria specifies a 500-character limit for injected instructions. In practice:

| Metric | Value | Notes |
|--------|-------|-------|
| 500 characters | ~125-150 tokens | Using ~4 chars/token average for English |
| Claude context window | 200,000 tokens | Current Claude Sonnet/Opus models |
| Injection as % of context | ~0.075% | Negligible cost |
| Patterns at ~70-80 chars each | 5-7 patterns max | Within 500-char budget |
| Preamble overhead | ~40 chars | "Learned patterns for this project:\n" |

For reference, the `claude-core-values` plugin uses ~300-400 tokens at SessionStart and considers this "negligible against a 200k context window." The bayesian-it injection at ~125-150 tokens is even lighter.

### Budget Enforcement Strategy
1. Sort patterns by confidence DESC (very_high before high), then by observation_count DESC
2. Format each pattern as a bullet point with authority framing
3. Accumulate until 500 chars reached, then stop
4. Very_high patterns naturally get priority due to sort order

## Open Questions

1. **Plugin hook bug workaround**
   - What we know: Plugin `hooks.json` additionalContext is broken (issue #16538). Project-level hooks in settings files work.
   - What's unclear: Whether bayesian-it's current `hooks/hooks.json` is loaded as a "plugin hook" or "project hook" depends on how the project is installed. If it's loaded via `--plugin-dir` or marketplace, the bug applies.
   - Recommendation: Test during implementation. If the hook doesn't work, add installer logic to write the SessionStart entry to `.claude/settings.local.json` as a fallback. Keep the hook definition in both `hooks/hooks.json` (for when the bug is fixed) and `.claude/settings.local.json` (for current workaround).

2. **First-session bug impact**
   - What we know: SessionStart hooks don't fire reliably on brand-new sessions (issue #10373).
   - What's unclear: Whether this is fixed in current Claude Code versions (v2.1.45+).
   - Recommendation: Accept this limitation. The CLAUDE.md static fragment provides baseline awareness. After the first `/clear` or compaction, the hook fires correctly. Document this as a known limitation.

3. **Rule text formatting compatibility**
   - What we know: Existing seed patterns have rules like "Write failing tests before implementing new functionality" which start with verbs.
   - What's unclear: How learned (non-seed) patterns will be phrased by the Scribe -- they may not follow the same verb-first convention.
   - Recommendation: The formatter should handle both cases. If the rule starts with a capital letter and a verb, lowercase the first letter after the authority prefix. If the rule starts with "Do not" or "Avoid", use "Never" instead. Add a fallback that just includes the rule as-is after a dash.

## Sources

### Primary (HIGH confidence)
- Official Claude Code hooks reference (https://code.claude.com/docs/en/hooks) -- complete SessionStart specification, additionalContext format, matcher syntax, timeout defaults, JSON output schema
- Official Claude Code plugins reference (https://code.claude.com/docs/en/plugins-reference) -- plugin directory structure, hooks.json format, plugin.json schema
- Codebase: `hooks/hooks.json`, `hooks/capture-episode.ts` -- existing hook pattern to follow
- Codebase: `src/storage/playbook.ts` -- `createMarkdownPlaybookStore` with `findRelevant()` API
- Codebase: `src/mcp/tools/query-playbook.ts` -- causation filtering logic and pattern formatting
- Codebase: `src/hooks/types.ts` -- existing hook type definitions
- Codebase: `src/seeds/catalog.ts` -- seed pattern rule text (examples for framing testing)

### Secondary (MEDIUM confidence)
- GitHub issue #16538 (https://github.com/anthropics/claude-code/issues/16538) -- plugin hook additionalContext bug, confirmed on v2.1.45 (Feb 18, 2026)
- GitHub issue #10373 (https://github.com/anthropics/claude-code/issues/10373) -- SessionStart not firing on new sessions, community-confirmed with workaround
- claude-mem plugin hooks.json (v10.2.5) -- real-world SessionStart hook pattern with matcher and timeout
- claude-core-values plugin (https://github.com/albertnahas/claude-core-values) -- token budget analysis (~300-400 tokens at session start), authority framing approach
- Anthropic best practices (https://www.anthropic.com/engineering/claude-code-best-practices) -- directive framing improves agent adherence

### Tertiary (LOW confidence)
- Community blog posts on directive vs observational tone for coding agents -- general pattern that imperative framing ("Always do X") gets higher adherence than advisory framing ("You might consider X")

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH -- all components already exist in the codebase; no new dependencies
- Architecture: HIGH -- follows established hook pattern from `capture-episode.ts`, uses existing storage APIs
- SessionStart mechanics: HIGH -- verified from official Claude Code documentation
- Pitfalls (platform bugs): HIGH -- verified from GitHub issues with community reproduction
- Framing/authority mapping: MEDIUM -- based on community practice and one plugin's approach, not formally studied
- Token budget: HIGH -- arithmetic is straightforward; claude-core-values provides real-world validation

**Research date:** 2026-02-18
**Valid until:** 2026-03-18 (30 days -- hooks API is stable; platform bugs may be fixed sooner)

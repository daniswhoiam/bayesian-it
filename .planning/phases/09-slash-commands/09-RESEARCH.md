# Phase 9: Slash Commands - Research

**Researched:** 2026-02-18
**Domain:** Claude Code custom slash commands (Markdown-based skill/command files)
**Confidence:** HIGH

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- Output presentation — /bayesian:status: Detailed dashboard breakdown: episode count, pattern count, learning mode, last analysis timestamp; pattern distribution table by context type; confidence level distribution; recent analysis history (last 2-3 runs with what changed)
- Output presentation — /bayesian:query: Actionable list format: each pattern as a numbered item with title, confidence badge, rule, and source summary; focus on what to DO; include observation count and success rate inline; source indicator (learned vs pre-seeded)
- Output presentation — /bayesian:analyze: Summary of changes after analysis completes: episodes processed count, new patterns, updated patterns, new anti-patterns; list new patterns by name with confidence level and context type; list updated patterns showing confidence change
- Output presentation — visual style: Each command formats naturally for its purpose (no forced uniformity); status uses dashboard layout, query uses numbered list, analyze uses change summary; no shared branding header
- Review workflow — /bayesian:review: Batch list presentation; user picks which patterns to act on; three actions: Approve, Reject, Skip; no edit action; rejected patterns are soft-deleted (marked in metadata but kept in storage); default scope: unreviewed patterns only, accepts "all" argument
- Explain depth — /bayesian:explain: Scope: individual patterns only; full narrative depth with rule, evidence summary, observation count/success rate, confidence breakdown (Wilson score, threshold, upgrade history), causation assessment with counterfactual reasoning, source provenance, extraction date

### Claude's Discretion
- How /bayesian:explain receives input (free text search vs list-then-pick vs hybrid)
- Whether /bayesian:explain shows related patterns after the main explanation (based on whether related patterns exist)
- Command argument parsing for all five commands (what flags/arguments each accepts beyond what was discussed)
- Exact Markdown formatting, heading levels, and whitespace

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| CMD-01 | User can view learning system status via `/bayesian:status` | Command file at `.claude/commands/bayesian/status.md` using MCP tools `query_playbook` (for pattern data) and `analyze_episodes` (for scribe_runs access). Dynamic context injection via `!` backtick syntax fetches live counts. |
| CMD-02 | User can query the playbook for patterns relevant to their current task via `/bayesian:query` | Command file wraps `query_playbook` MCP tool. Passes `$ARGUMENTS` as context_type filter. Allowed-tools includes the MCP tool for direct invocation. |
| CMD-03 | User can manually trigger Scribe episode analysis via `/bayesian:analyze` | Command file wraps `analyze_episodes` MCP tool. Passes `$ARGUMENTS` for optional `--force` flag. |
| CMD-04 | User can get deep explanations of patterns via `/bayesian:explain` | Command file wraps `query_playbook` with pattern lookup, then formats detailed narrative. Hybrid approach recommended: accept free text, search, present if ambiguous. |
| CMD-05 | User can review and validate extracted patterns with human oversight via `/bayesian:review` | Command file wraps `query_playbook` to list patterns. Uses conversational flow with Claude for approve/reject/skip. Requires `update` capability on PlaybookStore via MCP. |
</phase_requirements>

## Summary

Phase 9 implements five user-facing slash commands as Markdown files in `.claude/commands/bayesian/`. Each command is a prompt-driven wrapper around the existing MCP tools (`query_playbook`, `analyze_episodes`) and storage APIs. No new backend code is required -- this is purely a prompt engineering and command authoring phase.

The primary technical mechanism is Claude Code's slash command system, which reads Markdown files with YAML frontmatter from `.claude/commands/` directories. Files at `.claude/commands/bayesian/status.md` become invocable as `/bayesian:status`. The frontmatter configures `description`, `allowed-tools`, `argument-hint`, and optionally `disable-model-invocation`. The command body contains natural language instructions that Claude follows when the command is invoked, with support for `$ARGUMENTS` substitution and `!`command`` dynamic context injection.

**Primary recommendation:** Create five Markdown files in `.claude/commands/bayesian/`, each with YAML frontmatter specifying `allowed-tools` that include the `mcp__bayesian-playbook__*` MCP tool namespace, and instruction content that tells Claude how to call the tools and format the output. Use `disable-model-invocation: true` on all commands since these are explicit user actions, not background knowledge.

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Claude Code commands | Current (v2.1+) | Slash command execution engine | Built-in platform feature, no dependency needed |
| YAML frontmatter | N/A | Command configuration (name, description, allowed-tools) | Native to Claude Code command format |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `mcp__bayesian-playbook__query_playbook` | v0.1.0 (project) | Query patterns with filters | /bayesian:status, /bayesian:query, /bayesian:explain, /bayesian:review |
| `mcp__bayesian-playbook__analyze_episodes` | v0.1.0 (project) | Trigger Scribe analysis | /bayesian:analyze |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `.claude/commands/` | `.claude/skills/` | Skills offer directory structure with supporting files; commands are simpler and proven by GSD. Both create the same `/bayesian:*` slash commands. Skills recommended by docs but commands still fully supported. |
| Markdown prompt wrapping | Custom Node.js CLI scripts | Would bypass Claude entirely; defeats purpose of AI-formatted output. Commands keep Claude in the loop for intelligent formatting. |

**Installation:** No installation needed. Commands are plain Markdown files that Claude Code discovers automatically.

## Architecture Patterns

### Recommended Project Structure
```
.claude/
└── commands/
    └── bayesian/
        ├── status.md        # /bayesian:status — system dashboard
        ├── query.md         # /bayesian:query — pattern lookup
        ├── analyze.md       # /bayesian:analyze — trigger Scribe
        ├── explain.md       # /bayesian:explain — deep pattern explanation
        └── review.md        # /bayesian:review — human oversight
```

### Pattern 1: Command File Structure
**What:** Each command is a single Markdown file with YAML frontmatter and natural-language instruction body.
**When to use:** Every command in this phase.
**Example:**
```markdown
---
name: bayesian:status
description: Show learning system status dashboard with episode count, pattern count, confidence distribution, and recent analysis history
disable-model-invocation: true
allowed-tools: mcp__bayesian-playbook__query_playbook, mcp__bayesian-playbook__analyze_episodes
---

Show the Bayesian learning system status dashboard.

## Data Collection

1. Call `query_playbook` with no filters to get all patterns
2. Call `query_playbook` to get patterns grouped by context_type
...

## Output Format

Present a dashboard with the following sections:
...
```
Source: Claude Code official docs (https://code.claude.com/docs/en/slash-commands) and GSD command pattern observed in `/Users/daniswhoiam/.claude/commands/gsd/`

### Pattern 2: MCP Tool Invocation via allowed-tools
**What:** The `allowed-tools` frontmatter field grants Claude permission to call MCP tools without per-use approval when the command is active.
**When to use:** Every command that needs to read from or write to the Bayesian playbook/episode stores.
**Example:**
```yaml
allowed-tools: mcp__bayesian-playbook__query_playbook, mcp__bayesian-playbook__analyze_episodes
```
Source: Claude Code slash commands docs — "Use the `allowed-tools` field to limit which tools Claude can use when a skill is active."

### Pattern 3: Argument Passing with $ARGUMENTS
**What:** Commands receive user-typed arguments after the command name via `$ARGUMENTS`, `$0`, `$1`, etc.
**When to use:** /bayesian:query (task description), /bayesian:explain (pattern name or search term), /bayesian:review (optional "all" flag), /bayesian:analyze (optional "--force" flag).
**Example:**
```markdown
---
name: bayesian:query
argument-hint: [task-description]
---

Query the playbook for patterns relevant to: $ARGUMENTS
```
Source: Claude Code docs — "$ARGUMENTS: All arguments passed when invoking the skill."

### Pattern 4: Dynamic Context Injection with !`command`
**What:** The `!`command`` syntax executes shell commands BEFORE the prompt is sent to Claude, replacing the placeholder with actual output. This is preprocessing, not something Claude executes.
**When to use:** Potentially useful for injecting live data counts, but has limitations -- see Pitfalls section.
**Example:**
```markdown
Current episode count: !`npx tsx -e "import { createStorage, createEpisodeStore } from './src/storage/index.js'; const { db } = createStorage({ projectRoot: process.cwd() }); const store = createEpisodeStore(db); console.log(store.count()); db.close();"`
```
**IMPORTANT:** This is fragile and slow for this project. The MCP server is already running and provides the same data through `query_playbook`. The `!` syntax requires booting a fresh Node.js process, importing dependencies, opening the database -- all before the prompt is even sent. **Recommendation: Prefer MCP tool calls over `!` backtick injection** for all data access.
Source: Claude Code docs — "Each !`command` executes immediately (before Claude sees anything)"

### Pattern 5: Conversational Workflow for /bayesian:review
**What:** The review command uses a multi-step conversational flow where Claude presents a list, the user selects patterns, and Claude processes approve/reject/skip actions.
**When to use:** /bayesian:review only.
**Key insight:** This is not a single MCP call -- it's an interactive dialogue. The command prompt instructs Claude to:
1. Fetch all patterns via `query_playbook`
2. Filter to unreviewed patterns (those without `review_status` in metadata)
3. Present the batch list
4. Ask the user which to act on
5. For each action, call `query_playbook` to update metadata (requires a metadata update flow)

**Critical gap:** The current MCP server has no tool for updating pattern metadata. The `PlaybookStore.update()` method exists in TypeScript but is NOT exposed as an MCP tool. The /bayesian:review command needs a way to mark patterns as approved/rejected. Options:
- **Option A (recommended):** Add a new `update_pattern` MCP tool that accepts `id` and `metadata` updates. Minimal new code (~30 lines), exposes existing `PlaybookStore.update()`.
- **Option B:** Have Claude directly edit the pattern Markdown files in `.bayesian/playbook/` using the Write tool. Fragile, bypasses validation, not recommended.
- **Option C:** Skip metadata persistence for review -- just display patterns. Defeats the purpose.

**This is the only new backend capability needed for the entire phase.**

### Anti-Patterns to Avoid
- **Overusing !`command` for data access:** The `!` backtick syntax boots a fresh process for each command. Since the bayesian-playbook MCP server is already running and connected, calling MCP tools is faster and more reliable.
- **Splitting a single command across multiple files:** Each command is one file. Supporting reference files can exist in `.claude/skills/` structure, but are unnecessary for prompt-only commands of this scope.
- **Making commands auto-invocable:** All five commands are explicit user actions. Setting `disable-model-invocation: true` prevents Claude from running `/bayesian:analyze` or `/bayesian:review` without the user asking.
- **Hardcoding storage paths:** Commands should not reference `.bayesian/playbook/` directly. All data access flows through MCP tools which handle path resolution internally.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Pattern data access | Custom file-reading scripts in commands | `query_playbook` MCP tool | Already provides filtering, sorting, learning_status, causation data |
| Episode analysis | Custom scribe invocation | `analyze_episodes` MCP tool | Already handles pipeline orchestration, error handling, run tracking |
| Wilson score calculation | Re-implement in command prompt | Data already computed and stored in pattern metadata | Confidence levels and scores computed by existing Phase 6 code |
| Argument parsing | Complex regex in commands | `$ARGUMENTS`, `$0`, `$1` built-in substitutions | Native Claude Code feature, handles edge cases |

**Key insight:** This phase has an unusually low "hand-roll risk" because the commands are purely prompt-driven wrappers. The backend is already built. The only new code is the `update_pattern` MCP tool needed for /bayesian:review.

## Common Pitfalls

### Pitfall 1: MCP Tool Naming Convention
**What goes wrong:** Using wrong tool name format in `allowed-tools`.
**Why it happens:** MCP tools registered as `query_playbook` in the server become `mcp__bayesian-playbook__query_playbook` in Claude Code's tool namespace. The prefix is derived from the MCP server name in `.mcp.json`.
**How to avoid:** Always use the fully qualified name: `mcp__bayesian-playbook__query_playbook` and `mcp__bayesian-playbook__analyze_episodes`. Verify by checking `.mcp.json` server name `"bayesian-playbook"` which becomes the `bayesian-playbook` part of the prefix.
**Warning signs:** Claude says it cannot find the tool or requests permission for tools not in allowed-tools.

### Pitfall 2: Missing update_pattern MCP Tool for /bayesian:review
**What goes wrong:** /bayesian:review cannot persist approve/reject decisions because there's no MCP tool to update pattern metadata.
**Why it happens:** The existing MCP server exposes only `query_playbook` (read) and `analyze_episodes` (analyze). Pattern updates are handled internally by the Scribe pipeline but never exposed externally.
**How to avoid:** Register a new `update_pattern` MCP tool that wraps `PlaybookStore.update()`. Minimal implementation: accept `id` (string) and `metadata_updates` (object), merge into existing pattern metadata, return success/failure.
**Warning signs:** /bayesian:review can display patterns but cannot save review decisions.

### Pitfall 3: Scribe Run History Not Accessible via MCP
**What goes wrong:** /bayesian:status needs "recent analysis history (last 2-3 runs with what changed)" but the `query_playbook` tool returns pattern data only, not scribe_runs data.
**Why it happens:** The `scribe_runs` table is only queried internally by `analyzeEpisodes()` to find the last processed timestamp. No MCP tool exposes run history.
**How to avoid:** Two options:
1. **(Preferred) Prompt-based workaround:** The /bayesian:status command instructs Claude to call `analyze_episodes` with `force: false` which returns the AnalysisResult including episode counts. For run history, the command can instruct Claude to read the `scribe_runs` table via a bash command. However, this is fragile.
2. **(Better long-term):** Add a `get_status` MCP tool that returns episode count, pattern count, learning status, and recent scribe_runs in one call. This is more code but cleaner.

**Recommendation:** For this phase, use `query_playbook` for pattern data (it already returns `learning_status` with mode, learned_patterns, pre_seeded_patterns, total_patterns). For episode count and scribe_runs, accept a degraded status dashboard that shows what MCP tools can provide, and note the gap for a future enhancement. Alternatively, add a lightweight `get_status` MCP tool.
**Warning signs:** Status dashboard shows N/A for episode count or analysis history fields.

### Pitfall 4: Pattern Metadata Schema Drift
**What goes wrong:** /bayesian:review adds `review_status: 'approved'` or `review_status: 'rejected'` to pattern metadata, but other components don't know about this field and may overwrite it during pattern updates.
**Why it happens:** The `metadata` field on patterns is an untyped `Record<string, unknown>`. The Scribe's `pattern-writer.ts` merges metadata with spread operator, preserving existing keys. But new keys like `review_status` need to be explicitly preserved.
**How to avoid:** Review the pattern-writer's metadata merge logic. Current code in `writePatterns()` does: `metadata: { ...similar.metadata, ...buildCausationMetadata(candidate), source: similar.metadata?.source ?? 'learned' }`. This spread preserves existing metadata keys like `review_status` because `...similar.metadata` is first. This is safe.
**Warning signs:** Approved patterns lose their review status after the next Scribe run.

### Pitfall 5: Wilson Score Not Stored in Pattern Metadata
**What goes wrong:** /bayesian:explain needs to show "Wilson score: 0.72, threshold: 0.55 (high)" but the Wilson score is computed on-the-fly by `computeConfidence()` and never stored.
**Why it happens:** Phase 6 computes the Wilson score to derive the confidence label but discards the raw score. Only the label (`high`, `medium`, etc.) is stored.
**How to avoid:** The /bayesian:explain command prompt can instruct Claude to compute the Wilson score from the stored `success_count`, `failure_count`, and `observation_count` using the formula. Claude is perfectly capable of this arithmetic. Alternatively, a future enhancement could store the raw score. For this phase, compute in-prompt.
**Warning signs:** /bayesian:explain shows confidence level but not the underlying score. Prompt must include the Wilson formula or reference the thresholds.

### Pitfall 6: Episode Count Not Available via MCP
**What goes wrong:** /bayesian:status needs episode count but no MCP tool returns this.
**Why it happens:** `query_playbook` returns pattern data. `analyze_episodes` processes episodes but doesn't simply count them. `EpisodeStore.count()` exists in code but is not exposed.
**How to avoid:** Similar to Pitfall 3, either accept degraded status or add a `get_status` MCP tool. For minimum viable: the `learning_status` object returned by `query_playbook` already shows `learned_patterns` and `pre_seeded_patterns` counts, which gives meaningful status even without raw episode count.
**Warning signs:** Status dashboard cannot show episode count.

## Code Examples

Verified patterns from official sources and existing codebase:

### Command File: /bayesian:status (Template)
```markdown
---
name: bayesian:status
description: Show learning system status dashboard with episode count, pattern count, confidence distribution, and recent analysis history
disable-model-invocation: true
allowed-tools: mcp__bayesian-playbook__query_playbook, mcp__bayesian-playbook__analyze_episodes
---

Show the Bayesian learning system status dashboard.

## Step 1: Gather Data

Call `query_playbook` with these parameters:
- No filters (get all patterns): `{}`
- This returns `learning_status` and `patterns` array

## Step 2: Compute Statistics

From the response, compute:
- **Learning mode**: from `learning_status.mode` ("learning" or "active")
- **Episode data**: from `learning_status.learned_patterns` and `learning_status.pre_seeded_patterns`
- **Total patterns**: from `learning_status.total_patterns`
- **Pattern distribution**: group patterns by `context` field, count patterns vs anti_patterns per context
- **Confidence distribution**: count patterns at each confidence level (very_high, high, medium, low)

## Step 3: Format Output

Present as a dashboard:

### Mode
[learning/active] — [learning_status.message]

### Pattern Counts
- Total: N patterns (N learned, N pre-seeded)

### Pattern Distribution by Context
| Context | Patterns | Anti-Patterns |
|---------|----------|---------------|
| [type]  | N        | N             |

### Confidence Distribution
| Level | Count |
|-------|-------|
| very_high | N |
| high | N |
| medium | N |
| low | N |
```
Source: GSD command pattern from `/Users/daniswhoiam/.claude/commands/gsd/`, Claude Code docs frontmatter reference

### Command File: /bayesian:query (Template)
```markdown
---
name: bayesian:query
description: Query the playbook for patterns relevant to your current task
disable-model-invocation: true
argument-hint: [task-description or context-type]
allowed-tools: mcp__bayesian-playbook__query_playbook
---

Query the Bayesian playbook for patterns relevant to: $ARGUMENTS

## Step 1: Determine Query Parameters

Analyze the user's input ($ARGUMENTS) and determine:
- If it matches a known context_type (testing, debugging, refactoring, error-handling, general), use it as `context_type` filter
- If it's a free-text task description, query without context_type filter and use `min_confidence: "medium"` to get actionable patterns
- Default: `causation_filter: "exclude_spurious"`, `limit: 10`

## Step 2: Call query_playbook

Call `query_playbook` with determined parameters.

## Step 3: Format as Actionable List

For each pattern, format as:

**N. [Title]** [confidence]
> [rule]
Source: [source] | [observation_count] observations | [success_rate] success rate
```
Source: User-approved mockup from CONTEXT.md, MCP tool parameters from `src/mcp/tools/query-playbook.ts`

### Command File: /bayesian:analyze (Template)
```markdown
---
name: bayesian:analyze
description: Trigger Scribe analysis of accumulated episodes to extract patterns
disable-model-invocation: true
argument-hint: "[--force]"
allowed-tools: mcp__bayesian-playbook__analyze_episodes, mcp__bayesian-playbook__query_playbook
---

Trigger Scribe episode analysis.

## Step 1: Parse Arguments

Check if $ARGUMENTS contains "--force":
- If yes: set force=true (re-analyze all episodes)
- If no: set force=false (only unprocessed episodes)

## Step 2: Capture Pre-Analysis State

Call `query_playbook` with no filters to capture current pattern state (for comparison after analysis).

## Step 3: Run Analysis

Call `analyze_episodes` with { force: [determined above] }

## Step 4: Format Results

Present a change summary:
- Episodes processed: N
- New patterns: N
- Updated patterns: N
- New anti-patterns: N

For each new pattern:
  - **[title]** [confidence] — [context_type]

For each updated pattern (compare pre/post state):
  - **[title]** [old_confidence] → [new_confidence]
```
Source: `analyze_episodes` MCP tool, AnalysisResult type from `src/scribe/types.ts`

### MCP Tool: update_pattern (New, Needed for /bayesian:review)
```typescript
// Source: Follows pattern from src/mcp/tools/query-playbook.ts
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { PlaybookStore } from "../../storage/types.js";

export function registerUpdatePatternTool(server: McpServer, store: PlaybookStore): void {
  server.tool(
    "update_pattern",
    "Update metadata on a pattern (e.g., mark as reviewed/approved/rejected). Returns the updated pattern.",
    {
      id: z.string().describe("Pattern ID to update"),
      metadata_updates: z.record(z.string(), z.unknown()).describe(
        "Metadata key-value pairs to merge into the pattern's existing metadata"
      ),
    },
    async ({ id, metadata_updates }) => {
      const pattern = store.findById(id);
      if (!pattern) {
        return {
          content: [{ type: "text" as const, text: `Pattern not found: ${id}` }],
          isError: true,
        };
      }

      store.update(id, {
        metadata: { ...pattern.metadata, ...metadata_updates },
      });

      const updated = store.findById(id);
      return {
        content: [{
          type: "text" as const,
          text: JSON.stringify(updated, null, 2),
        }],
      };
    }
  );
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `.claude/commands/` only | `.claude/skills/` with SKILL.md (commands still work) | Claude Code v2.1.3 (Jan 2026) | Skills add supporting files, invocation control; commands remain backwards-compatible |
| No namespace support | Directory-based namespaces (e.g., `bayesian/status.md` becomes `/bayesian:status`) | Pre-2025 | Allows grouping related commands under a namespace |
| Manual tool approval | `allowed-tools` in frontmatter | Pre-2025 | Commands can auto-approve specific tool usage |

**Deprecated/outdated:**
- Nothing deprecated -- `.claude/commands/` still fully supported alongside `.claude/skills/`.

## Discretion Recommendations

### How /bayesian:explain receives input
**Recommendation: Hybrid approach (free text with fallback list)**

The command accepts `$ARGUMENTS` as free text (pattern title or keyword). The command instructs Claude to:
1. Search for the pattern by matching `$ARGUMENTS` against pattern titles (case-insensitive substring match via `query_playbook` results)
2. If exactly one match: show explanation immediately
3. If multiple matches: present a numbered list and ask user to pick
4. If no matches: show available patterns and ask user to clarify

This avoids forcing users to remember exact pattern titles while staying fast for unambiguous queries.

### Whether /bayesian:explain shows related patterns
**Recommendation: Yes, conditionally**

After showing the main pattern explanation, if other patterns share the same `context_type`, show a "Related patterns" section with 2-3 titles. This adds minimal cost (data already fetched) and provides discoverability. Only show if related patterns exist.

### Command argument parsing
**Recommendation:**

| Command | Arguments | Default (no args) |
|---------|-----------|-------------------|
| /bayesian:status | None | Full dashboard |
| /bayesian:query | `[task-description or context-type]` | Error: requires description |
| /bayesian:analyze | `[--force]` | Analyze unprocessed only |
| /bayesian:explain | `[pattern-name or keyword]` | List all patterns for selection |
| /bayesian:review | `[all]` | Unreviewed patterns only |

### Exact Markdown formatting
**Recommendation:** Follow GSD conventions: use `##` for section headers, `###` for sub-sections, standard Markdown tables, `**bold**` for emphasis. No emoji in headers. Keep formatting consistent with what Claude naturally produces.

## New MCP Tool Assessment

The /bayesian:review command requires a new `update_pattern` MCP tool. Here is the full assessment:

**Scope:** ~30 lines of code in a new file `src/mcp/tools/update-pattern.ts`, plus ~3 lines to register it in `src/mcp/index.ts`.

**What it does:** Accepts a pattern `id` and `metadata_updates` object. Merges the updates into the existing pattern's metadata using `PlaybookStore.update()`. Returns the updated pattern.

**Why needed:** /bayesian:review must persist approve/reject/skip decisions as `review_status` in pattern metadata. No existing MCP tool supports this.

**Risk:** LOW. The `PlaybookStore.update()` method is already implemented and tested. The new tool is a thin wrapper.

**Alternative rejected:** Having Claude edit `.bayesian/playbook/*.md` files directly with the Write tool. This bypasses Zod validation, the gray-matter serialization layer, and could corrupt pattern files. Not acceptable.

## Open Questions

1. **Episode count and scribe_runs access**
   - What we know: `query_playbook` returns `learning_status` with pattern counts but not episode count. `scribe_runs` table exists but is not exposed via MCP.
   - What's unclear: Whether the user considers a degraded /bayesian:status (without raw episode count and run history) acceptable, or whether a new `get_status` MCP tool should be created.
   - Recommendation: Start with what `query_playbook` provides. The `learning_status` object gives mode, learned_patterns, pre_seeded_patterns, and total_patterns. If episode count and run history are critical, add a `get_status` tool (additional ~50 lines). The CONTEXT.md explicitly lists "episode count" and "recent analysis history" as required, so **a `get_status` MCP tool is likely needed** to fully satisfy CMD-01.

2. **Wilson score computation in /bayesian:explain**
   - What we know: Wilson score is computed on-the-fly by `computeConfidence()` but not stored in pattern data.
   - What's unclear: Whether Claude can reliably compute Wilson scores in-prompt from raw counts.
   - Recommendation: Include the Wilson formula and threshold table in the /bayesian:explain prompt. Claude can do the arithmetic. The formula is: `lower = (p + z^2/(2n) - z * sqrt((p(1-p) + z^2/(4n)) / n)) / (1 + z^2/n)` where p = successes/total, z = 1.96, n = total. Thresholds: very_high >= 0.75 (10+ obs), high >= 0.55 (5+ obs), medium >= 0.35 (3+ obs).

## Sources

### Primary (HIGH confidence)
- Claude Code official docs (https://code.claude.com/docs/en/slash-commands) — Full skill/command documentation including frontmatter reference, argument passing, dynamic context injection, tool restrictions, invocation control
- Context7 `/anthropics/claude-code` — Frontmatter field reference, command file format, bash execution syntax
- Existing codebase: `src/mcp/tools/query-playbook.ts`, `src/mcp/tools/analyze-episodes.ts` — MCP tool parameters and return formats
- Existing codebase: `src/storage/types.ts` — Pattern, PlaybookStore, EpisodeStore interfaces
- Existing codebase: `src/scribe/types.ts` — AnalysisResult interface with patternsExtracted, antiPatternsExtracted, patternsUpdated, episodesProcessed, sessionsAnalyzed, spuriousFiltered fields
- Existing codebase: `src/confidence/` — Wilson score formula, threshold configuration, computeConfidence API

### Secondary (MEDIUM confidence)
- GSD plugin commands at `~/.claude/commands/gsd/` — Proven command patterns including frontmatter, @file references, $ARGUMENTS usage, process sections (18 commands observed)

### Tertiary (LOW confidence)
- None. All findings verified against primary sources.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — commands are a documented, stable Claude Code feature with proven GSD reference implementation
- Architecture: HIGH — five Markdown files with clear YAML frontmatter and natural language instructions; pattern directly mirrors GSD's 18+ working commands
- Pitfalls: HIGH — identified through codebase analysis of actual MCP tools, storage layer, and Scribe pipeline; gaps (missing update_pattern tool, missing episode count) are concrete and actionable
- Discretion recommendations: MEDIUM — based on UX judgment and pattern matching against GSD conventions, not verified with users

**Research date:** 2026-02-18
**Valid until:** 2026-03-18 (stable domain — Claude Code command format unlikely to change)

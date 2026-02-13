# Phase 5: Scribe Analysis - Research

**Researched:** 2026-02-13
**Domain:** LLM-powered pattern extraction from structured episode data
**Confidence:** HIGH (storage/integration), MEDIUM (prompt engineering for extraction quality)

## Summary

Phase 5 implements the Scribe -- the core analysis engine that reads accumulated episodes from the EpisodeStore, uses the Claude API to extract recurring behavioral patterns and anti-patterns, and writes structured Pattern entries to the PlaybookStore. This is the phase that closes the learning loop: episodes become playbook entries.

The Scribe is a batch process triggered on demand (not real-time). It reads episodes that have not yet been analyzed, constructs analysis prompts with episode data, calls the Anthropic Messages API with structured output constraints to guarantee valid JSON, and writes the resulting patterns via the existing PlaybookStore. The key technical decisions are: (1) use the `@anthropic-ai/sdk` TypeScript SDK for LLM calls, (2) use structured outputs (`output_config` with `zodOutputFormat`) for guaranteed schema compliance, (3) implement the Scribe as a pure function module (testable, no I/O side effects beyond storage), and (4) use an MCP tool (`analyze_episodes`) to trigger analysis so Claude can invoke the Scribe itself.

The Scribe does NOT assign final confidence levels in this phase (that is Phase 6). Phase 5 extracts candidate patterns with initial observation counts. The Scribe also does NOT do counterfactual reasoning (Phase 7). Phase 5 focuses on SCRB-01 (extract patterns) and SCRB-02 (extract anti-patterns).

**Primary recommendation:** Implement the Scribe as a `src/scribe/` module with three components: (1) episode grouping/batching logic that reads unprocessed episodes, (2) a prompt builder that constructs analysis prompts from episode batches, and (3) a pattern writer that validates and persists extracted patterns via the PlaybookStore. Use `@anthropic-ai/sdk` with `zodOutputFormat` for structured output. Expose via an `analyze_episodes` MCP tool. Track processed episodes via a `scribe_runs` table in the existing SQLite database.

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| [@anthropic-ai/sdk](https://www.npmjs.com/package/@anthropic-ai/sdk) | ^0.74.0 | Claude API calls for episode analysis | Official Anthropic TypeScript SDK. Provides `messages.create()` with `output_config` for structured JSON output. Supports `zodOutputFormat` helper for Zod schema integration. |
| [better-sqlite3](https://github.com/WiseLibs/better-sqlite3) | ^12.0.0 | Read episodes, write patterns (from Phase 1) | Already installed. Synchronous API for reading episode batches and writing patterns. |
| [zod](https://zod.dev/) | ^3.24.0 | Validation + structured output schema (from Phase 1) | Already installed. Defines the output schema for LLM extraction AND validates pattern data before storage. The `zodOutputFormat` helper from the Anthropic SDK transforms Zod schemas into JSON Schema for the API. |
| [uuid](https://www.npmjs.com/package/uuid) | ^11.0.0 | UUIDv7 for pattern IDs (from Phase 1) | Already installed. Patterns get UUIDv7 identifiers consistent with episodes. |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| [@modelcontextprotocol/sdk](https://www.npmjs.com/package/@modelcontextprotocol/sdk) | ^1.26.0 | MCP tool registration for analyze_episodes | Already installed. Register `analyze_episodes` tool alongside `query_playbook`. |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `@anthropic-ai/sdk` direct | `@anthropic-ai/claude-agent-sdk` | Agent SDK provides higher-level agentic loops. Direct SDK is simpler for single-turn structured extraction. Use direct SDK -- the Scribe makes one LLM call per batch, not an agentic loop. |
| `@anthropic-ai/sdk` direct | Vercel AI SDK (`ai` package) | Vercel AI SDK abstracts over providers. Adds unnecessary abstraction when we only need Anthropic. Use direct SDK for simplicity and control. |
| Structured outputs (`output_config`) | Tool-use-based extraction | Tool use was the old pattern for forcing structured JSON. `output_config` with `json_schema` is the current recommended approach (GA since late 2025). Use `output_config`. |
| Claude Sonnet 4.5 for analysis | Claude Haiku 4.5 for analysis | Haiku is cheaper and faster but may miss subtle patterns in episode data. Sonnet provides better analysis quality for the core value of the system. Default to Sonnet; allow model override. |
| Single batch prompt | Multi-turn conversation | Multi-turn is unnecessary -- one prompt with episode data, one structured response. Single turn is simpler and cheaper. |

**Installation:**
```bash
npm install @anthropic-ai/sdk@^0.74.0
```

## Architecture Patterns

### Recommended Project Structure

New files added to the project:

```
src/
  scribe/
    index.ts                  # Public API: analyzeEpisodes() entry point
    episode-grouper.ts        # Groups episodes by session, filters unprocessed
    prompt-builder.ts         # Constructs analysis prompts from episode batches
    pattern-writer.ts         # Validates and writes extracted patterns to PlaybookStore
    types.ts                  # Scribe-specific types (ScribeConfig, AnalysisResult, etc.)
    __tests__/
      episode-grouper.test.ts
      prompt-builder.test.ts
      pattern-writer.test.ts
      scribe.integration.test.ts
  mcp/
    tools/
      analyze-episodes.ts     # NEW: MCP tool to trigger Scribe analysis
  storage/
    index.ts                  # Extended: add scribe_runs table to schema, bump to v3
```

### Pattern 1: Scribe as Pure Analysis Pipeline

**What:** The Scribe is a pipeline of pure-ish functions: read episodes -> build prompt -> call LLM -> validate output -> write patterns. Each step is independently testable.

**When to use:** Always. This is the core architecture for the phase.

**Why:** Separating each step enables unit testing without LLM calls (mock the API), testing prompt construction without storage, and testing pattern writing without prompt building.

**Example:**
```typescript
// src/scribe/index.ts
import type { EpisodeStore, PlaybookStore } from '../storage/types.js';
import { groupUnprocessedEpisodes } from './episode-grouper.js';
import { buildAnalysisPrompt } from './prompt-builder.js';
import { writePatterns } from './pattern-writer.js';
import type { ScribeConfig, AnalysisResult } from './types.js';

export async function analyzeEpisodes(
  episodeStore: EpisodeStore,
  playbookStore: PlaybookStore,
  config: ScribeConfig,
): Promise<AnalysisResult> {
  // 1. Get unprocessed episodes grouped by session
  const episodeBatches = groupUnprocessedEpisodes(episodeStore, config);

  if (episodeBatches.length === 0) {
    return { patternsExtracted: 0, antiPatternsExtracted: 0, episodesProcessed: 0 };
  }

  // 2. Build analysis prompt
  const prompt = buildAnalysisPrompt(episodeBatches, playbookStore);

  // 3. Call LLM with structured output
  const extracted = await callLLM(prompt, config);

  // 4. Write patterns to playbook (handles dedup + update)
  const result = writePatterns(extracted, playbookStore);

  // 5. Mark episodes as processed
  markEpisodesProcessed(episodeStore, episodeBatches, config);

  return result;
}
```

### Pattern 2: Structured Output with Zod + Anthropic SDK

**What:** Use the Anthropic SDK's `output_config` parameter with `zodOutputFormat` to guarantee the LLM returns valid JSON matching the extraction schema. The schema defines an array of candidate patterns.

**When to use:** For every LLM call in the Scribe. Never parse free-text LLM output.

**Why:** Structured outputs use constrained decoding -- the model literally cannot produce tokens that would violate the schema. This eliminates JSON parsing errors, missing fields, and type mismatches. The `zodOutputFormat` helper auto-transforms Zod schemas to JSON Schema.

**Example:**
```typescript
// Source: Anthropic structured outputs docs (https://platform.claude.com/docs/en/build-with-claude/structured-outputs)
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';

// Define the extraction output schema
const ExtractedPatternsSchema = z.object({
  patterns: z.array(z.object({
    pattern_type: z.enum(['pattern', 'anti_pattern']),
    title: z.string().describe('Short descriptive title for the pattern'),
    context_type: z.string().describe('When this pattern applies, e.g. testing, refactoring, debugging'),
    rule: z.string().describe('The actionable rule or guideline'),
    evidence_summary: z.string().describe('Summary of evidence from the analyzed episodes'),
    observation_count: z.number().int().describe('Number of episodes where this behavior was observed'),
    success_count: z.number().int().describe('Number of those observations in successful outcomes'),
    failure_count: z.number().int().describe('Number of those observations in failed outcomes'),
  })),
});

const client = new Anthropic();

const response = await client.messages.create({
  model: 'claude-sonnet-4-5-20250929',
  max_tokens: 4096,
  system: SCRIBE_SYSTEM_PROMPT,
  messages: [{ role: 'user', content: analysisPrompt }],
  output_config: { format: zodOutputFormat(ExtractedPatternsSchema) },
});

const extracted = JSON.parse(response.content[0].text);
// extracted.patterns is guaranteed to be a valid array of pattern objects
```

### Pattern 3: Episode Grouping and Batch Processing

**What:** Group episodes by session, then analyze sessions in batches to stay within context limits. Each batch contains complete sessions (never split a session across batches).

**When to use:** Always. Sessions are the natural unit of analysis -- a session represents one complete coding attempt with a beginning (first tool use) and end (stop event).

**Why:** The foundational document defines episodes as "basic units of experience" but the Scribe analyzes them in groups to find recurring behaviors across sessions. Grouping by session preserves the temporal sequence of actions within a coding attempt. Batching prevents context window overflow.

**Example:**
```typescript
// src/scribe/episode-grouper.ts
import type { Episode, EpisodeStore } from '../storage/types.js';

export interface SessionBatch {
  sessionId: string;
  episodes: Episode[];
  hasStopEvent: boolean;
}

export function groupUnprocessedEpisodes(
  store: EpisodeStore,
  config: { lastProcessedTimestamp?: number; maxEpisodesPerBatch?: number },
): SessionBatch[] {
  const start = config.lastProcessedTimestamp ?? 0;
  const episodes = store.findByTimeRange(start, Date.now());

  // Group by session_id
  const sessions = new Map<string, Episode[]>();
  for (const ep of episodes) {
    const existing = sessions.get(ep.session_id) ?? [];
    existing.push(ep);
    sessions.set(ep.session_id, existing);
  }

  // Only include sessions that have a stop event (completed sessions)
  const batches: SessionBatch[] = [];
  for (const [sessionId, eps] of sessions) {
    const hasStop = eps.some(e => e.event_type === 'stop');
    if (hasStop) {
      batches.push({ sessionId, episodes: eps, hasStopEvent: true });
    }
  }

  return batches;
}
```

### Pattern 4: Scribe Run Tracking via SQLite

**What:** Track when the Scribe last ran and which episodes have been processed, using a `scribe_runs` table in the existing database.

**When to use:** Always. Without tracking, the Scribe would re-analyze all episodes every time it runs.

**Why:** The Scribe must be idempotent -- running it twice should not produce duplicate patterns. By recording the timestamp of the last processed episode, subsequent runs only analyze new episodes.

**Example:**
```sql
-- New table in schema v3
CREATE TABLE IF NOT EXISTS scribe_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  started_at INTEGER NOT NULL DEFAULT (unixepoch()),
  completed_at INTEGER,
  episodes_processed INTEGER NOT NULL DEFAULT 0,
  patterns_extracted INTEGER NOT NULL DEFAULT 0,
  anti_patterns_extracted INTEGER NOT NULL DEFAULT 0,
  last_episode_timestamp INTEGER,
  status TEXT NOT NULL CHECK(status IN ('running', 'completed', 'failed')) DEFAULT 'running',
  error_message TEXT
);
```

### Pattern 5: MCP Tool for Triggering Analysis

**What:** Register an `analyze_episodes` MCP tool so Claude can trigger the Scribe itself. The tool accepts optional parameters (force re-analysis, model override) and returns a summary of extracted patterns.

**When to use:** To expose Scribe functionality to the agent. Claude can decide when analysis is appropriate (e.g., at session end, when asked to learn from past sessions).

**Example:**
```typescript
// src/mcp/tools/analyze-episodes.ts
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { analyzeEpisodes } from '../../scribe/index.js';
import type { EpisodeStore, PlaybookStore } from '../../storage/types.js';

export function registerAnalyzeEpisodesTool(
  server: McpServer,
  episodeStore: EpisodeStore,
  playbookStore: PlaybookStore,
): void {
  server.tool(
    'analyze_episodes',
    'Trigger the Scribe to analyze unprocessed episodes and extract patterns/anti-patterns into the playbook. Returns a summary of what was extracted.',
    {
      force: z.boolean().optional().default(false).describe(
        'If true, re-analyze all episodes (not just unprocessed ones)'
      ),
    },
    async ({ force }) => {
      const result = await analyzeEpisodes(episodeStore, playbookStore, { force });
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
      };
    },
  );
}
```

### Pattern 6: Deduplication Strategy

**What:** Before inserting a new pattern, check for existing patterns with similar titles or rules in the same context. If found, update the existing pattern (strengthen evidence) rather than creating a duplicate.

**When to use:** In the pattern writer step, after LLM extraction and before storage.

**Why:** The Scribe may extract the same pattern from different episode batches. Phase 3 research explicitly deferred deduplication to Phase 5 (the Scribe's responsibility). The PlaybookStore already provides `findByContext` and `findByType` for this check.

**Example:**
```typescript
// src/scribe/pattern-writer.ts
function findSimilarPattern(
  existing: Pattern[],
  candidate: ExtractedPattern,
): Pattern | undefined {
  // Exact title match in same context is a strong signal
  return existing.find(
    p => p.context_type === candidate.context_type
      && p.title.toLowerCase() === candidate.title.toLowerCase()
  );
}

export function writePatterns(
  extracted: ExtractedPattern[],
  store: PlaybookStore,
): AnalysisResult {
  let patternsCreated = 0;
  let patternsUpdated = 0;

  for (const candidate of extracted) {
    const existingPatterns = store.findByContext(candidate.context_type);
    const similar = findSimilarPattern(existingPatterns, candidate);

    if (similar) {
      // Update existing: merge observation counts, update evidence
      store.update(similar.id, {
        observation_count: similar.observation_count + candidate.observation_count,
        success_count: similar.success_count + candidate.success_count,
        failure_count: similar.failure_count + candidate.failure_count,
        evidence_summary: candidate.evidence_summary, // LLM provides updated summary
      });
      patternsUpdated++;
    } else {
      // Insert new pattern
      store.insert({
        id: uuidv7(),
        ...candidate,
        metadata: {},
      });
      patternsCreated++;
    }
  }

  return { patternsCreated, patternsUpdated };
}
```

### Anti-Patterns to Avoid

- **Running analysis in hooks:** Hooks must be fast (<200ms). The Scribe is a separate process triggered via MCP tool or scheduled invocation. Never call the Anthropic API from a hook.

- **Parsing free-text LLM output:** Always use structured outputs (`output_config` with `json_schema`). Never ask the LLM to "output JSON" without schema enforcement -- it will eventually produce invalid JSON.

- **Analyzing incomplete sessions:** Only analyze sessions that have a `stop` event. In-progress sessions have partial data that would produce unreliable patterns.

- **Unbounded context window usage:** Episode data can be very large (tool inputs/outputs contain file contents). Truncate or summarize large payloads before including them in the analysis prompt. Set a hard limit on total prompt size.

- **Re-analyzing already-processed episodes:** Track the last processed timestamp in `scribe_runs`. Without this, running the Scribe repeatedly doubles/triples observation counts, inflating confidence.

- **Single-session pattern extraction:** A pattern should only be extracted if the behavior appears across multiple sessions. The prompt should instruct the LLM to look for recurring behaviors, not unique one-off actions.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Structured JSON from LLM | JSON.parse on free-text output | `output_config` with `zodOutputFormat` | Guaranteed schema compliance via constrained decoding. Zero parsing errors. |
| Pattern ID generation | Custom ID scheme | `uuid` v7 (UUIDv7) | Consistent with episodes and existing patterns. |
| Pattern validation | Manual field checks | Zod schema `.parse()` at storage boundary | Already established pattern in Phase 1 and Phase 3. |
| Episode batching/pagination | Custom cursor logic | `findByTimeRange()` from EpisodeStore | Already implemented. Use timestamps for cursor. |
| API client management | Custom HTTP client | `@anthropic-ai/sdk` | Official SDK handles auth, retries, error types, rate limiting. |
| Prompt template management | String concatenation | Template literal functions with clear structure | Keeps prompts readable, testable, and versionable. |

**Key insight:** The Scribe's novelty is in the prompt design and extraction logic, not in the infrastructure. All storage, validation, and API communication use existing libraries and patterns from prior phases.

## Common Pitfalls

### Pitfall 1: Spurious Pattern Extraction

**What goes wrong:** The LLM extracts patterns from coincidental behaviors rather than genuinely recurring ones. A single session where "running tests after every edit" happened to succeed leads to a spurious "always run tests after every edit" pattern.

**Why it happens:** LLMs are eager to find patterns and may over-generalize from small samples. With few episodes, almost anything looks like a pattern.

**How to avoid:**
- The analysis prompt must explicitly instruct: "Only extract patterns that appear in 2 or more sessions."
- Include the number of sessions analyzed in the prompt so the LLM can calibrate.
- The prompt should ask: "Is this a recurring behavior or a one-time occurrence?"
- Phase 5 sets a minimum observation count of 2 for pattern creation.

**Warning signs:** Patterns with observation_count = 1; patterns that are extremely specific to one session's context.

### Pitfall 2: Context Window Overflow from Large Episodes

**What goes wrong:** Episode payloads contain full file contents from Read/Write tool calls. Including raw episode data in the analysis prompt exceeds the context window.

**Why it happens:** The Phase 2 hooks capture `tool_input` and `tool_output` as-is, which can include entire file contents (2000+ lines).

**How to avoid:**
- Truncate or summarize episode payloads before prompt construction. For `tool_use` events, keep only: tool_name, a summary of tool_input (first 200 chars), and whether tool_output indicates success/failure.
- Set a hard limit on total characters per episode in the prompt (e.g., 500 chars per episode, 50K chars per batch).
- If a session has many episodes, summarize rather than include all of them.

**Warning signs:** API errors about context length; extremely high token costs per analysis run.

### Pitfall 3: LLM Cost Escalation

**What goes wrong:** Each Scribe run uses significant API tokens. If triggered too frequently or with too many episodes, costs add up quickly.

**Why it happens:** The analysis prompt includes episode data (potentially large) and the LLM must generate structured pattern output.

**How to avoid:**
- Use Claude Sonnet (not Opus) as the default analysis model -- good quality at lower cost.
- Batch episodes and run the Scribe periodically, not after every session.
- Truncate episode payloads aggressively (see Pitfall 2).
- Track token usage per Scribe run in the `scribe_runs` table for cost monitoring.
- Allow model override via config so users can choose cheaper models.

**Warning signs:** Token usage growing faster than episode count; analysis cost exceeding value.

### Pitfall 4: Missing ANTHROPIC_API_KEY

**What goes wrong:** The Scribe fails because no API key is configured. User sees cryptic authentication error.

**Why it happens:** The Anthropic SDK reads `ANTHROPIC_API_KEY` from the environment by default. In the MCP server context, environment variables may not be set.

**How to avoid:**
- Check for `ANTHROPIC_API_KEY` at Scribe initialization, not at call time.
- Return a clear, helpful error message from the `analyze_episodes` MCP tool: "API key required. Set ANTHROPIC_API_KEY environment variable."
- The MCP server's `.mcp.json` config can pass `env` to set the key.

**Warning signs:** "Authentication error" with no context; tool silently failing.

### Pitfall 5: Duplicate Patterns Across Runs

**What goes wrong:** Running the Scribe multiple times creates duplicate patterns for the same behavior.

**Why it happens:** The LLM extracts patterns from a new batch and the pattern writer inserts them without checking for existing similar patterns.

**How to avoid:**
- Implement deduplication in the pattern writer (Pattern 6 above).
- Match by title + context_type as the primary dedup key.
- When a match is found, update (merge counts) rather than insert.
- The LLM prompt should include existing playbook patterns so it can reference them and indicate "this reinforces pattern X" rather than re-extracting.

**Warning signs:** Multiple patterns with near-identical titles; observation counts that seem too high.

### Pitfall 6: Schema Migration Breaking Existing Data

**What goes wrong:** Adding the `scribe_runs` table (schema v3) breaks existing databases at schema v2.

**Why it happens:** Same pattern as Phase 3's v1->v2 migration. New code references a table that doesn't exist in older databases.

**How to avoid:**
- Follow the established migration pattern: check `schema_version`, apply DDL with `IF NOT EXISTS`, insert new version.
- Test migration from v2 to v3 with existing episode and pattern data.

**Warning signs:** "no such table: scribe_runs" errors on existing databases.

## Code Examples

Verified patterns from official sources and existing codebase:

### Anthropic SDK Structured Output with Zod

```typescript
// Source: Anthropic structured outputs docs
// (https://platform.claude.com/docs/en/build-with-claude/structured-outputs)
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';

const ExtractedPatternsSchema = z.object({
  patterns: z.array(z.object({
    pattern_type: z.enum(['pattern', 'anti_pattern']),
    title: z.string(),
    context_type: z.string(),
    rule: z.string(),
    evidence_summary: z.string(),
    observation_count: z.number().int(),
    success_count: z.number().int(),
    failure_count: z.number().int(),
  })),
});

type ExtractedPatterns = z.infer<typeof ExtractedPatternsSchema>;

const client = new Anthropic();

const response = await client.messages.create({
  model: 'claude-sonnet-4-5-20250929',
  max_tokens: 4096,
  system: 'You are a pattern analysis system. Analyze the provided coding episodes and extract recurring behavioral patterns and anti-patterns.',
  messages: [{ role: 'user', content: analysisPrompt }],
  output_config: { format: zodOutputFormat(ExtractedPatternsSchema) },
});

const result: ExtractedPatterns = JSON.parse(
  (response.content[0] as { type: 'text'; text: string }).text
);
```

### Scribe System Prompt Design

```typescript
// Source: Foundational document Section 5.2 methodology
const SCRIBE_SYSTEM_PROMPT = `You are the Scribe — a pattern analysis engine for a Bayesian learning system.

Your task: Analyze batches of coding episodes and extract recurring behavioral patterns and anti-patterns.

## Definitions
- **Episode**: A recorded event from a coding session (tool calls, actions, outcomes).
- **Session**: A group of episodes from one coding attempt, ending with a stop event.
- **Pattern**: A recurring behavior associated with SUCCESSFUL outcomes.
- **Anti-pattern**: A recurring behavior associated with FAILED outcomes.

## Rules
1. Only extract patterns that appear in 2 or more sessions.
2. A "pattern" must correlate with success. A behavior that appears in both successes and failures is not a clear pattern.
3. An "anti-pattern" must correlate with failure. It should appear predominantly in failed sessions.
4. Be specific: "Run tests after editing test files" not "Run tests often."
5. Count observations accurately — observation_count = sessions where this behavior appeared, success_count = those that succeeded, failure_count = those that failed.
6. context_type should be a short category: testing, refactoring, debugging, error-handling, feature-development, etc.
7. Write evidence_summary as a natural-language sentence with approximate counts.

## Existing Patterns
If existing patterns are provided, check whether the new evidence reinforces or contradicts them. Reference existing patterns by title in your evidence_summary when relevant.

## Output
Return only the extracted patterns. If no patterns can be reliably extracted, return an empty array.`;
```

### Episode Payload Summarization

```typescript
// Source: Synthesized from Phase 2 episode structure
interface SummarizedEpisode {
  event_type: string;
  tool_name?: string;
  input_summary: string;
  success: boolean;
  timestamp: number;
}

function summarizeEpisode(episode: Episode): SummarizedEpisode {
  const payload = episode.payload;
  let inputSummary = '';

  if (payload.tool_name) {
    // Truncate tool input to 200 chars
    const inputStr = JSON.stringify(payload.tool_input ?? {});
    inputSummary = inputStr.length > 200
      ? inputStr.slice(0, 200) + '...'
      : inputStr;
  }

  // Determine success from tool output heuristics
  const outputStr = JSON.stringify(payload.tool_output ?? {});
  const hasError = outputStr.toLowerCase().includes('error')
    || outputStr.toLowerCase().includes('failed');

  return {
    event_type: episode.event_type,
    tool_name: payload.tool_name,
    input_summary: inputSummary,
    success: !hasError,
    timestamp: episode.timestamp,
  };
}
```

### Schema Migration v2 to v3

```typescript
// Source: Existing migration pattern from src/storage/index.ts
function migrateSchema(db: Database.Database): void {
  const row = db.prepare(
    'SELECT MAX(version) as version FROM schema_version'
  ).get() as { version: number } | undefined;

  const currentVersion = row?.version ?? 0;

  // Existing v1 -> v2 migration (patterns table)
  if (currentVersion < 2) { /* ... existing code ... */ }

  // New v2 -> v3 migration (scribe_runs table)
  if (currentVersion < 3) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS scribe_runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        started_at INTEGER NOT NULL DEFAULT (unixepoch()),
        completed_at INTEGER,
        episodes_processed INTEGER NOT NULL DEFAULT 0,
        patterns_extracted INTEGER NOT NULL DEFAULT 0,
        anti_patterns_extracted INTEGER NOT NULL DEFAULT 0,
        last_episode_timestamp INTEGER,
        status TEXT NOT NULL CHECK(status IN ('running', 'completed', 'failed')) DEFAULT 'running',
        error_message TEXT
      );
    `);

    db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(3);
  }
}
```

### Test Pattern: Mocking the Anthropic API

```typescript
// Source: Standard vitest mocking pattern for SDK clients
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { analyzeEpisodes } from '../index.js';

// Mock the Anthropic SDK
vi.mock('@anthropic-ai/sdk', () => ({
  default: vi.fn().mockImplementation(() => ({
    messages: {
      create: vi.fn().mockResolvedValue({
        content: [{
          type: 'text',
          text: JSON.stringify({
            patterns: [{
              pattern_type: 'pattern',
              title: 'Run tests after editing',
              context_type: 'testing',
              rule: 'Always run tests after modifying source files',
              evidence_summary: 'Observed in 3 out of 4 successful sessions',
              observation_count: 4,
              success_count: 3,
              failure_count: 1,
            }],
          }),
        }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 500, output_tokens: 200 },
      }),
    },
  })),
}));

describe('analyzeEpisodes', () => {
  it('extracts patterns from episode batches and writes to playbook', async () => {
    // Test with in-memory DB + mocked API
    // ...
  });
});
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Free-text JSON output from LLM | Structured outputs via `output_config.format` | Late 2025 (GA), now stable | Zero JSON parsing errors; guaranteed schema compliance |
| Tool-use hack for structured output | Native `json_schema` output format | Anthropic API late 2025 | Simpler, more reliable than forcing tool_use for extraction |
| `@anthropic-ai/claude-agent-sdk` for analysis | Direct `@anthropic-ai/sdk` for single-turn extraction | Current best practice | Agent SDK is for multi-turn loops; direct SDK is simpler for single-turn analysis |
| Manual API key management | SDK reads `ANTHROPIC_API_KEY` from env by default | Standard since SDK v0.1 | No custom config needed; follows Anthropic conventions |
| Post-hoc JSON validation | `zodOutputFormat` + SDK validation | SDK helper feature 2025 | Validates response against original Zod schema including constraints |

**Deprecated/outdated:**
- **`output_format` parameter:** Moved to `output_config.format`. Old parameter still works temporarily but is deprecated.
- **Beta header for structured outputs:** No longer required. Was `anthropic-beta: structured-outputs-2025-11-13`.
- **Parsing LLM text output as JSON:** Replaced by structured outputs. Never do this for production extraction.

## Open Questions

1. **Optimal batch size for analysis**
   - What we know: Each Scribe run should analyze multiple sessions. Too few sessions and patterns are unreliable. Too many and the context window overflows.
   - What's unclear: What is the practical limit? Depends on episode size, model context window, and truncation strategy.
   - Recommendation: Start with a default of 10-20 sessions per batch. If context is too large, reduce batch size. Track actual token usage per run.

2. **Session outcome determination**
   - What we know: The foundational document requires correlating behaviors with "success" or "failure." Currently, episodes capture tool calls and stop events but do not have an explicit outcome field.
   - What's unclear: How to reliably determine if a session was successful or failed from episode data alone.
   - Recommendation: Use heuristics for Phase 5: look for error events, failed test outputs, and the presence of retry patterns as failure signals. Consider a `stop` event without preceding errors as success. This is imperfect but sufficient for MVP. Phase 6+ can add explicit outcome detection.

3. **Prompt engineering for extraction quality**
   - What we know: The system prompt significantly affects extraction quality. The foundational document provides clear methodology (Section 5.2).
   - What's unclear: The optimal prompt structure for this specific episode data format. Will need iteration.
   - Recommendation: Start with the prompt design in the Code Examples section. Test with real episode data. Iterate on the prompt based on extraction quality. The prompt is a configuration artifact, not code -- make it easy to modify.

4. **MCP server lifecycle for analyze_episodes**
   - What we know: The current MCP server opens the database in read-only mode. The `analyze_episodes` tool needs to WRITE patterns.
   - What's unclear: Should the MCP server open the database in read-write mode for analysis? Or should analysis use a separate connection?
   - Recommendation: The MCP server should open the database in read-write mode when `analyze_episodes` is available. The existing `query_playbook` tool is unaffected (reads work in both modes). Alternatively, `analyzeEpisodes` could open its own connection. Decide during planning.

5. **API key configuration in MCP context**
   - What we know: The Anthropic SDK reads `ANTHROPIC_API_KEY` from `process.env`. MCP servers inherit the environment from Claude Code.
   - What's unclear: Whether Claude Code passes environment variables through to MCP server subprocesses.
   - Recommendation: Test this empirically. If env vars are not passed, the `.mcp.json` config supports an `env` field for passing environment variables to the MCP server process.

## Sources

### Primary (HIGH confidence)
- [Anthropic Structured Outputs Documentation](https://platform.claude.com/docs/en/build-with-claude/structured-outputs) - Complete reference for `output_config`, `json_schema` format, `zodOutputFormat` helper, TypeScript examples, schema limitations, GA availability
- [Anthropic TypeScript SDK (Context7)](/anthropics/anthropic-sdk-typescript) - `messages.create()` API, error handling, streaming, tool use, Zod helpers
- [@anthropic-ai/sdk on npm](https://www.npmjs.com/package/@anthropic-ai/sdk) - Current version 0.74.0, TypeScript SDK
- Existing codebase: `src/storage/types.ts`, `src/storage/playbook.ts`, `src/storage/episodes.ts`, `src/storage/index.ts` -- PlaybookStore and EpisodeStore interfaces, schema migration pattern
- FOUNDATIONAL_DOCUMENT.md Section 5.2 -- Scribe methodology for extracting candidate patterns

### Secondary (MEDIUM confidence)
- [Anthropic Cookbook: Extracting Structured JSON](https://github.com/anthropics/anthropic-cookbook/blob/main/tool_use/extracting_structured_json.ipynb) - Patterns for structured data extraction via tool_use (older approach, now superseded by `output_config`)
- Phase 3 Research (03-RESEARCH.md) -- Pattern schema design, deduplication strategy deferred to Phase 5, metadata conventions
- Phase 2 Research (02-RESEARCH.md) -- Episode data format, hook architecture, payload considerations

### Tertiary (LOW confidence)
- [claude-agent-sdk-typescript](https://github.com/anthropics/claude-agent-sdk-typescript) - Higher-level agent SDK. Not recommended for Phase 5 (single-turn extraction doesn't need agentic loops), but may be relevant for future phases.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - One new dependency (`@anthropic-ai/sdk`), well-documented official SDK. Everything else reuses Phase 1-4 stack.
- Architecture: HIGH - Pipeline pattern (read -> prompt -> call -> write) is straightforward. Mirrors existing codebase patterns (factory functions, prepared statements, Zod validation).
- Prompt engineering: MEDIUM - The extraction prompt will need iteration. Starting point is well-grounded in the foundational document, but real-world quality depends on actual episode data.
- Pitfalls: HIGH - Identified from foundational document warnings, prior phase research, and standard LLM integration concerns.

**Research date:** 2026-02-13
**Valid until:** 60 days (Anthropic SDK and structured outputs API are stable; prompt design may need refinement sooner)

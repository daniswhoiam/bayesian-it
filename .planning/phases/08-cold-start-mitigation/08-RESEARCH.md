# Phase 8: Cold Start Mitigation - Research

**Researched:** 2026-02-13
**Domain:** Pre-seeded pattern catalogs, progressive disclosure, learning mode status, source provenance tracking
**Confidence:** HIGH

## Summary

Phase 8 is the final phase of the bayesian-it project. It solves the cold start problem: when a user first installs the system, the playbook directory is empty and `query_playbook` returns "No patterns found matching the query." The system provides no value until the user has run enough coding sessions for the Scribe to extract patterns. This phase closes that gap by shipping pre-seeded patterns that provide immediate value while the system learns from actual usage.

The existing architecture makes this straightforward. Patterns are individual Markdown files with YAML frontmatter stored in `.bayesian/playbook/`. The `createMarkdownPlaybookStore()` function reads all `.md` files from the directory. Pre-seeded patterns are simply additional `.md` files that follow the exact same format. The `metadata` field on `Pattern` (already used for `causation_label` and `counterfactual_reasoning` in Phase 7) is the natural location for `source: 'pre-seeded'` tagging. The confidence system (Phase 6) already enforces minimum observation counts for tier promotion -- `medium` requires 3+ observations, `high` requires 5+, `very_high` requires 10+ -- which directly satisfies the "progressive surfacing after 3+ confirming observations" criterion without new logic.

The work decomposes into four parts: (1) a seed catalog of pre-written pattern Markdown files covering common languages/frameworks, (2) a seeding mechanism that copies these files into the playbook directory on fresh install, (3) metadata tagging and MCP tool modifications to distinguish pre-seeded from learned patterns and communicate learning mode status, and (4) tests verifying all four success criteria.

**Primary recommendation:** Implement pre-seeded patterns as static Markdown files bundled with the package in a `src/seeds/` directory. Add a `seedPlaybook()` function that copies them into the playbook directory if it is empty (or contains only pre-seeded patterns). Tag all pre-seeded patterns with `metadata.source: 'pre-seeded'` and all Scribe-generated patterns with `metadata.source: 'learned'`. Modify the `query_playbook` MCP tool response to include a `learning_status` field indicating whether the system is in learning mode (few learned patterns) or mature mode.

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| gray-matter | ^4.0.3 | Parse/serialize YAML frontmatter in pattern Markdown files (existing) | Already installed. Used by `src/storage/markdown.ts` for all pattern serialization. Pre-seeded patterns use the same format. |
| zod | ^3.24.0 | Validate pre-seeded pattern data at load time (existing) | Already installed. `PatternSchema` in `src/storage/schema.ts` validates all fields. Pre-seeded patterns must pass the same validation. |
| uuid | ^11.0.0 | Generate UUIDv7 IDs for pre-seeded patterns (existing) | Already installed. All pattern IDs are UUIDv7 for ordering and uniqueness. Pre-seeded patterns need stable, pre-assigned IDs. |
| vitest | ^3.0.0 | Test seeding mechanism, MCP tool output, provenance tracking (existing) | Already installed. TDD approach consistent with all prior phases. |
| node:fs | built-in | Copy seed files, check directory state (existing usage) | Already used extensively in `src/storage/playbook.ts` and `src/storage/index.ts`. |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| (none) | - | - | No new dependencies required for Phase 8. |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Static Markdown files bundled in `src/seeds/` | JSON seed file with pattern objects | Markdown is the canonical pattern format (Phase 6.1 migration). Using JSON would require a conversion step. Markdown files can be human-reviewed and edited in any editor. Consistency with the storage format is more important than compactness. |
| Copy-on-empty-directory seeding | Always-present seed directory read alongside user playbook | Keeping seeds separate avoids polluting the user's playbook directory with files they did not create. Copy-on-empty is simpler and means the user can delete pre-seeded patterns they do not want. |
| `metadata.source` field for provenance | Separate `source` column in the Pattern type | The `metadata` field is the established extensibility mechanism (used by Phase 7 for causation). Adding a new top-level field to `Pattern` would require changes to `types.ts`, `schema.ts`, `markdown.ts`, and all tests. The metadata approach requires zero type changes. |
| Pre-seeded patterns with `confidence: 'medium'` | Pre-seeded patterns with `confidence: 'high'` | Pre-seeded patterns lack project-specific evidence. Starting at `medium` communicates "useful but not verified for your project." The foundational document (Section 7.1) says initial heuristics should start at Medium or Low confidence. `medium` requires 3+ observations per Phase 6 thresholds, which pre-seeded patterns should set to exactly 3 to meet the "3+ confirming observations" criterion from the success criteria. |
| Learning status in `query_playbook` response | Separate `get_learning_status` MCP tool | Adding a field to the existing tool response is simpler and ensures status is always visible when patterns are queried. A separate tool adds API surface area with no benefit -- the status is only meaningful in the context of pattern queries. |

**Installation:**
```bash
# No new packages to install. Phase 8 uses only existing dependencies.
```

## Architecture Patterns

### Recommended Project Structure

New files added to the project:

```
src/
  seeds/
    index.ts                       # seedPlaybook() function, isPlaybookSeeded() check
    catalog.ts                     # Pre-seeded pattern definitions as typed objects
    __tests__/
      seeds.test.ts                # Unit tests for seeding logic
      catalog.test.ts              # Validation tests for seed catalog
  mcp/
    tools/
      query-playbook.ts            # MODIFIED: add learning_status, source field
  scribe/
    pattern-writer.ts              # MODIFIED: tag learned patterns with metadata.source
  storage/
    index.ts                       # MODIFIED: call seedPlaybook() during initialization
```

### Pattern 1: Static Seed Catalog as Typed Objects

**What:** Define pre-seeded patterns as an array of typed objects in `src/seeds/catalog.ts`. Each object matches the `Pattern` interface exactly, with pre-assigned UUIDv7 IDs, `confidence: 'medium'`, `observation_count: 3`, `success_count: 3`, `failure_count: 0`, and `metadata: { source: 'pre-seeded' }`.

**When to use:** Always. This is the single source of truth for all pre-seeded patterns.

**Why:** Defining patterns as TypeScript objects (rather than raw Markdown files) enables:
- Compile-time type checking against the `Pattern` interface
- Zod validation in tests
- Easy iteration and filtering
- The `seedPlaybook()` function serializes them to Markdown using the existing `patternToMarkdown()` function, ensuring format consistency

The observation counts (3/3/0) are chosen deliberately:
- `observation_count: 3` meets the `medium` tier minimum of 3 observations in `DEFAULT_THRESHOLDS`
- `success_count: 3` with `failure_count: 0` gives a Wilson lower bound of ~0.438, which maps to `medium` confidence
- This satisfies the success criterion "Patterns are surfaced progressively (only after 3+ confirming observations)"

**Example:**
```typescript
// src/seeds/catalog.ts
import type { Pattern } from '../storage/types.js';

/** All pre-seeded patterns. IDs are stable UUIDv7 values. */
export const SEED_PATTERNS: readonly Pattern[] = [
  {
    id: '019500a0-0001-7000-8000-000000000001',
    pattern_type: 'pattern',
    title: 'Run tests after editing source files',
    context_type: 'testing',
    confidence: 'medium',
    rule: 'After modifying source code, run the relevant test suite before committing to catch regressions immediately.',
    evidence_summary: 'Pre-seeded pattern based on common software engineering practice. Will be strengthened or weakened by project-specific evidence.',
    observation_count: 3,
    success_count: 3,
    failure_count: 0,
    metadata: { source: 'pre-seeded' },
  },
  {
    id: '019500a0-0001-7000-8000-000000000002',
    pattern_type: 'anti_pattern',
    title: 'Edit multiple files before running tests',
    context_type: 'testing',
    confidence: 'medium',
    rule: 'Avoid modifying many files in a batch without running tests between changes. This makes it harder to isolate which change caused a failure.',
    evidence_summary: 'Pre-seeded anti-pattern based on common software engineering practice. Will be strengthened or weakened by project-specific evidence.',
    observation_count: 3,
    success_count: 0,
    failure_count: 3,
    metadata: { source: 'pre-seeded' },
  },
  // ... additional patterns for common languages/frameworks
] as const;
```

### Pattern 2: Copy-on-Empty Seeding Mechanism

**What:** A `seedPlaybook()` function that checks if the playbook directory is empty (or contains only pre-seeded patterns) and, if so, writes the seed catalog as individual Markdown files. Called during storage initialization in `createStorage()` or during MCP server startup.

**When to use:** On every fresh install, automatically. The function is idempotent -- it does nothing if learned patterns already exist.

**Why:** The user should get value immediately without any manual step. The seeding check is cheap (count `.md` files in the directory and optionally check metadata). Once the user's Scribe has produced even one learned pattern, the playbook is no longer "cold" and seeding is skipped.

**Example:**
```typescript
// src/seeds/index.ts
import { existsSync, readdirSync } from 'node:fs';
import { extname, join } from 'node:path';
import { SEED_PATTERNS } from './catalog.js';
import { createMarkdownPlaybookStore } from '../storage/playbook.js';
import { markdownToPattern } from '../storage/markdown.js';
import { readFileSync } from 'node:fs';

/**
 * Check whether the playbook directory needs seeding.
 *
 * Returns true if the directory is empty or contains only
 * pre-seeded patterns (no learned patterns yet).
 */
export function needsSeeding(playbookDir: string): boolean {
  if (!existsSync(playbookDir)) return true;

  const files = readdirSync(playbookDir).filter(f => extname(f) === '.md');
  if (files.length === 0) return true;

  // Check if ALL existing patterns are pre-seeded
  for (const file of files) {
    const content = readFileSync(join(playbookDir, file), 'utf-8');
    const pattern = markdownToPattern(content);
    if (pattern.metadata?.source !== 'pre-seeded') {
      return false; // At least one learned pattern exists
    }
  }
  return true;
}

/**
 * Seed the playbook directory with pre-built patterns.
 *
 * Only writes seed patterns if the playbook has no learned patterns.
 * Idempotent: safe to call multiple times.
 *
 * @returns Number of patterns seeded (0 if already seeded or has learned patterns)
 */
export function seedPlaybook(playbookDir: string): number {
  if (!needsSeeding(playbookDir)) return 0;

  const store = createMarkdownPlaybookStore(playbookDir);
  let seeded = 0;

  for (const pattern of SEED_PATTERNS) {
    // Skip if this specific seed pattern already exists
    if (store.findById(pattern.id)) continue;

    store.insert({
      ...pattern,
      created_at: Math.floor(Date.now() / 1000),
      updated_at: Math.floor(Date.now() / 1000),
    });
    seeded++;
  }

  return seeded;
}
```

### Pattern 3: Source Provenance via Metadata

**What:** Tag all patterns with `metadata.source` to distinguish their origin: `'pre-seeded'` for seed catalog patterns, `'learned'` for Scribe-generated patterns. The MCP tool response includes this as a `source` field.

**When to use:** Always. Every pattern should have a source tag.

**Why:** The success criteria explicitly require "Pre-seeded patterns are clearly distinguished from learned patterns." The metadata field is the established extensibility mechanism. Phase 7 already uses `metadata.causation_label`. Adding `metadata.source` follows the same convention. The `query_playbook` tool already extracts metadata fields into the formatted response (it reads `causation_label` from metadata). Adding `source` is a one-line change in the formatter.

**Example:**
```typescript
// In src/mcp/tools/query-playbook.ts, modify the formatted output:
const formatted = filtered.map((p) => ({
  title: p.title,
  type: p.pattern_type,
  confidence: p.confidence,
  context: p.context_type,
  causation: (p.metadata?.causation_label as string | undefined) ?? 'unassessed',
  source: (p.metadata?.source as string | undefined) ?? 'learned',  // <-- Phase 8 addition
  rule: p.rule,
  evidence: p.evidence_summary,
  observations: p.observation_count,
  success_rate: p.observation_count > 0
    ? `${Math.round((p.success_count / p.observation_count) * 100)}%`
    : "N/A",
}));
```

And in `src/scribe/pattern-writer.ts`, tag learned patterns:
```typescript
// When inserting new learned patterns:
metadata: {
  ...buildCausationMetadata(candidate),
  source: 'learned',  // <-- Phase 8 addition
},

// When updating existing patterns:
metadata: {
  ...similar.metadata,
  ...buildCausationMetadata(candidate),
  source: similar.metadata?.source ?? 'learned',  // Preserve existing source tag
},
```

### Pattern 4: Learning Mode Status Communication

**What:** Add a `learning_status` object to the `query_playbook` MCP tool response that tells the agent whether the system has learned from the user's project yet.

**When to use:** Always included in the response.

**Why:** The success criteria require "System communicates 'learning mode' status to user." The agent consuming these patterns needs to know whether the patterns reflect project-specific evidence or are generic defaults. This helps the agent calibrate how much to trust and follow the patterns.

**Example:**
```typescript
// In src/mcp/tools/query-playbook.ts:
const allPatterns = store.findRelevant({});
const learnedCount = allPatterns.filter(
  p => p.metadata?.source !== 'pre-seeded'
).length;
const preSeededCount = allPatterns.filter(
  p => p.metadata?.source === 'pre-seeded'
).length;
const totalCount = allPatterns.length;

const learningStatus = {
  mode: learnedCount === 0 ? 'learning' : 'active',
  learned_patterns: learnedCount,
  pre_seeded_patterns: preSeededCount,
  total_patterns: totalCount,
  message: learnedCount === 0
    ? 'System is in learning mode. Patterns shown are pre-seeded defaults, not yet validated for this project. They will be strengthened or replaced as the system learns from your coding sessions.'
    : `System has learned ${learnedCount} pattern(s) from your coding sessions. Pre-seeded patterns are being validated against project-specific evidence.`,
};

return {
  content: [{
    type: "text" as const,
    text: JSON.stringify({ learning_status: learningStatus, patterns: formatted }, null, 2),
  }],
};
```

### Pattern 5: Progressive Confidence Evolution for Pre-seeded Patterns

**What:** When the Scribe finds evidence that matches a pre-seeded pattern (same title + context_type), it merges the new observation counts into the existing pattern. The confidence level evolves naturally through the Phase 6 Wilson score system. If evidence contradicts the pre-seeded pattern, its confidence drops; if evidence supports it, confidence rises.

**When to use:** This happens automatically through the existing `writePatterns()` deduplication logic in `pattern-writer.ts`.

**Why:** The existing pattern-writer already finds similar patterns by title + context_type and merges observation counts. Pre-seeded patterns are just patterns with initial counts. When the Scribe produces a matching extracted pattern, it will find the pre-seeded one and merge. The confidence is recomputed from the merged counts via `computeConfidence()`. No new merging logic is needed.

The key insight: pre-seeded patterns start at `medium` confidence with `observation_count: 3`. When the Scribe adds evidence:
- If 2 more confirming observations arrive (total: 5 successes, 0 failures), Wilson LB ~0.566 at 5 observations -> `high` confidence
- If contradicting evidence arrives (3 successes, 2 failures at 5 observations), Wilson LB ~0.252 -> `low` confidence (demotion)
- The foundational document (Section 5.4, Rule 1 and 2) explicitly covers both strengthening and weakening existing patterns

The only change needed is ensuring the Scribe's pattern-writer preserves the `source` metadata correctly during updates (see Pattern 3 example above, where `similar.metadata?.source` is preserved).

### Anti-Patterns to Avoid

- **Shipping too many pre-seeded patterns:** A catalog of 50+ patterns would overwhelm the user and make the `query_playbook` tool return excessive results. Start with 10-15 high-quality, universally applicable patterns. Quality over quantity.

- **Pre-seeded patterns at `high` or `very_high` confidence:** Pre-seeded patterns have no project-specific evidence. Setting them to `high` would make them appear authoritative before validation. The foundational document (Section 7.1) says initial heuristics start at Medium or Low confidence.

- **Language/framework-specific patterns without detection:** Do not seed TypeScript patterns into a Python project. If the seed catalog includes language-specific patterns, there must be a detection mechanism. For MVP, use only language-agnostic patterns that apply universally. Language detection can be added later.

- **Seeding on every startup (not idempotent):** The seeding function must check whether seeding has already occurred. Inserting duplicate patterns on every server start would create duplicate files and corrupt the playbook.

- **Modifying the Pattern type or schema for source tracking:** Using `metadata.source` instead of a new `source` field avoids changes to `types.ts`, `schema.ts`, `PatternSchema`, `markdown.ts`, and all tests. The metadata field is specifically designed for this extensibility.

- **Separate storage for pre-seeded vs learned patterns:** Pre-seeded patterns MUST live in the same playbook directory and be queryable through the same `PlaybookStore` interface. Separate storage would require parallel query paths and defeat the purpose of the existing deduplication logic in the pattern-writer.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Markdown pattern serialization | Custom YAML writer for seed files | Existing `patternToMarkdown()` from `src/storage/markdown.ts` | Seed patterns use the exact same format as learned patterns. Reusing the serializer guarantees format compatibility. |
| Pattern deduplication during Scribe updates | Custom merge logic for pre-seeded patterns | Existing `findSimilarPattern()` in `src/scribe/pattern-writer.ts` | The pattern-writer already deduplicates by title + context_type and merges observation counts. Pre-seeded patterns are found the same way. |
| Confidence calculation for evolved patterns | Special confidence rules for pre-seeded patterns | Existing `computeConfidence()` from `src/confidence/index.ts` | The Wilson score handles all cases uniformly. No special logic needed for patterns that started as seeds. |
| Pattern validation | Custom validation for seed catalog | Existing `PatternSchema` from `src/storage/schema.ts` | Every pattern must pass the same Zod schema. Seed patterns are no exception. |
| File existence checking | Custom file tracking for seeded state | `readdirSync()` + `metadata.source` check | The playbook directory state is the source of truth. No separate "seeded" flag file needed. |

**Key insight:** Phase 8 is primarily a data problem, not a logic problem. The system already handles pattern storage, querying, confidence calculation, and deduplication. What is missing is initial data (the seed catalog) and provenance tracking (source metadata). The new code is mostly plumbing: writing seed files, tagging patterns, and surfacing status in the MCP response.

## Common Pitfalls

### Pitfall 1: Pre-seeded Pattern IDs Colliding with Learned Pattern IDs

**What goes wrong:** If pre-seeded patterns use randomly generated UUIDv7 IDs at seed time, a reinstall or re-seeding would create new IDs, leading to duplicate patterns in the playbook (old pre-seeded + new pre-seeded).

**Why it happens:** UUIDv7 is time-based. Calling `uuidv7()` at different times produces different IDs.

**How to avoid:**
- Pre-seeded patterns must have **stable, hard-coded IDs** in the catalog. Use a fixed UUIDv7-format string (e.g., `019500a0-0001-7000-8000-000000000001`).
- The `seedPlaybook()` function checks `store.findById(pattern.id)` before inserting, making it idempotent.
- Hard-coded IDs also make it possible to update seed patterns in future versions: the same ID means an update, not a duplicate.

**Warning signs:** Multiple patterns with the same title in the playbook; playbook count growing on every server restart.

### Pitfall 2: Seed Catalog Becoming Stale or Incorrect

**What goes wrong:** Pre-seeded patterns that are universally true for some projects may be wrong for others. For example, "Run tests after editing source files" is wrong for a project that has no tests yet.

**Why it happens:** Pre-seeded patterns are generic. They cannot account for project-specific conventions.

**How to avoid:**
- Start all pre-seeded patterns at `medium` confidence (not `high` or `very_high`).
- The evidence summary should explicitly state "Pre-seeded pattern based on common software engineering practice. Will be strengthened or weakened by project-specific evidence."
- The Scribe's deduplication will naturally demote patterns that are contradicted by evidence.
- The learning status message warns the user that pre-seeded patterns are not yet validated.

**Warning signs:** Pre-seeded patterns remaining at `medium` confidence after many sessions (the Scribe is not finding matching behaviors -- the pattern may not apply).

### Pitfall 3: Seeding Breaking the Empty Playbook Path

**What goes wrong:** The MCP server currently handles empty playbooks gracefully (returns "No patterns found"). If seeding changes the initialization order or introduces errors, the server might fail to start for new users.

**Why it happens:** The `createStorage()` and MCP server initialization in `src/mcp/index.ts` have specific handling for missing databases and empty playbook directories.

**How to avoid:**
- The `seedPlaybook()` function must be a no-op if anything goes wrong (wrap in try-catch, like the hooks do).
- Seeding should happen AFTER the playbook directory is created but BEFORE the MCP tools are registered.
- The function should return 0 (patterns seeded) on any error, not throw.
- Test the full startup path: fresh install -> seed -> query.

**Warning signs:** MCP server failing to start on fresh install; errors in seed file writing.

### Pitfall 4: Learning Status Miscounting Pattern Sources

**What goes wrong:** Old patterns created before Phase 8 have no `metadata.source` field. These would be counted as neither `pre-seeded` nor `learned`, potentially causing incorrect learning status.

**Why it happens:** Patterns from Phases 5-7 were created before the source metadata convention existed.

**How to avoid:**
- Default to `'learned'` when `metadata.source` is undefined. This is correct: patterns without the tag were created by the Scribe.
- The MCP tool response should use `(p.metadata?.source as string | undefined) ?? 'learned'` (default to learned).
- No migration needed: the absence of `source` metadata is handled by the default.

**Warning signs:** Learning status showing 0 learned patterns when pre-Phase 8 patterns exist.

### Pitfall 5: Scribe Updates Overwriting Source Metadata

**What goes wrong:** When the Scribe updates a pre-seeded pattern with new evidence, the `metadata` merge accidentally drops or overwrites the `source: 'pre-seeded'` tag, making the pattern appear as learned.

**Why it happens:** The current pattern-writer builds metadata from scratch using `buildCausationMetadata()`. If `metadata.source` is not preserved during the merge, it is lost.

**How to avoid:**
- The pattern-writer update path already does `...similar.metadata` spread. The `source` field from the existing pattern will be preserved as long as the new metadata does not overwrite it.
- Explicitly ensure the update does NOT set `source: 'learned'` when updating an existing pattern. The source should remain as the original value.
- Test this: insert a pre-seeded pattern, update it via the Scribe, verify `metadata.source` is still `'pre-seeded'`.

**Warning signs:** Pre-seeded patterns losing their `source` tag after Scribe updates; learning status counts changing after Scribe runs.

## Code Examples

Verified patterns from the existing codebase:

### Seed Pattern Markdown File (Output of patternToMarkdown)

```markdown
---
id: "019500a0-0001-7000-8000-000000000001"
pattern_type: pattern
title: Run tests after editing source files
context_type: testing
confidence: medium
rule: >-
  After modifying source code, run the relevant test suite before committing to
  catch regressions immediately.
evidence_summary: >-
  Pre-seeded pattern based on common software engineering practice. Will be
  strengthened or weakened by project-specific evidence.
observation_count: 3
success_count: 3
failure_count: 0
metadata:
  source: pre-seeded
created_at: 1739500000
updated_at: 1739500000
---

```

### MCP Tool Response with Learning Status

```json
{
  "learning_status": {
    "mode": "learning",
    "learned_patterns": 0,
    "pre_seeded_patterns": 12,
    "total_patterns": 12,
    "message": "System is in learning mode. Patterns shown are pre-seeded defaults, not yet validated for this project. They will be strengthened or replaced as the system learns from your coding sessions."
  },
  "patterns": [
    {
      "title": "Run tests after editing source files",
      "type": "pattern",
      "confidence": "medium",
      "context": "testing",
      "causation": "unassessed",
      "source": "pre-seeded",
      "rule": "After modifying source code, run the relevant test suite before committing to catch regressions immediately.",
      "evidence": "Pre-seeded pattern based on common software engineering practice.",
      "observations": 3,
      "success_rate": "100%"
    }
  ]
}
```

### Integration with Existing MCP Server Initialization

```typescript
// In src/mcp/index.ts, after playbook store creation:
import { seedPlaybook } from '../seeds/index.js';

// After creating the playbook store but before registering tools:
const playbookDir = join(projectRoot, STORAGE_DIR, PLAYBOOK_DIR);
try {
  seedPlaybook(playbookDir);
} catch {
  // Seeding must never prevent server startup
}
```

### Scribe Pattern Writer with Source Tag

```typescript
// In src/scribe/pattern-writer.ts, when inserting new learned patterns:
store.insert({
  id: uuidv7(),
  pattern_type: candidate.pattern_type,
  title: candidate.title,
  context_type: candidate.context_type,
  confidence: computeConfidence({ /* ... */ }),
  rule: candidate.rule,
  evidence_summary: candidate.evidence_summary,
  observation_count: candidate.observation_count,
  success_count: candidate.success_count,
  failure_count: candidate.failure_count,
  metadata: {
    ...buildCausationMetadata(candidate),
    source: 'learned',
  },
});
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Empty playbook until Scribe runs | Pre-seeded patterns available immediately | Phase 8 | Users get value from first query |
| No provenance tracking on patterns | `metadata.source` tags all patterns | Phase 8 | Users can distinguish pre-seeded from evidence-based patterns |
| Silent about learning state | Learning status in MCP tool response | Phase 8 | Agent knows to calibrate trust in patterns |
| All patterns treated identically | Pre-seeded patterns clearly labeled | Phase 8 | Transparency about evidence basis |

**Deprecated/outdated:**
- **Empty playbook on fresh install:** Phase 8 eliminates this cold start. The system immediately provides useful patterns.
- **Implicit confidence as only provenance signal:** Confidence alone cannot distinguish "low confidence because new" from "low confidence because contradicted by evidence." The `source` metadata adds the missing context.

## Open Questions

1. **Which specific patterns to include in the seed catalog**
   - What we know: The patterns should be universally applicable to software development, not specific to any language or framework. Good candidates: test-related patterns, debugging patterns, refactoring patterns, error-handling patterns.
   - What's unclear: The exact number and content of seed patterns. Too few (< 5) provides little value. Too many (> 20) overwhelms the query results.
   - Recommendation: Start with 10-15 patterns covering testing (3-4), debugging (2-3), refactoring (2-3), error-handling (2-3), and general development practices (2-3). These are all language-agnostic. Curate them based on the foundational document's examples (Section 9) and common software engineering heuristics. The catalog can be extended in future releases.

2. **Whether to support language-specific seed sets**
   - What we know: The success criteria say "pre-seeded patterns for common languages/frameworks." This implies language-specific patterns may be expected.
   - What's unclear: How to detect the project's language/framework at seed time. The system currently has no language detection mechanism.
   - Recommendation: For MVP, use only language-agnostic patterns. Language detection is a separate concern that can be added later by examining the project root for `package.json` (Node.js), `requirements.txt` (Python), `Cargo.toml` (Rust), etc. This is a deferrable enhancement, not a blocker for Phase 8.

3. **Backward compatibility of the MCP tool response format**
   - What we know: The current `query_playbook` response is a JSON array of pattern objects. Adding a wrapping object with `learning_status` and `patterns` changes the response structure.
   - What's unclear: Whether any existing consumers depend on the current flat array format.
   - Recommendation: This is an internal tool consumed only by Claude Code agents. The MCP tool description can be updated to describe the new format. Since this is a development tool with no external API contract, the format change is safe. Alternatively, `learning_status` could be prepended as a separate text content block to avoid changing the pattern array format.

4. **How to handle seed pattern updates across versions**
   - What we know: If a future version of bayesian-it ships with an improved seed catalog, existing users already have the old seed patterns.
   - What's unclear: Whether to update existing seed patterns automatically or leave them as-is.
   - Recommendation: Stable IDs enable future updates. A `reseedPlaybook()` function could update seed patterns that have not been modified by the Scribe (still have `source: 'pre-seeded'` and unchanged observation counts). This is out of scope for Phase 8 MVP but the architecture supports it.

## Sources

### Primary (HIGH confidence)
- Existing codebase: `src/storage/playbook.ts` (createMarkdownPlaybookStore - file-based pattern storage), `src/storage/markdown.ts` (patternToMarkdown/markdownToPattern - serialization), `src/storage/types.ts` (Pattern interface with metadata field), `src/storage/schema.ts` (PatternSchema with Zod validation), `src/mcp/tools/query-playbook.ts` (MCP tool implementation with metadata extraction), `src/scribe/pattern-writer.ts` (writePatterns with deduplication and metadata), `src/confidence/thresholds.ts` (DEFAULT_THRESHOLDS with minObservations: 3 for medium), `src/mcp/index.ts` (MCP server initialization and playbook directory creation)
- FOUNDATIONAL_DOCUMENT.md Section 7.1 (Bootstrapping Phase - initial heuristics at Medium/Low confidence), Section 5.4 (Playbook Update Rules - strengthen/weaken/promote), Section 9 (Domain-specific pattern examples)
- Phase 6 research (`06-RESEARCH.md`) - Wilson score lower bound, threshold calibration, confidence calculation pipeline

### Secondary (MEDIUM confidence)
- [Cold Start Problem in Recommender Systems](https://www.expressanalytics.com/blog/cold-start-problem) - General approaches to cold start mitigation: pre-seeding, transfer learning, hybrid methods
- [Progressive Disclosure - NNGroup](https://www.nngroup.com/articles/progressive-disclosure/) - UX principle of gradually revealing complexity; applicable to progressive confidence evolution

### Tertiary (LOW confidence)
- None. All findings are grounded in the existing codebase and established software engineering practices.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - No new dependencies. All work uses existing libraries (gray-matter, zod, uuid, node:fs). Zero risk of compatibility issues.
- Architecture: HIGH - The integration points are clearly identified. Pre-seeded patterns use the exact same storage format, query path, and confidence system as learned patterns. The metadata extensibility mechanism is proven (Phase 7).
- Pitfalls: HIGH - Pitfalls are well-characterized (ID collisions, stale seeds, initialization order, metadata preservation). All have specific prevention strategies and test cases.
- Seed catalog content: MEDIUM - The specific patterns to include require curation judgment. The architecture supports any content; the content quality is a separate concern.

**Research date:** 2026-02-13
**Valid until:** 180 days (architecture is stable; seed catalog content may need refinement based on user feedback)

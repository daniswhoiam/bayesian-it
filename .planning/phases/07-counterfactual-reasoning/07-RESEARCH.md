# Phase 7: Counterfactual Reasoning - Research

**Researched:** 2026-02-13
**Domain:** LLM-based counterfactual causal reasoning for pattern extraction quality improvement
**Confidence:** MEDIUM

## Summary

Phase 7 adds counterfactual reasoning to the Scribe analysis pipeline to distinguish causation from correlation in extracted patterns. Currently (Phase 5 + Phase 6), the Scribe identifies recurring behaviors correlated with success/failure and computes evidence-based confidence via the Wilson score. However, correlation is not causation -- a behavior that co-occurs with success might be coincidental rather than causal. Phase 7 addresses this gap by having the Scribe ask counterfactual questions ("Would the outcome have differed if this action were absent?"), scoring each pattern's causal strength, and filtering or flagging spurious patterns before playbook inclusion.

The core technical approach is prompt-based counterfactual reasoning: augmenting the Scribe's LLM system prompt and structured output schema to include counterfactual analysis questions and a causation confidence score alongside the existing correlation-based observation counts. This is an LLM prompt engineering task with structured output schema changes, not a formal causal inference algorithm. Research on LLM counterfactual reasoning capabilities shows that LLMs perform modestly on formal causal benchmarks (55-62% accuracy), but our use case is more constrained and practical: we are asking the LLM to reason about whether a specific coding behavior was causally necessary for a specific outcome, within the context of observed episode data. This is closer to expert judgment than formal logic, and LLMs perform better in domain-specific applied reasoning than on abstract causal benchmarks.

The implementation touches three areas: (1) the Scribe's prompt-builder and system prompt to add counterfactual questions, (2) the extracted pattern schema to include a `causation_label` field, and (3) the pattern-writer to filter or flag patterns with low causal confidence. No new dependencies are required. The existing `metadata` JSON column on the patterns table provides a schema-change-free storage location for the causation label and reasoning, though a dedicated column may be preferable for query filtering.

**Primary recommendation:** Extend the Scribe prompt with counterfactual questioning instructions, add a `causation_label` field to the extracted pattern schema (values: `causal`, `likely_causal`, `correlational`, `spurious`), store it in the pattern metadata, and add a filtering step in the pattern-writer that flags spurious patterns. No new libraries needed. No schema migration required if using the metadata column, though a dedicated column with schema v4 migration is the cleaner option for query filtering.

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| @anthropic-ai/sdk | ^0.74.0 | Claude API for augmented Scribe analysis (existing) | Already installed. Structured output with `output_config` supports the extended extraction schema. |
| better-sqlite3 | ^12.0.0 | Pattern storage with causation metadata (existing) | Already installed. Metadata JSON column absorbs new fields without migration. If a column is preferred, established migration pattern (v3 -> v4) is available. |
| zod | ^3.24.0 | Extended extraction schema validation (existing) | Already installed. The ExtractedPatternsSchema in `src/scribe/index.ts` will be extended with new fields. |
| vitest | ^3.0.0 | Testing (existing) | Already installed. TDD for prompt changes, schema extensions, and filtering logic. |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| (none) | - | - | No new dependencies required for Phase 7. |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| LLM-based counterfactual reasoning via prompt | Formal Structural Causal Model (SCM) library | SCMs require explicit causal graph construction, which is impractical for free-form coding session data. LLM prompt-based reasoning is more flexible for natural-language episode data. The tradeoff is lower formal rigor but much higher practical applicability. |
| Single-pass counterfactual analysis (one LLM call) | Two-pass analysis (extract patterns first, then evaluate causation separately) | Two-pass is more thorough but doubles LLM costs. Single-pass asks the LLM to consider causation during extraction, which is more token-efficient. Recommendation: single-pass with an optional two-pass mode for high-stakes recalibration. |
| Qualitative causation labels (causal/likely_causal/correlational/spurious) | Numeric causal strength score (0.0-1.0) | Qualitative labels are consistent with the existing confidence system design (qualitative labels, not numeric). Numeric scores add false precision when the assessment is fundamentally LLM judgment. Use qualitative labels, with optional numeric score in metadata for debugging. |
| Metadata JSON storage for causation_label | Dedicated `causation_label` column with schema v4 migration | Metadata avoids schema changes but prevents SQL-level filtering (must parse JSON). A dedicated column enables `WHERE causation_label != 'spurious'` queries. Recommendation: use a dedicated column with schema v4 migration -- the pattern established in v1->v2->v3 makes this low-risk, and query filtering is the primary use case for causation data. |
| Filtering spurious patterns pre-insertion | Flagging spurious patterns post-insertion with a status field | Pre-insertion filtering is simpler (spurious candidates never enter the playbook). Post-insertion flagging preserves more data but complicates queries. Recommendation: pre-insertion filtering with logging -- reject spurious patterns but log them in the scribe_runs metadata for auditability. |

**Installation:**
```bash
# No new packages to install. Phase 7 uses only existing dependencies.
```

## Architecture Patterns

### Recommended Project Structure

Modified and new files:

```
src/
  scribe/
    prompt-builder.ts           # MODIFIED: augmented system prompt with counterfactual questions
    pattern-writer.ts           # MODIFIED: spurious pattern filtering step
    types.ts                    # MODIFIED: ExtractedPattern gains causation_label + counterfactual_reasoning
    index.ts                    # MODIFIED: extended JSON schema for structured output
    __tests__/
      prompt-builder.test.ts    # MODIFIED: tests for counterfactual prompt content
      pattern-writer.test.ts    # MODIFIED: tests for spurious filtering logic
      counterfactual.test.ts    # NEW: dedicated tests for causation assessment logic
  storage/
    types.ts                    # MODIFIED: Pattern type gains optional causation_label
    schema.ts                   # MODIFIED: PatternSchema extended with causation_label
    playbook.ts                 # MODIFIED: support causation_label in queries (if column approach)
    index.ts                    # MODIFIED: schema v4 migration (if column approach)
  mcp/
    tools/
      query-playbook.ts         # MODIFIED: expose causation_label in query results
```

### Pattern 1: Counterfactual Prompt Augmentation

**What:** Extend the SCRIBE_SYSTEM_PROMPT with explicit counterfactual reasoning instructions. The LLM is asked to evaluate each candidate pattern against counterfactual questions before including it in the output.

**When to use:** Always -- this replaces the current system prompt with an augmented version.

**Why:** The foundational document (Section 5.2) describes extracting "candidate patterns" correlated with outcomes, but does not distinguish causation from correlation. Phase 7's requirement SCRB-04 demands this distinction. The most practical approach is prompting the LLM to reason counterfactually during extraction.

**Example:**
```typescript
// Extended SCRIBE_SYSTEM_PROMPT (additions marked with >>>)
export const SCRIBE_SYSTEM_PROMPT = `You are the Scribe — a pattern analysis engine for a Bayesian learning system.

Your task: Analyze batches of coding episodes and extract recurring behavioral patterns and anti-patterns.

## Definitions
- **Episode**: A recorded event from a coding session (tool calls, actions, outcomes).
- **Session**: A group of episodes from one coding attempt, ending with a stop event.
- **Pattern**: A recurring behavior associated with SUCCESSFUL outcomes.
- **Anti-pattern**: A recurring behavior associated with FAILED outcomes.

## Rules
1. Only extract patterns that appear in 2 or more sessions.
2. A "pattern" must correlate with success.
3. An "anti-pattern" must correlate with failure.
4. Be specific: "Run tests after editing test files" not "Run tests often."
5. Count observations accurately.
6. context_type should be a short category.
7. Write evidence_summary as a natural-language sentence with approximate counts.

>>> ## Counterfactual Reasoning (Causation vs. Correlation)
>>> For EACH candidate pattern, before including it, ask yourself these counterfactual questions:
>>> 1. "If sessions that succeeded had NOT performed this action, would they still have succeeded?"
>>>    - If YES (likely would have succeeded anyway), this is CORRELATIONAL, not causal.
>>>    - If NO (the action was necessary for success), this is CAUSAL.
>>> 2. "Is there a confounding factor that explains both the action and the outcome?"
>>>    - Example: experienced developers may both run tests frequently AND write better code.
>>>      The testing pattern correlates with success but the confounding factor is developer skill.
>>> 3. "Does this behavior appear in failed sessions too, just less frequently?"
>>>    - If the behavior appears in both successful and failed sessions at similar rates,
>>>      it is not a reliable causal signal.
>>>
>>> Based on your counterfactual analysis, assign a causation_label:
>>> - "causal": Strong evidence that this behavior CAUSED the outcome. Removing it would
>>>   likely change the result.
>>> - "likely_causal": Moderate evidence of causation. The behavior appears necessary but
>>>   confounding factors cannot be fully ruled out.
>>> - "correlational": The behavior correlates with the outcome but likely does not cause it.
>>>   A confounding factor or coincidence is plausible.
>>> - "spurious": The correlation is likely coincidental. Small sample, obvious confounding,
>>>   or the behavior is unrelated to the outcome mechanism.
>>>
>>> Provide a brief counterfactual_reasoning field explaining your causal assessment.

## Existing Patterns
If existing patterns are provided, check whether the new evidence reinforces or contradicts them.

## Output
Return only the extracted patterns. If no patterns can be reliably extracted, return an empty array.`;
```

### Pattern 2: Extended Extraction Schema

**What:** Add `causation_label` and `counterfactual_reasoning` fields to the ExtractedPattern type and the corresponding JSON schema for structured output.

**When to use:** Always -- the LLM must return these fields for every extracted pattern.

**Why:** The causation assessment must be part of the structured output so it can be programmatically processed (for filtering and storage). Free-text reasoning in evidence_summary would be harder to parse.

**Example:**
```typescript
// Extended ExtractedPattern type in src/scribe/types.ts
export type CausationLabel = 'causal' | 'likely_causal' | 'correlational' | 'spurious';

export interface ExtractedPattern {
  pattern_type: 'pattern' | 'anti_pattern';
  title: string;
  context_type: string;
  rule: string;
  evidence_summary: string;
  observation_count: number;
  success_count: number;
  failure_count: number;
  /** Causation assessment from counterfactual reasoning. */
  causation_label: CausationLabel;
  /** Brief explanation of the counterfactual reasoning. */
  counterfactual_reasoning: string;
}

// Extended JSON schema for Anthropic structured output
const EXTRACTED_PATTERNS_JSON_SCHEMA = {
  type: 'json_schema' as const,
  schema: {
    type: 'object',
    properties: {
      patterns: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            pattern_type: { type: 'string', enum: ['pattern', 'anti_pattern'] },
            title: { type: 'string' },
            context_type: { type: 'string' },
            rule: { type: 'string' },
            evidence_summary: { type: 'string' },
            observation_count: { type: 'integer' },
            success_count: { type: 'integer' },
            failure_count: { type: 'integer' },
            causation_label: {
              type: 'string',
              enum: ['causal', 'likely_causal', 'correlational', 'spurious'],
            },
            counterfactual_reasoning: { type: 'string' },
          },
          required: [
            'pattern_type', 'title', 'context_type', 'rule',
            'evidence_summary', 'observation_count', 'success_count', 'failure_count',
            'causation_label', 'counterfactual_reasoning',
          ],
          additionalProperties: false,
        },
      },
    },
    required: ['patterns'],
    additionalProperties: false,
  },
};
```

### Pattern 3: Spurious Pattern Filtering in Pattern Writer

**What:** Add a filtering step in `writePatterns()` that rejects patterns with `causation_label === 'spurious'` before insertion. Patterns labeled `'correlational'` are inserted but flagged in metadata. Patterns labeled `'causal'` or `'likely_causal'` proceed normally.

**When to use:** Always -- this is the enforcement point for counterfactual reasoning.

**Why:** The success criteria require that "spurious patterns are filtered or flagged before playbook inclusion." Filtering at the pattern-writer level is the cleanest insertion point because it is the single choke point for all pattern mutations.

**Example:**
```typescript
// In src/scribe/pattern-writer.ts, modified writePatterns():
export function writePatterns(
  extracted: ExtractedPattern[],
  store: PlaybookStore,
  config: { minObservationCount?: number }
): AnalysisResult {
  const minObservationCount = config.minObservationCount ?? DEFAULT_MIN_OBSERVATION_COUNT;
  let patternsExtracted = 0;
  let antiPatternsExtracted = 0;
  let patternsUpdated = 0;
  let spuriousFiltered = 0;

  for (const candidate of extracted) {
    // Skip patterns below minimum observation threshold
    if (candidate.observation_count < minObservationCount) {
      continue;
    }

    // Filter spurious patterns (Phase 7)
    if (candidate.causation_label === 'spurious') {
      spuriousFiltered++;
      continue;
    }

    const existingPatterns = store.findByContext(candidate.context_type);
    const similar = findSimilarPattern(existingPatterns, candidate);

    if (similar) {
      // Update existing pattern with causation metadata
      store.update(similar.id, {
        observation_count: similar.observation_count + candidate.observation_count,
        success_count: similar.success_count + candidate.success_count,
        failure_count: similar.failure_count + candidate.failure_count,
        evidence_summary: candidate.evidence_summary,
        confidence: computeConfidence({ /* ... */ }),
        metadata: {
          ...similar.metadata,
          causation_label: candidate.causation_label,
          counterfactual_reasoning: candidate.counterfactual_reasoning,
        },
      });
      patternsUpdated++;
    } else {
      // Insert new pattern with causation metadata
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
          causation_label: candidate.causation_label,
          counterfactual_reasoning: candidate.counterfactual_reasoning,
        },
      });

      if (candidate.pattern_type === 'pattern') patternsExtracted++;
      else antiPatternsExtracted++;
    }
  }

  return {
    patternsExtracted,
    antiPatternsExtracted,
    patternsUpdated,
    spuriousFiltered,
    episodesProcessed: 0,
    sessionsAnalyzed: 0,
  };
}
```

### Pattern 4: Causation Label Storage Strategy

**What:** Store `causation_label` in the pattern's `metadata` JSON column. Optionally, add a dedicated `causation_label` column via schema v4 migration for SQL-level filtering.

**When to use:** The metadata approach requires zero schema changes. The column approach requires a migration but enables `WHERE causation_label = 'causal'` queries.

**Why:** The `metadata` column (type TEXT, stored as JSON) already exists on the patterns table and is parsed by `parsePatternRow()` in `playbook.ts`. Storing `causation_label` there is the minimal-change approach. However, if the MCP query tool needs to filter by causation label (which is likely -- the success criteria mention filtering spurious patterns), a dedicated column is better.

**Example (column approach with v4 migration):**
```sql
-- Schema v4 migration: add causation_label column
ALTER TABLE patterns ADD COLUMN causation_label TEXT
  CHECK(causation_label IN ('causal', 'likely_causal', 'correlational', 'spurious'))
  DEFAULT NULL;

CREATE INDEX IF NOT EXISTS idx_patterns_causation ON patterns (causation_label);
```

```typescript
// In src/storage/index.ts, migrateSchema():
if (currentVersion < 4) {
  db.exec(`
    ALTER TABLE patterns ADD COLUMN causation_label TEXT
      CHECK(causation_label IN ('causal', 'likely_causal', 'correlational', 'spurious'))
      DEFAULT NULL;
    CREATE INDEX IF NOT EXISTS idx_patterns_causation ON patterns (causation_label);
  `);
  db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(4);
}
```

### Pattern 5: AnalysisResult Extension

**What:** Add `spuriousFiltered` to the `AnalysisResult` type so the analysis output reports how many patterns were rejected due to spurious causation assessment.

**When to use:** Always -- this provides visibility into the filtering behavior.

**Why:** Without this count, users would not know whether the Scribe is filtering aggressively or not filtering at all. Transparency about filtering decisions is important for trust in the system.

**Example:**
```typescript
// Extended AnalysisResult in src/scribe/types.ts
export interface AnalysisResult {
  patternsExtracted: number;
  antiPatternsExtracted: number;
  patternsUpdated: number;
  /** Number of patterns filtered due to spurious causation assessment. */
  spuriousFiltered: number;
  episodesProcessed: number;
  sessionsAnalyzed: number;
}
```

### Anti-Patterns to Avoid

- **Formal causal graph construction:** Do not attempt to build Structural Causal Models (SCMs) or directed acyclic graphs from episode data. The episode data is too unstructured and the sample sizes too small for formal causal inference. Use LLM judgment-based counterfactual reasoning instead.

- **Trusting LLM causation assessments blindly:** LLMs are imperfect at causal reasoning (~55-62% accuracy on formal benchmarks). The causation_label is an informed heuristic, not a proof. It should be used for filtering obviously spurious patterns, not as a definitive causal judgment. The Wilson score confidence (Phase 6) remains the primary quality signal.

- **Over-filtering:** Being too aggressive with spurious filtering could reject genuinely useful patterns. Only filter patterns labeled `'spurious'` -- do not filter `'correlational'` patterns, as correlation-based patterns can still be useful heuristics even if not strictly causal. Flag `'correlational'` patterns in metadata for transparency.

- **Requiring LLM to explain causation before extraction:** Do not add a separate LLM call for causation assessment. Integrate the counterfactual reasoning into the existing single-pass extraction to keep costs constant. The counterfactual questions should be part of the system prompt that guides extraction, not a post-processing step.

- **Storing the counterfactual_reasoning as the evidence_summary:** Keep these fields separate. The `evidence_summary` describes the observational evidence (counts, occurrences). The `counterfactual_reasoning` describes the causal assessment. Merging them would lose the distinction and make it harder to update one without the other.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Causal inference algorithm | Custom SCM/DAG library | LLM prompt-based counterfactual reasoning | Episode data is unstructured natural language. Formal causal inference requires structured variables and sufficient sample sizes. LLM reasoning is more appropriate for this domain. |
| Causation scoring | Numeric causal strength calculation | LLM-assigned qualitative labels (causal/likely_causal/correlational/spurious) | Numeric scores imply false precision. The LLM's judgment is qualitative by nature. Qualitative labels are consistent with the existing confidence label design. |
| Confounding factor detection | Custom statistical confounding analysis | LLM reasoning about confounders in the prompt | Statistical confounding analysis requires structured covariates. Our data is free-form episode narratives. The LLM can reason about confounders contextually. |
| Spurious pattern classification | Custom heuristic rules (e.g., "observation_count < 5 means spurious") | LLM counterfactual assessment + observation count threshold | Simple heuristics would miss contextual spuriousness. The LLM considers the specific behavior-outcome relationship, not just counts. |

**Key insight:** Phase 7 is fundamentally a prompt engineering phase, not an algorithm phase. The "counterfactual reasoning" happens inside the LLM, guided by carefully designed prompt instructions. The code changes are (1) prompt augmentation, (2) schema extension, and (3) filtering logic. All are straightforward. The difficulty lies in prompt quality, which must be iterated on with real data.

## Common Pitfalls

### Pitfall 1: LLM Defaulting to "Causal" for Everything

**What goes wrong:** The LLM labels every pattern as `'causal'` or `'likely_causal'`, defeating the purpose of the distinction. The filtering step never fires.

**Why it happens:** LLMs are trained on text where correlation and causation are often conflated. Without strong prompt pressure toward skepticism, the LLM defaults to assuming causation.

**How to avoid:**
- The system prompt must explicitly define and exemplify each label, especially `'correlational'` and `'spurious'`.
- Include examples of correlational patterns in the prompt: "Running tests frequently correlates with success, but the confounding factor may be that careful developers both run tests and write better code."
- Consider adding a calibration instruction: "Expect roughly 30-50% of candidate patterns to be correlational or spurious. If you are labeling everything as causal, reconsider."
- Test with synthetic episode data where known spurious patterns are planted.

**Warning signs:** All extracted patterns have `causation_label: 'causal'`; `spuriousFiltered` count is always 0.

### Pitfall 2: Causation Label Instability Across Runs

**What goes wrong:** The same pattern gets labeled `'causal'` in one Scribe run and `'correlational'` in the next, depending on which episodes are in the batch. The stored `causation_label` flip-flops.

**Why it happens:** LLM outputs are stochastic. Different episode batches provide different context for causation assessment. The LLM's causal judgment is sensitive to which specific episodes are presented.

**How to avoid:**
- When updating an existing pattern, do not blindly overwrite the `causation_label`. Consider a promotion/demotion strategy similar to confidence: the label should only change when new evidence is strong enough.
- One approach: use a "most recent assessment" strategy but log previous assessments in metadata for audit.
- Another approach: track causation_label history and use the mode (most frequent label across runs).
- For the MVP, the simpler "most recent assessment" approach is sufficient. Add label history tracking if instability is observed.

**Warning signs:** Patterns changing causation_label on every Scribe run; metadata showing alternating labels.

### Pitfall 3: Structured Output Schema Breaking Existing Patterns

**What goes wrong:** Adding `causation_label` and `counterfactual_reasoning` as required fields in the JSON schema causes the LLM to produce output that does not match the Zod validation schema for patterns created before Phase 7.

**Why it happens:** The JSON schema for structured output is separate from the PatternSchema used for storage validation. If these drift apart, validation failures occur.

**How to avoid:**
- The JSON schema change is ONLY in the Anthropic API call (`EXTRACTED_PATTERNS_JSON_SCHEMA`). It controls what the LLM outputs.
- The Zod `ExtractedPatternsSchema` in `src/scribe/index.ts` must be updated to match.
- The `PatternSchema` in `src/storage/schema.ts` needs `causation_label` added as optional (existing patterns do not have it).
- The `Pattern` interface in `src/storage/types.ts` gets an optional `causation_label` field.
- Test the full pipeline: LLM output -> Zod validation -> pattern-writer -> PlaybookStore insert/update.

**Warning signs:** Zod validation errors during pattern writing; schema mismatch errors.

### Pitfall 4: Confusing Causation Confidence with Evidence Confidence

**What goes wrong:** Users or downstream consumers conflate `causation_label` with `confidence`. A pattern can be high-confidence (many observations, high Wilson score) but correlational (not causal). These are orthogonal dimensions.

**Why it happens:** Both fields assess "how good" a pattern is, but along different axes. Confidence measures evidence strength (how much data supports this pattern). Causation measures mechanism (does this behavior actually cause the outcome).

**How to avoid:**
- Document the distinction clearly in types and JSDoc: "confidence = evidence strength, causation_label = causal mechanism assessment."
- In the MCP query_playbook tool output, present both fields clearly.
- Consider the query interface: allow filtering by both `min_confidence` AND `causation_label`.
- Example: a pattern with `confidence: 'high', causation_label: 'correlational'` is a well-supported observation but should not be treated as actionable guidance.

**Warning signs:** Users filtering only by confidence and missing the causation distinction; patterns with high confidence but spurious causation label being treated as actionable.

### Pitfall 5: Increased LLM Token Usage from Longer Prompts

**What goes wrong:** The augmented system prompt with counterfactual reasoning instructions is significantly longer. Combined with episode data, this pushes token usage higher, increasing cost per Scribe run.

**Why it happens:** The counterfactual section adds ~300 words to the system prompt. The counterfactual_reasoning field in the output adds tokens per pattern.

**How to avoid:**
- Keep the counterfactual instructions concise. The example in Pattern 1 above is approximately 250 words -- monitor and trim if needed.
- The `counterfactual_reasoning` output field should be brief (1-2 sentences per pattern).
- Measure token usage before and after Phase 7 deployment. If cost increases are unacceptable, consider making counterfactual analysis optional (triggered by a config flag).
- The `maxBatchChars` limit in the prompt builder already constrains total prompt size.

**Warning signs:** Token usage per Scribe run increasing more than 20%; API costs becoming a concern.

## Code Examples

Verified patterns from existing codebase and research:

### Counterfactual Prompt Section (Concrete)

```typescript
// Source: Synthesized from counterfactual reasoning research + existing SCRIBE_SYSTEM_PROMPT
// The key addition to the system prompt:

const COUNTERFACTUAL_SECTION = `
## Counterfactual Reasoning (Causation vs. Correlation)

For EACH candidate pattern, before including it, evaluate causation:

### Questions to Ask
1. **Necessity test**: "If sessions that succeeded had NOT performed this action, would they
   still have succeeded?" If likely yes, the pattern is correlational.
2. **Sufficiency test**: "Did sessions that performed this action consistently succeed?"
   If the action was performed in failed sessions too, the causal link is weak.
3. **Confounding test**: "Is there a third factor that explains both the action and the outcome?"
   Example: skilled developers both write better code AND run tests more — the correlation
   between testing and success may be confounded by developer skill.

### Causation Labels
Assign exactly one label per pattern:
- "causal": The action is necessary for the outcome. Removing it would likely change the result.
  Example: "Run the database migration before testing the new endpoint" — without migration,
  tests cannot pass.
- "likely_causal": The action probably contributes to the outcome, but confounders exist.
  Example: "Read error logs before debugging" — likely helps but skilled developers might
  debug without logs too.
- "correlational": The action correlates with the outcome but does not cause it.
  Example: "Sessions with more tool calls tend to succeed" — more tool calls indicate
  thoroughness (a confounder), not a causal mechanism.
- "spurious": The correlation is coincidental or based on too little evidence to assess causation.
  Example: "Files edited on Mondays have fewer bugs" — day of week is unrelated to code quality.

### Calibration
Not every recurring behavior is causal. Expect 30-50% of candidate patterns to be
correlational or spurious. If you are labeling everything as "causal", reconsider.`;
```

### Extended Zod Extraction Schema

```typescript
// Source: Existing src/scribe/index.ts pattern extended for Phase 7
import { z } from 'zod';

export const CausationLabelSchema = z.enum([
  'causal',
  'likely_causal',
  'correlational',
  'spurious',
]);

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
    causation_label: CausationLabelSchema,
    counterfactual_reasoning: z.string(),
  })),
});
```

### Spurious Filtering Logic

```typescript
// Source: Synthesized from success criteria + existing pattern-writer architecture
import type { ExtractedPattern } from './types.js';

/** Patterns with these causation labels are filtered before playbook insertion. */
const FILTERED_CAUSATION_LABELS: ReadonlySet<string> = new Set(['spurious']);

/**
 * Check whether a candidate pattern should be filtered based on its causation assessment.
 *
 * Patterns labeled 'spurious' are rejected. Patterns labeled 'correlational' are
 * accepted but flagged in metadata. Patterns labeled 'causal' or 'likely_causal'
 * proceed normally.
 */
export function shouldFilterPattern(candidate: ExtractedPattern): boolean {
  return FILTERED_CAUSATION_LABELS.has(candidate.causation_label);
}
```

### Schema v4 Migration (Column Approach)

```typescript
// Source: Existing migration pattern from src/storage/index.ts
// Schema v3 -> v4: add causation_label column

if (currentVersion < 4) {
  db.exec(`
    ALTER TABLE patterns ADD COLUMN causation_label TEXT
      CHECK(causation_label IN ('causal', 'likely_causal', 'correlational', 'spurious'))
      DEFAULT NULL;

    CREATE INDEX IF NOT EXISTS idx_patterns_causation
      ON patterns (causation_label);
  `);

  db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(4);
}
```

### MCP Tool Extension for Causation Filtering

```typescript
// Source: Existing src/mcp/tools/query-playbook.ts pattern
// Extended with causation_label filter:

server.tool(
  "query_playbook",
  "Query learned patterns...",
  {
    context_type: z.string().optional(),
    pattern_type: z.enum(["pattern", "anti_pattern"]).optional(),
    min_confidence: z.enum(["very_high", "high", "medium", "low"]).optional(),
    causation_filter: z.enum(["causal_only", "exclude_spurious", "all"]).optional()
      .default("exclude_spurious")
      .describe("Filter by causation: 'causal_only' returns causal+likely_causal, " +
        "'exclude_spurious' hides spurious patterns (default), 'all' returns everything"),
    limit: z.number().optional().default(10),
  },
  async ({ context_type, pattern_type, min_confidence, causation_filter, limit }) => {
    // Query patterns, then filter by causation_label in application code
    // (or use SQL WHERE if column approach is used)
    let patterns = store.findRelevant({
      contextType: context_type,
      patternType: pattern_type,
      minConfidence: min_confidence,
      limit,
    });

    if (causation_filter === 'causal_only') {
      patterns = patterns.filter(p =>
        p.metadata?.causation_label === 'causal' ||
        p.metadata?.causation_label === 'likely_causal'
      );
    } else if (causation_filter === 'exclude_spurious') {
      patterns = patterns.filter(p =>
        p.metadata?.causation_label !== 'spurious'
      );
    }

    // ... format and return
  }
);
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Correlation-only pattern extraction | Counterfactual-augmented pattern extraction | Phase 7 (current) | Distinguishes patterns that merely co-occur with success from those that cause success |
| Formal SCM/DAG for causal inference | LLM-based counterfactual reasoning via prompting | 2024-2025 research (Counterfactual-CI, CausalCoT) | LLMs can perform domain-specific causal reasoning when properly prompted, though with limitations |
| Spurious patterns silently included | Spurious patterns filtered at extraction time | Phase 7 (current) | Playbook quality improves by excluding coincidental correlations |
| Single confidence dimension (evidence strength) | Two dimensions: evidence confidence + causation assessment | Phase 7 (current) | Richer pattern metadata enables better downstream filtering and agent guidance |

**Deprecated/outdated:**
- **LLM causal reasoning without structured prompts:** Early approaches asked LLMs open-ended causal questions. Current best practice uses structured counterfactual prompts with specific questions and output schema constraints.
- **Formal causal graphs from unstructured text:** Research shows this requires intermediate representations (e.g., Causal Cartographer). Direct extraction is unreliable. For our domain (short episode sequences), structured prompting is sufficient.

## Open Questions

1. **Calibration of the LLM's causation assessments**
   - What we know: LLMs score ~55-62% on formal causal benchmarks (Cladder). Our use case is more constrained (specific coding behaviors in specific contexts), which may yield better performance.
   - What's unclear: How accurate the LLM's causation labels will be on real episode data. Will it over-label as causal? Under-filter spurious patterns?
   - Recommendation: Ship with the current prompt design. Monitor the distribution of causation labels across the first several Scribe runs. If >80% are labeled 'causal', the prompt needs more skepticism. If >50% are 'spurious', the prompt may be over-filtering. Adjust calibration instructions based on observed distributions.

2. **Metadata vs. dedicated column for causation_label**
   - What we know: Metadata JSON avoids schema changes. A dedicated column enables SQL-level filtering and is more consistent with the existing `confidence` column design.
   - What's unclear: How heavily the MCP query tool will rely on causation filtering. If causation_label is a primary query axis, a column is needed.
   - Recommendation: Use the dedicated column approach (schema v4 migration). The established migration pattern makes this low-risk, and the query_playbook tool's `causation_filter` parameter benefits from SQL-level filtering. Store `counterfactual_reasoning` in metadata JSON (it is for auditability, not querying).

3. **Handling pre-Phase-7 patterns without causation_label**
   - What we know: Patterns created in Phase 5/6 have no `causation_label` (NULL in the new column, absent from metadata). The MCP query tool must handle this gracefully.
   - What's unclear: Should existing patterns be retroactively assessed for causation? This would require re-running the Scribe on old episode data.
   - Recommendation: Treat NULL causation_label as "unassessed" -- neither filter nor promote these patterns. The query tool's `exclude_spurious` default naturally includes unassessed patterns (they are not 'spurious'). Retroactive assessment can be done via `force: true` on the analyze_episodes tool if desired, but should not be mandatory.

4. **Single-pass vs. two-pass counterfactual analysis**
   - What we know: The single-pass approach (counterfactual reasoning during pattern extraction) is more token-efficient. The two-pass approach (extract patterns first, then evaluate causation) is more thorough.
   - What's unclear: Whether single-pass produces accurate enough causation labels, or whether the LLM's attention is split between extraction and causal reasoning.
   - Recommendation: Start with single-pass. If causation labels are poor quality (too many 'causal', unstable across runs), consider two-pass as a future enhancement. Two-pass would be a separate function that takes extracted patterns and evaluates them in a focused LLM call.

5. **Impact on AnalysisResult reporting**
   - What we know: The `AnalysisResult` currently reports `patternsExtracted`, `antiPatternsExtracted`, `patternsUpdated`. Phase 7 adds `spuriousFiltered`.
   - What's unclear: Whether the `analyze_episodes` MCP tool output and scribe_runs table need schema updates to track `spuriousFiltered`.
   - Recommendation: Add `spuriousFiltered` to `AnalysisResult`. Update the scribe_runs table with a `spurious_filtered` column (schema v4 migration can include this alongside the patterns table change). The MCP tool output already serializes the full AnalysisResult.

## ADDENDUM: Architectural Decision — Markdown Playbook (2026-02-13)

**Decision:** Playbook patterns will be stored as Markdown files, not SQLite. Episodes and scribe metadata remain in SQLite.

**Impact on Phase 7:**

1. **Pattern 4 (Causation Label Storage) is superseded.** No schema v4 migration. Causation labels go in Markdown frontmatter alongside existing fields (confidence, observation_count, etc.).

2. **Pattern-writer interface stays the same.** `writePatterns()` calls `store.insert()` and `store.update()` — the PlaybookStore interface is unchanged, only the backend implementation changes (Markdown files instead of SQLite). This is a prerequisite migration, not Phase 7's concern.

3. **MCP query tool filtering.** Instead of SQL `WHERE causation_label != 'spurious'`, filtering happens in application code after reading Markdown files. The `findRelevant()` method handles this internally.

4. **What Phase 7 still owns:**
   - Counterfactual prompt augmentation (unchanged)
   - Extended ExtractedPattern schema with causation_label (unchanged)
   - Spurious filtering logic in pattern-writer (unchanged — still calls `shouldFilterPattern()` before `store.insert()`)
   - AnalysisResult extension with spuriousFiltered (unchanged)

5. **Prerequisite:** A migration phase (inserted before Phase 7) must convert PlaybookStore from SQLite to Markdown files. Phase 7 plans should assume this migration is complete.

6. **Markdown pattern format example:**
   ```markdown
   ---
   id: 01936a...
   pattern_type: pattern
   title: Run tests after editing test files
   context_type: testing
   confidence: high
   causation_label: causal
   observation_count: 12
   success_count: 10
   failure_count: 2
   created_at: 1739450000
   updated_at: 1739460000
   ---

   ## Rule
   Run tests after editing test files to catch regressions immediately.

   ## Evidence
   Observed in 12 sessions. 10 successful, 2 failed. Sessions that ran tests after editing
   had significantly higher success rates.

   ## Counterfactual Reasoning
   Without running tests after edits, regressions would go undetected until later stages,
   increasing debugging time. The behavior is causally linked to catching issues early.
   ```

## Sources

### Primary (HIGH confidence)
- Existing codebase: `src/scribe/prompt-builder.ts`, `src/scribe/pattern-writer.ts`, `src/scribe/index.ts`, `src/scribe/types.ts` -- Current Scribe pipeline architecture and ExtractedPattern schema
- Existing codebase: `src/storage/types.ts`, `src/storage/schema.ts`, `src/storage/playbook.ts`, `src/storage/index.ts` -- Pattern storage, schema migration pattern (v1->v2->v3), metadata JSON column
- Existing codebase: `src/confidence/index.ts`, `src/confidence/wilson-score.ts` -- Phase 6 confidence system that Phase 7 supplements (not replaces)
- FOUNDATIONAL_DOCUMENT.md Section 5.2 -- Scribe methodology for extracting candidate patterns (the baseline Phase 7 augments)
- Phase 5 Research (`.planning/phases/phase-5/05-RESEARCH.md`) -- Scribe architecture decisions, prompt design, structured output patterns
- Phase 6 Research (`.planning/phases/06-confidence-system/06-RESEARCH.md`) -- Confidence system design, Wilson score, anti-pattern inversion

### Secondary (MEDIUM confidence)
- [Counterfactual Causal Inference in Natural Language with Large Language Models](https://arxiv.org/abs/2410.06392) -- End-to-end counterfactual causal inference using LLMs; documents capabilities and limitations (55-62% accuracy on formal benchmarks)
- [Counterfactual Reasoning Through Prompting](https://promptengineering.pdxdev.com/day-16/counterfactual-reasoning-through-prompting) -- Practical prompt engineering patterns for counterfactual reasoning with LLMs
- [Pearl's Causal Hierarchy](https://causalai.net/r60.pdf) -- Three-layer framework (association, intervention, counterfactual) providing theoretical foundation for the distinction between correlation and causation
- [Causal Inference with Large Language Model: A Survey (NAACL 2025)](https://aclanthology.org/2025.findings-naacl.327.pdf) -- Survey of LLM capabilities for causal inference tasks

### Tertiary (LOW confidence)
- [Structured Thinking Matters: Improving LLMs Generalization in Causal Inference Tasks](https://arxiv.org/html/2505.18034v1) -- Chain-of-thought approaches for causal reasoning in LLMs; relevant but not directly applicable to our prompt design
- [Detecting and Preventing Spurious Correlation in Data Research](https://www.numberanalytics.com/blog/detecting-preventing-spurious-correlation-data-research) -- General techniques for spurious correlation detection; useful for understanding the problem space but not directly applicable to LLM-based extraction

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - No new dependencies. All changes are to existing modules using established patterns (prompt modification, schema extension, Zod validation, SQLite migration).
- Architecture: HIGH - The integration points (prompt-builder, pattern-writer, storage schema) are clearly identified and follow the established pipeline pattern from Phase 5. The filtering logic is straightforward.
- Prompt engineering: MEDIUM - The counterfactual prompt design is synthesized from research on LLM causal reasoning and practical prompt engineering. Its effectiveness with real episode data is untested. LLM accuracy on formal causal benchmarks is modest (55-62%), but our domain is more constrained.
- Causation label accuracy: LOW - The LLM's ability to reliably distinguish causation from correlation in coding behavior patterns is unverified. This is the primary risk for Phase 7. Mitigation: calibration monitoring, adjustable prompt, optional two-pass architecture.
- Pitfalls: HIGH - All identified pitfalls (LLM defaulting to causal, label instability, schema compatibility, confidence/causation confusion, token usage) have clear mitigation strategies and test approaches.

**Research date:** 2026-02-13
**Valid until:** 60 days (LLM capabilities are evolving; prompt design may need iteration as model behavior changes)

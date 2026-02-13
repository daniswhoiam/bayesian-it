/**
 * Pattern writer for the Scribe analysis pipeline.
 *
 * Validates extracted patterns, deduplicates against existing
 * playbook entries, and writes new/updated patterns to storage.
 * This is the final step in the Scribe pipeline after the LLM
 * has extracted candidate patterns from episode data.
 */

import { v7 as uuidv7 } from 'uuid';
import { computeConfidence } from '../confidence/index.js';
import type { Pattern, PlaybookStore } from '../storage/types.js';
import type { ExtractedPattern, AnalysisResult } from './types.js';

/** Default minimum observation count for pattern creation. */
const DEFAULT_MIN_OBSERVATION_COUNT = 2;

/** Causation labels that should be filtered before playbook insertion. */
const FILTERED_CAUSATION_LABELS: ReadonlySet<string> = new Set(['spurious']);

/** Returns true if the candidate pattern should be filtered (not stored). */
export function shouldFilterPattern(candidate: ExtractedPattern): boolean {
  return candidate.causation_label != null && FILTERED_CAUSATION_LABELS.has(candidate.causation_label);
}

/** Build causation metadata entries, omitting undefined values. */
function buildCausationMetadata(candidate: ExtractedPattern): Record<string, unknown> {
  const meta: Record<string, unknown> = {};
  if (candidate.causation_label != null) {
    meta.causation_label = candidate.causation_label;
  }
  if (candidate.counterfactual_reasoning != null) {
    meta.counterfactual_reasoning = candidate.counterfactual_reasoning;
  }
  return meta;
}

/**
 * Find an existing pattern that matches the candidate by title (case-insensitive)
 * and context_type.
 */
function findSimilarPattern(
  existing: Pattern[],
  candidate: ExtractedPattern
): Pattern | undefined {
  return existing.find(
    (p) =>
      p.context_type === candidate.context_type &&
      p.title.toLowerCase() === candidate.title.toLowerCase()
  );
}

/**
 * Write extracted patterns to the PlaybookStore with deduplication.
 *
 * For each extracted pattern:
 * 1. Filters out patterns with observation_count below minObservationCount
 * 2. Checks for existing pattern with same title + context_type
 * 3. If match: merges observation/success/failure counts and updates evidence
 * 4. If no match: inserts new pattern with computed confidence
 *
 * @param extracted - Patterns extracted by the LLM
 * @param store - PlaybookStore for reading/writing patterns
 * @param config - Configuration (minObservationCount)
 * @returns Summary of patterns created and updated
 */
export function writePatterns(
  extracted: ExtractedPattern[],
  store: PlaybookStore,
  config: { minObservationCount?: number }
): AnalysisResult {
  const minObservationCount =
    config.minObservationCount ?? DEFAULT_MIN_OBSERVATION_COUNT;

  let patternsExtracted = 0;
  let antiPatternsExtracted = 0;
  let patternsUpdated = 0;
  let spuriousFiltered = 0;

  for (const candidate of extracted) {
    // Filter spurious patterns (Phase 7 counterfactual reasoning)
    if (shouldFilterPattern(candidate)) {
      spuriousFiltered++;
      continue;
    }

    // Skip patterns below minimum observation threshold
    if (candidate.observation_count < minObservationCount) {
      continue;
    }

    const existingPatterns = store.findByContext(candidate.context_type);
    const similar = findSimilarPattern(existingPatterns, candidate);

    if (similar) {
      // Update existing pattern: merge counts and recompute confidence
      const mergedObservations = similar.observation_count + candidate.observation_count;
      const mergedSuccesses = similar.success_count + candidate.success_count;
      const mergedFailures = similar.failure_count + candidate.failure_count;
      store.update(similar.id, {
        observation_count: mergedObservations,
        success_count: mergedSuccesses,
        failure_count: mergedFailures,
        evidence_summary: candidate.evidence_summary,
        confidence: computeConfidence({
          pattern_type: similar.pattern_type,
          observation_count: mergedObservations,
          success_count: mergedSuccesses,
          failure_count: mergedFailures,
        }),
        metadata: {
          ...similar.metadata,
          ...buildCausationMetadata(candidate),
          source: similar.metadata?.source ?? 'learned',
        },
      });
      patternsUpdated++;
    } else {
      // Insert new pattern with evidence-based confidence
      store.insert({
        id: uuidv7(),
        pattern_type: candidate.pattern_type,
        title: candidate.title,
        context_type: candidate.context_type,
        confidence: computeConfidence({
          pattern_type: candidate.pattern_type,
          observation_count: candidate.observation_count,
          success_count: candidate.success_count,
          failure_count: candidate.failure_count,
        }),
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

      if (candidate.pattern_type === 'pattern') {
        patternsExtracted++;
      } else {
        antiPatternsExtracted++;
      }
    }
  }

  return {
    patternsExtracted,
    antiPatternsExtracted,
    patternsUpdated,
    episodesProcessed: 0,
    sessionsAnalyzed: 0,
    spuriousFiltered,
  };
}

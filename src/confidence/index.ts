/**
 * Confidence calculation module.
 *
 * Transforms raw observation counts (success/failure) into evidence-based
 * confidence labels using the Wilson score lower bound. Replaces the
 * hardcoded `confidence: 'low'` from Phase 5.
 */

import { wilsonScoreLowerBound } from './wilson-score.js';
import { scoreToLabel } from './thresholds.js';
import type { ConfidenceInput } from './types.js';
import type { ConfidenceLevel, PlaybookStore } from '../storage/types.js';

export type { ConfidenceInput, ConfidenceThresholds } from './types.js';
export { DEFAULT_THRESHOLDS, scoreToLabel } from './thresholds.js';
export { wilsonScoreLowerBound } from './wilson-score.js';

/**
 * Compute the confidence level for a pattern based on its observation data.
 *
 * For patterns: confidence is based on success rate (Wilson lower bound).
 * For anti-patterns: confidence is based on failure rate (inverted).
 *
 * The Wilson score uses `success_count + failure_count` as the denominator
 * (trials with known outcomes). The `observation_count` is used only for
 * the minimum-observations threshold check.
 *
 * @param input - Pattern observation data including type and counts
 * @returns The computed confidence level
 */
export function computeConfidence(input: ConfidenceInput): ConfidenceLevel {
  const total = input.success_count + input.failure_count;

  const relevantCount = input.pattern_type === 'anti_pattern'
    ? input.failure_count
    : input.success_count;

  const score = wilsonScoreLowerBound(relevantCount, total);

  return scoreToLabel(score, input.observation_count);
}

/**
 * Recalculate confidence for all patterns in the store.
 *
 * Iterates over every pattern, computes the confidence level from its
 * current observation data, and updates any pattern whose stored confidence
 * differs from the computed value. Useful for:
 * - Migrating Phase 5 patterns that were hardcoded to `'low'`
 * - Recalibrating after threshold changes
 *
 * @param store - PlaybookStore to read and update patterns
 * @returns The number of patterns whose confidence was changed
 */
export function recalculateAllConfidence(store: PlaybookStore): number {
  const allPatterns = store.findRelevant({});
  let changed = 0;
  for (const pattern of allPatterns) {
    const newConfidence = computeConfidence({
      pattern_type: pattern.pattern_type,
      observation_count: pattern.observation_count,
      success_count: pattern.success_count,
      failure_count: pattern.failure_count,
    });
    if (newConfidence !== pattern.confidence) {
      store.update(pattern.id, { confidence: newConfidence });
      changed++;
    }
  }
  return changed;
}

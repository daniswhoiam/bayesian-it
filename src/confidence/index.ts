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
import type { ConfidenceLevel } from '../storage/types.js';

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

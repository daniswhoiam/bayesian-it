/**
 * Score-to-label mapping with configurable thresholds.
 *
 * Maps a numeric Wilson score and observation count to a qualitative
 * confidence level. Each tier requires both a minimum score and a
 * minimum number of observations to prevent premature promotion.
 */

import type { ConfidenceLevel } from '../storage/types.js';
import type { ConfidenceThresholds } from './types.js';

/**
 * Default thresholds for mapping Wilson score to confidence labels.
 *
 * Calibrated to match the foundational document's definitions:
 * - very_high: Wilson lower bound >= 0.75 with >= 10 observations
 * - high: Wilson lower bound >= 0.55 with >= 5 observations
 * - medium: Wilson lower bound >= 0.35 with >= 3 observations
 * - low: everything else (small samples, mixed results)
 */
export const DEFAULT_THRESHOLDS: ConfidenceThresholds = {
  very_high: { minScore: 0.75, minObservations: 10 },
  high: { minScore: 0.55, minObservations: 5 },
  medium: { minScore: 0.35, minObservations: 3 },
};

/**
 * Map a Wilson score and observation count to a qualitative confidence level.
 *
 * Checks tiers in order from highest to lowest. Each tier requires both
 * `score >= minScore` and `observationCount >= minObservations`.
 *
 * @param score - Wilson score lower bound [0, 1]
 * @param observationCount - Total observation count (may exceed success + failure)
 * @param thresholds - Optional custom thresholds to override defaults
 * @returns The highest confidence level whose requirements are met
 */
export function scoreToLabel(
  score: number,
  observationCount: number,
  thresholds: ConfidenceThresholds = DEFAULT_THRESHOLDS,
): ConfidenceLevel {
  if (
    score >= thresholds.very_high.minScore &&
    observationCount >= thresholds.very_high.minObservations
  ) {
    return 'very_high';
  }
  if (
    score >= thresholds.high.minScore &&
    observationCount >= thresholds.high.minObservations
  ) {
    return 'high';
  }
  if (
    score >= thresholds.medium.minScore &&
    observationCount >= thresholds.medium.minObservations
  ) {
    return 'medium';
  }
  return 'low';
}

/**
 * Type definitions for the confidence calculation module.
 */

import type { PatternType } from '../storage/types.js';

/** Input data for confidence computation. */
export interface ConfidenceInput {
  /** Whether this is a positive pattern or an anti-pattern. */
  pattern_type: PatternType;
  /** Total number of observations (may exceed success_count + failure_count for ambiguous outcomes). */
  observation_count: number;
  /** Number of successful outcomes observed. */
  success_count: number;
  /** Number of failed outcomes observed. */
  failure_count: number;
}

/**
 * Threshold configuration for mapping Wilson scores to confidence labels.
 * Each tier requires both a minimum score and a minimum observation count.
 */
export interface ConfidenceThresholds {
  very_high: { minScore: number; minObservations: number };
  high: { minScore: number; minObservations: number };
  medium: { minScore: number; minObservations: number };
}

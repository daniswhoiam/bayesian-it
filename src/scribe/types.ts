/**
 * Scribe analysis engine type definitions.
 *
 * Defines the data model for the Scribe — the component that reads
 * accumulated episodes and extracts recurring patterns and anti-patterns
 * for the playbook.
 */

import type { Episode } from '../storage/types.js';

/** Configuration for a Scribe analysis run. */
export interface ScribeConfig {
  /** LLM model to use for pattern extraction. */
  model?: string;
  /** Maximum episodes per analysis batch. */
  maxEpisodesPerBatch?: number;
  /** Truncation limit (chars) for individual episode payloads. */
  maxCharsPerEpisode?: number;
  /** Total character limit per batch prompt. */
  maxBatchChars?: number;
  /** If true, re-analyze all episodes (not just unprocessed). */
  force?: boolean;
  /** Minimum observations required to create a pattern. */
  minObservationCount?: number;
}

/** A group of episodes belonging to the same session. */
export interface SessionBatch {
  /** Session identifier. */
  sessionId: string;
  /** Episodes in this session, ordered by timestamp. */
  episodes: Episode[];
  /** Whether this session includes a stop event (i.e., is complete). */
  hasStopEvent: boolean;
}

/** A summarized episode for inclusion in LLM prompts. */
export interface SummarizedEpisode {
  /** The type of event captured. */
  event_type: string;
  /** Name of the tool invoked, if applicable. */
  tool_name?: string;
  /** Truncated summary of the tool input. */
  input_summary: string;
  /** Whether the episode outcome was successful. */
  success: boolean;
  /** Unix timestamp of when the event occurred. */
  timestamp: number;
}

/** Causation label assigned by counterfactual reasoning analysis. */
export type CausationLabel = 'causal' | 'likely_causal' | 'correlational' | 'spurious';

/** A pattern extracted by the LLM from episode analysis. */
export interface ExtractedPattern {
  /** Whether this is a positive pattern or an anti-pattern. */
  pattern_type: 'pattern' | 'anti_pattern';
  /** Short descriptive title. */
  title: string;
  /** The type of context where this pattern applies. */
  context_type: string;
  /** The actionable rule or guideline. */
  rule: string;
  /** Summary of evidence supporting this pattern. */
  evidence_summary: string;
  /** Number of observations that contributed to this pattern. */
  observation_count: number;
  /** Number of successful outcomes observed. */
  success_count: number;
  /** Number of failed outcomes observed. */
  failure_count: number;
  /** Causation label from counterfactual reasoning analysis. */
  causation_label?: CausationLabel;
  /** LLM's counterfactual reasoning explanation. */
  counterfactual_reasoning?: string;
}

/** Summary result of a Scribe analysis run. */
export interface AnalysisResult {
  /** Number of new patterns extracted. */
  patternsExtracted: number;
  /** Number of new anti-patterns extracted. */
  antiPatternsExtracted: number;
  /** Number of existing patterns updated with new evidence. */
  patternsUpdated: number;
  /** Total episodes processed in this run. */
  episodesProcessed: number;
  /** Total completed sessions analyzed in this run. */
  sessionsAnalyzed: number;
  /** Number of patterns filtered as spurious by counterfactual reasoning. */
  spuriousFiltered: number;
}

/** A record of a Scribe analysis run, maps to the scribe_runs table. */
export interface ScribeRun {
  /** Auto-incrementing primary key. */
  id: number;
  /** Unix timestamp (seconds) when the run started. */
  started_at: number;
  /** Unix timestamp (seconds) when the run completed. */
  completed_at?: number;
  /** Number of episodes processed in this run. */
  episodes_processed: number;
  /** Number of patterns extracted in this run. */
  patterns_extracted: number;
  /** Number of anti-patterns extracted in this run. */
  anti_patterns_extracted: number;
  /** Timestamp of the last episode processed. */
  last_episode_timestamp?: number;
  /** Current status of the run. */
  status: 'running' | 'completed' | 'failed';
  /** Error message if the run failed. */
  error_message?: string;
}

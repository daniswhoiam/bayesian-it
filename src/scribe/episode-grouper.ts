/**
 * Episode grouper for the Scribe analysis pipeline.
 *
 * Groups unprocessed episodes by session and filters to only
 * completed sessions (those with a stop event). This is the
 * first step in the Scribe pipeline before prompt building
 * and LLM analysis.
 */

import type { Episode, EpisodeStore } from '../storage/types.js';
import type { SessionBatch, SummarizedEpisode } from './types.js';

/** Configuration for episode grouping. */
export interface GroupConfig {
  /** Only include episodes after this timestamp. */
  lastProcessedTimestamp?: number;
  /** Maximum episodes to retrieve per batch. */
  maxEpisodesPerBatch?: number;
}

/**
 * Group unprocessed episodes by session, returning only completed sessions.
 *
 * A completed session is one that contains at least one episode with
 * event_type === 'stop'. Incomplete sessions are excluded because
 * they may still have events arriving.
 *
 * @param store - EpisodeStore to read episodes from
 * @param config - Grouping configuration
 * @returns Array of SessionBatch for completed sessions only
 */
export function groupUnprocessedEpisodes(
  store: EpisodeStore,
  config: GroupConfig
): SessionBatch[] {
  const start = config.lastProcessedTimestamp != null
    ? config.lastProcessedTimestamp + 1
    : 0;
  const end = Date.now();

  const episodes = store.findByTimeRange(start, end);

  if (episodes.length === 0) {
    return [];
  }

  // Group by session_id
  const sessionMap = new Map<string, Episode[]>();
  for (const episode of episodes) {
    const list = sessionMap.get(episode.session_id);
    if (list) {
      list.push(episode);
    } else {
      sessionMap.set(episode.session_id, [episode]);
    }
  }

  // Filter to completed sessions and build batches
  const batches: SessionBatch[] = [];
  for (const [sessionId, sessionEpisodes] of sessionMap) {
    const hasStopEvent = sessionEpisodes.some((e) => e.event_type === 'stop');
    if (hasStopEvent) {
      batches.push({
        sessionId,
        episodes: sessionEpisodes,
        hasStopEvent: true,
      });
    }
  }

  return batches;
}

/** Error indicator keywords in tool output. */
const ERROR_INDICATORS = ['error', 'failed', 'exception', 'traceback'];

/**
 * Summarize an episode for inclusion in LLM prompts.
 *
 * Truncates tool_input to keep prompt sizes manageable and
 * detects success/failure from tool_output content.
 *
 * @param episode - The episode to summarize
 * @param maxInputChars - Maximum characters for input_summary (default: 200)
 * @returns A summarized episode suitable for prompt inclusion
 */
export function summarizeEpisode(
  episode: Episode,
  maxInputChars: number = 200
): SummarizedEpisode {
  const payload = episode.payload;

  // Stringify and truncate tool_input
  const rawInput = payload.tool_input != null
    ? (typeof payload.tool_input === 'string'
        ? payload.tool_input
        : JSON.stringify(payload.tool_input))
    : '';

  const input_summary = rawInput.length > maxInputChars
    ? rawInput.slice(0, maxInputChars) + '...'
    : rawInput;

  // Detect failure from tool_output
  const rawOutput = payload.tool_output != null
    ? (typeof payload.tool_output === 'string'
        ? payload.tool_output
        : JSON.stringify(payload.tool_output))
    : '';

  const outputLower = rawOutput.toLowerCase();
  const success = !ERROR_INDICATORS.some((indicator) =>
    outputLower.includes(indicator)
  );

  return {
    event_type: episode.event_type,
    tool_name: payload.tool_name,
    input_summary,
    success,
    timestamp: episode.timestamp,
  };
}

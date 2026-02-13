/**
 * Public API for the Scribe analysis engine.
 *
 * Orchestrates the full pipeline: group unprocessed episodes,
 * build analysis prompt, call the LLM with structured output,
 * write extracted patterns, and track the run in scribe_runs.
 */

import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import type Database from 'better-sqlite3';
import { groupUnprocessedEpisodes } from './episode-grouper.js';
import { buildAnalysisPrompt, SCRIBE_SYSTEM_PROMPT } from './prompt-builder.js';
import { writePatterns } from './pattern-writer.js';
import type { ScribeConfig, AnalysisResult, ExtractedPattern } from './types.js';
import type { EpisodeStore, PlaybookStore } from '../storage/types.js';

/** Zod schema for validating the LLM structured output. */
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
    causation_label: z.enum(['causal', 'likely_causal', 'correlational', 'spurious']),
    counterfactual_reasoning: z.string(),
  })),
});

/**
 * JSON Schema for the Anthropic structured output API.
 * Manually defined since zodOutputFormat requires Zod v4 (project uses v3).
 */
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
            causation_label: { type: 'string', enum: ['causal', 'likely_causal', 'correlational', 'spurious'] },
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

/**
 * Analyze unprocessed episodes and extract patterns into the playbook.
 *
 * Orchestrates the full Scribe pipeline:
 * 1. Group unprocessed episodes by session
 * 2. Build analysis prompt with existing pattern context
 * 3. Call Claude API with structured output
 * 4. Write extracted patterns to PlaybookStore
 * 5. Record the run in scribe_runs table
 *
 * @param episodeStore - Store to read episodes from
 * @param playbookStore - Store to write patterns to
 * @param db - Database handle for scribe_runs tracking
 * @param config - Optional configuration overrides
 * @returns Summary of the analysis run
 */
export async function analyzeEpisodes(
  episodeStore: EpisodeStore,
  playbookStore: PlaybookStore,
  db: Database.Database,
  config: ScribeConfig = {},
): Promise<AnalysisResult> {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error(
      'ANTHROPIC_API_KEY environment variable is required for episode analysis.'
    );
  }

  // Prepare scribe_runs statements
  const insertRun = db.prepare(
    'INSERT INTO scribe_runs (status) VALUES (?)'
  );
  const updateRunCompleted = db.prepare(`
    UPDATE scribe_runs
    SET status = ?, episodes_processed = ?, patterns_extracted = ?,
        anti_patterns_extracted = ?, last_episode_timestamp = ?,
        completed_at = unixepoch()
    WHERE id = ?
  `);
  const updateRunFailed = db.prepare(`
    UPDATE scribe_runs
    SET status = 'failed', error_message = ?, completed_at = unixepoch()
    WHERE id = ?
  `);
  const getLastRunTimestamp = db.prepare(`
    SELECT last_episode_timestamp
    FROM scribe_runs
    WHERE status = 'completed'
    ORDER BY completed_at DESC
    LIMIT 1
  `);

  // Record run start
  const runInfo = insertRun.run('running');
  const runId = runInfo.lastInsertRowid;

  try {
    // Get last processed timestamp (unless force=true)
    let lastProcessedTimestamp: number | undefined;
    if (!config.force) {
      const lastRun = getLastRunTimestamp.get() as
        | { last_episode_timestamp: number | null }
        | undefined;
      if (lastRun?.last_episode_timestamp != null) {
        lastProcessedTimestamp = lastRun.last_episode_timestamp;
      }
    }

    // 1. Group unprocessed episodes by session
    const batches = groupUnprocessedEpisodes(episodeStore, {
      lastProcessedTimestamp,
      maxEpisodesPerBatch: config.maxEpisodesPerBatch,
    });

    if (batches.length === 0) {
      updateRunCompleted.run('completed', 0, 0, 0, null, runId);
      return {
        patternsExtracted: 0,
        antiPatternsExtracted: 0,
        patternsUpdated: 0,
        episodesProcessed: 0,
        sessionsAnalyzed: 0,
        spuriousFiltered: 0,
      };
    }

    // 2. Get existing patterns for dedup context
    const existingPatterns = playbookStore.findRelevant({});

    // 3. Build analysis prompt
    const prompt = buildAnalysisPrompt(batches, existingPatterns, {
      maxCharsPerEpisode: config.maxCharsPerEpisode,
      maxBatchChars: config.maxBatchChars,
    });

    // 4. Call Claude API with structured output
    const client = new Anthropic();
    const response = await client.messages.create({
      model: config.model ?? 'claude-sonnet-4-5-20250929',
      max_tokens: 4096,
      system: SCRIBE_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: prompt }],
      output_config: { format: EXTRACTED_PATTERNS_JSON_SCHEMA },
    });

    const rawOutput = JSON.parse(
      (response.content[0] as { type: 'text'; text: string }).text
    );
    const extracted = ExtractedPatternsSchema.parse(rawOutput);

    // 5. Write patterns to playbook
    const writeResult = writePatterns(extracted.patterns, playbookStore, {
      minObservationCount: config.minObservationCount,
    });

    // Calculate totals
    const totalEpisodes = batches.reduce(
      (sum, b) => sum + b.episodes.length,
      0
    );
    const lastEpisodeTimestamp = Math.max(
      ...batches.flatMap((b) =>
        b.episodes.map((e) => e.timestamp)
      )
    );

    // 6. Record completed run
    updateRunCompleted.run(
      'completed',
      totalEpisodes,
      writeResult.patternsExtracted,
      writeResult.antiPatternsExtracted,
      lastEpisodeTimestamp,
      runId,
    );

    return {
      ...writeResult,
      episodesProcessed: totalEpisodes,
      sessionsAnalyzed: batches.length,
    };
  } catch (error) {
    // Record failed run
    const message = error instanceof Error ? error.message : String(error);
    updateRunFailed.run(message, runId);
    throw error;
  }
}

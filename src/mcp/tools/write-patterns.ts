/**
 * MCP tool for persisting patterns extracted by Claude Code analysis.
 *
 * Accepts extracted patterns, validates via Zod schema, runs dedup and
 * spurious filtering via existing pattern-writer pipeline, computes
 * confidence, and completes the scribe_run record. This is step 2 of
 * the data-plane analysis workflow, after get_unanalyzed_episodes.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import { writePatterns } from '../../scribe/pattern-writer.js';
import type { PlaybookStore } from '../../storage/types.js';

/**
 * Register the write_patterns MCP tool on the server.
 *
 * @param server - MCP server instance
 * @param playbookStore - Store for writing patterns
 * @param db - Database handle for scribe_runs tracking (null if no DB)
 */
export function registerWritePatternsTool(
  server: McpServer,
  playbookStore: PlaybookStore,
  db: Database.Database | null,
): void {
  server.tool(
    'write_patterns',
    'Persist patterns extracted by Claude Code analysis. Validates input via Zod schema, deduplicates against existing playbook, computes confidence, filters spurious patterns, and completes the scribe_run record. Use this as step 2 of the analysis workflow, after calling get_unanalyzed_episodes.',
    {
      run_id: z.number().int().describe('The scribe_run ID returned by get_unanalyzed_episodes'),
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
      })).describe('Patterns extracted by Claude Code analysis'),
      episodes_processed: z.number().int().describe('Total number of episodes that were analyzed'),
      last_episode_timestamp: z.number().int().describe('Timestamp of the most recent episode analyzed'),
    },
    async ({ run_id, patterns, episodes_processed, last_episode_timestamp }) => {
      // 1. Early return if no database
      if (!db) {
        return {
          content: [{ type: 'text' as const, text: 'No database found.' }],
          isError: true,
        };
      }

      // 2. Validate run_id exists and is in 'running' status
      const row = db.prepare(
        'SELECT id, status FROM scribe_runs WHERE id = ?'
      ).get(run_id) as { id: number; status: string } | undefined;

      if (!row) {
        return {
          content: [{ type: 'text' as const, text: `Scribe run not found: ${run_id}` }],
          isError: true,
        };
      }

      if (row.status !== 'running') {
        return {
          content: [{ type: 'text' as const, text: `Scribe run ${run_id} is not in 'running' status (current: ${row.status})` }],
          isError: true,
        };
      }

      // 3. Process patterns via existing pipeline
      try {
        const result = writePatterns(patterns, playbookStore, {});

        // 4. Update scribe_run to completed
        db.prepare(
          'UPDATE scribe_runs SET status = \'completed\', episodes_processed = ?, patterns_extracted = ?, anti_patterns_extracted = ?, last_episode_timestamp = ?, completed_at = unixepoch() WHERE id = ?'
        ).run(
          episodes_processed,
          result.patternsExtracted,
          result.antiPatternsExtracted,
          last_episode_timestamp,
          run_id,
        );

        // 5. Return summary
        const response = {
          patterns_extracted: result.patternsExtracted,
          anti_patterns_extracted: result.antiPatternsExtracted,
          patterns_updated: result.patternsUpdated,
          spurious_filtered: result.spuriousFiltered,
          episodes_processed,
          sessions_analyzed: 0,
        };

        return {
          content: [{ type: 'text' as const, text: JSON.stringify(response, null, 2) }],
        };
      } catch (error) {
        // 6. On error, mark scribe_run as failed
        const message = error instanceof Error ? error.message : String(error);
        db.prepare(
          'UPDATE scribe_runs SET status = \'failed\', error_message = ?, completed_at = unixepoch() WHERE id = ?'
        ).run(message, run_id);

        return {
          content: [{ type: 'text' as const, text: message }],
          isError: true,
        };
      }
    },
  );
}

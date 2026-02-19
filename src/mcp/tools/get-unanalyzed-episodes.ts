/**
 * MCP tool for fetching unprocessed episodes ready for analysis.
 *
 * Returns formatted episode data, system prompt, output schema, and a
 * run tracking ID. Designed as step 1 of the new data-plane analysis
 * workflow where Claude Code performs the analysis instead of requiring
 * ANTHROPIC_API_KEY.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import { groupUnprocessedEpisodes } from '../../scribe/episode-grouper.js';
import { buildAnalysisPrompt, SCRIBE_SYSTEM_PROMPT } from '../../scribe/prompt-builder.js';
import { EXTRACTED_PATTERNS_JSON_SCHEMA } from '../../scribe/schema.js';
import type { EpisodeStore, PlaybookStore } from '../../storage/types.js';

/**
 * Register the get_unanalyzed_episodes MCP tool on the server.
 *
 * @param server - MCP server instance
 * @param episodeStore - Store for reading episodes
 * @param playbookStore - Store for reading existing patterns
 * @param db - Database handle for scribe_runs tracking (null if no DB)
 */
export function registerGetUnanalyzedEpisodesTool(
  server: McpServer,
  episodeStore: EpisodeStore,
  playbookStore: PlaybookStore,
  db: Database.Database | null,
): void {
  server.tool(
    'get_unanalyzed_episodes',
    'Fetch unprocessed episodes grouped by session, formatted for analysis. Returns episode data, system prompt, output schema, and a run tracking ID. Use this as step 1 of the analysis workflow, before calling write_patterns with the results.',
    {
      force: z.boolean().optional().default(false).describe(
        'If true, retrieve all episodes (not just unprocessed ones)'
      ),
    },
    async ({ force }) => {
      // 1. Early return if no database
      if (!db) {
        return {
          content: [{ type: 'text' as const, text: 'No database found. Run some coding sessions first to generate episodes.' }],
          isError: true,
        };
      }

      try {
        // 2. Concurrency guard
        const runningRow = db.prepare(
          'SELECT id FROM scribe_runs WHERE status = \'running\' LIMIT 1'
        ).get() as { id: number } | undefined;

        if (runningRow) {
          return {
            content: [{ type: 'text' as const, text: `Analysis already in progress (run_id: ${runningRow.id}). Wait for it to complete or check get_status.` }],
            isError: true,
          };
        }

        // 3. Get last completed run timestamp (unless force=true)
        let lastProcessedTimestamp: number | undefined;
        if (!force) {
          const lastRun = db.prepare(
            'SELECT last_episode_timestamp FROM scribe_runs WHERE status = \'completed\' ORDER BY completed_at DESC LIMIT 1'
          ).get() as { last_episode_timestamp: number | null } | undefined;

          if (lastRun?.last_episode_timestamp != null) {
            lastProcessedTimestamp = lastRun.last_episode_timestamp;
          }
        }

        // 4. Group unprocessed episodes by session
        const batches = groupUnprocessedEpisodes(episodeStore, {
          lastProcessedTimestamp,
        });

        // 5. Early return if no episodes to process
        if (batches.length === 0) {
          const result = {
            run_id: null,
            episode_count: 0,
            session_count: 0,
            message: 'No unprocessed episodes found.',
          };
          return {
            content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
          };
        }

        // 6. Get existing pattern context
        const existingPatterns = playbookStore.findRelevant({});

        // 7. Build analysis prompt
        const analysis_prompt = buildAnalysisPrompt(batches, existingPatterns, {});

        // 8. Create a new scribe_run with 'running' status
        const runInfo = db.prepare(
          'INSERT INTO scribe_runs (status) VALUES (\'running\')'
        ).run();
        const run_id = Number(runInfo.lastInsertRowid);

        // 9. Calculate totals
        const totalEpisodes = batches.reduce(
          (sum, batch) => sum + batch.episodes.length,
          0
        );

        // 10. Return the data
        const result = {
          run_id,
          episode_count: totalEpisodes,
          session_count: batches.length,
          analysis_prompt,
          system_prompt: SCRIBE_SYSTEM_PROMPT,
          output_schema: EXTRACTED_PATTERNS_JSON_SCHEMA.schema,
        };

        return {
          content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }],
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return {
          content: [{ type: 'text' as const, text: message }],
          isError: true,
        };
      }
    },
  );
}

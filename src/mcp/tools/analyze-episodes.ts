/**
 * MCP tool for triggering Scribe episode analysis.
 *
 * Registers the analyze_episodes tool that invokes the Scribe pipeline
 * to extract patterns from unprocessed episodes.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import { analyzeEpisodes } from '../../scribe/index.js';
import type { EpisodeStore, PlaybookStore } from '../../storage/types.js';

/**
 * Register the analyze_episodes MCP tool on the server.
 *
 * @param server - MCP server instance
 * @param episodeStore - Store for reading episodes
 * @param playbookStore - Store for writing patterns
 * @param db - Database handle for scribe_runs tracking (null if no DB)
 */
export function registerAnalyzeEpisodesTool(
  server: McpServer,
  episodeStore: EpisodeStore,
  playbookStore: PlaybookStore,
  db: Database.Database | null,
): void {
  server.tool(
    'analyze_episodes',
    'Trigger the Scribe to analyze unprocessed episodes and extract patterns/anti-patterns into the playbook. Returns a summary of what was extracted. Requires ANTHROPIC_API_KEY environment variable.',
    {
      force: z.boolean().optional().default(false).describe(
        'If true, re-analyze all episodes (not just unprocessed ones)'
      ),
    },
    async ({ force }) => {
      if (!db) {
        return {
          content: [{ type: 'text' as const, text: 'No database found. Run some coding sessions first to generate episodes.' }],
          isError: true,
        };
      }

      try {
        const result = await analyzeEpisodes(episodeStore, playbookStore, db, { force });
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

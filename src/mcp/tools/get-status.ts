import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type Database from "better-sqlite3";
import type { EpisodeStore, PlaybookStore } from "../../storage/types.js";

/**
 * Register the get_status MCP tool on the server.
 *
 * Returns a dashboard-style overview of the learning system:
 * episode count, pattern counts (total/learned/pre-seeded),
 * learning mode, and recent scribe analysis runs.
 *
 * @param server - MCP server instance
 * @param store - Playbook store for reading patterns
 * @param episodeStore - Episode store for counting episodes
 * @param db - Database handle for scribe_runs (null if no DB)
 */
export function registerGetStatusTool(
  server: McpServer,
  store: PlaybookStore,
  episodeStore: EpisodeStore,
  db: Database.Database | null,
): void {
  server.tool(
    "get_status",
    "Get learning system status including episode count, pattern count, learning mode, and recent analysis history. Use this for the /bayesian:status dashboard.",
    {},
    async () => {
      // Episode count
      const episodeCount = episodeStore.count();

      // Pattern counts and learning status (same logic as query_playbook)
      const allPatterns = store.findRelevant({});
      const learnedCount = allPatterns.filter(
        p => (p.metadata?.source as string | undefined) !== 'pre-seeded'
      ).length;
      const preSeededCount = allPatterns.filter(
        p => (p.metadata?.source as string | undefined) === 'pre-seeded'
      ).length;

      const learningMode = learnedCount === 0 ? 'learning' : 'active';
      const learningMessage = learnedCount === 0
        ? 'System is in learning mode. Patterns shown are pre-seeded defaults, not yet validated for this project.'
        : `System has learned ${learnedCount} pattern(s) from your coding sessions.`;

      // Scribe runs from database
      interface ScribeRunRow {
        started_at: number;
        completed_at: number | null;
        episodes_processed: number;
        patterns_extracted: number;
        anti_patterns_extracted: number;
        status: string;
      }

      let scribeRuns: ScribeRunRow[] = [];
      if (db) {
        scribeRuns = db.prepare(
          'SELECT started_at, completed_at, episodes_processed, patterns_extracted, anti_patterns_extracted, status FROM scribe_runs ORDER BY started_at DESC LIMIT 3'
        ).all() as ScribeRunRow[];
      }

      const status = {
        episode_count: episodeCount,
        pattern_count: {
          total: allPatterns.length,
          learned: learnedCount,
          pre_seeded: preSeededCount,
        },
        learning_mode: learningMode,
        learning_message: learningMessage,
        scribe_runs: scribeRuns.map(row => ({
          started_at: row.started_at,
          completed_at: row.completed_at,
          episodes_processed: row.episodes_processed,
          patterns_extracted: row.patterns_extracted,
          anti_patterns_extracted: row.anti_patterns_extracted,
          status: row.status,
        })),
      };

      return {
        content: [{ type: "text" as const, text: JSON.stringify(status, null, 2) }],
      };
    }
  );
}

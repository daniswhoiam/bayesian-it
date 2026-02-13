import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { PlaybookStore } from "../../storage/types.js";

export function registerQueryPlaybookTool(server: McpServer, store: PlaybookStore): void {
  server.tool(
    "query_playbook",
    "Query learned patterns from the project playbook. Returns patterns with confidence levels, actionable rules, and evidence summaries. Use at session start with min_confidence='high' for an overview, or on-demand with context_type to get patterns relevant to your current task.",
    {
      context_type: z.string().optional().describe(
        "Filter by context type (e.g., 'testing', 'refactoring', 'debugging', 'error-handling')"
      ),
      pattern_type: z.enum(["pattern", "anti_pattern"]).optional().describe(
        "Filter by type: 'pattern' for best practices, 'anti_pattern' for things to avoid"
      ),
      min_confidence: z.enum(["very_high", "high", "medium", "low"]).optional().describe(
        "Minimum confidence level (inclusive of higher levels). Recommended: 'high' for session start"
      ),
      limit: z.number().optional().default(10).describe(
        "Maximum number of patterns to return (default: 10)"
      ),
    },
    async ({ context_type, pattern_type, min_confidence, limit }) => {
      const patterns = store.findRelevant({
        contextType: context_type,
        patternType: pattern_type,
        minConfidence: min_confidence,
        limit,
      });

      if (patterns.length === 0) {
        return {
          content: [{ type: "text" as const, text: "No patterns found matching the query." }],
        };
      }

      const formatted = patterns.map((p) => ({
        title: p.title,
        type: p.pattern_type,
        confidence: p.confidence,
        context: p.context_type,
        rule: p.rule,
        evidence: p.evidence_summary,
        observations: p.observation_count,
        success_rate: p.observation_count > 0
          ? `${Math.round((p.success_count / p.observation_count) * 100)}%`
          : "N/A",
      }));

      return {
        content: [{ type: "text" as const, text: JSON.stringify(formatted, null, 2) }],
      };
    }
  );
}

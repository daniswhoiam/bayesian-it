import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { PlaybookStore } from "../../storage/types.js";

export function registerQueryPlaybookTool(server: McpServer, store: PlaybookStore): void {
  server.tool(
    "query_playbook",
    "Query learned patterns from the project playbook. Returns patterns with confidence levels, causation assessments, actionable rules, and evidence summaries. Use at session start with min_confidence='high' for an overview, or on-demand with context_type to get patterns relevant to your current task. Patterns are filtered by default to exclude spurious correlations.",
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
      causation_filter: z.enum(["causal_only", "exclude_spurious", "all"]).optional()
        .default("exclude_spurious")
        .describe(
          "Filter by causation assessment: 'causal_only' returns only causal+likely_causal patterns, " +
          "'exclude_spurious' hides spurious patterns (default), 'all' returns everything including spurious"
        ),
      limit: z.number().optional().default(10).describe(
        "Maximum number of patterns to return (default: 10)"
      ),
    },
    async ({ context_type, pattern_type, min_confidence, causation_filter, limit }) => {
      const patterns = store.findRelevant({
        contextType: context_type,
        patternType: pattern_type,
        minConfidence: min_confidence,
        limit,
      });

      // Apply causation filter (Phase 7)
      let filtered = patterns;
      if (causation_filter === 'causal_only') {
        filtered = patterns.filter(p => {
          const label = p.metadata?.causation_label as string | undefined;
          return label === 'causal' || label === 'likely_causal';
        });
      } else if (causation_filter === 'exclude_spurious') {
        filtered = patterns.filter(p => {
          const label = p.metadata?.causation_label as string | undefined;
          return label !== 'spurious';
        });
      }
      // 'all' returns everything unfiltered

      if (filtered.length === 0) {
        return {
          content: [{ type: "text" as const, text: "No patterns found matching the query." }],
        };
      }

      const formatted = filtered.map((p) => ({
        title: p.title,
        type: p.pattern_type,
        confidence: p.confidence,
        context: p.context_type,
        causation: (p.metadata?.causation_label as string | undefined) ?? 'unassessed',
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

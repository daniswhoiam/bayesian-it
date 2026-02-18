import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { PlaybookStore } from "../../storage/types.js";

/**
 * Register the update_pattern MCP tool on the server.
 *
 * Allows updating metadata on an existing pattern (e.g., marking as
 * reviewed/approved/rejected). Merges new metadata keys into existing
 * metadata, preserving keys not included in the update.
 *
 * @param server - MCP server instance
 * @param store - Playbook store for reading/writing patterns
 */
export function registerUpdatePatternTool(server: McpServer, store: PlaybookStore): void {
  server.tool(
    "update_pattern",
    "Update metadata on a pattern (e.g., mark as reviewed/approved/rejected). Returns the updated pattern.",
    {
      id: z.string().describe("Pattern ID to update"),
      metadata_updates: z.record(z.string(), z.unknown()).describe(
        "Metadata key-value pairs to merge into the pattern's existing metadata"
      ),
    },
    async ({ id, metadata_updates }) => {
      const pattern = store.findById(id);
      if (!pattern) {
        return {
          content: [{ type: "text" as const, text: `Pattern not found: ${id}` }],
          isError: true,
        };
      }

      store.update(id, { metadata: { ...pattern.metadata, ...metadata_updates } });

      const updated = store.findById(id);
      return {
        content: [{ type: "text" as const, text: JSON.stringify(updated, null, 2) }],
      };
    }
  );
}

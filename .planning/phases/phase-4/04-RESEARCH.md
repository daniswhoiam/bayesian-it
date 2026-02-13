# Phase 4: MCP Server - Research

**Researched:** 2026-02-13
**Domain:** MCP server implementation, Claude Code integration, tool design
**Confidence:** HIGH

## Summary

Phase 4 exposes the existing PlaybookStore via an MCP server so Claude can query playbook patterns during coding sessions. The implementation is straightforward: create an MCP server using the official `@modelcontextprotocol/sdk` (v1.x), register a `query_playbook` tool that delegates to the existing `PlaybookStore.findRelevant()` method, connect via stdio transport, and configure the `.mcp.json` for project-scoped registration with Claude Code.

The existing storage layer is well-suited for this. `PlaybookStore.findRelevant()` already accepts a `PatternQuery` with `patternType`, `contextType`, `minConfidence`, and `limit` -- exactly the filter parameters the MCP tool needs. The MCP server's job is thin: validate input via Zod schemas, open the SQLite database in read-only mode, call the store, and format results for Claude.

**Primary recommendation:** Use `@modelcontextprotocol/sdk@^1.26.0` with the project's existing Zod v3. The v1.x SDK supports Zod 3.24+ and provides the `server.tool()` high-level API. Use stdio transport. Keep the MCP server as a thin adapter over the existing `PlaybookStore` -- no new storage logic needed.

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| @modelcontextprotocol/sdk | ^1.26.0 | MCP server implementation | Official TypeScript SDK, 25k+ npm dependents, production-ready v1.x. v2 expected Q1 2026 but v1 will receive fixes for 6+ months after |
| zod | ^3.24.0 (existing) | Schema validation for MCP tool inputs | Already in project at v3. SDK v1.x supports Zod 3.24+ via internal `zod/v4` compatibility shim |
| better-sqlite3 | ^12.0.0 (existing) | Database access | Already in project. MCP server opens DB in read-only mode |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| tsx | ^4.0.0 (existing, devDep) | Run MCP server during development | Dev mode: `.mcp.json` points to `tsx src/mcp/index.ts` |
| typescript | ^5.0.0 (existing, devDep) | Build MCP server for production | Production: `.mcp.json` points to `node dist/mcp/index.js` |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| @modelcontextprotocol/sdk v1.x | @modelcontextprotocol/sdk v2 (pre-alpha) | v2 reorganizes into `@modelcontextprotocol/server` + `@modelcontextprotocol/node` packages. Still pre-alpha, not production-ready. Stick with v1.x |
| stdio transport | Streamable HTTP transport | HTTP transport is for remote servers. Claude Code uses stdio for local project MCP servers |
| `server.tool()` (v1 high-level API) | `server.registerTool()` (v2 API, available in late v1.x) | `registerTool()` is the forward-looking API but `server.tool()` is documented and stable in v1. Either works; prefer `server.tool()` for v1 compatibility |

**Installation:**
```bash
npm install @modelcontextprotocol/sdk@^1.26.0
# zod, better-sqlite3, tsx, typescript already installed
```

## Architecture Patterns

### Recommended Project Structure
```
src/
  mcp/
    index.ts          # MCP server entry point (McpServer + transport)
    tools/
      query-playbook.ts  # query_playbook tool implementation
  storage/              # Existing - no changes needed
    index.ts
    playbook.ts
    types.ts
    schema.ts
    episodes.ts
```

### Pattern 1: Thin MCP Adapter Over Existing Store
**What:** The MCP server is a thin transport/serialization layer. All business logic lives in `PlaybookStore`. The MCP tool just validates input, calls the store, and formats output.

**When to use:** Always. The store already has `findRelevant(query: PatternQuery)` which handles filtering by type, context, minConfidence, and limit.

**Example:**
```typescript
// Source: Official MCP quickstart (https://modelcontextprotocol.io/docs/develop/build-server)
// adapted for this project's storage layer

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { createStorage, createPlaybookStore } from "../storage/index.js";

const server = new McpServer({
  name: "bayesian-playbook",
  version: "0.1.0",
});

// Open DB in read-only mode -- MCP server only reads patterns
const db = createStorage({ projectRoot: process.cwd(), readonly: true });
const store = createPlaybookStore(db);

server.tool(
  "query_playbook",
  "Query learned patterns from the project playbook. Returns patterns with confidence levels, rules, and evidence.",
  {
    context_type: z.string().optional().describe(
      "Filter by context type (e.g., 'testing', 'refactoring', 'debugging')"
    ),
    pattern_type: z.enum(["pattern", "anti_pattern"]).optional().describe(
      "Filter by pattern type: 'pattern' for best practices, 'anti_pattern' for things to avoid"
    ),
    min_confidence: z.enum(["very_high", "high", "medium", "low"]).optional().describe(
      "Minimum confidence level to return (inclusive of higher levels)"
    ),
    limit: z.number().optional().default(10).describe(
      "Maximum number of patterns to return"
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
        content: [{ type: "text", text: "No patterns found matching the query." }],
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
      content: [{ type: "text", text: JSON.stringify(formatted, null, 2) }],
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Bayesian playbook MCP server running on stdio");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
```

### Pattern 2: Read-Only Database Access
**What:** MCP server opens the database in read-only mode. It never writes to the playbook -- that is the Scribe's job (Phase 5+).

**When to use:** Always for this phase. Separation of concerns: MCP reads, Scribe writes.

**Example:**
```typescript
// Source: Existing createStorage API in src/storage/index.ts
const db = createStorage({ projectRoot: process.cwd(), readonly: true });
```

**Rationale:** The existing `createStorage()` already supports `readonly: true`. This opens the SQLite DB in read-only mode, skips schema initialization/migration, and skips .gitignore setup. WAL mode still enables concurrent read performance even if another process is writing.

### Pattern 3: Project-Scoped .mcp.json Registration
**What:** Register the MCP server in the project's `.mcp.json` file so Claude Code discovers it automatically when working in this project.

**When to use:** Always. Project scope means the server is available to all Claude Code sessions in this project.

**Example:**
```json
{
  "mcpServers": {
    "bayesian-playbook": {
      "command": "node",
      "args": ["dist/mcp/index.js"],
      "env": {}
    }
  }
}
```

For development, use tsx for hot-reloading:
```json
{
  "mcpServers": {
    "bayesian-playbook": {
      "command": "npx",
      "args": ["tsx", "src/mcp/index.ts"],
      "env": {}
    }
  }
}
```

**Security note:** Claude Code prompts users for approval before using project-scoped MCP servers from `.mcp.json`. This is expected behavior.

### Pattern 4: Session-Start Pattern Retrieval (PLAY-02)
**What:** Claude retrieves high-confidence patterns at session start by calling `query_playbook` with `min_confidence: "high"` and no other filters. This gives Claude a broad overview of project conventions.

**When to use:** At the beginning of a coding session. Claude can be instructed to do this via CLAUDE.md or system prompts.

**Example invocation by Claude:**
```
query_playbook({ min_confidence: "high", limit: 20 })
```

**Note:** The tool itself does not distinguish "session start" from "on-demand" queries. Both use the same `query_playbook` tool. The difference is in *when* and *how* Claude calls it, which is controlled by documentation/instructions, not code.

### Anti-Patterns to Avoid
- **Monolithic MCP server file:** Do not put tool registration, business logic, and transport setup in a single file. Separate tools into their own modules for testability.
- **console.log() in stdio servers:** Never use `console.log()` in stdio-based MCP servers. It writes to stdout and corrupts JSON-RPC messages. Use `console.error()` instead.
- **Writing to the database from the MCP server:** The MCP server should be read-only. Writes come from hooks (episodes) and the scribe (patterns).
- **Custom JSON-RPC implementation:** Never hand-roll the MCP protocol. The SDK handles all transport/serialization.
- **Blocking synchronous operations in tool handlers:** While better-sqlite3 is synchronous, the tool handler is async. Keep operations fast. The prepared statements in PlaybookStore already ensure this.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| MCP protocol/transport | Custom JSON-RPC over stdio | @modelcontextprotocol/sdk | Protocol is complex (initialization, capability negotiation, session management). SDK handles it all |
| Schema validation for tool inputs | Manual parameter checking | Zod schemas in `server.tool()` | SDK validates inputs automatically using the Zod schemas you provide |
| Database connection management | Custom connection pooling | `createStorage({ readonly: true })` | Existing function handles directory setup, WAL mode, schema init. Just pass `readonly: true` |
| Tool discovery/registration | Custom tool metadata format | `server.tool(name, description, schema, handler)` | SDK generates JSON Schema from Zod schemas and handles `tools/list` requests |

**Key insight:** The MCP SDK and the existing storage layer do all the heavy lifting. The MCP server code itself should be under 100 lines.

## Common Pitfalls

### Pitfall 1: console.log() Corrupts Stdio Transport
**What goes wrong:** Any `console.log()` call writes to stdout, which is the same stream used for JSON-RPC messages. This corrupts the protocol and causes connection failures.
**Why it happens:** Habit from regular Node.js development. Easy to forget during debugging.
**How to avoid:** Use `console.error()` exclusively in stdio-based MCP servers. Lint for `console.log` in the mcp/ directory. Consider a logger that writes to stderr.
**Warning signs:** MCP server connects but tools never appear; "invalid JSON" errors in Claude Code logs at `~/Library/Logs/Claude/mcp-server-bayesian-playbook.log`.

### Pitfall 2: Database Not Found at Runtime
**What goes wrong:** MCP server starts but `createStorage()` fails because `.bayesian/episodes.db` does not exist yet (no episodes captured).
**Why it happens:** The MCP server starts before any episodes or patterns have been written. `createStorage({ readonly: true })` does not create the directory or database file.
**How to avoid:** Check for database existence before opening. Return an empty result set when the database does not exist, rather than throwing. Alternatively, use `createStorage({ readonly: false })` to ensure the DB/tables are created (but never write to patterns from the MCP server).
**Warning signs:** "SQLITE_CANTOPEN" errors on server startup.

### Pitfall 3: Stale .mcp.json Pointing to Wrong Path
**What goes wrong:** `.mcp.json` points to `dist/mcp/index.js` but the project was not built, or the built output is outdated.
**Why it happens:** Development vs. production configuration mismatch.
**How to avoid:** Use `tsx` for development (no build needed). Add `npm run build` to CI/deployment. Document the two modes in README.
**Warning signs:** MCP server fails to start with "module not found" errors.

### Pitfall 4: Tool Description Too Vague for Claude
**What goes wrong:** Claude does not know when to call `query_playbook` because the tool description is generic.
**Why it happens:** Tool descriptions are literally the UI for AI agents. A vague description means Claude will not invoke the tool at the right time.
**How to avoid:** Write tool descriptions as instructions to Claude. Include: when to use the tool, what arguments to provide, what to expect back. The description is limited but the parameter descriptions add context.
**Warning signs:** Claude never calls the tool, or calls it with wrong parameters.

### Pitfall 5: Zod v3 vs v4 Import Confusion
**What goes wrong:** Importing from `zod/v4` instead of `zod` when using Zod v3, or vice versa.
**Why it happens:** The MCP SDK documentation shows v2 examples that import from `zod/v4`. This project uses Zod v3.
**How to avoid:** Always import from `zod` (not `zod/v4`) in this project. The SDK v1.x handles the compatibility internally. The `server.tool()` API in v1.x accepts raw Zod v3 shapes (no `z.object()` wrapper needed for the input schema parameter).
**Warning signs:** TypeScript errors about incompatible Zod types; runtime errors about `zod/v4` not found.

## Code Examples

Verified patterns from official sources:

### MCP Server Entry Point (v1.x)
```typescript
// Source: Official MCP quickstart (https://modelcontextprotocol.io/docs/develop/build-server)
// Import paths verified for @modelcontextprotocol/sdk v1.26.x

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({
  name: "bayesian-playbook",
  version: "0.1.0",
});

// Register tools here...

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Server running on stdio");
}

main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});
```

### Tool Registration with Zod v3 (v1.x API)
```typescript
// Source: Official MCP quickstart TypeScript example
// v1.x server.tool() accepts raw Zod shape (not wrapped in z.object())

server.tool(
  "query_playbook",                    // tool name
  "Query learned patterns...",         // description (string)
  {                                    // input schema (raw Zod shape)
    context_type: z.string().optional().describe("Filter by context type"),
    min_confidence: z.enum(["very_high", "high", "medium", "low"]).optional(),
    limit: z.number().optional().default(10),
  },
  async ({ context_type, min_confidence, limit }) => {  // handler
    // ... call PlaybookStore ...
    return {
      content: [{ type: "text", text: JSON.stringify(results) }],
    };
  }
);
```

### Testing MCP Server with InMemoryTransport
```typescript
// Source: MCP SDK InMemoryTransport (v1.x branch)
// Import path: @modelcontextprotocol/sdk/inMemory.js

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, it, expect, beforeEach } from "vitest";

describe("query_playbook tool", () => {
  let server: McpServer;
  let client: Client;

  beforeEach(async () => {
    server = new McpServer({ name: "test", version: "0.1.0" });
    // Register tools on server...

    client = new Client({ name: "test-client", version: "0.1.0" });

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);
  });

  it("returns patterns matching query", async () => {
    const result = await client.callTool({
      name: "query_playbook",
      arguments: { min_confidence: "high", limit: 5 },
    });

    expect(result.content).toBeDefined();
    // Assert on returned patterns...
  });
});
```

### .mcp.json Configuration
```json
// Source: Claude Code MCP docs (https://code.claude.com/docs/en/mcp)
// Project-scoped configuration

{
  "mcpServers": {
    "bayesian-playbook": {
      "command": "node",
      "args": ["dist/mcp/index.js"]
    }
  }
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `@modelcontextprotocol/sdk` single package | Split into `@modelcontextprotocol/server` + `@modelcontextprotocol/client` + `@modelcontextprotocol/node` | v2 (pre-alpha, Q1 2026) | Use v1.x single package for now. Migration will only change import paths |
| `server.tool(name, schema, handler)` | `server.registerTool(name, config, handler)` | v2 (pre-alpha) | Both work in late v1.x. Use `server.tool()` for simplicity in v1 |
| Raw Zod shapes for inputSchema | Full `z.object()` wrapper required | v2 (pre-alpha) | v1 accepts raw shapes. When migrating to v2, wrap schemas with `z.object()` |
| SSE transport for remote servers | Streamable HTTP (recommended) | 2025 | Does not affect us -- we use stdio (local) |

**Deprecated/outdated:**
- `StreamableHTTPServerTransport` import path changed in v2 to `NodeStreamableHTTPServerTransport` from `@modelcontextprotocol/node`. Does not affect us (we use stdio).
- SSE transport is deprecated in favor of Streamable HTTP for remote servers. Does not affect us (we use stdio).

## Open Questions

1. **InMemoryTransport import path in v1.x**
   - What we know: The file exists at `src/inMemory.ts` in the v1.x branch. The import is likely `@modelcontextprotocol/sdk/inMemory.js`.
   - What's unclear: The exact subpath export may vary. Need to verify at implementation time by checking the SDK's `package.json` exports field.
   - Recommendation: Try `@modelcontextprotocol/sdk/inMemory.js` first. If it fails, check the package exports or use `@modelcontextprotocol/sdk` root import.

2. **Database existence on first run**
   - What we know: If no episodes have been captured yet, `.bayesian/episodes.db` may not exist.
   - What's unclear: Should the MCP server create an empty database, or should it gracefully return empty results?
   - Recommendation: Use `createStorage({ readonly: false })` to ensure DB exists with empty tables, or check `existsSync()` and handle gracefully. The latter is cleaner since the MCP server should not create storage artifacts.

3. **Tool output format -- JSON vs prose**
   - What we know: Claude can parse both JSON and prose. JSON is more structured but takes more tokens. Prose is natural but harder to parse programmatically.
   - What's unclear: Which format Claude works best with for pattern retrieval.
   - Recommendation: Use JSON format for now (structured, parseable). Can iterate to a more compact format later based on testing.

## Sources

### Primary (HIGH confidence)
- [MCP TypeScript SDK v1.x](https://github.com/modelcontextprotocol/typescript-sdk/tree/v1.x) - SDK source, import paths, API surface
- [Official MCP Build Server Quickstart](https://modelcontextprotocol.io/docs/develop/build-server) - TypeScript server example with exact import paths: `@modelcontextprotocol/sdk/server/mcp.js`, `@modelcontextprotocol/sdk/server/stdio.js`
- [Claude Code MCP Docs](https://code.claude.com/docs/en/mcp) - `.mcp.json` format, scopes (local/project/user), env var expansion, security model, plugin MCP servers
- [Context7: /modelcontextprotocol/typescript-sdk](https://context7.com/modelcontextprotocol/typescript-sdk) - McpServer constructor, `server.tool()` API, `server.registerTool()` API, Zod schema requirements
- [@modelcontextprotocol/sdk npm](https://www.npmjs.com/package/@modelcontextprotocol/sdk) - v1.26.0 latest, zod peer dependency, 25k+ dependents

### Secondary (MEDIUM confidence)
- [MCP Tool Description Best Practices](https://www.philschmid.de/mcp-best-practices) - Tool design principles, description writing guidance
- [MCP E2E Testing Example](https://github.com/mkusaka/mcp-server-e2e-testing-example) - InMemoryTransport testing pattern with vitest
- [MCP SDK InMemoryTransport](https://github.com/modelcontextprotocol/typescript-sdk/blob/v1.x/src/inMemory.ts) - `createLinkedPair()` for testing

### Tertiary (LOW confidence)
- [MCP SDK Zod compatibility discussion](https://github.com/modelcontextprotocol/typescript-sdk/issues/555) - Zod v3.25+ works with SDK v1.x via internal compatibility

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - Official SDK, verified import paths from quickstart, existing project dependencies
- Architecture: HIGH - MCP server is a thin adapter; PlaybookStore already has the query API; `.mcp.json` format is well-documented
- Pitfalls: HIGH - Stdio logging pitfall is documented in official quickstart; DB existence is verifiable from code; Zod version confirmed compatible

**Research date:** 2026-02-13
**Valid until:** 2026-03-13 (stable domain; SDK v1.x has long support window)

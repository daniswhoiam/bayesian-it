# Stack Research

**Domain:** Claude Code Plugin (Bayesian Learning System for Agentic Coding)
**Researched:** 2026-02-13
**Confidence:** MEDIUM-HIGH

## Executive Summary

Building a Claude Code plugin for Bayesian learning requires integrating with the Claude Code plugin system (hooks, MCP servers, skills) while managing local per-project storage for episode capture and playbook generation. The stack centers on TypeScript/Node.js with the MCP TypeScript SDK for tool exposure, Claude Agent SDK for LLM analysis, and file-based storage for project-local data.

## Recommended Stack

### Core Technologies

| Technology | Version | Purpose | Why Recommended | Confidence |
|------------|---------|---------|-----------------|------------|
| Node.js | 22 LTS | Runtime | Required by Claude Code plugin system. LTS version ensures stability and matches Claude Code's requirements | HIGH |
| TypeScript | 5.5+ | Type safety | Required for MCP SDK (uses `zod/v4`). The Agent SDK requires TypeScript 5.2+ for `await using` syntax | HIGH |
| @modelcontextprotocol/sdk | 1.26.x | MCP server implementation | Official SDK for building MCP servers that integrate with Claude Code. v1.x is production-ready; v2 expected Q1 2026 | HIGH |
| @anthropic-ai/claude-agent-sdk | 0.2.x | LLM analysis | Official SDK for programmatic Claude interactions. Enables pattern extraction and playbook generation via LLM | HIGH |
| Zod | 4.x | Schema validation | Required peer dependency for MCP SDK. v4 offers 14x faster parsing and 2x smaller bundle | HIGH |

### Supporting Libraries

| Library | Version | Purpose | When to Use | Confidence |
|---------|---------|---------|-------------|------------|
| tsx | latest | TypeScript execution | Development and hook scripts. Runs TypeScript directly without compilation step | HIGH |
| better-sqlite3 | 11.x | Local data storage | Per-project episode storage. Synchronous API is ideal for hook scripts that need fast, reliable writes | MEDIUM |
| @types/better-sqlite3 | latest | TypeScript types | Required for better-sqlite3 TypeScript support | MEDIUM |
| lowdb | 7.x | JSON file storage | Simpler alternative to SQLite for small datasets (<50MB). Good for playbook documents | MEDIUM |
| commander | 12.x | CLI tooling | If building standalone CLI commands outside the plugin system | MEDIUM |
| jq (system) | n/a | JSON parsing in hooks | Claude Code hooks receive JSON via stdin; jq is the standard tool for parsing in bash scripts | HIGH |

### Development Tools

| Tool | Purpose | Notes |
|------|---------|-------|
| tsconfig @tsconfig/node22 | Base TypeScript config | Extends the official Node 22 base configuration |
| vitest | Testing | Fast TypeScript-native testing; aligns with modern Node.js ecosystem |
| eslint + @typescript-eslint | Linting | Standard TypeScript linting setup |
| prettier | Formatting | Code formatting consistency |

## Installation

```bash
# Core dependencies
npm install @modelcontextprotocol/sdk@^1.26.0 zod@^4.0.0

# Claude Agent SDK (for LLM-powered analysis)
npm install @anthropic-ai/claude-agent-sdk@^0.2.0

# Storage (choose one or both based on needs)
npm install better-sqlite3  # For episode data
npm install lowdb           # For playbook documents

# Dev dependencies
npm install -D typescript@^5.5.0 tsx @types/node @types/better-sqlite3
npm install -D vitest eslint @typescript-eslint/eslint-plugin @typescript-eslint/parser prettier
npm install -D @tsconfig/node22
```

## Plugin Architecture Requirements

### Claude Code Plugin Structure

Based on official Claude Code documentation, your plugin must follow this structure:

```
bayesian-it/
  .claude-plugin/
    plugin.json          # Plugin manifest (name, version, description)
  commands/              # Slash commands (/bayesian:analyze, etc.)
    analyze.md
    capture.md
  agents/                # Subagents for specialized tasks
    pattern-extractor.md
  skills/                # Skills for Claude to invoke automatically
    episode-capture/
      SKILL.md
  hooks/
    hooks.json           # Hook configuration
    capture-episode.ts   # PostToolUse hook for automatic capture
  .mcp.json              # MCP server configuration
  src/
    mcp-server/          # MCP server implementation
      index.ts
      tools/
        query-episodes.ts
        update-playbook.ts
    storage/
      episodes.ts        # SQLite episode storage
      playbook.ts        # Playbook document management
```

### Key Integration Points

**Hooks (Automatic Episode Capture):**
- `PostToolUse` hook captures tool execution for episode data
- `Stop` hook can trigger pattern analysis at session end
- Hooks receive JSON on stdin; use TypeScript scripts or bash with jq

**MCP Server (Query & Analysis Tools):**
- Expose tools like `query_episodes`, `analyze_patterns`, `update_playbook`
- Use stdio transport (standard for Claude Code MCP integration)
- Define tools with Zod schemas using MCP SDK's `tool()` helper

**Skills (Proactive Behavior):**
- Skills tell Claude when and how to use your plugin automatically
- Example: "When the user starts a new feature, check the playbook for relevant patterns"

### MCP Server Implementation Pattern

```typescript
// src/mcp-server/index.ts
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const server = new McpServer({
  name: "bayesian-learning",
  version: "1.0.0"
});

// Define a tool with Zod schema
server.tool(
  "query_episodes",
  "Query past coding episodes for patterns",
  {
    query: z.string().describe("Search query for episodes"),
    limit: z.number().optional().default(10)
  },
  async ({ query, limit }) => {
    // Implementation
    return { content: [{ type: "text", text: JSON.stringify(results) }] };
  }
);

// Connect via stdio transport
const transport = new StdioServerTransport();
await server.connect(transport);
```

### Hook Implementation Pattern

```typescript
// hooks/capture-episode.ts
#!/usr/bin/env tsx

import { readFileSync } from 'fs';

interface HookInput {
  session_id: string;
  hook_event_name: string;
  tool_name: string;
  tool_input: Record<string, unknown>;
  tool_response: unknown;
}

const input: HookInput = JSON.parse(readFileSync('/dev/stdin', 'utf-8'));

// Capture episode data
if (input.hook_event_name === 'PostToolUse') {
  await captureEpisode({
    session_id: input.session_id,
    tool_name: input.tool_name,
    input: input.tool_input,
    output: input.tool_response,
    timestamp: Date.now()
  });
}

// Exit 0 to allow tool execution to continue
process.exit(0);
```

## Storage Recommendations

### Episode Storage: SQLite via better-sqlite3

Episodes are structured, queryable data that grows over time. SQLite provides:
- ACID guarantees for safe concurrent writes from hooks
- SQL queries for pattern analysis
- Per-project isolation via separate `.db` files

```typescript
// src/storage/episodes.ts
import Database from 'better-sqlite3';

const db = new Database('.claude/bayesian/episodes.db');

db.exec(`
  CREATE TABLE IF NOT EXISTS episodes (
    id INTEGER PRIMARY KEY,
    session_id TEXT NOT NULL,
    timestamp INTEGER NOT NULL,
    tool_name TEXT NOT NULL,
    input JSON,
    output JSON,
    context JSON
  );
  CREATE INDEX IF NOT EXISTS idx_session ON episodes(session_id);
  CREATE INDEX IF NOT EXISTS idx_timestamp ON episodes(timestamp);
`);
```

### Playbook Storage: Markdown Files

Playbooks are human-readable documents that should be version-controlled:
- Store as `.claude/bayesian/playbook.md` (or similar)
- Markdown format enables Claude to read/write naturally
- Can use lowdb for structured metadata alongside markdown content

## Alternatives Considered

| Recommended | Alternative | When to Use Alternative |
|-------------|-------------|-------------------------|
| better-sqlite3 | Node.js native node:sqlite | When targeting Node.js 24+ only and want zero native dependencies |
| better-sqlite3 | lowdb | For simpler use cases with <50MB data and no complex queries |
| tsx | ts-node | When you need full TypeScript compilation (tsx is faster for scripts) |
| Zod 4.x | Zod 3.x | If you have existing Zod 3 schemas; SDK supports 3.25+ but prefers v4 |
| MCP SDK 1.x | MCP SDK 2.x | Wait for 2.x when it reaches stable (Q1 2026); 1.x is production-ready now |

## What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| ts-node for hooks | Slow startup time; hooks should be fast | tsx (uses esbuild) |
| JSON files for episode data | No ACID guarantees, concurrent write issues | SQLite via better-sqlite3 |
| node-sqlite3 (async) | Callback-based API is awkward for hooks | better-sqlite3 (sync) |
| Custom MCP implementation | Protocol is complex; SDK handles transport/serialization | @modelcontextprotocol/sdk |
| Direct Anthropic API calls | Missing tool management, permissions, context handling | @anthropic-ai/claude-agent-sdk |
| CommonJS modules | MCP SDK uses ES modules; mixing causes issues | ES modules throughout |

## Stack Patterns by Variant

**If building hooks only (no MCP server):**
- Use bash + jq for simple hooks
- Use tsx scripts for complex TypeScript hooks
- Storage can be simpler (lowdb or even append-only JSON logs)

**If building MCP server only (no hooks):**
- Focus on MCP SDK patterns
- Can use async storage since no hook time constraints
- Good for query/analysis tools without automatic capture

**If building full plugin (recommended):**
- Hooks for automatic episode capture
- MCP server for query tools and analysis
- Skills/agents for proactive playbook integration
- SQLite for episode storage, Markdown for playbook

## Version Compatibility

| Package A | Compatible With | Notes |
|-----------|-----------------|-------|
| @modelcontextprotocol/sdk@1.26.x | zod@^4.0.0 or zod@^3.25.0 | SDK imports from zod/v4 internally |
| @modelcontextprotocol/sdk@1.26.x | TypeScript@^5.5.0 | Required for proper type inference |
| @anthropic-ai/claude-agent-sdk@0.2.x | TypeScript@^5.2.0 | Required for `await using` syntax |
| better-sqlite3@11.x | Node.js@^18.0.0 | Prebuilt binaries for LTS versions |
| tsx | TypeScript@^5.0.0 | Uses esbuild for fast execution |

## Configuration Files

### tsconfig.json (Recommended)

```json
{
  "extends": "@tsconfig/node22/tsconfig.json",
  "compilerOptions": {
    "outDir": "./dist",
    "rootDir": "./src",
    "declaration": true,
    "strict": true,
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "module": "ESNext",
    "target": "ES2022"
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules", "dist"]
}
```

### package.json (Key Fields)

```json
{
  "type": "module",
  "engines": {
    "node": ">=22.0.0"
  },
  "scripts": {
    "build": "tsc",
    "dev": "tsx watch src/mcp-server/index.ts",
    "test": "vitest"
  }
}
```

### .mcp.json (Plugin MCP Configuration)

```json
{
  "mcpServers": {
    "bayesian-learning": {
      "type": "stdio",
      "command": "tsx",
      "args": ["src/mcp-server/index.ts"]
    }
  }
}
```

## Sources

### Official Documentation (HIGH confidence)
- [Claude Code Plugins](https://code.claude.com/docs/en/plugins) - Plugin structure and manifest
- [Claude Code Hooks Reference](https://code.claude.com/docs/en/hooks) - Hook events, JSON formats, decision control
- [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) - v1.26.0, 11.5k stars, last updated Feb 12, 2026
- [Claude Agent SDK TypeScript](https://github.com/anthropics/claude-agent-sdk-typescript) - v0.2.39, official docs
- [Agent SDK Reference](https://platform.claude.com/docs/en/agent-sdk/typescript) - Full API documentation

### Verified Sources (MEDIUM confidence)
- [Zod v4 Release](https://www.infoq.com/news/2025/08/zod-v4-available/) - Performance improvements, new features
- [better-sqlite3 GitHub](https://github.com/WiseLibs/better-sqlite3) - Fastest SQLite for Node.js

### Community Sources (LOW confidence - verify before use)
- [Awesome Claude Code Plugins](https://github.com/ccplugins/awesome-claude-code-plugins) - Plugin patterns and examples
- Various Medium articles on MCP server development

---
*Stack research for: Bayesian Learning System Claude Code Plugin*
*Researched: 2026-02-13*

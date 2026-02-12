# Architecture Research

**Domain:** Claude Code plugin with Bayesian learning system
**Researched:** 2026-02-13
**Confidence:** MEDIUM (based on official docs for Claude Code/MCP, LOW for learning system patterns)

## System Overview

```
+-------------------------------------------------------------------------+
|                        Claude Code Host                                  |
|  (manages hooks, MCP connections, session lifecycle)                    |
+-------------------------------------------------------------------------+
         |                    |                    |
         | hooks              | MCP                | plugin loader
         v                    v                    v
+------------------+  +------------------+  +------------------+
|   Hook System    |  |   MCP Server     |  |  Plugin Config   |
| (episode capture)|  |(playbook queries)|  | (.claude-plugin) |
+------------------+  +------------------+  +------------------+
         |                    |
         | writes             | reads
         v                    v
+-------------------------------------------------------------------------+
|                        Storage Layer                                     |
|  +------------------+  +------------------+  +------------------+        |
|  |    Episodes      |  |    Playbook      |  |   Session Log    |       |
|  |   (raw events)   |  | (patterns/rules) |  |  (transcript)    |       |
|  +------------------+  +------------------+  +------------------+        |
+-------------------------------------------------------------------------+
         ^                    ^
         | reads              | writes
         |                    |
+-------------------------------------------------------------------------+
|                        Scribe Process                                    |
|  (pattern analysis, playbook generation, background processing)         |
+-------------------------------------------------------------------------+
         ^
         |
+------------------+
| Workflow Adapter |
| (GSD, custom)    |
+------------------+
```

## Component Responsibilities

| Component | Responsibility | Typical Implementation |
|-----------|----------------|------------------------|
| **Hook System** | Captures Claude Code events (tool use, prompts, stops) and writes episode data | Shell scripts or Node.js via `hooks/hooks.json`, receives JSON stdin |
| **MCP Server** | Exposes playbook data to Claude via tools/resources, handles queries | TypeScript with `@modelcontextprotocol/server`, stdio transport |
| **Storage Layer** | Persists episodes (append-only) and playbook (versioned JSON) | File-based JSON per project in `.bayesian/` directory |
| **Scribe Process** | Analyzes episodes, extracts patterns, updates playbook | Background Node.js process, triggered by hooks or scheduled |
| **Workflow Adapter** | Translates workflow-specific events into standard episode format | TypeScript interfaces, plugin-specific implementations |
| **Plugin Config** | Defines plugin metadata, hook registration, MCP server config | `.claude-plugin/plugin.json`, `.mcp.json`, `hooks/hooks.json` |

## Recommended Project Structure

```
bayesian-it/
+-- .claude-plugin/
|   +-- plugin.json           # Plugin metadata (name, version, description)
+-- hooks/
|   +-- hooks.json            # Hook event registrations
|   +-- capture-episode.cjs   # Episode capture script (PostToolUse, Stop)
|   +-- session-init.cjs      # Session initialization hook
+-- mcp-server/
|   +-- index.ts              # MCP server entry point
|   +-- tools/                # MCP tool implementations
|   |   +-- query-playbook.ts # Query patterns from playbook
|   |   +-- get-context.ts    # Get relevant context for current task
|   +-- resources/            # MCP resource implementations
|   |   +-- playbook.ts       # Expose playbook as resource
+-- scribe/
|   +-- index.ts              # Scribe process entry point
|   +-- analyzers/            # Pattern analysis implementations
|   |   +-- episode-parser.ts # Parse raw episodes
|   |   +-- pattern-extractor.ts # Extract patterns from episodes
|   |   +-- playbook-updater.ts  # Update playbook with new patterns
|   +-- types/                # Shared type definitions
+-- adapters/
|   +-- interface.ts          # Workflow adapter interface
|   +-- gsd-adapter.ts        # GSD workflow adapter
|   +-- base-adapter.ts       # Default adapter (no workflow)
+-- storage/
|   +-- index.ts              # Storage abstraction
|   +-- file-store.ts         # File-based JSON storage
|   +-- types.ts              # Episode, Playbook, Pattern types
+-- scripts/
|   +-- install.js            # Post-install setup
|   +-- build.js              # Build script
+-- package.json
+-- tsconfig.json
+-- README.md
```

### Structure Rationale

- **hooks/:** Separate from MCP server because hooks run as standalone processes invoked by Claude Code. Uses `.cjs` for Node.js compatibility without build step.
- **mcp-server/:** Standard MCP server structure with tools and resources separated. Tools for actions, resources for data exposure.
- **scribe/:** Background processing is decoupled from real-time hook execution to avoid blocking Claude. Analyzers are modular for extensibility.
- **adapters/:** Workflow-specific logic isolated behind interface. GSD adapter is first-class, but system works without any workflow.
- **storage/:** Abstraction layer allows future migration from file-based to SQLite or other backends.

## Architectural Patterns

### Pattern 1: Event Sourcing for Episodes

**What:** Store all Claude Code events as immutable episode records. Never modify past episodes; append new ones.

**When to use:** Always for episode storage. Enables replay, debugging, and pattern analysis over time.

**Trade-offs:**
- Pros: Complete audit trail, easy to analyze, no data loss
- Cons: Storage grows over time, need periodic compaction for old projects

**Example:**
```typescript
// Episode structure
interface Episode {
  id: string;
  timestamp: string;
  sessionId: string;
  eventType: 'tool_use' | 'prompt' | 'stop' | 'error';
  toolName?: string;
  toolInput?: Record<string, unknown>;
  toolOutput?: unknown;
  context: {
    workflowPhase?: string;    // From adapter
    workflowStep?: string;     // From adapter
    projectPath: string;
  };
  metadata: {
    success: boolean;
    duration?: number;
    model?: string;
  };
}

// Append-only write
async function recordEpisode(episode: Episode): Promise<void> {
  const episodePath = getEpisodePath(episode.sessionId);
  await fs.appendFile(episodePath, JSON.stringify(episode) + '\n');
}
```

### Pattern 2: MCP Server with Lazy Loading

**What:** MCP server loads playbook data on-demand rather than at startup. Playbook is cached in memory with file-watching for updates.

**When to use:** When playbook can grow large or when multiple projects are active.

**Trade-offs:**
- Pros: Fast startup, memory efficient, responds to external playbook updates
- Cons: First query slightly slower, need to handle cache invalidation

**Example:**
```typescript
import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';

const server = new McpServer({
  name: 'bayesian-playbook',
  version: '1.0.0',
});

let playbookCache: Playbook | null = null;

server.tool(
  'query_playbook',
  'Query the learned playbook for relevant patterns',
  {
    query: z.string().describe('Search query for patterns'),
    limit: z.number().optional().describe('Max results'),
  },
  async ({ query, limit = 5 }) => {
    const playbook = await loadPlaybook(); // Uses cache
    const results = searchPatterns(playbook, query, limit);
    return { content: [{ type: 'text', text: JSON.stringify(results) }] };
  }
);
```

### Pattern 3: Workflow Adapter Interface

**What:** Define a standard interface that workflow systems (like GSD) implement to provide context to the Bayesian system.

**When to use:** Always. Even without a workflow, use a base adapter that returns minimal context.

**Trade-offs:**
- Pros: Decouples learning system from workflow specifics, easy to add new workflows
- Cons: Slight abstraction overhead, need to maintain adapter compatibility

**Example:**
```typescript
interface WorkflowAdapter {
  name: string;

  // Get current workflow context
  getContext(): Promise<WorkflowContext>;

  // Check if this adapter applies to current project
  isActive(): Promise<boolean>;

  // Parse workflow-specific markers from content
  parseMarkers(content: string): WorkflowMarker[];
}

interface WorkflowContext {
  workflowName: string;
  currentPhase?: string;
  currentStep?: string;
  projectName?: string;
  metadata?: Record<string, unknown>;
}

// GSD adapter implementation
class GsdAdapter implements WorkflowAdapter {
  name = 'gsd';

  async getContext(): Promise<WorkflowContext> {
    const statePath = path.join(process.cwd(), '.planning/state.md');
    if (!await fs.pathExists(statePath)) {
      return { workflowName: 'gsd' };
    }
    const state = await parseStateFile(statePath);
    return {
      workflowName: 'gsd',
      currentPhase: state.phase,
      currentStep: state.step,
      projectName: state.project,
    };
  }

  async isActive(): Promise<boolean> {
    return fs.pathExists(path.join(process.cwd(), '.planning'));
  }

  parseMarkers(content: string): WorkflowMarker[] {
    // Parse GSD-specific markers like phase numbers, checkpoints
    return extractGsdMarkers(content);
  }
}
```

## Data Flow

### Episode Capture Flow

```
Claude Code triggers hook (PostToolUse, Stop, etc.)
    |
    v
Hook receives JSON on stdin
    |
    v
Hook script parses event data
    |
    v
Workflow adapter adds context (if active)
    |
    v
Episode written to .bayesian/episodes/<session>.jsonl
    |
    v
(async) Scribe notified of new episode
```

### Playbook Query Flow

```
Claude invokes MCP tool (query_playbook)
    |
    v
MCP server receives query
    |
    v
Load playbook from .bayesian/playbook.json (cached)
    |
    v
Search patterns matching query
    |
    v
Return relevant patterns with confidence scores
    |
    v
Claude incorporates patterns into response
```

### Scribe Analysis Flow

```
Scribe triggered (by hook, schedule, or manual)
    |
    v
Load unprocessed episodes since last analysis
    |
    v
Parse episodes, extract tool sequences
    |
    v
Identify recurring patterns (Bayesian update)
    |
    v
Update playbook.json with new/refined patterns
    |
    v
Mark episodes as processed
```

### Key Data Flows

1. **Episode Capture:** Hook (JSON stdin) -> Episode Parser -> Storage (JSONL append)
2. **Playbook Query:** MCP Tool Call -> Cache Check -> File Load -> Pattern Search -> Response
3. **Pattern Learning:** Episodes -> Scribe Analyzer -> Playbook Update -> Cache Invalidate

## Scaling Considerations

| Scale | Architecture Adjustments |
|-------|--------------------------|
| Single user, 1-5 projects | File-based JSON in `.bayesian/` per project. No changes needed. |
| Single user, 10+ projects | Consider SQLite for episode storage (node:sqlite). Shared playbook index across projects. |
| Team (shared learnings) | Centralized playbook server. Episode sync. Out of scope for MVP. |

### Scaling Priorities

1. **First bottleneck:** Episode file size. Mitigate with NDJSON streaming reads and periodic archival of old episodes.
2. **Second bottleneck:** Playbook search performance. Mitigate with simple indexing or embedding-based search.

## Anti-Patterns

### Anti-Pattern 1: Synchronous Analysis in Hooks

**What people do:** Run pattern analysis directly in PostToolUse hooks.

**Why it's wrong:** Hooks block Claude Code execution. Analysis can be slow for large episode sets, causing noticeable delays.

**Do this instead:** Hooks only write episodes. Trigger async analysis via separate process or mark episodes for later processing.

### Anti-Pattern 2: Coupling Storage to Specific Format

**What people do:** Access JSON files directly throughout codebase without abstraction.

**Why it's wrong:** Makes it impossible to change storage backend (e.g., to SQLite) without rewriting everything.

**Do this instead:** Use storage abstraction layer. All reads/writes go through Storage interface.

### Anti-Pattern 3: Monolithic MCP Server

**What people do:** Put all logic in single MCP server file with no separation.

**Why it's wrong:** Hard to test, hard to extend, poor maintainability.

**Do this instead:** Separate tools into individual files. Use dependency injection for storage/adapters.

### Anti-Pattern 4: Blocking Hook Scripts

**What people do:** Use synchronous fs operations in hook scripts.

**Why it's wrong:** Hooks run on every tool use. Sync I/O blocks the event loop and slows Claude Code.

**Do this instead:** Use async/await for all I/O. Keep hook scripts minimal - write episode and exit.

## Integration Points

### External Services

| Service | Integration Pattern | Notes |
|---------|---------------------|-------|
| Claude Code Host | Hooks (stdin JSON) + MCP (stdio) | Well-documented, stable API via hooks.json and .mcp.json |
| File System | Node.js fs module | Per-project storage in `.bayesian/` directory |
| GSD Workflow | Read `.planning/` files | Adapter reads state, doesn't modify GSD files |

### Internal Boundaries

| Boundary | Communication | Notes |
|----------|---------------|-------|
| Hooks <-> Storage | Direct file write (JSONL) | Hooks are short-lived processes; write and exit |
| MCP Server <-> Storage | Async file read (cached) | MCP server is long-running; uses in-memory cache |
| Scribe <-> Storage | Read episodes, write playbook | Scribe is background process; can take its time |
| Adapters <-> All | Interface calls | Adapters injected into hooks/scribe for context |

## Build Order Implications

Based on component dependencies, recommended build order:

1. **Phase 1: Storage + Types**
   - Define Episode, Playbook, Pattern types
   - Implement file-based storage layer
   - No external dependencies, foundation for everything else

2. **Phase 2: Basic Hooks**
   - Implement SessionStart, PostToolUse, Stop hooks
   - Write raw episodes to storage (no analysis yet)
   - Depends on: Storage layer

3. **Phase 3: MCP Server (Basic)**
   - Implement MCP server with single tool (query_playbook)
   - Start with hardcoded or manually-written playbook
   - Depends on: Storage layer

4. **Phase 4: Workflow Adapter Interface**
   - Define adapter interface
   - Implement base adapter (no-op)
   - Implement GSD adapter
   - Depends on: None (pure interface), but hooks use it

5. **Phase 5: Integrate Adapters into Hooks**
   - Hooks call active adapter to enrich episodes
   - Depends on: Hooks, Adapters

6. **Phase 6: Scribe (Analysis Engine)**
   - Implement episode parsing
   - Implement pattern extraction
   - Implement playbook updates
   - Depends on: Storage, Types (can be built in parallel with MCP)

7. **Phase 7: Integration + Testing**
   - End-to-end testing
   - MCP server uses live playbook from Scribe
   - Depends on: All components

```
Storage + Types (P1)
    |
    +-- Basic Hooks (P2)
    |       |
    |       +-- Integrate Adapters (P5) <-- Adapter Interface (P4)
    |
    +-- MCP Server (P3)
    |
    +-- Scribe (P6)
            |
            v
    Integration (P7)
```

## Sources

- [Claude Code Hooks Reference](https://code.claude.com/docs/en/hooks) - Official documentation on hook events, configuration, and JSON schemas (HIGH confidence)
- [Claude Code Plugins](https://code.claude.com/docs/en/plugins) - Official documentation on plugin structure and components (HIGH confidence)
- [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) - Official SDK for building MCP servers (HIGH confidence)
- [MCP SDKs Overview](https://modelcontextprotocol.io/docs/sdk) - Official MCP SDK documentation (HIGH confidence)
- [Lowdb](https://github.com/typicode/lowdb) - Reference for file-based JSON storage patterns (MEDIUM confidence)
- [AI Agent Architecture Patterns 2026](https://pub.towardsai.net/7-multi-agent-patterns-every-developer-needs-in-2026-and-how-to-pick-the-right-one-e8edcd99c96a) - Context for multi-agent patterns including episodic memory (MEDIUM confidence)
- [Adapter Pattern in TypeScript](https://refactoring.guru/design-patterns/adapter/typescript/example) - Reference for workflow adapter pattern (MEDIUM confidence)
- claude-mem plugin (local analysis) - Reference implementation of hooks + MCP in Claude Code plugin (MEDIUM confidence)

---
*Architecture research for: Bayesian Learning System for Claude Code*
*Researched: 2026-02-13*

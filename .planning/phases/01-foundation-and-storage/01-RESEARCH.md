# Phase 1: Foundation & Storage - Research

**Researched:** 2026-02-13
**Domain:** Per-project SQLite storage for episode persistence
**Confidence:** HIGH

## Summary

Phase 1 establishes the data foundation for the Bayesian learning system: episodes persist across Claude Code sessions in per-project SQLite storage. The implementation uses better-sqlite3 (v12.x) for synchronous database access with TypeScript type definitions. Storage lives in a `.bayesian/` directory at each project root, ensuring complete isolation between projects.

The recommended approach uses a single SQLite database file (`.bayesian/episodes.db`) with WAL mode enabled for performance. Episodes are stored as JSON in a `payload` column with indexed metadata columns for efficient querying. The schema follows an event-sourcing-inspired pattern: append-only writes, no updates/deletes, with timestamps and session IDs for replay capability.

**Primary recommendation:** Use better-sqlite3 with WAL mode, a simple episodes table with JSON payload, and project-scoped storage in `.bayesian/episodes.db`. Start minimal; schema can evolve with migrations.

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| [better-sqlite3](https://github.com/WiseLibs/better-sqlite3) | 12.x | SQLite database access | Fastest SQLite for Node.js (11.7x faster than sqlite3). Synchronous API is ideal for hook scripts. ACID guarantees prevent data loss. Well-maintained (3300+ dependent packages). |
| [@types/better-sqlite3](https://www.npmjs.com/package/@types/better-sqlite3) | latest | TypeScript definitions | Required for TypeScript support with better-sqlite3 |
| [zod](https://zod.dev/) | 4.x | Schema validation | Validates episode data at runtime. Required dependency for MCP SDK (Phase 4). 14x faster than Zod 3. |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| uuid | 11.x | Generate episode IDs | Creating unique identifiers for episodes. UUIDv7 is timestamp-sortable. |
| tsx | latest | TypeScript execution | Running TypeScript scripts directly during development |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| better-sqlite3 | node:sqlite (native) | Still experimental as of Node.js v25. Not production-ready. better-sqlite3 remains the safe choice. |
| better-sqlite3 | JSONL files | No ACID guarantees, concurrent write issues, harder to query. Fine for prototyping; inadequate for production. |
| Single DB file | Multiple DB files (per session) | Complicates querying across sessions. Single file with session_id column is simpler. |

**Installation:**
```bash
npm install better-sqlite3 zod uuid
npm install -D @types/better-sqlite3 @types/uuid tsx typescript
```

## Architecture Patterns

### Recommended Project Structure

```
.bayesian/                    # Project-scoped storage directory
  episodes.db                 # SQLite database (WAL mode)
  episodes.db-wal             # WAL file (auto-created by SQLite)
  episodes.db-shm             # Shared memory file (auto-created)
```

Storage abstraction layer in plugin source:

```
src/
  storage/
    index.ts                  # Public API: createStorage(), getStorage()
    episodes.ts               # Episode-specific operations
    schema.ts                 # Zod schemas for validation
    types.ts                  # TypeScript type definitions
    migrations.ts             # Schema migrations (future)
```

### Pattern 1: Storage Directory Initialization

**What:** Create `.bayesian/` directory and SQLite database on first access. Ensure directory exists, database is initialized with schema, and WAL mode is enabled.

**When to use:** Always. First operation in any storage access path.

**Example:**
```typescript
// Source: better-sqlite3 documentation + project pattern
import Database from 'better-sqlite3';
import { existsSync, mkdirSync } from 'fs';
import { join } from 'path';

const STORAGE_DIR = '.bayesian';
const DB_FILE = 'episodes.db';

export function initStorage(projectRoot: string): Database.Database {
  const storageDir = join(projectRoot, STORAGE_DIR);

  // Ensure directory exists
  if (!existsSync(storageDir)) {
    mkdirSync(storageDir, { recursive: true });
  }

  const dbPath = join(storageDir, DB_FILE);
  const db = new Database(dbPath);

  // Enable WAL mode for better performance
  db.pragma('journal_mode = WAL');

  // Initialize schema
  db.exec(`
    CREATE TABLE IF NOT EXISTS episodes (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      timestamp INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      payload TEXT NOT NULL,
      created_at INTEGER DEFAULT (unixepoch())
    );

    CREATE INDEX IF NOT EXISTS idx_episodes_session
      ON episodes(session_id);
    CREATE INDEX IF NOT EXISTS idx_episodes_timestamp
      ON episodes(timestamp);
    CREATE INDEX IF NOT EXISTS idx_episodes_type
      ON episodes(event_type);
  `);

  return db;
}
```

### Pattern 2: Episode Schema with JSON Payload

**What:** Store episodes with minimal indexed columns plus a flexible JSON payload. Indexed columns enable efficient queries; payload allows schema evolution without migrations.

**When to use:** For all episode storage. Balances queryability with flexibility.

**Trade-offs:**
- Pros: Easy to add new fields without migrations, can query by session/timestamp/type efficiently
- Cons: Can't index payload fields directly (must extract with JSON functions)

**Example:**
```typescript
// Source: Event sourcing patterns + better-sqlite3 docs
import { z } from 'zod';

// Episode schema for validation
export const EpisodeSchema = z.object({
  id: z.string().uuid(),
  session_id: z.string(),
  timestamp: z.number().int(),
  event_type: z.enum(['tool_use', 'prompt', 'stop', 'error']),
  payload: z.object({
    tool_name: z.string().optional(),
    tool_input: z.unknown().optional(),
    tool_output: z.unknown().optional(),
    context: z.object({
      project_path: z.string(),
      workflow_phase: z.string().optional(),
      workflow_step: z.string().optional(),
    }).optional(),
    metadata: z.record(z.unknown()).optional(),
  }),
});

export type Episode = z.infer<typeof EpisodeSchema>;

// Insert an episode
export function insertEpisode(db: Database.Database, episode: Episode): void {
  const validated = EpisodeSchema.parse(episode);

  const stmt = db.prepare(`
    INSERT INTO episodes (id, session_id, timestamp, event_type, payload)
    VALUES (?, ?, ?, ?, ?)
  `);

  stmt.run(
    validated.id,
    validated.session_id,
    validated.timestamp,
    validated.event_type,
    JSON.stringify(validated.payload)
  );
}
```

### Pattern 3: Storage Abstraction Layer

**What:** Abstract database operations behind a clean interface. Allows future migration to different storage backends (e.g., cloud-synced storage) without changing consumers.

**When to use:** Always. Even for MVP. The cost is low and the benefit is significant.

**Example:**
```typescript
// Source: Dependency injection pattern
export interface EpisodeStore {
  insert(episode: Episode): void;
  findBySession(sessionId: string): Episode[];
  findByTimeRange(start: number, end: number): Episode[];
  findRecent(limit: number): Episode[];
  count(): number;
}

export function createEpisodeStore(db: Database.Database): EpisodeStore {
  return {
    insert(episode: Episode): void {
      // ... implementation
    },
    findBySession(sessionId: string): Episode[] {
      const stmt = db.prepare(`
        SELECT * FROM episodes WHERE session_id = ? ORDER BY timestamp
      `);
      return stmt.all(sessionId).map(rowToEpisode);
    },
    // ... other methods
  };
}
```

### Anti-Patterns to Avoid

- **Direct file path references everywhere:** Scatter database paths throughout codebase. Instead, use `getStoragePath()` helper.

- **No WAL mode:** Default journal mode blocks readers during writes. Always enable WAL on initialization.

- **Async storage in hooks:** Hooks must be fast. better-sqlite3's sync API is perfect; don't wrap in promises unnecessarily.

- **Storing full file contents:** Episodes should capture diffs and summaries, not entire files. This phase establishes the pattern; later phases must follow it.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| SQLite access | Raw `node:sqlite` wrappers | better-sqlite3 | Sync API, battle-tested, proper TypeScript types, prebuilt binaries |
| UUID generation | Custom ID generators | uuid package (v7) | UUIDv7 is timestamp-sortable, collision-resistant, standard |
| Schema validation | Manual type checks | Zod | Runtime validation, TypeScript inference, composable schemas |
| Directory creation | Custom fs wrappers | fs.mkdirSync with recursive:true | Built-in, handles nested paths |

**Key insight:** SQLite with better-sqlite3 is the standard for local-first Node.js storage. Don't consider alternatives unless you have specific requirements (team sync, >100GB data, high concurrent writes) that SQLite can't meet.

## Common Pitfalls

### Pitfall 1: Missing WAL Mode

**What goes wrong:** Database becomes slow or locks up during concurrent read/write operations (e.g., hooks writing while MCP server reads).

**Why it happens:** SQLite defaults to DELETE journal mode which blocks readers during writes. Many tutorials skip WAL setup.

**How to avoid:** Always call `db.pragma('journal_mode = WAL')` immediately after opening the database.

**Warning signs:** "database is locked" errors; slow queries when hooks are active.

### Pitfall 2: Project Path Resolution

**What goes wrong:** Storage ends up in wrong location (plugin directory instead of project directory, or user home instead of project root).

**Why it happens:** `process.cwd()` may not be the project root when running from hooks or MCP server. Relative paths resolve differently based on how the script is invoked.

**How to avoid:** Accept project root as explicit parameter. In hooks, use the project path from hook input JSON. Never rely solely on `process.cwd()`.

**Warning signs:** `.bayesian/` appearing in plugin installation directory; episodes from different projects mixing.

### Pitfall 3: Schema Evolution Without Plan

**What goes wrong:** Adding new episode fields requires manual migrations; existing data becomes invalid; queries break.

**Why it happens:** Starting with rigid column-per-field schema. Adding columns later requires migrations.

**How to avoid:** Use JSON payload column for flexible data; keep indexed columns minimal (id, session_id, timestamp, event_type). New fields go in payload without schema changes.

**Warning signs:** Need to run migrations for every new episode field; schema version tracking complexity.

### Pitfall 4: No Gitignore Entry

**What goes wrong:** SQLite database and WAL files get committed to git. Large binary diffs, merge conflicts, repository bloat.

**Why it happens:** Forgetting to add `.bayesian/` to `.gitignore`.

**How to avoid:** Phase 1 tasks must include adding `.bayesian/` to `.gitignore`. Consider creating the entry automatically on storage initialization.

**Warning signs:** Git status showing changes to `.bayesian/episodes.db`; large commit sizes.

## Code Examples

Verified patterns from official sources:

### Database Initialization (Full Example)

```typescript
// Source: better-sqlite3 documentation + project patterns
import Database from 'better-sqlite3';
import { existsSync, mkdirSync, appendFileSync } from 'fs';
import { join } from 'path';

const STORAGE_DIR = '.bayesian';
const DB_FILE = 'episodes.db';
const GITIGNORE_ENTRY = '.bayesian/';

export interface StorageConfig {
  projectRoot: string;
  readonly?: boolean;
}

export function createStorage(config: StorageConfig): Database.Database {
  const { projectRoot, readonly = false } = config;
  const storageDir = join(projectRoot, STORAGE_DIR);

  // Create directory if needed (skip for readonly)
  if (!readonly && !existsSync(storageDir)) {
    mkdirSync(storageDir, { recursive: true });
    ensureGitignore(projectRoot);
  }

  const dbPath = join(storageDir, DB_FILE);
  const db = new Database(dbPath, { readonly });

  // Enable WAL mode (no-op on readonly)
  if (!readonly) {
    db.pragma('journal_mode = WAL');
    initSchema(db);
  }

  return db;
}

function initSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS episodes (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      timestamp INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      payload TEXT NOT NULL,
      created_at INTEGER DEFAULT (unixepoch())
    );

    CREATE INDEX IF NOT EXISTS idx_episodes_session
      ON episodes(session_id);
    CREATE INDEX IF NOT EXISTS idx_episodes_timestamp
      ON episodes(timestamp);
    CREATE INDEX IF NOT EXISTS idx_episodes_type
      ON episodes(event_type);

    CREATE TABLE IF NOT EXISTS schema_version (
      version INTEGER PRIMARY KEY,
      applied_at INTEGER DEFAULT (unixepoch())
    );

    INSERT OR IGNORE INTO schema_version (version) VALUES (1);
  `);
}

function ensureGitignore(projectRoot: string): void {
  const gitignorePath = join(projectRoot, '.gitignore');

  if (existsSync(gitignorePath)) {
    const content = require('fs').readFileSync(gitignorePath, 'utf-8');
    if (!content.includes(GITIGNORE_ENTRY)) {
      appendFileSync(gitignorePath, `\n# Bayesian learning storage\n${GITIGNORE_ENTRY}\n`);
    }
  }
}
```

### Prepared Statement Pattern

```typescript
// Source: better-sqlite3 documentation
// Prepare statements once, reuse many times for performance

export function createEpisodeRepository(db: Database.Database) {
  // Prepare statements at initialization
  const insertStmt = db.prepare(`
    INSERT INTO episodes (id, session_id, timestamp, event_type, payload)
    VALUES (@id, @session_id, @timestamp, @event_type, @payload)
  `);

  const findBySessionStmt = db.prepare(`
    SELECT * FROM episodes WHERE session_id = ? ORDER BY timestamp ASC
  `);

  const findRecentStmt = db.prepare(`
    SELECT * FROM episodes ORDER BY timestamp DESC LIMIT ?
  `);

  return {
    insert(episode: Episode): void {
      insertStmt.run({
        id: episode.id,
        session_id: episode.session_id,
        timestamp: episode.timestamp,
        event_type: episode.event_type,
        payload: JSON.stringify(episode.payload),
      });
    },

    findBySession(sessionId: string): Episode[] {
      return findBySessionStmt.all(sessionId).map(parseEpisodeRow);
    },

    findRecent(limit: number): Episode[] {
      return findRecentStmt.all(limit).map(parseEpisodeRow);
    },
  };
}

function parseEpisodeRow(row: any): Episode {
  return {
    ...row,
    payload: JSON.parse(row.payload),
  };
}
```

### Transaction Pattern for Bulk Operations

```typescript
// Source: better-sqlite3 documentation
// Wrap multiple inserts in transaction for 10-100x performance

export function insertManyEpisodes(
  db: Database.Database,
  episodes: Episode[]
): void {
  const insertStmt = db.prepare(`
    INSERT INTO episodes (id, session_id, timestamp, event_type, payload)
    VALUES (@id, @session_id, @timestamp, @event_type, @payload)
  `);

  const insertMany = db.transaction((episodes: Episode[]) => {
    for (const episode of episodes) {
      insertStmt.run({
        id: episode.id,
        session_id: episode.session_id,
        timestamp: episode.timestamp,
        event_type: episode.event_type,
        payload: JSON.stringify(episode.payload),
      });
    }
  });

  insertMany(episodes);
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| node-sqlite3 (async/callbacks) | better-sqlite3 (sync) | 2020+ | Simpler code, better performance, no callback hell |
| JSON files per session | SQLite with JSON column | Standard practice | ACID guarantees, queryable, concurrent access |
| Column-per-field schema | Indexed metadata + JSON payload | Event sourcing patterns | Flexible schema evolution, no constant migrations |
| node:sqlite native | better-sqlite3 | 2026 (native still experimental) | Production stability over zero-deps |

**Deprecated/outdated:**
- **node-sqlite3:** Callback-based API is awkward; better-sqlite3 is faster and simpler
- **node:sqlite native module:** Still experimental as of Node.js v25; avoid for production

## Open Questions

1. **Episode ID format**
   - What we know: UUIDs work; UUIDv7 is timestamp-sortable
   - What's unclear: Whether v7 ordering matters for this use case
   - Recommendation: Use UUIDv7 (negligible cost, potentially useful for debugging)

2. **Storage path for hooks vs MCP server**
   - What we know: Both need to access same database; project path comes from different sources
   - What's unclear: Best way to pass project path through Claude Code environment
   - Recommendation: Accept explicit projectRoot parameter; hooks extract from hook input, MCP from init

3. **Database connection lifecycle**
   - What we know: better-sqlite3 handles connection pooling internally; single connection is fine
   - What's unclear: Whether to keep connection open (MCP) or open/close per operation (hooks)
   - Recommendation: MCP keeps connection open; hooks open, write, close quickly

## Sources

### Primary (HIGH confidence)
- [better-sqlite3 GitHub](https://github.com/WiseLibs/better-sqlite3) - API documentation, WAL mode, performance benchmarks
- [better-sqlite3 npm](https://www.npmjs.com/package/better-sqlite3) - Version 12.6.2, Node.js compatibility
- [Node.js SQLite Documentation](https://nodejs.org/api/sqlite.html) - Native module status (still experimental)
- [Zod v4 Documentation](https://zod.dev/) - Schema validation patterns

### Secondary (MEDIUM confidence)
- [sql-event-store](https://github.com/mattbishop/sql-event-store) - Event sourcing schema patterns for SQLite
- [sqlite-es](https://github.com/johnbcodes/sqlite-es) - SQLite event store implementation reference
- [claude-mem GitHub](https://github.com/thedotmack/claude-mem) - Reference Claude Code plugin with SQLite storage
- [Claude Code Plugins Docs](https://code.claude.com/docs/en/plugins) - Plugin directory structure

### Tertiary (LOW confidence)
- [Event-Driven.io patterns](https://event-driven.io/en/simple_events_versioning_patterns/) - Schema versioning strategies (general, not SQLite-specific)

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - better-sqlite3 is well-documented, widely used, and the clear choice
- Architecture: HIGH - SQLite patterns are well-established; JSON payload pattern is standard
- Pitfalls: HIGH - Common SQLite issues are well-documented

**Research date:** 2026-02-13
**Valid until:** 60+ days (stable domain, no expected changes to better-sqlite3 or SQLite patterns)

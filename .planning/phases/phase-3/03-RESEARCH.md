# Phase 3: Playbook Structure - Research

**Researched:** 2026-02-13
**Domain:** SQLite-based pattern storage schema for agent-optimized playbook retrieval
**Confidence:** HIGH

## Summary

Phase 3 creates the playbook storage layer -- a SQLite-backed store for patterns and anti-patterns that the agent can query efficiently by type, context, and confidence level. The playbook is the "posterior" in the Bayesian learning system: it stores what the system has learned from episodes, organized as structured pattern entries with confidence metadata.

The implementation follows the same architecture established in Phase 1 (EpisodeStore): a `PlaybookStore` interface backed by better-sqlite3 with Zod validation, prepared statements, and schema versioning. The key design decision is using a dedicated `patterns` table in the same `.bayesian/episodes.db` database with indexed columns for the most-queried fields (pattern_type, confidence, context_type) plus a flexible JSON `metadata` column for extensible data. SQLite's generated virtual columns with `json_extract` enable indexing into JSON fields without denormalizing storage.

The playbook's primary consumer is the agent, not humans. This means the storage schema optimizes for single-query retrieval of relevant patterns -- the agent should be able to get all patterns matching a context in one SQL call with no post-processing. Human inspection is available via `sqlite3` CLI or future debug MCP tools.

**Primary recommendation:** Add a `patterns` table to the existing `episodes.db` database using the same `createStorage` initialization path, with a `createPlaybookStore` factory function mirroring the `createEpisodeStore` pattern. Use indexed columns for type/confidence/context filtering and a JSON metadata column for extensibility. Bump schema_version to 2 with a migration.

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| [better-sqlite3](https://github.com/WiseLibs/better-sqlite3) | ^12.0.0 | SQLite storage for patterns table | Already in project (Phase 1). Same database file, same WAL mode, same prepared-statement pattern. |
| [zod](https://zod.dev/) | ^3.24.0 (v3) | Runtime validation of pattern data at storage boundary | Already in project (Phase 1). Validates pattern entries before insert. |
| [uuid](https://www.npmjs.com/package/uuid) | ^11.0.0 | UUIDv7 generation for pattern IDs | Already in project (Phase 1). Timestamp-sortable IDs for patterns. |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| (none) | -- | -- | Phase 3 requires no new dependencies. Everything builds on Phase 1 stack. |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Same DB file (`episodes.db`) | Separate `playbook.db` | Separate file isolates read/write patterns but adds connection management complexity. Single file is simpler and WAL mode handles concurrent reads. Use single file. |
| Indexed columns + JSON metadata | Pure JSON blob per pattern | JSON-only loses indexed queries. Hybrid (indexed columns + JSON metadata) gives fast filtering AND extensibility. Use hybrid. |
| Generated virtual columns | Separate normalized tables for tags/contexts | Normalization adds joins and complexity for a simple domain. Generated columns are simpler and sufficient. Use generated columns only if JSON field querying becomes a bottleneck; start with direct column storage. |

**Installation:**
```bash
# No new dependencies needed -- Phase 1 stack covers everything
```

## Architecture Patterns

### Recommended Project Structure

New files added to existing `src/storage/` module:

```
src/
  storage/
    index.ts                  # Extended: add patterns table to initSchema, export createPlaybookStore
    episodes.ts               # Unchanged (Phase 1)
    playbook.ts               # NEW: PlaybookStore implementation
    schema.ts                 # Extended: add PatternSchema, PatternTypeSchema, ConfidenceLevelSchema
    types.ts                  # Extended: add Pattern, PlaybookStore interfaces
    migrations.ts             # NEW: schema version 1->2 migration
```

Storage directory (unchanged from Phase 1):
```
.bayesian/
  episodes.db                 # Same file, new 'patterns' table added
  episodes.db-wal
  episodes.db-shm
```

### Pattern 1: Same Database, New Table

**What:** Add the `patterns` table to the existing `episodes.db` database rather than creating a separate database file. Share the same `createStorage()` initialization path.

**When to use:** Always. The patterns table is small, read-heavy, and benefits from the existing WAL mode and connection management.

**Why:** Single database means single connection, single WAL, single schema_version table. The EpisodeStore and PlaybookStore operate on different tables in the same database, so there is no write contention. The MCP server (future Phase 4) opens one connection and gets both stores.

**Example:**
```typescript
// Storage initialization adds patterns table alongside episodes
function initSchema(db: Database.Database): void {
  db.exec(`
    -- Episodes table (Phase 1, unchanged)
    CREATE TABLE IF NOT EXISTS episodes ( ... );

    -- Patterns table (Phase 3, new)
    CREATE TABLE IF NOT EXISTS patterns (
      id TEXT PRIMARY KEY,
      pattern_type TEXT NOT NULL CHECK(pattern_type IN ('pattern', 'anti_pattern')),
      title TEXT NOT NULL,
      context_type TEXT NOT NULL,
      confidence TEXT NOT NULL CHECK(confidence IN ('very_high', 'high', 'medium', 'low')),
      rule TEXT NOT NULL,
      evidence_summary TEXT NOT NULL,
      observation_count INTEGER NOT NULL DEFAULT 0,
      success_count INTEGER NOT NULL DEFAULT 0,
      failure_count INTEGER NOT NULL DEFAULT 0,
      metadata TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER DEFAULT (unixepoch()),
      updated_at INTEGER DEFAULT (unixepoch())
    );

    CREATE INDEX IF NOT EXISTS idx_patterns_type
      ON patterns (pattern_type);
    CREATE INDEX IF NOT EXISTS idx_patterns_confidence
      ON patterns (confidence);
    CREATE INDEX IF NOT EXISTS idx_patterns_context_type
      ON patterns (context_type);
    CREATE INDEX IF NOT EXISTS idx_patterns_type_confidence
      ON patterns (pattern_type, confidence);

    -- Schema versioning (Phase 1, extended)
    CREATE TABLE IF NOT EXISTS schema_version ( ... );
  `);
}
```

### Pattern 2: PlaybookStore Factory (Mirrors EpisodeStore)

**What:** A `createPlaybookStore(db)` factory function that prepares all SQL statements at initialization and returns a `PlaybookStore` interface. Identical architectural pattern to `createEpisodeStore`.

**When to use:** Always. Consistency with Phase 1 patterns reduces cognitive overhead and makes the codebase predictable.

**Example:**
```typescript
// Source: Phase 1 EpisodeStore pattern
export function createPlaybookStore(db: Database.Database): PlaybookStore {
  // Prepare statements once at initialization
  const insertStmt = db.prepare(`
    INSERT INTO patterns (id, pattern_type, title, context_type, confidence,
      rule, evidence_summary, observation_count, success_count, failure_count, metadata)
    VALUES (@id, @pattern_type, @title, @context_type, @confidence,
      @rule, @evidence_summary, @observation_count, @success_count, @failure_count, @metadata)
  `);

  const findByTypeStmt = db.prepare(`
    SELECT * FROM patterns WHERE pattern_type = ? ORDER BY confidence DESC, observation_count DESC
  `);

  const findByContextStmt = db.prepare(`
    SELECT * FROM patterns WHERE context_type = ? ORDER BY confidence DESC, observation_count DESC
  `);

  const findByConfidenceStmt = db.prepare(`
    SELECT * FROM patterns WHERE confidence = ? ORDER BY observation_count DESC
  `);

  const findRelevantStmt = db.prepare(`
    SELECT * FROM patterns
    WHERE pattern_type = ? AND context_type = ? AND confidence IN (?, ?, ?, ?)
    ORDER BY
      CASE confidence
        WHEN 'very_high' THEN 1
        WHEN 'high' THEN 2
        WHEN 'medium' THEN 3
        WHEN 'low' THEN 4
      END,
      observation_count DESC
    LIMIT ?
  `);

  return {
    insert(pattern: Pattern): void { ... },
    update(id: string, updates: PatternUpdate): void { ... },
    findByType(type: PatternType): Pattern[] { ... },
    findByContext(contextType: string): Pattern[] { ... },
    findByConfidence(confidence: ConfidenceLevel): Pattern[] { ... },
    findRelevant(query: PatternQuery): Pattern[] { ... },
    findById(id: string): Pattern | undefined { ... },
    count(): number { ... },
  };
}
```

### Pattern 3: Schema Versioning with Migration

**What:** Increment the schema_version from 1 to 2 when the patterns table is added. Include a migration function that detects version 1 and applies the patterns table DDL.

**When to use:** Always. The Phase 1 decision to include schema_version from day one was specifically to support this use case.

**Example:**
```typescript
// Source: Phase 1 schema_version pattern, extended
const CURRENT_SCHEMA_VERSION = 2;

function migrateSchema(db: Database.Database): void {
  const row = db.prepare(
    'SELECT MAX(version) as version FROM schema_version'
  ).get() as { version: number } | undefined;

  const currentVersion = row?.version ?? 0;

  if (currentVersion < 2) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS patterns (
        id TEXT PRIMARY KEY,
        pattern_type TEXT NOT NULL CHECK(pattern_type IN ('pattern', 'anti_pattern')),
        title TEXT NOT NULL,
        context_type TEXT NOT NULL,
        confidence TEXT NOT NULL CHECK(confidence IN ('very_high', 'high', 'medium', 'low')),
        rule TEXT NOT NULL,
        evidence_summary TEXT NOT NULL,
        observation_count INTEGER NOT NULL DEFAULT 0,
        success_count INTEGER NOT NULL DEFAULT 0,
        failure_count INTEGER NOT NULL DEFAULT 0,
        metadata TEXT NOT NULL DEFAULT '{}',
        created_at INTEGER DEFAULT (unixepoch()),
        updated_at INTEGER DEFAULT (unixepoch())
      );

      CREATE INDEX IF NOT EXISTS idx_patterns_type ON patterns (pattern_type);
      CREATE INDEX IF NOT EXISTS idx_patterns_confidence ON patterns (confidence);
      CREATE INDEX IF NOT EXISTS idx_patterns_context_type ON patterns (context_type);
      CREATE INDEX IF NOT EXISTS idx_patterns_type_confidence ON patterns (pattern_type, confidence);

      INSERT INTO schema_version (version) VALUES (2);
    `);
  }
}
```

### Pattern 4: Confidence Ordering via CASE Expression

**What:** Order patterns by confidence level using a CASE expression that maps confidence strings to sort integers. This ensures "very_high" patterns always come first in query results.

**When to use:** In any query that returns multiple patterns to the agent. The agent should see the most confident patterns first.

**Why not use integers for confidence?** Strings are self-documenting in the database and in query results. The CASE expression is evaluated at query time with negligible cost. This avoids a mapping layer between storage integers and domain strings.

**Example:**
```sql
SELECT * FROM patterns
WHERE context_type = 'bug_fix'
ORDER BY
  CASE confidence
    WHEN 'very_high' THEN 1
    WHEN 'high' THEN 2
    WHEN 'medium' THEN 3
    WHEN 'low' THEN 4
  END,
  observation_count DESC
LIMIT 10;
```

### Anti-Patterns to Avoid

- **Separate database file for playbook:** Adds connection management complexity without benefit. Both episodes and patterns are project-scoped, live in `.bayesian/`, and benefit from shared WAL mode.

- **Storing patterns as a single JSON blob:** A single "playbook.json" column with all patterns defeats the purpose of SQLite. Individual rows per pattern enable efficient indexed queries.

- **Complex tag/context normalization:** A separate `pattern_tags` junction table is over-engineering for this domain. The context_type column plus JSON metadata handles the expected query patterns. Normalize only if many-to-many context relationships become a real requirement.

- **Generated virtual columns prematurely:** SQLite supports `GENERATED ALWAYS AS (json_extract(metadata, '$.some_field')) VIRTUAL` columns that can be indexed. This is powerful but unnecessary at this stage -- the most-queried fields (pattern_type, confidence, context_type) are already top-level columns. Reserve generated columns for when metadata fields need frequent filtering.

- **Updating patterns without updating `updated_at`:** The `updated_at` column enables cache invalidation and staleness detection. Every UPDATE statement must set `updated_at = unixepoch()`.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Pattern ID generation | Custom ID scheme | uuid v7 (UUIDv7) | Consistent with episodes, timestamp-sortable, collision-resistant |
| Pattern validation | Manual field checks | Zod schema with `.parse()` | Catches bad data at storage boundary, infers TypeScript types |
| Confidence sort ordering | Post-query sorting in JS | SQL CASE expression | Database handles ordering; no need to sort in application code |
| Schema migration | Manual DDL scripts | Version-check-and-migrate function | Automatic, idempotent, runs on database open |

**Key insight:** Phase 3 introduces zero new dependencies. The entire playbook structure is built with the Phase 1 stack (better-sqlite3 + Zod + uuid). The architecture mirrors EpisodeStore exactly, which means the planner can reuse Phase 1 testing patterns (in-memory database, INIT_SQL, factory helpers).

## Common Pitfalls

### Pitfall 1: Schema Migration Breaking Existing Databases

**What goes wrong:** Phase 1 databases (schema_version = 1) fail to open after Phase 3 code is deployed because the new code expects the patterns table to exist.

**Why it happens:** `initSchema` uses `CREATE TABLE IF NOT EXISTS` which works for fresh databases but code may reference the patterns table before migration runs.

**How to avoid:** Run migration before creating stores. The `createStorage()` function must call `migrateSchema(db)` after the initial `initSchema(db)` call. Migration checks current version and applies incremental DDL. All DDL uses `IF NOT EXISTS` for idempotency.

**Warning signs:** "no such table: patterns" errors when opening an existing Phase 1 database.

### Pitfall 2: Overcomplicating the Pattern Schema

**What goes wrong:** Designing a complex normalized schema (separate tables for tags, contexts, evidence items, linked episodes) that is hard to query and hard to maintain.

**Why it happens:** Database design instinct says "normalize everything." But the playbook domain is simple: patterns have a type, a context, a confidence, and some metadata. The Scribe (Phase 5) is the only writer; the MCP server (Phase 4) is the only reader.

**How to avoid:** Start with a flat patterns table. The JSON metadata column handles extensibility. Add normalization only when concrete query requirements demand it.

**Warning signs:** More than 3 tables for playbook data; complex JOIN queries for basic pattern retrieval.

### Pitfall 3: Confidence Level as Numeric Score

**What goes wrong:** Storing confidence as a float (0.0-1.0) or integer (1-100) creates ambiguity about thresholds and makes database inspection opaque.

**Why it happens:** Numeric confidence seems more "precise" and "Bayesian."

**How to avoid:** Use string enum values (`very_high`, `high`, `medium`, `low`) as defined in the foundational document. The Scribe (Phase 5) maps observation counts and success/failure rates to these qualitative levels. The playbook stores the result, not the raw score. CHECK constraints in SQL enforce valid values.

**Warning signs:** Debates about whether 0.73 is "high" or "medium"; inconsistent threshold definitions across components.

### Pitfall 4: Missing updated_at on Pattern Updates

**What goes wrong:** Patterns are updated but `updated_at` stays at creation time. Cache invalidation, staleness detection, and "recently updated" queries all break.

**Why it happens:** UPDATE statements that set individual fields but forget `updated_at = unixepoch()`.

**How to avoid:** The `PlaybookStore.update()` method must always include `updated_at = unixepoch()` in its UPDATE statement. Consider using a SQL trigger as defense-in-depth:

```sql
CREATE TRIGGER IF NOT EXISTS trg_patterns_updated_at
AFTER UPDATE ON patterns
BEGIN
  UPDATE patterns SET updated_at = unixepoch() WHERE id = NEW.id;
END;
```

**Warning signs:** Patterns with `updated_at == created_at` despite having been modified.

### Pitfall 5: Not Testing with Existing Episode Data

**What goes wrong:** Phase 3 tests use fresh in-memory databases and pass, but the migration fails on real databases that have episode data.

**Why it happens:** Test databases start empty; real databases have rows in the episodes table and a schema_version entry of 1.

**How to avoid:** Include test cases that: (1) create a version-1 schema with episode data, (2) run the migration, (3) verify episodes are unaffected and patterns table exists.

**Warning signs:** Tests pass in CI but migration fails on first real database.

## Code Examples

Verified patterns from official sources and existing codebase:

### Pattern Type Definitions

```typescript
// Source: Foundational document Section 4.2 + existing types.ts pattern

/** Pattern types in the playbook. */
export type PatternType = 'pattern' | 'anti_pattern';

/** Qualitative confidence levels per the foundational document. */
export type ConfidenceLevel = 'very_high' | 'high' | 'medium' | 'low';

/** Context type describes when a pattern applies. */
export type ContextType = string; // e.g., 'bug_fix', 'feature', 'refactor', 'general'

/** A single pattern or anti-pattern in the playbook. */
export interface Pattern {
  /** UUIDv7 identifier. */
  id: string;
  /** Whether this is a positive pattern or an anti-pattern. */
  pattern_type: PatternType;
  /** Short descriptive title. */
  title: string;
  /** When this pattern applies. */
  context_type: string;
  /** Qualitative confidence level. */
  confidence: ConfidenceLevel;
  /** The recommended behavior (or behavior to avoid). */
  rule: string;
  /** Natural-language summary of supporting/contradicting evidence. */
  evidence_summary: string;
  /** Total number of observations supporting this pattern. */
  observation_count: number;
  /** Number of observations where this pattern appeared in successful outcomes. */
  success_count: number;
  /** Number of observations where this pattern appeared in failed outcomes. */
  failure_count: number;
  /** Extensible metadata (JSON). */
  metadata: Record<string, unknown>;
  /** Unix timestamp (seconds) when the pattern was first created. */
  created_at?: number;
  /** Unix timestamp (seconds) when the pattern was last updated. */
  updated_at?: number;
}
```

### Zod Validation Schema

```typescript
// Source: Existing schema.ts pattern + foundational document
import { z } from 'zod';

export const PatternTypeSchema = z.enum(['pattern', 'anti_pattern']);

export const ConfidenceLevelSchema = z.enum(['very_high', 'high', 'medium', 'low']);

export const PatternSchema = z.object({
  id: z.string().uuid(),
  pattern_type: PatternTypeSchema,
  title: z.string().min(1),
  context_type: z.string().min(1),
  confidence: ConfidenceLevelSchema,
  rule: z.string().min(1),
  evidence_summary: z.string().min(1),
  observation_count: z.number().int().nonneg(),
  success_count: z.number().int().nonneg(),
  failure_count: z.number().int().nonneg(),
  metadata: z.record(z.string(), z.unknown()).default({}),
  created_at: z.number().int().positive().optional(),
  updated_at: z.number().int().positive().optional(),
});

export type PatternInput = z.input<typeof PatternSchema>;
```

### Query Interface

```typescript
// Source: EpisodeStore interface pattern from types.ts
/** Query parameters for finding relevant patterns. */
export interface PatternQuery {
  /** Filter by pattern type. */
  patternType?: PatternType;
  /** Filter by context type. */
  contextType?: string;
  /** Minimum confidence level (inclusive, ordered: very_high > high > medium > low). */
  minConfidence?: ConfidenceLevel;
  /** Maximum number of results. */
  limit?: number;
}

/** Partial pattern for updates (all fields optional except id). */
export type PatternUpdate = Partial<Omit<Pattern, 'id' | 'created_at' | 'updated_at'>>;

/** Interface for playbook persistence operations. */
export interface PlaybookStore {
  /** Insert a new pattern. Validates via Zod schema. */
  insert(pattern: Pattern): void;
  /** Update an existing pattern by ID. Sets updated_at automatically. */
  update(id: string, updates: PatternUpdate): void;
  /** Find all patterns of a given type, ordered by confidence DESC. */
  findByType(type: PatternType): Pattern[];
  /** Find all patterns for a given context, ordered by confidence DESC. */
  findByContext(contextType: string): Pattern[];
  /** Find all patterns at a given confidence level. */
  findByConfidence(confidence: ConfidenceLevel): Pattern[];
  /** Find patterns matching a compound query. */
  findRelevant(query: PatternQuery): Pattern[];
  /** Find a single pattern by ID. */
  findById(id: string): Pattern | undefined;
  /** Return total number of patterns. */
  count(): number;
}
```

### SQL Table Schema (Complete)

```sql
-- Source: Foundational document Section 4 + Phase 1 schema conventions
CREATE TABLE IF NOT EXISTS patterns (
  id TEXT PRIMARY KEY,
  pattern_type TEXT NOT NULL CHECK(pattern_type IN ('pattern', 'anti_pattern')),
  title TEXT NOT NULL,
  context_type TEXT NOT NULL,
  confidence TEXT NOT NULL CHECK(confidence IN ('very_high', 'high', 'medium', 'low')),
  rule TEXT NOT NULL,
  evidence_summary TEXT NOT NULL,
  observation_count INTEGER NOT NULL DEFAULT 0,
  success_count INTEGER NOT NULL DEFAULT 0,
  failure_count INTEGER NOT NULL DEFAULT 0,
  metadata TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER DEFAULT (unixepoch()),
  updated_at INTEGER DEFAULT (unixepoch())
);

-- Indexes for the three primary query dimensions
CREATE INDEX IF NOT EXISTS idx_patterns_type
  ON patterns (pattern_type);
CREATE INDEX IF NOT EXISTS idx_patterns_confidence
  ON patterns (confidence);
CREATE INDEX IF NOT EXISTS idx_patterns_context_type
  ON patterns (context_type);

-- Composite index for the most common compound query (type + confidence)
CREATE INDEX IF NOT EXISTS idx_patterns_type_confidence
  ON patterns (pattern_type, confidence);
```

### PlaybookStore Implementation (Key Methods)

```typescript
// Source: EpisodeStore pattern from episodes.ts

/** Raw row shape returned from SQLite queries. */
interface PatternRow {
  id: string;
  pattern_type: string;
  title: string;
  context_type: string;
  confidence: string;
  rule: string;
  evidence_summary: string;
  observation_count: number;
  success_count: number;
  failure_count: number;
  metadata: string; // JSON string
  created_at: number;
  updated_at: number;
}

function parsePatternRow(row: PatternRow): Pattern {
  return {
    id: row.id,
    pattern_type: row.pattern_type as PatternType,
    title: row.title,
    context_type: row.context_type,
    confidence: row.confidence as ConfidenceLevel,
    rule: row.rule,
    evidence_summary: row.evidence_summary,
    observation_count: row.observation_count,
    success_count: row.success_count,
    failure_count: row.failure_count,
    metadata: JSON.parse(row.metadata) as Record<string, unknown>,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function createPlaybookStore(db: Database.Database): PlaybookStore {
  const insertStmt = db.prepare(`
    INSERT INTO patterns (id, pattern_type, title, context_type, confidence,
      rule, evidence_summary, observation_count, success_count, failure_count, metadata)
    VALUES (@id, @pattern_type, @title, @context_type, @confidence,
      @rule, @evidence_summary, @observation_count, @success_count, @failure_count, @metadata)
  `);

  const updateStmt = db.prepare(`
    UPDATE patterns SET
      pattern_type = COALESCE(@pattern_type, pattern_type),
      title = COALESCE(@title, title),
      context_type = COALESCE(@context_type, context_type),
      confidence = COALESCE(@confidence, confidence),
      rule = COALESCE(@rule, rule),
      evidence_summary = COALESCE(@evidence_summary, evidence_summary),
      observation_count = COALESCE(@observation_count, observation_count),
      success_count = COALESCE(@success_count, success_count),
      failure_count = COALESCE(@failure_count, failure_count),
      metadata = COALESCE(@metadata, metadata),
      updated_at = unixepoch()
    WHERE id = @id
  `);

  // ... prepared statements for queries ...

  return {
    insert(pattern: Pattern): void {
      const validated = PatternSchema.parse(pattern);
      insertStmt.run({
        ...validated,
        metadata: JSON.stringify(validated.metadata),
      });
    },

    update(id: string, updates: PatternUpdate): void {
      updateStmt.run({
        id,
        pattern_type: updates.pattern_type ?? null,
        title: updates.title ?? null,
        // ... other fields ...
        metadata: updates.metadata ? JSON.stringify(updates.metadata) : null,
      });
    },

    // ... other methods following findBySession pattern from EpisodeStore ...
  };
}
```

### Dynamic findRelevant Query

```typescript
// The most important query for the agent -- retrieves relevant patterns
// matching compound criteria in a single call.

findRelevant(query: PatternQuery): Pattern[] {
  // Build dynamic SQL based on provided filters
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (query.patternType) {
    conditions.push('pattern_type = ?');
    params.push(query.patternType);
  }
  if (query.contextType) {
    conditions.push('context_type = ?');
    params.push(query.contextType);
  }
  if (query.minConfidence) {
    const levels = confidenceLevelsAtOrAbove(query.minConfidence);
    conditions.push(`confidence IN (${levels.map(() => '?').join(', ')})`);
    params.push(...levels);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const limit = query.limit ?? 20;

  // Note: This uses db.prepare() dynamically. For a fixed set of query
  // combinations, pre-prepare the most common variants for performance.
  const stmt = db.prepare(`
    SELECT * FROM patterns
    ${where}
    ORDER BY
      CASE confidence
        WHEN 'very_high' THEN 1
        WHEN 'high' THEN 2
        WHEN 'medium' THEN 3
        WHEN 'low' THEN 4
      END,
      observation_count DESC
    LIMIT ?
  `);

  const rows = stmt.all(...params, limit) as PatternRow[];
  return rows.map(parsePatternRow);
},
```

### Test Setup Pattern (Mirrors Episode Tests)

```typescript
// Source: existing episode-capture.test.ts pattern

const INIT_SQL = `
  CREATE TABLE IF NOT EXISTS episodes (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    timestamp INTEGER NOT NULL,
    event_type TEXT NOT NULL,
    payload TEXT NOT NULL,
    created_at INTEGER DEFAULT (unixepoch())
  );
  CREATE INDEX IF NOT EXISTS idx_episodes_session_id ON episodes (session_id);
  CREATE INDEX IF NOT EXISTS idx_episodes_timestamp ON episodes (timestamp);
  CREATE INDEX IF NOT EXISTS idx_episodes_event_type ON episodes (event_type);

  CREATE TABLE IF NOT EXISTS patterns (
    id TEXT PRIMARY KEY,
    pattern_type TEXT NOT NULL CHECK(pattern_type IN ('pattern', 'anti_pattern')),
    title TEXT NOT NULL,
    context_type TEXT NOT NULL,
    confidence TEXT NOT NULL CHECK(confidence IN ('very_high', 'high', 'medium', 'low')),
    rule TEXT NOT NULL,
    evidence_summary TEXT NOT NULL,
    observation_count INTEGER NOT NULL DEFAULT 0,
    success_count INTEGER NOT NULL DEFAULT 0,
    failure_count INTEGER NOT NULL DEFAULT 0,
    metadata TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER DEFAULT (unixepoch()),
    updated_at INTEGER DEFAULT (unixepoch())
  );
  CREATE INDEX IF NOT EXISTS idx_patterns_type ON patterns (pattern_type);
  CREATE INDEX IF NOT EXISTS idx_patterns_confidence ON patterns (confidence);
  CREATE INDEX IF NOT EXISTS idx_patterns_context_type ON patterns (context_type);
  CREATE INDEX IF NOT EXISTS idx_patterns_type_confidence ON patterns (pattern_type, confidence);

  CREATE TABLE IF NOT EXISTS schema_version (
    version INTEGER PRIMARY KEY,
    applied_at INTEGER DEFAULT (unixepoch())
  );
  INSERT OR IGNORE INTO schema_version (version) VALUES (2);
`;

describe('PlaybookStore', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(INIT_SQL);
  });

  afterEach(() => {
    db.close();
  });

  // Tests follow the EpisodeStore test patterns exactly
});
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Markdown playbook files | SQLite with structured schema | Project decision (2026-02-13) | Agent queries patterns via SQL, not string parsing |
| JSON file per pattern | Single table with indexed columns | Standard SQLite practice | Atomic writes, indexed queries, ACID guarantees |
| Numeric confidence scores | Qualitative string enums | Foundational document design | Self-documenting, avoids threshold ambiguity |
| Separate storage files | Single database, multiple tables | Phase 1 schema_version design | One connection, one migration path, simpler lifecycle |

**Deprecated/outdated:**
- **Markdown playbook format:** Explicitly rejected by prior decision. Agent-optimized structured storage is the chosen approach.
- **JSONL pattern logs:** Append-only logs lack update capability needed for confidence evolution.

## Open Questions

1. **Context type taxonomy**
   - What we know: Patterns need a context_type field (e.g., 'bug_fix', 'feature', 'refactor', 'general'). The foundational document mentions "task type and context" grouping.
   - What's unclear: Should context_type be a fixed enum or a free-form string? Fixed enum gives type safety but limits extensibility.
   - Recommendation: Use free-form string now with conventions documented. The Scribe (Phase 5) will be the primary writer and can enforce conventions. Adding a CHECK constraint later is a simple migration if the taxonomy stabilizes.

2. **Dynamic vs. pre-prepared queries for findRelevant**
   - What we know: Pre-prepared statements are faster (Phase 1 decision). But `findRelevant` has variable filter combinations.
   - What's unclear: How many distinct query patterns will the agent actually use? If it's always "type + context + minConfidence", a single prepared statement suffices.
   - Recommendation: Start with a dynamic query builder for `findRelevant` and pre-prepared statements for the simple queries (findByType, findByContext, findByConfidence). Profile later if performance matters -- for the expected pattern count (<1000), dynamic prepare is negligible.

3. **Metadata schema conventions**
   - What we know: The metadata JSON column needs to store arbitrary extensible data (linked episode IDs, source session IDs, decay timestamps, etc.).
   - What's unclear: What metadata fields the Scribe (Phase 5) will actually need.
   - Recommendation: Leave metadata as `Record<string, unknown>` with no inner schema. Document expected fields as they emerge in Phase 5. If a metadata field becomes frequently queried, promote it to a top-level column via migration.

4. **Pattern deduplication strategy**
   - What we know: The Scribe may extract the same pattern from different episode batches.
   - What's unclear: Should deduplication happen at the storage layer (UNIQUE constraints) or the Scribe layer (check before insert)?
   - Recommendation: No UNIQUE constraint on title or rule (patterns may be intentionally similar but different). Deduplication is the Scribe's responsibility (Phase 5). The PlaybookStore provides `findByContext` and `findByType` so the Scribe can check for existing similar patterns.

## Sources

### Primary (HIGH confidence)
- [better-sqlite3 API documentation](https://github.com/WiseLibs/better-sqlite3/blob/master/docs/api.md) - Prepared statements, run/get/all methods, transaction API
- [SQLite JSON1 Extension](https://www.sqlite.org/json1.html) - json_extract, json_each, json_type, json_array_length functions and operators
- [SQLite Generated Columns](https://sqlite.org/gencol.html) - VIRTUAL vs STORED generated columns, introduced in SQLite 3.31.0
- Existing codebase: `src/storage/episodes.ts`, `src/storage/types.ts`, `src/storage/schema.ts`, `src/storage/index.ts` - Phase 1 patterns to mirror

### Secondary (MEDIUM confidence)
- [JSON Virtual Columns in SQLite](https://antonz.org/json-virtual-columns/) - Pattern for indexing JSON fields via generated columns
- [SQLite JSON Virtual Columns + Indexing](https://www.dbpro.app/blog/sqlite-json-virtual-columns-indexing) - Performance characteristics of virtual columns with JSON
- [Beekeeper Studio: SQLite JSON](https://www.beekeeperstudio.io/blog/sqlite-json) - Best practices for JSON in SQLite
- Foundational document (FOUNDATIONAL_DOCUMENT.md) - Pattern template structure (Section 4.2), confidence levels, playbook semantics

### Tertiary (LOW confidence)
- [SQLite Schema Design Patterns](https://sqleditor.online/blog/sqlite-schema-design-patterns) - General SQLite design guidance

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - Zero new dependencies; reuses Phase 1 stack entirely
- Architecture: HIGH - Mirrors proven EpisodeStore pattern; SQLite schema design is well-documented
- Pitfalls: HIGH - Pitfalls are specific to this project's migration path and schema choices
- Code examples: HIGH - Based on existing codebase patterns and verified SQLite documentation

**Research date:** 2026-02-13
**Valid until:** 90+ days (extremely stable domain -- SQLite schema patterns and better-sqlite3 API are mature)

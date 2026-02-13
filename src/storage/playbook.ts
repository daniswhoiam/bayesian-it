/**
 * PlaybookStore implementation backed by SQLite.
 *
 * Uses prepared statements for performance and Zod validation
 * on insert to ensure data integrity.
 */

import type Database from 'better-sqlite3';
import { PatternSchema } from './schema.js';
import type {
  Pattern,
  PatternType,
  ConfidenceLevel,
  PatternQuery,
  PatternUpdate,
  PlaybookStore,
} from './types.js';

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
  metadata: string;
  created_at: number;
  updated_at: number;
}

/**
 * Parse a raw database row into a Pattern object.
 * Deserializes the JSON metadata column back into an object.
 */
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

/** Confidence ordering from highest to lowest. */
const CONFIDENCE_ORDER: ConfidenceLevel[] = ['very_high', 'high', 'medium', 'low'];

/**
 * Return all confidence levels at or above the given level.
 * E.g., 'medium' returns ['very_high', 'high', 'medium'].
 */
function confidenceLevelsAtOrAbove(level: ConfidenceLevel): ConfidenceLevel[] {
  const index = CONFIDENCE_ORDER.indexOf(level);
  return CONFIDENCE_ORDER.slice(0, index + 1);
}

/** SQL CASE expression for ordering by confidence DESC. */
const CONFIDENCE_ORDER_CASE = `
  CASE confidence
    WHEN 'very_high' THEN 1
    WHEN 'high' THEN 2
    WHEN 'medium' THEN 3
    WHEN 'low' THEN 4
  END
`;

/**
 * Create a PlaybookStore backed by a SQLite database.
 *
 * Prepares all SQL statements at initialization time (not per-call)
 * for better performance with better-sqlite3's synchronous API.
 *
 * @param db - An open better-sqlite3 Database instance
 * @returns A PlaybookStore implementation
 */
export function createPlaybookStore(db: Database.Database): PlaybookStore {
  // Prepare statements once at initialization
  const insertStmt = db.prepare(`
    INSERT INTO patterns (id, pattern_type, title, context_type, confidence, rule, evidence_summary, observation_count, success_count, failure_count, metadata, created_at, updated_at)
    VALUES (@id, @pattern_type, @title, @context_type, @confidence, @rule, @evidence_summary, @observation_count, @success_count, @failure_count, @metadata, unixepoch(), unixepoch())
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

  const findByTypeStmt = db.prepare(`
    SELECT * FROM patterns
    WHERE pattern_type = ?
    ORDER BY ${CONFIDENCE_ORDER_CASE}, observation_count DESC
  `);

  const findByContextStmt = db.prepare(`
    SELECT * FROM patterns
    WHERE context_type = ?
    ORDER BY ${CONFIDENCE_ORDER_CASE}, observation_count DESC
  `);

  const findByConfidenceStmt = db.prepare(`
    SELECT * FROM patterns
    WHERE confidence = ?
    ORDER BY observation_count DESC
  `);

  const findByIdStmt = db.prepare(`
    SELECT * FROM patterns WHERE id = ?
  `);

  const countStmt = db.prepare(`
    SELECT COUNT(*) as total FROM patterns
  `);

  return {
    insert(pattern: Pattern): void {
      const validated = PatternSchema.parse(pattern);
      insertStmt.run({
        id: validated.id,
        pattern_type: validated.pattern_type,
        title: validated.title,
        context_type: validated.context_type,
        confidence: validated.confidence,
        rule: validated.rule,
        evidence_summary: validated.evidence_summary,
        observation_count: validated.observation_count,
        success_count: validated.success_count,
        failure_count: validated.failure_count,
        metadata: JSON.stringify(validated.metadata),
      });
    },

    update(id: string, updates: PatternUpdate): void {
      updateStmt.run({
        id,
        pattern_type: updates.pattern_type ?? null,
        title: updates.title ?? null,
        context_type: updates.context_type ?? null,
        confidence: updates.confidence ?? null,
        rule: updates.rule ?? null,
        evidence_summary: updates.evidence_summary ?? null,
        observation_count: updates.observation_count ?? null,
        success_count: updates.success_count ?? null,
        failure_count: updates.failure_count ?? null,
        metadata: updates.metadata !== undefined ? JSON.stringify(updates.metadata) : null,
      });
    },

    findByType(type: PatternType): Pattern[] {
      const rows = findByTypeStmt.all(type) as PatternRow[];
      return rows.map(parsePatternRow);
    },

    findByContext(contextType: string): Pattern[] {
      const rows = findByContextStmt.all(contextType) as PatternRow[];
      return rows.map(parsePatternRow);
    },

    findByConfidence(confidence: ConfidenceLevel): Pattern[] {
      const rows = findByConfidenceStmt.all(confidence) as PatternRow[];
      return rows.map(parsePatternRow);
    },

    findRelevant(query: PatternQuery): Pattern[] {
      const conditions: string[] = [];
      const params: unknown[] = [];

      if (query.patternType !== undefined) {
        conditions.push('pattern_type = ?');
        params.push(query.patternType);
      }

      if (query.contextType !== undefined) {
        conditions.push('context_type = ?');
        params.push(query.contextType);
      }

      if (query.minConfidence !== undefined) {
        const levels = confidenceLevelsAtOrAbove(query.minConfidence);
        const placeholders = levels.map(() => '?').join(', ');
        conditions.push(`confidence IN (${placeholders})`);
        params.push(...levels);
      }

      const whereClause = conditions.length > 0
        ? `WHERE ${conditions.join(' AND ')}`
        : '';

      const limitClause = query.limit !== undefined
        ? `LIMIT ?`
        : '';
      if (query.limit !== undefined) {
        params.push(query.limit);
      }

      const sql = `
        SELECT * FROM patterns
        ${whereClause}
        ORDER BY ${CONFIDENCE_ORDER_CASE}, observation_count DESC
        ${limitClause}
      `;

      const stmt = db.prepare(sql);
      const rows = stmt.all(...params) as PatternRow[];
      return rows.map(parsePatternRow);
    },

    findById(id: string): Pattern | undefined {
      const row = findByIdStmt.get(id) as PatternRow | undefined;
      return row ? parsePatternRow(row) : undefined;
    },

    count(): number {
      const row = countStmt.get() as { total: number };
      return row.total;
    },
  };
}

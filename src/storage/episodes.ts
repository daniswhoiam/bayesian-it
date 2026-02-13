/**
 * EpisodeStore implementation backed by SQLite.
 *
 * Uses prepared statements for performance and Zod validation
 * on insert to ensure data integrity.
 */

import type Database from 'better-sqlite3';
import { EpisodeSchema } from './schema.js';
import type { Episode, EpisodeStore } from './types.js';

/** Raw row shape returned from SQLite queries. */
interface EpisodeRow {
  id: string;
  session_id: string;
  timestamp: number;
  event_type: string;
  payload: string;
  created_at: number;
}

/**
 * Parse a raw database row into an Episode object.
 * Deserializes the JSON payload column back into an object.
 */
function parseEpisodeRow(row: EpisodeRow): Episode {
  return {
    id: row.id,
    session_id: row.session_id,
    timestamp: row.timestamp,
    event_type: row.event_type as Episode['event_type'],
    payload: JSON.parse(row.payload) as Episode['payload'],
    created_at: row.created_at,
  };
}

/**
 * Create an EpisodeStore backed by a SQLite database.
 *
 * Prepares all SQL statements at initialization time (not per-call)
 * for better performance with better-sqlite3's synchronous API.
 *
 * @param db - An open better-sqlite3 Database instance
 * @returns An EpisodeStore implementation
 */
export function createEpisodeStore(db: Database.Database): EpisodeStore {
  // Prepare statements once at initialization
  const insertStmt = db.prepare(`
    INSERT INTO episodes (id, session_id, timestamp, event_type, payload, created_at)
    VALUES (@id, @session_id, @timestamp, @event_type, @payload, unixepoch())
  `);

  const findBySessionStmt = db.prepare(`
    SELECT id, session_id, timestamp, event_type, payload, created_at
    FROM episodes
    WHERE session_id = ?
    ORDER BY timestamp ASC
  `);

  const findByTimeRangeStmt = db.prepare(`
    SELECT id, session_id, timestamp, event_type, payload, created_at
    FROM episodes
    WHERE timestamp >= ? AND timestamp <= ?
    ORDER BY timestamp ASC
  `);

  const findRecentStmt = db.prepare(`
    SELECT id, session_id, timestamp, event_type, payload, created_at
    FROM episodes
    ORDER BY timestamp DESC
    LIMIT ?
  `);

  const countStmt = db.prepare(`
    SELECT COUNT(*) as total FROM episodes
  `);

  return {
    insert(episode: Episode): void {
      // Validate with Zod before inserting
      const validated = EpisodeSchema.parse(episode);
      insertStmt.run({
        id: validated.id,
        session_id: validated.session_id,
        timestamp: validated.timestamp,
        event_type: validated.event_type,
        payload: JSON.stringify(validated.payload),
      });
    },

    findBySession(sessionId: string): Episode[] {
      const rows = findBySessionStmt.all(sessionId) as EpisodeRow[];
      return rows.map(parseEpisodeRow);
    },

    findByTimeRange(start: number, end: number): Episode[] {
      const rows = findByTimeRangeStmt.all(start, end) as EpisodeRow[];
      return rows.map(parseEpisodeRow);
    },

    findRecent(limit: number): Episode[] {
      const rows = findRecentStmt.all(limit) as EpisodeRow[];
      return rows.map(parseEpisodeRow);
    },

    count(): number {
      const row = countStmt.get() as { total: number };
      return row.total;
    },
  };
}

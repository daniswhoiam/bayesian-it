/**
 * PlaybookStore implementation backed by SQLite.
 *
 * Stub file — full implementation provided by Plan 03-01.
 * This stub exists to satisfy the barrel export in index.ts
 * until Plan 01 output is merged.
 */

import type Database from 'better-sqlite3';
import type { PlaybookStore } from './types.js';

/**
 * Create a PlaybookStore backed by a SQLite database.
 *
 * @param db - An open better-sqlite3 Database instance
 * @returns A PlaybookStore implementation
 */
export function createPlaybookStore(_db: Database.Database): PlaybookStore {
  throw new Error('PlaybookStore not yet implemented — awaiting Plan 03-01 merge');
}

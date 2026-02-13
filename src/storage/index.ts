/**
 * Public storage API for the Bayesian learning system.
 *
 * Provides database initialization, schema setup, and re-exports
 * the EpisodeStore and related types.
 */

import Database from 'better-sqlite3';
import { existsSync, mkdirSync, readFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import type { StorageConfig } from './types.js';

/** Directory name for Bayesian storage within a project root. */
export const STORAGE_DIR = '.bayesian';

/** SQLite database filename for episode storage. */
export const DB_FILE = 'episodes.db';

/** Current schema version. */
const SCHEMA_VERSION = 3;

/**
 * Initialize the database schema.
 *
 * Creates the episodes table, indexes, and schema_version tracking table.
 * Uses IF NOT EXISTS so it is safe to call multiple times.
 */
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

    CREATE INDEX IF NOT EXISTS idx_episodes_session_id
      ON episodes (session_id);

    CREATE INDEX IF NOT EXISTS idx_episodes_timestamp
      ON episodes (timestamp);

    CREATE INDEX IF NOT EXISTS idx_episodes_event_type
      ON episodes (event_type);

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

    CREATE TABLE IF NOT EXISTS scribe_runs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      started_at INTEGER NOT NULL DEFAULT (unixepoch()),
      completed_at INTEGER,
      episodes_processed INTEGER NOT NULL DEFAULT 0,
      patterns_extracted INTEGER NOT NULL DEFAULT 0,
      anti_patterns_extracted INTEGER NOT NULL DEFAULT 0,
      last_episode_timestamp INTEGER,
      status TEXT NOT NULL CHECK(status IN ('running', 'completed', 'failed')) DEFAULT 'running',
      error_message TEXT
    );

    CREATE TABLE IF NOT EXISTS schema_version (
      version INTEGER PRIMARY KEY,
      applied_at INTEGER DEFAULT (unixepoch())
    );
  `);

  // Record schema version if not already present
  const existing = db.prepare(
    'SELECT version FROM schema_version WHERE version = ?'
  ).get(SCHEMA_VERSION) as { version: number } | undefined;

  if (!existing) {
    db.prepare(
      'INSERT INTO schema_version (version) VALUES (?)'
    ).run(SCHEMA_VERSION);
  }
}

/**
 * Migrate existing databases from older schema versions.
 *
 * Upgrades v1 databases (episodes only) to v2 by adding the patterns table.
 * Idempotent — safe to call multiple times or on fresh databases.
 */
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
    `);

    db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(2);
  }

  if (currentVersion < 3) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS scribe_runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        started_at INTEGER NOT NULL DEFAULT (unixepoch()),
        completed_at INTEGER,
        episodes_processed INTEGER NOT NULL DEFAULT 0,
        patterns_extracted INTEGER NOT NULL DEFAULT 0,
        anti_patterns_extracted INTEGER NOT NULL DEFAULT 0,
        last_episode_timestamp INTEGER,
        status TEXT NOT NULL CHECK(status IN ('running', 'completed', 'failed')) DEFAULT 'running',
        error_message TEXT
      );
    `);
    db.prepare('INSERT INTO schema_version (version) VALUES (?)').run(3);
  }
}

/**
 * Ensure .bayesian/ is listed in the project's .gitignore.
 *
 * Appends the entry if the file exists but does not contain it,
 * or creates a minimal .gitignore if one does not exist.
 */
function ensureGitignore(projectRoot: string): void {
  const gitignorePath = join(projectRoot, '.gitignore');
  const entry = '.bayesian/';

  if (existsSync(gitignorePath)) {
    const content = readFileSync(gitignorePath, 'utf-8');
    if (!content.includes(entry)) {
      const suffix = content.endsWith('\n') ? '' : '\n';
      appendFileSync(gitignorePath, `${suffix}${entry}\n`);
    }
  } else {
    appendFileSync(gitignorePath, `${entry}\n`);
  }
}

/**
 * Create and initialize a SQLite database for episode storage.
 *
 * @param config - Storage configuration with project root and options
 * @returns An open better-sqlite3 Database instance with schema initialized
 */
export function createStorage(config: StorageConfig): Database.Database {
  const dbDir = join(config.projectRoot, STORAGE_DIR);
  const dbPath = join(dbDir, DB_FILE);

  if (!config.readonly) {
    // Ensure .bayesian/ directory exists
    if (!existsSync(dbDir)) {
      mkdirSync(dbDir, { recursive: true });
    }

    // Ensure .bayesian/ is in .gitignore
    ensureGitignore(config.projectRoot);
  }

  const db = new Database(dbPath, {
    readonly: config.readonly ?? false,
  });

  // Enable WAL mode immediately for better concurrent read performance
  db.pragma('journal_mode = WAL');

  if (!config.readonly) {
    initSchema(db);
    migrateSchema(db);
  }

  return db;
}

// Re-exports
export { createEpisodeStore } from './episodes.js';
export { createPlaybookStore } from './playbook.js';
export type {
  Episode,
  EpisodeContext,
  EpisodePayload,
  EpisodeStore,
  EventType,
  StorageConfig,
  Pattern,
  PatternType,
  ConfidenceLevel,
  PatternQuery,
  PatternUpdate,
  PlaybookStore,
} from './types.js';
export {
  EpisodeSchema,
  EpisodePayloadSchema,
  EpisodeContextSchema,
  EventTypeSchema,
  PatternSchema,
  PatternTypeSchema,
  ConfidenceLevelSchema,
} from './schema.js';

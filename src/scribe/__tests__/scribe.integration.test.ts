import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { v7 as uuidv7 } from 'uuid';
import { analyzeEpisodes } from '../index.js';
import { createEpisodeStore } from '../../storage/episodes.js';
import { createPlaybookStore } from '../../storage/playbook.js';
import type { EpisodeStore, PlaybookStore } from '../../storage/types.js';

// Mock the Anthropic SDK
vi.mock('@anthropic-ai/sdk', () => ({
  default: vi.fn().mockImplementation(() => ({
    messages: {
      create: vi.fn().mockResolvedValue({
        content: [{
          type: 'text',
          text: JSON.stringify({
            patterns: [{
              pattern_type: 'pattern',
              title: 'Run tests after editing',
              context_type: 'testing',
              rule: 'Always run tests after modifying source files',
              evidence_summary: 'Observed in 2 out of 2 successful sessions',
              observation_count: 2,
              success_count: 2,
              failure_count: 0,
            }],
          }),
        }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 500, output_tokens: 200 },
      }),
    },
  })),
}));

/** SQL to initialize a full v3 schema in-memory. */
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
    pattern_type TEXT NOT NULL CHECK (pattern_type IN ('pattern', 'anti_pattern')),
    title TEXT NOT NULL,
    context_type TEXT NOT NULL,
    confidence TEXT NOT NULL CHECK (confidence IN ('very_high', 'high', 'medium', 'low')),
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
  INSERT OR IGNORE INTO schema_version (version) VALUES (1);
  INSERT OR IGNORE INTO schema_version (version) VALUES (2);
  INSERT OR IGNORE INTO schema_version (version) VALUES (3);
`;

/** Seed episodes for two complete sessions. */
function seedEpisodes(store: EpisodeStore): void {
  const baseTime = Date.now() - 60000;

  // Session 1: 3 episodes including stop
  store.insert({
    id: uuidv7(),
    session_id: 'session-1',
    timestamp: baseTime,
    event_type: 'tool_use',
    payload: { tool_name: 'Read', tool_input: 'src/app.ts', tool_output: 'file contents' },
  });
  store.insert({
    id: uuidv7(),
    session_id: 'session-1',
    timestamp: baseTime + 1000,
    event_type: 'tool_use',
    payload: { tool_name: 'Edit', tool_input: 'src/app.ts', tool_output: 'edited ok' },
  });
  store.insert({
    id: uuidv7(),
    session_id: 'session-1',
    timestamp: baseTime + 2000,
    event_type: 'stop',
    payload: {},
  });

  // Session 2: 3 episodes including stop
  store.insert({
    id: uuidv7(),
    session_id: 'session-2',
    timestamp: baseTime + 3000,
    event_type: 'tool_use',
    payload: { tool_name: 'Bash', tool_input: 'npm test', tool_output: 'all passed' },
  });
  store.insert({
    id: uuidv7(),
    session_id: 'session-2',
    timestamp: baseTime + 4000,
    event_type: 'tool_use',
    payload: { tool_name: 'Write', tool_input: 'src/new.ts', tool_output: 'written' },
  });
  store.insert({
    id: uuidv7(),
    session_id: 'session-2',
    timestamp: baseTime + 5000,
    event_type: 'stop',
    payload: {},
  });
}

describe('analyzeEpisodes integration', () => {
  let db: Database.Database;
  let episodeStore: EpisodeStore;
  let playbookStore: PlaybookStore;

  beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = 'test-key';
    db = new Database(':memory:');
    db.exec(INIT_SQL);
    episodeStore = createEpisodeStore(db);
    playbookStore = createPlaybookStore(db);
  });

  afterEach(() => {
    db.close();
  });

  it('full pipeline: groups episodes, calls mocked LLM, writes patterns', async () => {
    seedEpisodes(episodeStore);

    const result = await analyzeEpisodes(episodeStore, playbookStore, db);

    expect(result.patternsExtracted).toBeGreaterThan(0);
    expect(result.episodesProcessed).toBe(6);
    expect(result.sessionsAnalyzed).toBe(2);
    expect(playbookStore.count()).toBeGreaterThan(0);
  });

  it('returns early with zero counts when no unprocessed episodes', async () => {
    // No episodes seeded
    const result = await analyzeEpisodes(episodeStore, playbookStore, db);

    expect(result.episodesProcessed).toBe(0);
    expect(result.sessionsAnalyzed).toBe(0);
    expect(result.patternsExtracted).toBe(0);
  });

  it('records scribe_run with status=completed on success', async () => {
    seedEpisodes(episodeStore);

    await analyzeEpisodes(episodeStore, playbookStore, db);

    const run = db.prepare('SELECT * FROM scribe_runs WHERE status = ?').get('completed') as {
      status: string;
      episodes_processed: number;
    };
    expect(run).toBeDefined();
    expect(run.status).toBe('completed');
    expect(run.episodes_processed).toBe(6);
  });

  it('records scribe_run with status=failed on LLM error', async () => {
    seedEpisodes(episodeStore);

    // Override the mock to throw
    const Anthropic = (await import('@anthropic-ai/sdk')).default;
    vi.mocked(Anthropic).mockImplementationOnce(() => ({
      messages: {
        create: vi.fn().mockRejectedValue(new Error('API rate limit exceeded')),
      },
    }) as any);

    await expect(
      analyzeEpisodes(episodeStore, playbookStore, db)
    ).rejects.toThrow('API rate limit exceeded');

    const run = db.prepare('SELECT * FROM scribe_runs WHERE status = ?').get('failed') as {
      status: string;
      error_message: string;
    };
    expect(run).toBeDefined();
    expect(run.status).toBe('failed');
    expect(run.error_message).toContain('API rate limit');
  });

  it('throws clear error when ANTHROPIC_API_KEY is missing', async () => {
    delete process.env.ANTHROPIC_API_KEY;

    await expect(
      analyzeEpisodes(episodeStore, playbookStore, db)
    ).rejects.toThrow('ANTHROPIC_API_KEY');
  });
});

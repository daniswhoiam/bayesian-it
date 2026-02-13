import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { v7 as uuidv7 } from 'uuid';
import { createEpisodeStore } from '../../storage/episodes.js';
import type { Episode, EpisodeStore } from '../../storage/types.js';
import { groupUnprocessedEpisodes, summarizeEpisode } from '../episode-grouper.js';

/** SQL to initialize a v3 schema in-memory (mirrors a fully-migrated database). */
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

/** Create a valid Episode with sensible defaults, overridable per field. */
function makeEpisode(overrides: Partial<Episode> = {}): Episode {
  return {
    id: uuidv7(),
    session_id: 'test-session',
    timestamp: Date.now(),
    event_type: 'tool_use',
    payload: {
      tool_name: 'Read',
      tool_input: { file_path: '/test/file.ts' },
      tool_output: 'file contents here',
    },
    ...overrides,
  };
}

describe('groupUnprocessedEpisodes', () => {
  let db: Database.Database;
  let store: EpisodeStore;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(INIT_SQL);
    store = createEpisodeStore(db);
  });

  afterEach(() => {
    db.close();
  });

  it('returns empty array when store has no episodes', () => {
    const batches = groupUnprocessedEpisodes(store, {});
    expect(batches).toEqual([]);
  });

  it('groups episodes by session_id', () => {
    // Session s1: 2 episodes including stop
    store.insert(makeEpisode({ session_id: 's1', timestamp: 100, event_type: 'tool_use' }));
    store.insert(makeEpisode({ session_id: 's1', timestamp: 200, event_type: 'stop' }));
    // Session s2: 2 episodes including stop
    store.insert(makeEpisode({ session_id: 's2', timestamp: 150, event_type: 'tool_use' }));
    store.insert(makeEpisode({ session_id: 's2', timestamp: 250, event_type: 'stop' }));

    const batches = groupUnprocessedEpisodes(store, {});
    expect(batches).toHaveLength(2);

    const sessionIds = batches.map((b) => b.sessionId).sort();
    expect(sessionIds).toEqual(['s1', 's2']);

    const s1 = batches.find((b) => b.sessionId === 's1')!;
    expect(s1.episodes).toHaveLength(2);
    expect(s1.hasStopEvent).toBe(true);

    const s2 = batches.find((b) => b.sessionId === 's2')!;
    expect(s2.episodes).toHaveLength(2);
    expect(s2.hasStopEvent).toBe(true);
  });

  it('excludes sessions without a stop event (incomplete sessions)', () => {
    // Session A: 2 episodes, no stop
    store.insert(makeEpisode({ session_id: 'session-A', timestamp: 100, event_type: 'tool_use' }));
    store.insert(makeEpisode({ session_id: 'session-A', timestamp: 200, event_type: 'tool_use' }));
    // Session B: 1 stop event
    store.insert(makeEpisode({ session_id: 'session-B', timestamp: 150, event_type: 'stop' }));

    const batches = groupUnprocessedEpisodes(store, {});
    expect(batches).toHaveLength(1);
    expect(batches[0].sessionId).toBe('session-B');
    expect(batches[0].hasStopEvent).toBe(true);
  });

  it('respects lastProcessedTimestamp — only includes episodes after that time', () => {
    store.insert(makeEpisode({ session_id: 'sa', timestamp: 100, event_type: 'tool_use' }));
    store.insert(makeEpisode({ session_id: 'sa', timestamp: 200, event_type: 'stop' }));
    store.insert(makeEpisode({ session_id: 'sb', timestamp: 300, event_type: 'tool_use' }));
    store.insert(makeEpisode({ session_id: 'sb', timestamp: 400, event_type: 'stop' }));

    const batches = groupUnprocessedEpisodes(store, { lastProcessedTimestamp: 250 });
    expect(batches).toHaveLength(1);
    expect(batches[0].sessionId).toBe('sb');
    expect(batches[0].episodes).toHaveLength(2);
  });
});

describe('summarizeEpisode', () => {
  it('truncates tool_input to 200 chars', () => {
    const longInput = 'x'.repeat(500);
    const episode = makeEpisode({
      payload: {
        tool_name: 'Write',
        tool_input: longInput,
        tool_output: 'ok',
      },
    });

    const summary = summarizeEpisode(episode);
    expect(summary.input_summary.length).toBe(203); // 200 + "..."
    expect(summary.input_summary.endsWith('...')).toBe(true);
  });

  it('detects failure from tool_output containing "error"', () => {
    const episode = makeEpisode({
      payload: {
        tool_name: 'Bash',
        tool_input: 'npm test',
        tool_output: 'Error: test failed',
      },
    });

    const summary = summarizeEpisode(episode);
    expect(summary.success).toBe(false);
  });

  it('returns success=true for clean output', () => {
    const episode = makeEpisode({
      payload: {
        tool_name: 'Read',
        tool_input: { file_path: '/test.ts' },
        tool_output: 'file contents here',
      },
    });

    const summary = summarizeEpisode(episode);
    expect(summary.success).toBe(true);
    expect(summary.event_type).toBe('tool_use');
    expect(summary.tool_name).toBe('Read');
  });
});

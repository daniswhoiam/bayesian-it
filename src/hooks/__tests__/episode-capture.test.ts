import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { capturePostToolUse, captureStop } from '../episode-capture.js';
import { createEpisodeStore } from '../../storage/index.js';
import type { PostToolUseInput, StopInput } from '../types.js';

/** SQL to initialize schema (mirrors src/storage/index.ts initSchema). */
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
  CREATE TABLE IF NOT EXISTS schema_version (
    version INTEGER PRIMARY KEY,
    applied_at INTEGER DEFAULT (unixepoch())
  );
  INSERT OR IGNORE INTO schema_version (version) VALUES (1);
`;

function makePostToolUseInput(
  overrides: Partial<PostToolUseInput> = {},
): PostToolUseInput {
  return {
    session_id: 'test-session-001',
    transcript_path: '/tmp/transcript.json',
    cwd: '/projects/test-project',
    permission_mode: 'default',
    hook_event_name: 'PostToolUse' as const,
    tool_name: 'Read',
    tool_input: { file_path: '/src/index.ts' },
    tool_response: { content: 'file contents here' },
    tool_use_id: 'tool-use-123',
    ...overrides,
  };
}

function makeStopInput(overrides: Partial<StopInput> = {}): StopInput {
  return {
    session_id: 'test-session-001',
    transcript_path: '/tmp/transcript.json',
    cwd: '/projects/test-project',
    permission_mode: 'default',
    hook_event_name: 'Stop' as const,
    stop_hook_active: true,
    ...overrides,
  };
}

describe('capturePostToolUse', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(INIT_SQL);
  });

  afterEach(() => {
    db.close();
  });

  it('creates a tool_use episode with correct session_id and event_type', () => {
    const input = makePostToolUseInput();
    capturePostToolUse(input, db);

    const store = createEpisodeStore(db);
    const episodes = store.findBySession('test-session-001');
    expect(episodes).toHaveLength(1);
    expect(episodes[0].session_id).toBe('test-session-001');
    expect(episodes[0].event_type).toBe('tool_use');
  });

  it('generates a valid UUID id', () => {
    capturePostToolUse(makePostToolUseInput(), db);

    const store = createEpisodeStore(db);
    const episodes = store.findBySession('test-session-001');
    expect(episodes[0].id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('sets timestamp to a recent positive integer', () => {
    const before = Date.now();
    capturePostToolUse(makePostToolUseInput(), db);
    const after = Date.now();

    const store = createEpisodeStore(db);
    const episodes = store.findBySession('test-session-001');
    expect(episodes[0].timestamp).toBeGreaterThanOrEqual(before);
    expect(episodes[0].timestamp).toBeLessThanOrEqual(after);
  });

  it('maps tool_name, tool_input, and tool_response to payload', () => {
    const input = makePostToolUseInput({
      tool_name: 'Write',
      tool_input: { file_path: '/a.ts', content: 'code' },
      tool_response: { success: true },
    });
    capturePostToolUse(input, db);

    const store = createEpisodeStore(db);
    const episodes = store.findBySession('test-session-001');
    const payload = episodes[0].payload;
    expect(payload.tool_name).toBe('Write');
    expect(payload.tool_input).toEqual({ file_path: '/a.ts', content: 'code' });
    expect(payload.tool_output).toEqual({ success: true });
  });

  it('includes context.project_path from input.cwd', () => {
    capturePostToolUse(
      makePostToolUseInput({ cwd: '/my/project' }),
      db,
    );

    const store = createEpisodeStore(db);
    const episodes = store.findBySession('test-session-001');
    expect(episodes[0].payload.context?.project_path).toBe('/my/project');
  });

  it('creates separate episodes on multiple calls', () => {
    capturePostToolUse(makePostToolUseInput(), db);
    capturePostToolUse(makePostToolUseInput(), db);
    capturePostToolUse(makePostToolUseInput(), db);

    const store = createEpisodeStore(db);
    const episodes = store.findBySession('test-session-001');
    expect(episodes).toHaveLength(3);

    const ids = new Set(episodes.map((e) => e.id));
    expect(ids.size).toBe(3);
  });
});

describe('captureStop', () => {
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(INIT_SQL);
  });

  afterEach(() => {
    db.close();
  });

  it('creates a stop episode with correct session_id and event_type', () => {
    captureStop(makeStopInput(), db);

    const store = createEpisodeStore(db);
    const episodes = store.findBySession('test-session-001');
    expect(episodes).toHaveLength(1);
    expect(episodes[0].session_id).toBe('test-session-001');
    expect(episodes[0].event_type).toBe('stop');
  });

  it('includes context.project_path from input.cwd', () => {
    captureStop(makeStopInput({ cwd: '/other/project' }), db);

    const store = createEpisodeStore(db);
    const episodes = store.findBySession('test-session-001');
    expect(episodes[0].payload.context?.project_path).toBe('/other/project');
  });

  it('includes metadata.stop_hook_active from input', () => {
    captureStop(makeStopInput({ stop_hook_active: true }), db);

    const store = createEpisodeStore(db);
    const episodes = store.findBySession('test-session-001');
    expect(episodes[0].payload.metadata?.stop_hook_active).toBe(true);
  });

  it('works with stop_hook_active = false', () => {
    captureStop(makeStopInput({ stop_hook_active: false }), db);

    const store = createEpisodeStore(db);
    const episodes = store.findBySession('test-session-001');
    expect(episodes[0].payload.metadata?.stop_hook_active).toBe(false);
  });
});

describe('error handling', () => {
  it('does not throw when database is closed', () => {
    const db = new Database(':memory:');
    db.exec(INIT_SQL);
    db.close();

    expect(() => {
      capturePostToolUse(makePostToolUseInput(), db);
    }).not.toThrow();

    expect(() => {
      captureStop(makeStopInput(), db);
    }).not.toThrow();
  });
});

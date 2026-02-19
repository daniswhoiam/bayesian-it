import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { v7 as uuidv7 } from 'uuid';
import Database from 'better-sqlite3';
import { createMarkdownPlaybookStore } from '../../../storage/playbook.js';
import { createEpisodeStore } from '../../../storage/episodes.js';
import { registerGetUnanalyzedEpisodesTool } from '../get-unanalyzed-episodes.js';
import type { EpisodeStore } from '../../../storage/types.js';

/** Initialize the database schema for testing. */
function initTestDb(db: Database.Database): void {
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
}

/** Insert a test episode into the database via the EpisodeStore. */
function insertEpisode(
  store: EpisodeStore,
  sessionId: string,
  eventType: 'tool_use' | 'stop',
  timestamp: number,
): void {
  store.insert({
    id: uuidv7(),
    session_id: sessionId,
    timestamp,
    event_type: eventType,
    payload: eventType === 'tool_use'
      ? { tool_name: 'Bash', tool_input: 'npm test', tool_output: 'PASS' }
      : { metadata: { reason: 'session_end' } },
  });
}

/** Helper to parse a tool call response. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseResponse(result: any): Record<string, unknown> {
  const text = (result.content as Array<{ type: string; text: string }>)[0].text;
  return JSON.parse(text);
}

/** Helper to get the raw text from a tool call response. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getResponseText(result: any): string {
  return (result.content as Array<{ type: string; text: string }>)[0].text;
}

describe('get_unanalyzed_episodes MCP tool', () => {
  let testDir: string;
  let db: Database.Database;
  let episodeStore: EpisodeStore;

  beforeEach(() => {
    testDir = mkdtempSync(join(tmpdir(), 'get-unanalyzed-test-'));
    db = new Database(':memory:');
    initTestDb(db);
    episodeStore = createEpisodeStore(db);
  });

  afterEach(() => {
    db.close();
    rmSync(testDir, { recursive: true, force: true });
  });

  it('appears in listTools', async () => {
    const playbookStore = createMarkdownPlaybookStore(testDir);

    const server = new McpServer({ name: 'test-list-tools', version: '0.1.0' });
    registerGetUnanalyzedEpisodesTool(server, episodeStore, playbookStore, db);

    const client = new Client({ name: 'test-client', version: '0.1.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);

    const { tools } = await client.listTools();
    const toolNames = tools.map((t) => t.name);
    expect(toolNames).toContain('get_unanalyzed_episodes');

    await client.close();
    await server.close();
  });

  it('returns episode data when unprocessed episodes exist', async () => {
    const playbookStore = createMarkdownPlaybookStore(testDir);
    const now = Date.now();

    // Session 1: 2 tool_use + 1 stop
    insertEpisode(episodeStore, 'session-a', 'tool_use', now - 4000);
    insertEpisode(episodeStore, 'session-a', 'tool_use', now - 3000);
    insertEpisode(episodeStore, 'session-a', 'stop', now - 2000);

    // Session 2: 1 tool_use + 1 stop
    insertEpisode(episodeStore, 'session-b', 'tool_use', now - 1000);
    insertEpisode(episodeStore, 'session-b', 'stop', now - 500);

    const server = new McpServer({ name: 'test-episodes-exist', version: '0.1.0' });
    registerGetUnanalyzedEpisodesTool(server, episodeStore, playbookStore, db);

    const client = new Client({ name: 'test-client', version: '0.1.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);

    const result = await client.callTool({ name: 'get_unanalyzed_episodes', arguments: {} });
    const parsed = parseResponse(result);

    expect(typeof parsed.run_id).toBe('number');
    expect(parsed.episode_count).toBe(5);
    expect(parsed.session_count).toBe(2);
    expect(typeof parsed.analysis_prompt).toBe('string');
    expect((parsed.analysis_prompt as string).length).toBeGreaterThan(0);
    expect(typeof parsed.system_prompt).toBe('string');
    expect((parsed.system_prompt as string).length).toBeGreaterThan(0);
    expect(parsed.output_schema).toBeDefined();
    expect((parsed.output_schema as Record<string, unknown>).type).toBe('object');

    await client.close();
    await server.close();
  });

  it('returns episode_count 0 and no run_id when no episodes exist', async () => {
    const playbookStore = createMarkdownPlaybookStore(testDir);

    const server = new McpServer({ name: 'test-no-episodes', version: '0.1.0' });
    registerGetUnanalyzedEpisodesTool(server, episodeStore, playbookStore, db);

    const client = new Client({ name: 'test-client', version: '0.1.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);

    const result = await client.callTool({ name: 'get_unanalyzed_episodes', arguments: {} });
    const parsed = parseResponse(result);

    expect(parsed.episode_count).toBe(0);
    expect(parsed.run_id).toBeNull();
    expect(parsed.session_count).toBe(0);
    expect(parsed.message).toBe('No unprocessed episodes found.');

    await client.close();
    await server.close();
  });

  it('concurrency guard blocks when a run is already in progress', async () => {
    const playbookStore = createMarkdownPlaybookStore(testDir);

    // Insert a running scribe_run
    db.prepare("INSERT INTO scribe_runs (status) VALUES ('running')").run();

    const server = new McpServer({ name: 'test-concurrency', version: '0.1.0' });
    registerGetUnanalyzedEpisodesTool(server, episodeStore, playbookStore, db);

    const client = new Client({ name: 'test-client', version: '0.1.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);

    const result = await client.callTool({ name: 'get_unanalyzed_episodes', arguments: {} });
    expect(result.isError).toBe(true);
    const text = getResponseText(result);
    expect(text).toContain('already in progress');

    await client.close();
    await server.close();
  });

  it('force=true re-analyzes all episodes including previously processed ones', async () => {
    const playbookStore = createMarkdownPlaybookStore(testDir);
    const now = Date.now();

    // Insert episodes with timestamps in the past
    insertEpisode(episodeStore, 'session-old', 'tool_use', now - 5000);
    insertEpisode(episodeStore, 'session-old', 'stop', now - 4000);

    // Create a completed run with last_episode_timestamp set AFTER the episodes
    db.prepare(
      "INSERT INTO scribe_runs (status, last_episode_timestamp, completed_at) VALUES ('completed', ?, unixepoch())"
    ).run(now);

    const server1 = new McpServer({ name: 'test-force-false', version: '0.1.0' });
    registerGetUnanalyzedEpisodesTool(server1, episodeStore, playbookStore, db);

    const client1 = new Client({ name: 'test-client-1', version: '0.1.0' });
    const [ct1, st1] = InMemoryTransport.createLinkedPair();
    await server1.connect(st1);
    await client1.connect(ct1);

    // force=false should return 0 episodes (all already processed)
    const result1 = await client1.callTool({ name: 'get_unanalyzed_episodes', arguments: { force: false } });
    const parsed1 = parseResponse(result1);
    expect(parsed1.episode_count).toBe(0);
    expect(parsed1.run_id).toBeNull();

    await client1.close();
    await server1.close();

    // force=true should return the episodes
    const server2 = new McpServer({ name: 'test-force-true', version: '0.1.0' });
    registerGetUnanalyzedEpisodesTool(server2, episodeStore, playbookStore, db);

    const client2 = new Client({ name: 'test-client-2', version: '0.1.0' });
    const [ct2, st2] = InMemoryTransport.createLinkedPair();
    await server2.connect(st2);
    await client2.connect(ct2);

    const result2 = await client2.callTool({ name: 'get_unanalyzed_episodes', arguments: { force: true } });
    const parsed2 = parseResponse(result2);
    expect(parsed2.episode_count).toBe(2);
    expect(typeof parsed2.run_id).toBe('number');

    await client2.close();
    await server2.close();
  });

  it('returns error when db is null', async () => {
    const playbookStore = createMarkdownPlaybookStore(testDir);

    const server = new McpServer({ name: 'test-null-db', version: '0.1.0' });
    registerGetUnanalyzedEpisodesTool(server, episodeStore, playbookStore, null);

    const client = new Client({ name: 'test-client', version: '0.1.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);

    const result = await client.callTool({ name: 'get_unanalyzed_episodes', arguments: {} });
    expect(result.isError).toBe(true);
    const text = getResponseText(result);
    expect(text).toContain('No database found');

    await client.close();
    await server.close();
  });
});

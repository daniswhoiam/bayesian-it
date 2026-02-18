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
import type { Pattern, EpisodeStore } from '../../../storage/types.js';
import { registerGetStatusTool } from '../get-status.js';

/** Create a valid Pattern with sensible defaults, overridable per field. */
function makePattern(overrides: Partial<Pattern> = {}): Pattern {
  return {
    id: uuidv7(),
    pattern_type: 'pattern',
    title: 'Test Pattern',
    context_type: 'testing',
    confidence: 'medium',
    rule: 'Always write tests first',
    evidence_summary: 'Observed in 5 sessions',
    observation_count: 5,
    success_count: 4,
    failure_count: 1,
    metadata: {},
    ...overrides,
  };
}

/** Create a no-op episode store with configurable count. */
function makeEpisodeStore(count: number): EpisodeStore {
  return {
    insert() { /* no-op */ },
    findBySession: () => [],
    findByTimeRange: () => [],
    findRecent: () => [],
    count: () => count,
  };
}

/** Helper to parse the get_status response. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseResponse(result: any): Record<string, unknown> {
  const text = (result.content as Array<{ type: string; text: string }>)[0].text;
  return JSON.parse(text);
}

describe('get_status MCP tool', () => {
  let testDir: string;

  beforeEach(() => {
    testDir = mkdtempSync(join(tmpdir(), 'get-status-test-'));
  });

  afterEach(() => {
    rmSync(testDir, { recursive: true, force: true });
  });

  it('returns episode_count, pattern_count, learning_status, and scribe_runs', async () => {
    const store = createMarkdownPlaybookStore(testDir);
    store.insert(makePattern({ metadata: { source: 'learned' } }));
    store.insert(makePattern({ metadata: { source: 'pre-seeded' } }));
    store.insert(makePattern({ metadata: {} })); // defaults to learned

    const episodeStore = makeEpisodeStore(42);

    // Create an in-memory DB with scribe_runs table
    const db = new Database(':memory:');
    db.exec(`
      CREATE TABLE scribe_runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        started_at INTEGER NOT NULL,
        completed_at INTEGER,
        episodes_processed INTEGER NOT NULL DEFAULT 0,
        patterns_extracted INTEGER NOT NULL DEFAULT 0,
        anti_patterns_extracted INTEGER NOT NULL DEFAULT 0,
        last_episode_timestamp INTEGER,
        status TEXT NOT NULL DEFAULT 'running',
        error_message TEXT
      )
    `);
    db.prepare(`INSERT INTO scribe_runs (started_at, completed_at, episodes_processed, patterns_extracted, anti_patterns_extracted, status)
                VALUES (?, ?, ?, ?, ?, ?)`).run(1000, 1050, 10, 3, 1, 'completed');

    const server = new McpServer({ name: 'test-get-status', version: '0.1.0' });
    registerGetStatusTool(server, store, episodeStore, db);

    const client = new Client({ name: 'test-client', version: '0.1.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);

    const result = await client.callTool({ name: 'get_status', arguments: {} });
    const parsed = parseResponse(result);

    expect(parsed.episode_count).toBe(42);
    expect(parsed.pattern_count).toEqual({ total: 3, learned: 2, pre_seeded: 1 });
    expect(parsed.learning_mode).toBe('active');
    expect(parsed.learning_message).toBeDefined();
    expect(parsed.scribe_runs).toHaveLength(1);

    await client.close();
    await server.close();
    db.close();
  });

  it('returns episode_count of 0 and empty scribe_runs when no database exists (null db)', async () => {
    const store = createMarkdownPlaybookStore(testDir);
    const episodeStore = makeEpisodeStore(0);

    const server = new McpServer({ name: 'test-get-status-null', version: '0.1.0' });
    registerGetStatusTool(server, store, episodeStore, null);

    const client = new Client({ name: 'test-client', version: '0.1.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);

    const result = await client.callTool({ name: 'get_status', arguments: {} });
    const parsed = parseResponse(result);

    expect(parsed.episode_count).toBe(0);
    expect(parsed.pattern_count).toEqual({ total: 0, learned: 0, pre_seeded: 0 });
    expect(parsed.learning_mode).toBe('learning');
    expect(parsed.scribe_runs).toEqual([]);

    await client.close();
    await server.close();
  });

  it('returns correct learning mode ("learning" when 0 learned patterns, "active" otherwise)', async () => {
    // Only pre-seeded patterns -> learning mode
    const learningDir = mkdtempSync(join(tmpdir(), 'get-status-learning-'));
    const learningStore = createMarkdownPlaybookStore(learningDir);
    learningStore.insert(makePattern({ metadata: { source: 'pre-seeded' } }));

    const server1 = new McpServer({ name: 'test-learning-mode', version: '0.1.0' });
    registerGetStatusTool(server1, learningStore, makeEpisodeStore(5), null);

    const client1 = new Client({ name: 'test-client-1', version: '0.1.0' });
    const [ct1, st1] = InMemoryTransport.createLinkedPair();
    await server1.connect(st1);
    await client1.connect(ct1);

    const result1 = await client1.callTool({ name: 'get_status', arguments: {} });
    const parsed1 = parseResponse(result1);
    expect(parsed1.learning_mode).toBe('learning');

    await client1.close();
    await server1.close();

    // Has learned patterns -> active mode
    const activeDir = mkdtempSync(join(tmpdir(), 'get-status-active-'));
    const activeStore = createMarkdownPlaybookStore(activeDir);
    activeStore.insert(makePattern({ metadata: {} })); // no source = learned

    const server2 = new McpServer({ name: 'test-active-mode', version: '0.1.0' });
    registerGetStatusTool(server2, activeStore, makeEpisodeStore(10), null);

    const client2 = new Client({ name: 'test-client-2', version: '0.1.0' });
    const [ct2, st2] = InMemoryTransport.createLinkedPair();
    await server2.connect(st2);
    await client2.connect(ct2);

    const result2 = await client2.callTool({ name: 'get_status', arguments: {} });
    const parsed2 = parseResponse(result2);
    expect(parsed2.learning_mode).toBe('active');

    await client2.close();
    await server2.close();

    rmSync(learningDir, { recursive: true, force: true });
    rmSync(activeDir, { recursive: true, force: true });
  });

  it('returns recent scribe_runs ordered by started_at DESC, limited to 3', async () => {
    const store = createMarkdownPlaybookStore(testDir);
    const episodeStore = makeEpisodeStore(100);

    const db = new Database(':memory:');
    db.exec(`
      CREATE TABLE scribe_runs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        started_at INTEGER NOT NULL,
        completed_at INTEGER,
        episodes_processed INTEGER NOT NULL DEFAULT 0,
        patterns_extracted INTEGER NOT NULL DEFAULT 0,
        anti_patterns_extracted INTEGER NOT NULL DEFAULT 0,
        last_episode_timestamp INTEGER,
        status TEXT NOT NULL DEFAULT 'running',
        error_message TEXT
      )
    `);

    // Insert 5 runs
    const insert = db.prepare(`INSERT INTO scribe_runs (started_at, completed_at, episodes_processed, patterns_extracted, anti_patterns_extracted, status)
                               VALUES (?, ?, ?, ?, ?, ?)`);
    insert.run(1000, 1050, 10, 3, 1, 'completed');
    insert.run(2000, 2050, 15, 5, 2, 'completed');
    insert.run(3000, 3050, 20, 7, 3, 'completed');
    insert.run(4000, 4050, 25, 8, 4, 'completed');
    insert.run(5000, 5050, 30, 10, 5, 'completed');

    const server = new McpServer({ name: 'test-scribe-runs', version: '0.1.0' });
    registerGetStatusTool(server, store, episodeStore, db);

    const client = new Client({ name: 'test-client', version: '0.1.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);

    const result = await client.callTool({ name: 'get_status', arguments: {} });
    const parsed = parseResponse(result);

    const runs = parsed.scribe_runs as Array<Record<string, unknown>>;
    expect(runs).toHaveLength(3);
    // Should be ordered DESC by started_at: 5000, 4000, 3000
    expect(runs[0].started_at).toBe(5000);
    expect(runs[1].started_at).toBe(4000);
    expect(runs[2].started_at).toBe(3000);

    // Verify run fields
    expect(runs[0]).toHaveProperty('episodes_processed');
    expect(runs[0]).toHaveProperty('patterns_extracted');
    expect(runs[0]).toHaveProperty('anti_patterns_extracted');
    expect(runs[0]).toHaveProperty('status');

    await client.close();
    await server.close();
    db.close();
  });
});

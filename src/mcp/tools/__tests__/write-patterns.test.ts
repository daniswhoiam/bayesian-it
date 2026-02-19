import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import Database from 'better-sqlite3';
import { createMarkdownPlaybookStore } from '../../../storage/playbook.js';
import { registerWritePatternsTool } from '../write-patterns.js';

/** Initialize the database schema for testing. */
function initTestDb(db: Database.Database): void {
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
}

/** Create a valid extracted pattern object conforming to the input schema. */
function makeExtractedPattern(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    pattern_type: 'pattern',
    title: 'Test Pattern',
    context_type: 'testing',
    rule: 'Always test first',
    evidence_summary: 'Seen in 3 sessions',
    observation_count: 3,
    success_count: 3,
    failure_count: 0,
    causation_label: 'likely_causal',
    counterfactual_reasoning: 'Without testing first, bugs would likely be caught later.',
    ...overrides,
  };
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

/** Create a connected MCP client/server pair with write_patterns registered. */
async function createTestSetup(
  testDir: string,
  db: Database.Database | null,
  serverName: string,
): Promise<{ client: Client; server: McpServer; playbookStore: ReturnType<typeof createMarkdownPlaybookStore> }> {
  const playbookStore = createMarkdownPlaybookStore(testDir);
  const server = new McpServer({ name: serverName, version: '0.1.0' });
  registerWritePatternsTool(server, playbookStore, db);

  const client = new Client({ name: 'test-client', version: '0.1.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  await client.connect(clientTransport);

  return { client, server, playbookStore };
}

describe('write_patterns MCP tool', () => {
  let testDir: string;
  let db: Database.Database;

  beforeEach(() => {
    testDir = mkdtempSync(join(tmpdir(), 'write-patterns-test-'));
    db = new Database(':memory:');
    initTestDb(db);
  });

  afterEach(() => {
    db.close();
    rmSync(testDir, { recursive: true, force: true });
  });

  it('appears in listTools', async () => {
    const { client, server } = await createTestSetup(testDir, db, 'test-list-tools');

    const { tools } = await client.listTools();
    const toolNames = tools.map((t) => t.name);
    expect(toolNames).toContain('write_patterns');

    await client.close();
    await server.close();
  });

  it('writes patterns and completes scribe_run', async () => {
    // Insert a running scribe_run
    const runInfo = db.prepare("INSERT INTO scribe_runs (status) VALUES ('running')").run();
    const runId = Number(runInfo.lastInsertRowid);

    const { client, server } = await createTestSetup(testDir, db, 'test-write-patterns');

    const result = await client.callTool({
      name: 'write_patterns',
      arguments: {
        run_id: runId,
        patterns: [
          makeExtractedPattern({ pattern_type: 'pattern', title: 'Pattern One' }),
          makeExtractedPattern({ pattern_type: 'anti_pattern', title: 'Anti-Pattern One' }),
        ],
        episodes_processed: 5,
        last_episode_timestamp: Date.now(),
      },
    });

    const parsed = parseResponse(result);
    expect(parsed.patterns_extracted).toBe(1);
    expect(parsed.anti_patterns_extracted).toBe(1);
    expect(parsed.episodes_processed).toBe(5);

    // Verify scribe_run was updated to completed
    const row = db.prepare('SELECT status, episodes_processed FROM scribe_runs WHERE id = ?').get(runId) as {
      status: string;
      episodes_processed: number;
    };
    expect(row.status).toBe('completed');
    expect(row.episodes_processed).toBe(5);

    await client.close();
    await server.close();
  });

  it('rejects invalid run_id', async () => {
    const { client, server } = await createTestSetup(testDir, db, 'test-invalid-run-id');

    const result = await client.callTool({
      name: 'write_patterns',
      arguments: {
        run_id: 999,
        patterns: [makeExtractedPattern()],
        episodes_processed: 1,
        last_episode_timestamp: Date.now(),
      },
    });

    expect(result.isError).toBe(true);
    const text = getResponseText(result);
    expect(text).toContain('not found');

    await client.close();
    await server.close();
  });

  it('rejects run_id not in running status', async () => {
    // Insert a completed scribe_run
    const runInfo = db.prepare(
      "INSERT INTO scribe_runs (status, completed_at) VALUES ('completed', unixepoch())"
    ).run();
    const runId = Number(runInfo.lastInsertRowid);

    const { client, server } = await createTestSetup(testDir, db, 'test-wrong-status');

    const result = await client.callTool({
      name: 'write_patterns',
      arguments: {
        run_id: runId,
        patterns: [makeExtractedPattern()],
        episodes_processed: 1,
        last_episode_timestamp: Date.now(),
      },
    });

    expect(result.isError).toBe(true);
    const text = getResponseText(result);
    expect(text).toContain("not in 'running' status");

    await client.close();
    await server.close();
  });

  it('filters spurious patterns', async () => {
    const runInfo = db.prepare("INSERT INTO scribe_runs (status) VALUES ('running')").run();
    const runId = Number(runInfo.lastInsertRowid);

    const { client, server, playbookStore } = await createTestSetup(testDir, db, 'test-spurious-filter');

    const result = await client.callTool({
      name: 'write_patterns',
      arguments: {
        run_id: runId,
        patterns: [
          makeExtractedPattern({ title: 'Good Pattern', causation_label: 'causal' }),
          makeExtractedPattern({ title: 'Bad Pattern', causation_label: 'spurious' }),
        ],
        episodes_processed: 3,
        last_episode_timestamp: Date.now(),
      },
    });

    const parsed = parseResponse(result);
    expect(parsed.spurious_filtered).toBe(1);

    // Verify only the non-spurious pattern was written
    const allPatterns = playbookStore.findRelevant({});
    expect(allPatterns).toHaveLength(1);
    expect(allPatterns[0].title).toBe('Good Pattern');

    await client.close();
    await server.close();
  });

  it('deduplicates against existing patterns', async () => {
    const playbookStore = createMarkdownPlaybookStore(testDir);
    const { v7: uuidv7 } = await import('uuid');

    // Seed the playbook with an existing pattern
    playbookStore.insert({
      id: uuidv7(),
      pattern_type: 'pattern',
      title: 'Existing Pattern',
      context_type: 'testing',
      confidence: 'medium',
      rule: 'Original rule',
      evidence_summary: 'Original evidence',
      observation_count: 2,
      success_count: 2,
      failure_count: 0,
      metadata: { source: 'learned' },
    });

    const runInfo = db.prepare("INSERT INTO scribe_runs (status) VALUES ('running')").run();
    const runId = Number(runInfo.lastInsertRowid);

    // Register with the pre-seeded store
    const server = new McpServer({ name: 'test-dedup', version: '0.1.0' });
    registerWritePatternsTool(server, playbookStore, db);
    const client = new Client({ name: 'test-client', version: '0.1.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);

    const result = await client.callTool({
      name: 'write_patterns',
      arguments: {
        run_id: runId,
        patterns: [
          makeExtractedPattern({
            title: 'Existing Pattern',
            context_type: 'testing',
            observation_count: 5,
            success_count: 4,
            failure_count: 1,
          }),
        ],
        episodes_processed: 5,
        last_episode_timestamp: Date.now(),
      },
    });

    const parsed = parseResponse(result);
    expect(parsed.patterns_updated).toBe(1);

    // Should still be 1 pattern (merged, not duplicated)
    const allPatterns = playbookStore.findRelevant({});
    expect(allPatterns).toHaveLength(1);
    // Observation count should be merged (2 + 5 = 7)
    expect(allPatterns[0].observation_count).toBe(7);

    await client.close();
    await server.close();
  });

  it('marks scribe_run as failed on error', async () => {
    const runInfo = db.prepare("INSERT INTO scribe_runs (status) VALUES ('running')").run();
    const runId = Number(runInfo.lastInsertRowid);

    // Create a broken playbook store that throws on findByContext
    const brokenStore = {
      ...createMarkdownPlaybookStore(testDir),
      findByContext(): never {
        throw new Error('Storage failure');
      },
    };

    const server = new McpServer({ name: 'test-error-handling', version: '0.1.0' });
    registerWritePatternsTool(server, brokenStore, db);
    const client = new Client({ name: 'test-client', version: '0.1.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);

    const result = await client.callTool({
      name: 'write_patterns',
      arguments: {
        run_id: runId,
        patterns: [makeExtractedPattern()],
        episodes_processed: 1,
        last_episode_timestamp: Date.now(),
      },
    });

    expect(result.isError).toBe(true);
    const text = getResponseText(result);
    expect(text).toContain('Storage failure');

    // Verify scribe_run marked as failed
    const row = db.prepare('SELECT status, error_message FROM scribe_runs WHERE id = ?').get(runId) as {
      status: string;
      error_message: string;
    };
    expect(row.status).toBe('failed');
    expect(row.error_message).toContain('Storage failure');

    await client.close();
    await server.close();
  });

  it('returns error when db is null', async () => {
    const { client, server } = await createTestSetup(testDir, null, 'test-null-db');

    const result = await client.callTool({
      name: 'write_patterns',
      arguments: {
        run_id: 1,
        patterns: [makeExtractedPattern()],
        episodes_processed: 1,
        last_episode_timestamp: Date.now(),
      },
    });

    expect(result.isError).toBe(true);
    const text = getResponseText(result);
    expect(text).toContain('No database found');

    await client.close();
    await server.close();
  });
});

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import Database from 'better-sqlite3';
import { v7 as uuidv7 } from 'uuid';
import { createPlaybookStore } from '../../storage/playbook.js';
import type { Pattern } from '../../storage/types.js';
import { registerQueryPlaybookTool } from '../tools/query-playbook.js';

/** SQL to initialize a v2 schema (mirrors a fully-migrated database). */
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

  CREATE TABLE IF NOT EXISTS schema_version (
    version INTEGER PRIMARY KEY,
    applied_at INTEGER DEFAULT (unixepoch())
  );
  INSERT OR IGNORE INTO schema_version (version) VALUES (1);
  INSERT OR IGNORE INTO schema_version (version) VALUES (2);
`;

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

describe('query_playbook MCP tool', () => {
  let db: Database.Database;
  let client: Client;
  let server: McpServer;

  beforeEach(async () => {
    // Set up in-memory DB with v2 schema and seed data
    db = new Database(':memory:');
    db.exec(INIT_SQL);

    const store = createPlaybookStore(db);

    // Seed test patterns with diverse types, contexts, and confidence levels
    store.insert(makePattern({
      title: 'Use vitest for testing',
      pattern_type: 'pattern',
      context_type: 'testing',
      confidence: 'high',
      observation_count: 10,
      success_count: 9,
      failure_count: 1,
    }));
    store.insert(makePattern({
      title: 'Avoid console.log debugging',
      pattern_type: 'anti_pattern',
      context_type: 'debugging',
      confidence: 'medium',
      observation_count: 8,
      success_count: 2,
      failure_count: 6,
    }));
    store.insert(makePattern({
      title: 'Extract helper functions',
      pattern_type: 'pattern',
      context_type: 'refactoring',
      confidence: 'very_high',
      observation_count: 20,
      success_count: 18,
      failure_count: 2,
    }));
    store.insert(makePattern({
      title: 'Write tests before implementation',
      pattern_type: 'pattern',
      context_type: 'testing',
      confidence: 'low',
      observation_count: 3,
      success_count: 2,
      failure_count: 1,
    }));
    store.insert(makePattern({
      title: 'Avoid deeply nested callbacks',
      pattern_type: 'anti_pattern',
      context_type: 'refactoring',
      confidence: 'high',
      observation_count: 12,
      success_count: 3,
      failure_count: 9,
    }));

    // Set up MCP server and client via InMemoryTransport
    server = new McpServer({ name: 'test-bayesian', version: '0.1.0' });
    registerQueryPlaybookTool(server, store);

    client = new Client({ name: 'test-client', version: '0.1.0' });

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    await client.close();
    await server.close();
    db.close();
  });

  it('lists query_playbook in available tools', async () => {
    const { tools } = await client.listTools();
    const toolNames = tools.map((t) => t.name);
    expect(toolNames).toContain('query_playbook');
  });

  it('returns all patterns when no filters provided', async () => {
    const result = await client.callTool({
      name: 'query_playbook',
      arguments: {},
    });

    const text = (result.content as Array<{ type: string; text: string }>)[0].text;
    const patterns = JSON.parse(text);
    expect(patterns).toHaveLength(5);
  });

  it('filters by context_type', async () => {
    const result = await client.callTool({
      name: 'query_playbook',
      arguments: { context_type: 'testing' },
    });

    const text = (result.content as Array<{ type: string; text: string }>)[0].text;
    const patterns = JSON.parse(text);
    expect(patterns).toHaveLength(2);
    expect(patterns.every((p: { context: string }) => p.context === 'testing')).toBe(true);
  });

  it('filters by pattern_type', async () => {
    const result = await client.callTool({
      name: 'query_playbook',
      arguments: { pattern_type: 'anti_pattern' },
    });

    const text = (result.content as Array<{ type: string; text: string }>)[0].text;
    const patterns = JSON.parse(text);
    expect(patterns).toHaveLength(2);
    expect(patterns.every((p: { type: string }) => p.type === 'anti_pattern')).toBe(true);
  });

  it('filters by min_confidence', async () => {
    const result = await client.callTool({
      name: 'query_playbook',
      arguments: { min_confidence: 'high' },
    });

    const text = (result.content as Array<{ type: string; text: string }>)[0].text;
    const patterns = JSON.parse(text);
    // Should include very_high and high, but not medium or low
    expect(patterns).toHaveLength(3);
    const confidences = patterns.map((p: { confidence: string }) => p.confidence);
    expect(confidences).not.toContain('medium');
    expect(confidences).not.toContain('low');
  });

  it('respects limit parameter', async () => {
    const result = await client.callTool({
      name: 'query_playbook',
      arguments: { limit: 2 },
    });

    const text = (result.content as Array<{ type: string; text: string }>)[0].text;
    const patterns = JSON.parse(text);
    expect(patterns).toHaveLength(2);
  });

  it('returns friendly message when no patterns match', async () => {
    const result = await client.callTool({
      name: 'query_playbook',
      arguments: { context_type: 'nonexistent-context' },
    });

    const text = (result.content as Array<{ type: string; text: string }>)[0].text;
    expect(text).toContain('No patterns found');
  });

  it('returns patterns with confidence and observation data', async () => {
    const result = await client.callTool({
      name: 'query_playbook',
      arguments: { context_type: 'testing', pattern_type: 'pattern', min_confidence: 'high' },
    });

    const text = (result.content as Array<{ type: string; text: string }>)[0].text;
    const patterns = JSON.parse(text);
    expect(patterns).toHaveLength(1);

    const pattern = patterns[0];
    expect(pattern).toHaveProperty('title');
    expect(pattern).toHaveProperty('type');
    expect(pattern).toHaveProperty('confidence');
    expect(pattern).toHaveProperty('context');
    expect(pattern).toHaveProperty('rule');
    expect(pattern).toHaveProperty('evidence');
    expect(pattern).toHaveProperty('observations');
    expect(pattern).toHaveProperty('success_rate');

    expect(pattern.title).toBe('Use vitest for testing');
    expect(pattern.success_rate).toBe('90%');
  });
});

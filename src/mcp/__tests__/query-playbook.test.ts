import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { v7 as uuidv7 } from 'uuid';
import { createMarkdownPlaybookStore } from '../../storage/playbook.js';
import type { Pattern } from '../../storage/types.js';
import { registerQueryPlaybookTool } from '../tools/query-playbook.js';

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

/** Helper to parse the query_playbook response into { learning_status, patterns }. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseResponse(result: any): { learning_status: Record<string, unknown>; patterns: Array<Record<string, unknown>> } {
  const text = (result.content as Array<{ type: string; text: string }>)[0].text;
  return JSON.parse(text);
}

describe('query_playbook MCP tool', () => {
  let testDir: string;
  let client: Client;
  let server: McpServer;

  beforeEach(async () => {
    // Set up temp dir for Markdown-backed playbook store
    testDir = mkdtempSync(join(tmpdir(), 'query-playbook-test-'));

    const store = createMarkdownPlaybookStore(testDir);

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
    rmSync(testDir, { recursive: true, force: true });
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

    const parsed = parseResponse(result);
    expect(parsed.patterns).toHaveLength(5);
  });

  it('filters by context_type', async () => {
    const result = await client.callTool({
      name: 'query_playbook',
      arguments: { context_type: 'testing' },
    });

    const parsed = parseResponse(result);
    expect(parsed.patterns).toHaveLength(2);
    expect(parsed.patterns.every((p) => p.context === 'testing')).toBe(true);
  });

  it('filters by pattern_type', async () => {
    const result = await client.callTool({
      name: 'query_playbook',
      arguments: { pattern_type: 'anti_pattern' },
    });

    const parsed = parseResponse(result);
    expect(parsed.patterns).toHaveLength(2);
    expect(parsed.patterns.every((p) => p.type === 'anti_pattern')).toBe(true);
  });

  it('filters by min_confidence', async () => {
    const result = await client.callTool({
      name: 'query_playbook',
      arguments: { min_confidence: 'high' },
    });

    const parsed = parseResponse(result);
    // Should include very_high and high, but not medium or low
    expect(parsed.patterns).toHaveLength(3);
    const confidences = parsed.patterns.map((p) => p.confidence);
    expect(confidences).not.toContain('medium');
    expect(confidences).not.toContain('low');
  });

  it('respects limit parameter', async () => {
    const result = await client.callTool({
      name: 'query_playbook',
      arguments: { limit: 2 },
    });

    const parsed = parseResponse(result);
    expect(parsed.patterns).toHaveLength(2);
  });

  it('returns empty patterns array when no patterns match', async () => {
    const result = await client.callTool({
      name: 'query_playbook',
      arguments: { context_type: 'nonexistent-context' },
    });

    const parsed = parseResponse(result);
    expect(parsed.patterns).toHaveLength(0);
    expect(parsed.learning_status).toBeDefined();
  });

  it('returns patterns with confidence and observation data', async () => {
    const result = await client.callTool({
      name: 'query_playbook',
      arguments: { context_type: 'testing', pattern_type: 'pattern', min_confidence: 'high' },
    });

    const parsed = parseResponse(result);
    expect(parsed.patterns).toHaveLength(1);

    const pattern = parsed.patterns[0];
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

  // --- Phase 8: Learning status and source provenance tests ---

  it('response includes learning_status with active mode when learned patterns exist', async () => {
    const result = await client.callTool({
      name: 'query_playbook',
      arguments: {},
    });

    const parsed = parseResponse(result);
    expect(parsed.learning_status).toBeDefined();
    expect(parsed.learning_status.mode).toBe('active');
    expect(parsed.learning_status.learned_patterns).toBeGreaterThan(0);
  });

  it('response includes learning_status with learning mode when only pre-seeded patterns exist', async () => {
    // Create a fresh store with only pre-seeded patterns
    const freshDir = mkdtempSync(join(tmpdir(), 'query-playbook-learning-'));
    const freshStore = createMarkdownPlaybookStore(freshDir);
    freshStore.insert(makePattern({
      title: 'Pre-seeded pattern A',
      metadata: { source: 'pre-seeded' },
    }));
    freshStore.insert(makePattern({
      title: 'Pre-seeded pattern B',
      metadata: { source: 'pre-seeded' },
    }));

    const freshServer = new McpServer({ name: 'test-learning', version: '0.1.0' });
    registerQueryPlaybookTool(freshServer, freshStore);

    const freshClient = new Client({ name: 'test-client-learning', version: '0.1.0' });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await freshServer.connect(st);
    await freshClient.connect(ct);

    const result = await freshClient.callTool({
      name: 'query_playbook',
      arguments: {},
    });

    const parsed = parseResponse(result);
    expect(parsed.learning_status.mode).toBe('learning');
    expect(parsed.learning_status.pre_seeded_patterns).toBe(2);
    expect(parsed.learning_status.learned_patterns).toBe(0);
    expect(parsed.learning_status.message).toContain('learning mode');

    await freshClient.close();
    await freshServer.close();
    rmSync(freshDir, { recursive: true, force: true });
  });

  it('patterns include source field', async () => {
    // Create a store with both pre-seeded and learned patterns
    const mixDir = mkdtempSync(join(tmpdir(), 'query-playbook-mix-'));
    const mixStore = createMarkdownPlaybookStore(mixDir);
    mixStore.insert(makePattern({
      title: 'Seeded pattern',
      metadata: { source: 'pre-seeded' },
    }));
    mixStore.insert(makePattern({
      title: 'Learned pattern',
      metadata: { source: 'learned' },
    }));

    const mixServer = new McpServer({ name: 'test-mix', version: '0.1.0' });
    registerQueryPlaybookTool(mixServer, mixStore);

    const mixClient = new Client({ name: 'test-client-mix', version: '0.1.0' });
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await mixServer.connect(st);
    await mixClient.connect(ct);

    const result = await mixClient.callTool({
      name: 'query_playbook',
      arguments: {},
    });

    const parsed = parseResponse(result);
    const seeded = parsed.patterns.find((p) => p.title === 'Seeded pattern');
    const learned = parsed.patterns.find((p) => p.title === 'Learned pattern');
    expect(seeded?.source).toBe('pre-seeded');
    expect(learned?.source).toBe('learned');

    await mixClient.close();
    await mixServer.close();
    rmSync(mixDir, { recursive: true, force: true });
  });

  it('patterns without source metadata default to learned', async () => {
    const result = await client.callTool({
      name: 'query_playbook',
      arguments: {},
    });

    const parsed = parseResponse(result);
    expect(parsed.patterns.length).toBeGreaterThan(0);
    expect(parsed.patterns.every((p) => p.source === 'learned')).toBe(true);
  });

  it('empty result still includes learning_status', async () => {
    const result = await client.callTool({
      name: 'query_playbook',
      arguments: { context_type: 'nonexistent-context' },
    });

    const parsed = parseResponse(result);
    expect(parsed.learning_status).toBeDefined();
    expect(parsed.learning_status.mode).toBeDefined();
    expect(parsed.learning_status.total_patterns).toBeDefined();
    expect(parsed.patterns).toHaveLength(0);
  });
});

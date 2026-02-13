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

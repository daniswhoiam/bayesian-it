import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { v7 as uuidv7 } from 'uuid';
import { createMarkdownPlaybookStore } from '../../../storage/playbook.js';
import type { Pattern } from '../../../storage/types.js';
import { registerUpdatePatternTool } from '../update-pattern.js';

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

describe('update_pattern MCP tool', () => {
  let testDir: string;
  let client: Client;
  let server: McpServer;
  let testPatternId: string;

  beforeEach(async () => {
    testDir = mkdtempSync(join(tmpdir(), 'update-pattern-test-'));

    const store = createMarkdownPlaybookStore(testDir);

    // Seed a pattern for update tests
    testPatternId = uuidv7();
    store.insert(makePattern({
      id: testPatternId,
      title: 'Existing Pattern',
      metadata: { source: 'learned', review_count: 3 },
    }));

    server = new McpServer({ name: 'test-update-pattern', version: '0.1.0' });
    registerUpdatePatternTool(server, store);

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

  it('updates metadata on an existing pattern with merge semantics', async () => {
    const result = await client.callTool({
      name: 'update_pattern',
      arguments: {
        id: testPatternId,
        metadata_updates: { review_status: 'approved', reviewer: 'human' },
      },
    });

    const content = (result.content as Array<{ type: string; text: string }>)[0];
    const updated = JSON.parse(content.text);

    expect(updated.metadata.review_status).toBe('approved');
    expect(updated.metadata.reviewer).toBe('human');
    // Existing keys preserved
    expect(updated.metadata.source).toBe('learned');
    expect(updated.metadata.review_count).toBe(3);
  });

  it('returns error with isError: true when pattern ID not found', async () => {
    const result = await client.callTool({
      name: 'update_pattern',
      arguments: {
        id: 'nonexistent-pattern-id',
        metadata_updates: { review_status: 'approved' },
      },
    });

    expect(result.isError).toBe(true);
    const content = (result.content as Array<{ type: string; text: string }>)[0];
    expect(content.text).toContain('Pattern not found');
    expect(content.text).toContain('nonexistent-pattern-id');
  });

  it('returns the updated pattern as JSON in the response content', async () => {
    const result = await client.callTool({
      name: 'update_pattern',
      arguments: {
        id: testPatternId,
        metadata_updates: { review_status: 'rejected' },
      },
    });

    expect(result.isError).toBeUndefined();
    const content = (result.content as Array<{ type: string; text: string }>)[0];
    const updated = JSON.parse(content.text);

    expect(updated.id).toBe(testPatternId);
    expect(updated.title).toBe('Existing Pattern');
    expect(updated.metadata.review_status).toBe('rejected');
  });

  it('preserves existing metadata keys not included in metadata_updates', async () => {
    // First update: add review_status
    await client.callTool({
      name: 'update_pattern',
      arguments: {
        id: testPatternId,
        metadata_updates: { review_status: 'approved' },
      },
    });

    // Second update: add reviewer without touching review_status
    const result = await client.callTool({
      name: 'update_pattern',
      arguments: {
        id: testPatternId,
        metadata_updates: { reviewer: 'human' },
      },
    });

    const content = (result.content as Array<{ type: string; text: string }>)[0];
    const updated = JSON.parse(content.text);

    // All metadata keys should be present
    expect(updated.metadata.source).toBe('learned');
    expect(updated.metadata.review_count).toBe(3);
    expect(updated.metadata.review_status).toBe('approved');
    expect(updated.metadata.reviewer).toBe('human');
  });
});

#!/usr/bin/env node
/**
 * MCP server entry point for bayesian-playbook.
 *
 * Exposes the query_playbook tool via stdio transport.
 * Opens the database in read-only mode; handles missing DB gracefully.
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { registerQueryPlaybookTool } from './tools/query-playbook.js';
import { createStorage, createPlaybookStore, STORAGE_DIR, DB_FILE } from '../storage/index.js';
import type { PlaybookStore } from '../storage/types.js';

const server = new McpServer({
  name: 'bayesian-playbook',
  version: '0.1.0',
});

const projectRoot = process.cwd();
const dbPath = join(projectRoot, STORAGE_DIR, DB_FILE);

let store: PlaybookStore;

if (existsSync(dbPath)) {
  const db = createStorage({ projectRoot, readonly: true });
  store = createPlaybookStore(db);
} else {
  // No-op store for first run before any episodes exist
  store = {
    insert() { /* no-op */ },
    update() { /* no-op */ },
    findByType: () => [],
    findByContext: () => [],
    findByConfidence: () => [],
    findRelevant: () => [],
    findById: () => undefined,
    count: () => 0,
  };
}

registerQueryPlaybookTool(server, store);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('Bayesian playbook MCP server running on stdio');
}

main().catch((error: unknown) => {
  console.error('Fatal error:', error);
  process.exit(1);
});

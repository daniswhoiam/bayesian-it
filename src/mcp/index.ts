#!/usr/bin/env node
/**
 * MCP server entry point for bayesian-playbook.
 *
 * Exposes query_playbook and analyze_episodes tools via stdio transport.
 * Opens the database in read-write mode; handles missing DB gracefully.
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type Database from 'better-sqlite3';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { registerQueryPlaybookTool } from './tools/query-playbook.js';
import { registerAnalyzeEpisodesTool } from './tools/analyze-episodes.js';
import { createStorage, createPlaybookStore, createEpisodeStore, STORAGE_DIR, DB_FILE } from '../storage/index.js';
import type { EpisodeStore, PlaybookStore } from '../storage/types.js';

const server = new McpServer({
  name: 'bayesian-playbook',
  version: '0.1.0',
});

const projectRoot = process.cwd();
const dbPath = join(projectRoot, STORAGE_DIR, DB_FILE);

let playbookStore: PlaybookStore;
let episodeStore: EpisodeStore;
let db: Database.Database | null = null;

if (existsSync(dbPath)) {
  db = createStorage({ projectRoot, readonly: false });
  playbookStore = createPlaybookStore(db);
  episodeStore = createEpisodeStore(db);
} else {
  // No-op stores for first run before any episodes exist
  playbookStore = {
    insert() { /* no-op */ },
    update() { /* no-op */ },
    findByType: () => [],
    findByContext: () => [],
    findByConfidence: () => [],
    findRelevant: () => [],
    findById: () => undefined,
    count: () => 0,
  };
  episodeStore = {
    insert() { /* no-op */ },
    findBySession: () => [],
    findByTimeRange: () => [],
    findRecent: () => [],
    count: () => 0,
  };
}

registerQueryPlaybookTool(server, playbookStore);
registerAnalyzeEpisodesTool(server, episodeStore, playbookStore, db);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('Bayesian playbook MCP server running on stdio');
}

main().catch((error: unknown) => {
  console.error('Fatal error:', error);
  process.exit(1);
});

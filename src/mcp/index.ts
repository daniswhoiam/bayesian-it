#!/usr/bin/env node
/**
 * MCP server entry point for bayesian-playbook.
 *
 * Exposes query_playbook, analyze_episodes, update_pattern, get_status,
 * get_unanalyzed_episodes, and write_patterns tools via stdio transport.
 * Opens the database in read-write mode; handles missing DB gracefully.
 */

import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type Database from 'better-sqlite3';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { registerQueryPlaybookTool } from './tools/query-playbook.js';
import { registerAnalyzeEpisodesTool } from './tools/analyze-episodes.js';
import { registerUpdatePatternTool } from './tools/update-pattern.js';
import { registerGetStatusTool } from './tools/get-status.js';
import { registerGetUnanalyzedEpisodesTool } from './tools/get-unanalyzed-episodes.js';
import { registerWritePatternsTool } from './tools/write-patterns.js';
import { createStorage, createMarkdownPlaybookStore, createEpisodeStore, STORAGE_DIR, DB_FILE, PLAYBOOK_DIR } from '../storage/index.js';
import type { EpisodeStore, PlaybookStore } from '../storage/types.js';
import { seedPlaybook } from '../seeds/index.js';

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
  const { db: database, playbookDir } = createStorage({ projectRoot, readonly: false });
  playbookStore = createMarkdownPlaybookStore(playbookDir);
  episodeStore = createEpisodeStore(database);
  db = database;
  try { seedPlaybook(playbookDir); } catch { /* Seeding must never prevent server startup */ }
} else {
  // Markdown store works with empty directory — no no-op needed
  const playbookDir = join(projectRoot, STORAGE_DIR, PLAYBOOK_DIR);
  mkdirSync(playbookDir, { recursive: true });
  playbookStore = createMarkdownPlaybookStore(playbookDir);
  try { seedPlaybook(playbookDir); } catch { /* Seeding must never prevent server startup */ }
  // No-op episode store for first run before any episodes exist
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
registerUpdatePatternTool(server, playbookStore);
registerGetStatusTool(server, playbookStore, episodeStore, db);
registerGetUnanalyzedEpisodesTool(server, episodeStore, playbookStore, db);
registerWritePatternsTool(server, playbookStore, db);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('Bayesian playbook MCP server running on stdio');
}

main().catch((error: unknown) => {
  console.error('Fatal error:', error);
  process.exit(1);
});

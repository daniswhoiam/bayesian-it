/**
 * Seed playbook functions for cold start mitigation.
 *
 * Provides needsSeeding() to detect empty/pre-seeded-only playbooks
 * and seedPlaybook() to populate them with pre-seeded patterns.
 */

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import { markdownToPattern } from '../storage/markdown.js';
import { createMarkdownPlaybookStore } from '../storage/playbook.js';
import { SEED_PATTERNS } from './catalog.js';

/**
 * Check whether a playbook directory needs seeding.
 *
 * Returns true if the directory does not exist, is empty (no .md files),
 * or contains only pre-seeded patterns (all have metadata.source === 'pre-seeded').
 * Returns false when at least one learned pattern exists.
 */
export function needsSeeding(playbookDir: string): boolean {
  if (!existsSync(playbookDir)) return true;

  const mdFiles = readdirSync(playbookDir).filter((f) => extname(f) === '.md');
  if (mdFiles.length === 0) return true;

  for (const file of mdFiles) {
    const content = readFileSync(join(playbookDir, file), 'utf-8');
    const pattern = markdownToPattern(content);
    if (pattern.metadata.source !== 'pre-seeded') {
      return false;
    }
  }

  return true;
}

/**
 * Seed a playbook directory with pre-seeded patterns.
 *
 * Writes SEED_PATTERNS into the directory if needsSeeding() returns true.
 * Skips patterns whose ID already exists on disk. Returns the count of
 * patterns actually written.
 *
 * Wrapped in try-catch to never crash the MCP server.
 */
export function seedPlaybook(playbookDir: string): number {
  try {
    if (!needsSeeding(playbookDir)) return 0;

    const store = createMarkdownPlaybookStore(playbookDir);
    let seeded = 0;

    for (const pattern of SEED_PATTERNS) {
      if (store.findById(pattern.id) !== undefined) continue;
      store.insert(pattern);
      seeded++;
    }

    return seeded;
  } catch {
    return 0;
  }
}

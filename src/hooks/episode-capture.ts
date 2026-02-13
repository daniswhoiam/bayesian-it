/**
 * Core episode capture logic for Claude Code hooks.
 *
 * Transforms hook input JSON into Episode records and persists
 * them via the Phase 1 storage layer. Designed to be called from
 * hook entry points without any stdin I/O concerns.
 */

import type Database from 'better-sqlite3';
import { v7 } from 'uuid';
import { createStorage, createEpisodeStore } from '../storage/index.js';
import type { Episode } from '../storage/types.js';
import type { PostToolUseInput, StopInput } from './types.js';

/**
 * Capture a PostToolUse hook event as a tool_use episode.
 *
 * @param input - Parsed PostToolUse hook stdin JSON
 * @param db - Optional pre-opened database (for testing; skips createStorage)
 */
export function capturePostToolUse(
  input: PostToolUseInput,
  db?: Database.Database,
): void {
  try {
    const ownDb = db === undefined;
    const database = db ?? createStorage({ projectRoot: input.cwd }).db;
    const store = createEpisodeStore(database);

    const episode: Episode = {
      id: v7(),
      session_id: input.session_id,
      timestamp: Date.now(),
      event_type: 'tool_use',
      payload: {
        tool_name: input.tool_name,
        tool_input: input.tool_input,
        tool_output: input.tool_response,
        context: {
          project_path: input.cwd,
        },
      },
    };

    store.insert(episode);

    if (ownDb) {
      database.close();
    }
  } catch {
    // Hooks must never crash — silently swallow errors
  }
}

/**
 * Capture a Stop hook event as a stop episode.
 *
 * @param input - Parsed Stop hook stdin JSON
 * @param db - Optional pre-opened database (for testing; skips createStorage)
 */
export function captureStop(
  input: StopInput,
  db?: Database.Database,
): void {
  try {
    const ownDb = db === undefined;
    const database = db ?? createStorage({ projectRoot: input.cwd }).db;
    const store = createEpisodeStore(database);

    const episode: Episode = {
      id: v7(),
      session_id: input.session_id,
      timestamp: Date.now(),
      event_type: 'stop',
      payload: {
        context: {
          project_path: input.cwd,
        },
        metadata: {
          stop_hook_active: input.stop_hook_active,
        },
      },
    };

    store.insert(episode);

    if (ownDb) {
      database.close();
    }
  } catch {
    // Hooks must never crash — silently swallow errors
  }
}

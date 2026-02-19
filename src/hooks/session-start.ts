/**
 * Session-start injection logic for auto-behavior.
 *
 * Queries the playbook for high-confidence patterns, formats them
 * with confidence-to-authority framing, enforces a 500-character budget,
 * and returns structured additionalContext JSON.
 *
 * STUB — to be implemented in GREEN phase.
 */

import type { Pattern } from '../storage/types.js';

export interface SessionStartResult {
  hookSpecificOutput: {
    hookEventName: 'SessionStart';
    additionalContext: string;
  };
}

export function buildSessionContext(_input: { cwd: string }): SessionStartResult | null {
  return null;
}

export function formatPattern(_p: Pattern): string {
  return '';
}

export function formatPatterns(_patterns: Pattern[]): string {
  return '';
}

/**
 * Session-start injection logic for auto-behavior.
 *
 * Queries the playbook for high-confidence patterns, formats them
 * with confidence-to-authority framing, enforces a 500-character budget,
 * and returns structured additionalContext JSON.
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createMarkdownPlaybookStore } from '../storage/playbook.js';
import type { Pattern } from '../storage/types.js';

// Inlined from storage/index.ts to avoid transitive better-sqlite3 dependency.
// session-start.cjs must load even when better-sqlite3 is absent (AUTO-02 graceful degradation).
const STORAGE_DIR = '.bayesian';
const PLAYBOOK_DIR = 'playbook';

/** Maximum character count for the injected additionalContext string. */
const BUDGET = 500;

/** Preamble placed at the start of the context block. */
const PREAMBLE = 'Learned patterns for this project:\n';

export interface SessionStartResult {
  hookSpecificOutput: {
    hookEventName: 'SessionStart';
    additionalContext: string;
  };
}

/**
 * Lowercase the first character of a string, unless it looks like an acronym
 * (first two characters are both uppercase, e.g., "IO", "API").
 */
function lowercaseFirstChar(s: string): string {
  if (s.length === 0) return s;
  // If first two chars are uppercase, it's likely an acronym — leave as-is
  if (s.length >= 2 && s[0] === s[0].toUpperCase() && s[1] === s[1].toUpperCase()) {
    return s;
  }
  return s[0].toLowerCase() + s.slice(1);
}

/**
 * Strip common negative prefixes from anti-pattern rules so they can be
 * replaced with "Never" framing without duplication.
 * E.g., "Do not test private methods" -> "test private methods"
 *       "Avoid testing details" -> "testing details"
 */
function stripNegativePrefix(rule: string): string {
  const prefixes = ['Do not ', 'Avoid '];
  for (const prefix of prefixes) {
    if (rule.startsWith(prefix)) {
      return rule.slice(prefix.length);
    }
  }
  return rule;
}

/**
 * Format a single pattern into a bullet string with confidence-appropriate framing.
 *
 * - very_high + pattern: "- Always {rule}"
 * - very_high + anti_pattern: "- Never {rule}" (strips "Do not"/"Avoid" prefixes)
 * - high + pattern: "- This codebase tends to {rule}"
 * - high + anti_pattern: "- This codebase has problems when {rule}"
 */
export function formatPattern(p: Pattern): string {
  const isAntiPattern = p.pattern_type === 'anti_pattern';

  if (p.confidence === 'very_high') {
    if (isAntiPattern) {
      const cleaned = stripNegativePrefix(p.rule);
      return `- Never ${lowercaseFirstChar(cleaned)}`;
    }
    return `- Always ${lowercaseFirstChar(p.rule)}`;
  }

  // high confidence
  if (isAntiPattern) {
    return `- This codebase has problems when ${lowercaseFirstChar(p.rule)}`;
  }
  return `- This codebase tends to ${lowercaseFirstChar(p.rule)}`;
}

/**
 * Format an array of patterns into a budget-constrained context string.
 *
 * Patterns should already be sorted by confidence DESC (very_high first).
 * Stops adding lines when the next line would exceed the BUDGET.
 *
 * @returns The formatted string, or empty string if no patterns provided.
 */
export function formatPatterns(patterns: Pattern[]): string {
  if (patterns.length === 0) return '';

  let result = PREAMBLE;

  for (const p of patterns) {
    const line = formatPattern(p) + '\n';
    if (result.length + line.length > BUDGET) {
      break;
    }
    result += line;
  }

  // If only the preamble was added (no pattern lines fit), return empty
  if (result === PREAMBLE) return '';

  return result;
}

/**
 * Build session context by querying the playbook for high-confidence patterns.
 *
 * Returns structured additionalContext JSON for the SessionStart hook,
 * or null if no qualifying patterns exist, the playbook is empty/missing,
 * or any error occurs.
 *
 * @param input - Object with cwd (project root path)
 * @returns SessionStartResult or null
 */
export function buildSessionContext(input: { cwd: string }): SessionStartResult | null {
  try {
    const playbookDir = join(input.cwd, STORAGE_DIR, PLAYBOOK_DIR);

    if (!existsSync(playbookDir)) {
      return null;
    }

    const store = createMarkdownPlaybookStore(playbookDir);
    const patterns = store.findRelevant({ minConfidence: 'high' });

    // Filter out spurious patterns
    const filtered = patterns.filter(
      (p) => p.metadata.causation_label !== 'spurious',
    );

    if (filtered.length === 0) {
      return null;
    }

    const result = formatPatterns(filtered);

    if (result === '') {
      return null;
    }

    return {
      hookSpecificOutput: {
        hookEventName: 'SessionStart',
        additionalContext: result,
      },
    };
  } catch {
    // Hooks must never crash — silently return null
    return null;
  }
}

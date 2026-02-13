/**
 * PlaybookStore implementation backed by Markdown files.
 *
 * Each pattern is stored as an individual .md file with YAML frontmatter.
 * Uses patternToMarkdown/markdownToPattern from ./markdown.ts for serialization.
 */

import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join, extname } from 'node:path';
import { patternToMarkdown, markdownToPattern } from './markdown.js';
import { PatternSchema } from './schema.js';
import type {
  Pattern,
  PatternType,
  ConfidenceLevel,
  PatternQuery,
  PatternUpdate,
  PlaybookStore,
} from './types.js';

/** Confidence ordering from highest to lowest. */
const CONFIDENCE_ORDER: ConfidenceLevel[] = ['very_high', 'high', 'medium', 'low'];

/** Numeric rank for a confidence level (lower = higher confidence). */
function confidenceRank(level: ConfidenceLevel): number {
  return CONFIDENCE_ORDER.indexOf(level);
}

/**
 * Return all confidence levels at or above the given level.
 * E.g., 'medium' returns ['very_high', 'high', 'medium'].
 */
function confidenceLevelsAtOrAbove(level: ConfidenceLevel): ConfidenceLevel[] {
  const index = CONFIDENCE_ORDER.indexOf(level);
  return CONFIDENCE_ORDER.slice(0, index + 1);
}

/** Sort patterns by confidence DESC then observation_count DESC. */
function sortPatterns(patterns: Pattern[]): Pattern[] {
  return patterns.slice().sort((a, b) => {
    const confDiff = confidenceRank(a.confidence) - confidenceRank(b.confidence);
    if (confDiff !== 0) return confDiff;
    return b.observation_count - a.observation_count;
  });
}

/** Remove keys with undefined values from an object. */
function stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result as Partial<T>;
}

/**
 * Create a PlaybookStore backed by Markdown files on disk.
 *
 * Each pattern is stored as {playbookDir}/{id}.md with YAML frontmatter.
 * The directory is created automatically if it does not exist.
 *
 * @param playbookDir - Absolute path to the directory for pattern files
 * @returns A PlaybookStore implementation
 */
// Re-export SQLite implementation for backward compatibility (Plan 03 will rewire consumers)
export { createPlaybookStore } from './playbook-sqlite.js';

export function createMarkdownPlaybookStore(playbookDir: string): PlaybookStore {
  // Ensure directory exists on creation
  mkdirSync(playbookDir, { recursive: true });

  /** Read all .md files from playbookDir and parse into Pattern objects. */
  function readAllPatterns(): Pattern[] {
    if (!existsSync(playbookDir)) return [];
    const files = readdirSync(playbookDir);
    const patterns: Pattern[] = [];
    for (const file of files) {
      if (extname(file) !== '.md') continue;
      const content = readFileSync(join(playbookDir, file), 'utf-8');
      patterns.push(markdownToPattern(content));
    }
    return patterns;
  }

  /** Serialize a pattern and write to disk. */
  function writePattern(pattern: Pattern): void {
    const md = patternToMarkdown(pattern);
    writeFileSync(join(playbookDir, `${pattern.id}.md`), md, 'utf-8');
  }

  return {
    insert(pattern: Pattern): void {
      const validated = PatternSchema.parse(pattern);
      const now = Math.floor(Date.now() / 1000);
      const toWrite: Pattern = {
        ...validated,
        created_at: now,
        updated_at: now,
      };
      writePattern(toWrite);
    },

    update(id: string, updates: PatternUpdate): void {
      const existing = this.findById(id);
      if (!existing) return;

      const cleaned = stripUndefined(updates as Record<string, unknown>);
      const updated: Pattern = {
        ...existing,
        ...cleaned,
        id: existing.id,
        created_at: existing.created_at,
        updated_at: Math.floor(Date.now() / 1000),
      };
      writePattern(updated);
    },

    findByType(type: PatternType): Pattern[] {
      const all = readAllPatterns();
      const filtered = all.filter((p) => p.pattern_type === type);
      return sortPatterns(filtered);
    },

    findByContext(contextType: string): Pattern[] {
      const all = readAllPatterns();
      const filtered = all.filter((p) => p.context_type === contextType);
      return sortPatterns(filtered);
    },

    findByConfidence(confidence: ConfidenceLevel): Pattern[] {
      const all = readAllPatterns();
      const filtered = all.filter((p) => p.confidence === confidence);
      return filtered.sort((a, b) => b.observation_count - a.observation_count);
    },

    findRelevant(query: PatternQuery): Pattern[] {
      let results = readAllPatterns();

      if (query.patternType !== undefined) {
        results = results.filter((p) => p.pattern_type === query.patternType);
      }
      if (query.contextType !== undefined) {
        results = results.filter((p) => p.context_type === query.contextType);
      }
      if (query.minConfidence !== undefined) {
        const levels = confidenceLevelsAtOrAbove(query.minConfidence);
        results = results.filter((p) => levels.includes(p.confidence));
      }

      results = sortPatterns(results);

      if (query.limit !== undefined) {
        results = results.slice(0, query.limit);
      }

      return results;
    },

    findById(id: string): Pattern | undefined {
      const filePath = join(playbookDir, `${id}.md`);
      if (!existsSync(filePath)) return undefined;
      const content = readFileSync(filePath, 'utf-8');
      return markdownToPattern(content);
    },

    count(): number {
      if (!existsSync(playbookDir)) return 0;
      const files = readdirSync(playbookDir);
      return files.filter((f) => extname(f) === '.md').length;
    },
  };
}

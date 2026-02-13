import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { v7 as uuidv7 } from 'uuid';
import { createMarkdownPlaybookStore } from '../playbook.js';
import type { Pattern, ConfidenceLevel } from '../types.js';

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

describe('MarkdownPlaybookStore', () => {
  let testDir: string;

  beforeEach(() => {
    testDir = mkdtempSync(join(tmpdir(), 'playbook-test-'));
  });

  afterEach(() => {
    rmSync(testDir, { recursive: true, force: true });
  });

  describe('insert', () => {
    it('inserts a valid pattern and retrieves it by ID', () => {
      const store = createMarkdownPlaybookStore(testDir);
      const pattern = makePattern();

      store.insert(pattern);

      const found = store.findById(pattern.id);
      expect(found).toBeDefined();
      expect(found!.id).toBe(pattern.id);
      expect(found!.title).toBe('Test Pattern');
      expect(found!.pattern_type).toBe('pattern');
      expect(found!.confidence).toBe('medium');
      expect(found!.rule).toBe('Always write tests first');
    });

    it('rejects pattern with invalid confidence level', () => {
      const store = createMarkdownPlaybookStore(testDir);
      const pattern = makePattern({ confidence: 'super_high' as ConfidenceLevel });

      expect(() => store.insert(pattern)).toThrow();
    });

    it('rejects pattern with empty title', () => {
      const store = createMarkdownPlaybookStore(testDir);
      const pattern = makePattern({ title: '' });

      expect(() => store.insert(pattern)).toThrow();
    });

    it('serializes metadata as JSON and deserializes on retrieval', () => {
      const store = createMarkdownPlaybookStore(testDir);
      const pattern = makePattern({
        metadata: { tags: ['refactoring', 'cleanup'], priority: 3 },
      });

      store.insert(pattern);

      const found = store.findById(pattern.id);
      expect(found!.metadata).toEqual({ tags: ['refactoring', 'cleanup'], priority: 3 });
    });
  });

  describe('update', () => {
    it('updates confidence level and verifies updated_at changes', () => {
      const store = createMarkdownPlaybookStore(testDir);
      const pattern = makePattern();
      store.insert(pattern);

      const before = store.findById(pattern.id)!;

      store.update(pattern.id, { confidence: 'high' });

      const after = store.findById(pattern.id)!;
      expect(after.confidence).toBe('high');
      expect(after.updated_at).toBeGreaterThanOrEqual(before.updated_at!);
    });

    it('updates only specified fields (partial update)', () => {
      const store = createMarkdownPlaybookStore(testDir);
      const pattern = makePattern({ title: 'Original', rule: 'Original rule' });
      store.insert(pattern);

      store.update(pattern.id, { title: 'Updated' });

      const found = store.findById(pattern.id)!;
      expect(found.title).toBe('Updated');
      expect(found.rule).toBe('Original rule');
    });

    it('updates metadata field correctly', () => {
      const store = createMarkdownPlaybookStore(testDir);
      const pattern = makePattern({ metadata: { version: 1 } });
      store.insert(pattern);

      store.update(pattern.id, { metadata: { version: 2, extra: 'data' } });

      const found = store.findById(pattern.id)!;
      expect(found.metadata).toEqual({ version: 2, extra: 'data' });
    });
  });

  describe('findByType', () => {
    it('returns only patterns matching the given type, ordered by confidence DESC then observation_count DESC', () => {
      const store = createMarkdownPlaybookStore(testDir);

      store.insert(makePattern({ pattern_type: 'pattern', confidence: 'low', observation_count: 10, title: 'P1' }));
      store.insert(makePattern({ pattern_type: 'anti_pattern', confidence: 'high', title: 'AP1' }));
      store.insert(makePattern({ pattern_type: 'pattern', confidence: 'high', observation_count: 5, title: 'P2' }));
      store.insert(makePattern({ pattern_type: 'pattern', confidence: 'high', observation_count: 15, title: 'P3' }));

      const results = store.findByType('pattern');
      expect(results).toHaveLength(3);
      expect(results.every((r) => r.pattern_type === 'pattern')).toBe(true);
      expect(results[0].title).toBe('P3'); // high, 15
      expect(results[1].title).toBe('P2'); // high, 5
      expect(results[2].title).toBe('P1'); // low, 10
    });

    it('returns empty array when no patterns match', () => {
      const store = createMarkdownPlaybookStore(testDir);

      store.insert(makePattern({ pattern_type: 'pattern' }));

      const results = store.findByType('anti_pattern');
      expect(results).toEqual([]);
    });
  });

  describe('findByContext', () => {
    it('returns patterns matching context_type, ordered by confidence DESC', () => {
      const store = createMarkdownPlaybookStore(testDir);

      store.insert(makePattern({ context_type: 'testing', confidence: 'low', title: 'T1' }));
      store.insert(makePattern({ context_type: 'refactoring', confidence: 'high', title: 'R1' }));
      store.insert(makePattern({ context_type: 'testing', confidence: 'very_high', title: 'T2' }));

      const results = store.findByContext('testing');
      expect(results).toHaveLength(2);
      expect(results[0].title).toBe('T2'); // very_high
      expect(results[1].title).toBe('T1'); // low
    });
  });

  describe('findByConfidence', () => {
    it('returns patterns matching confidence level, ordered by observation_count DESC', () => {
      const store = createMarkdownPlaybookStore(testDir);

      store.insert(makePattern({ confidence: 'high', title: 'H1' }));
      store.insert(makePattern({ confidence: 'low', title: 'L1' }));
      store.insert(makePattern({ confidence: 'high', title: 'H2' }));

      const results = store.findByConfidence('high');
      expect(results).toHaveLength(2);
      expect(results.every((r) => r.confidence === 'high')).toBe(true);
    });
  });

  describe('findRelevant', () => {
    it('filters by patternType + contextType + minConfidence combined', () => {
      const store = createMarkdownPlaybookStore(testDir);

      store.insert(makePattern({ pattern_type: 'pattern', context_type: 'testing', confidence: 'high', title: 'Match' }));
      store.insert(makePattern({ pattern_type: 'anti_pattern', context_type: 'testing', confidence: 'high', title: 'WrongType' }));
      store.insert(makePattern({ pattern_type: 'pattern', context_type: 'refactoring', confidence: 'high', title: 'WrongCtx' }));
      store.insert(makePattern({ pattern_type: 'pattern', context_type: 'testing', confidence: 'low', title: 'TooLow' }));

      const results = store.findRelevant({
        patternType: 'pattern',
        contextType: 'testing',
        minConfidence: 'medium',
      });

      expect(results).toHaveLength(1);
      expect(results[0].title).toBe('Match');
    });

    it('respects limit parameter', () => {
      const store = createMarkdownPlaybookStore(testDir);

      store.insert(makePattern({ title: 'A' }));
      store.insert(makePattern({ title: 'B' }));
      store.insert(makePattern({ title: 'C' }));

      const results = store.findRelevant({ limit: 2 });
      expect(results).toHaveLength(2);
    });

    it('returns all patterns when query is empty (no filters)', () => {
      const store = createMarkdownPlaybookStore(testDir);

      store.insert(makePattern({ title: 'A' }));
      store.insert(makePattern({ title: 'B' }));
      store.insert(makePattern({ title: 'C' }));

      const results = store.findRelevant({});
      expect(results).toHaveLength(3);
    });

    it('minConfidence medium returns medium, high, and very_high (not low)', () => {
      const store = createMarkdownPlaybookStore(testDir);

      store.insert(makePattern({ confidence: 'very_high', title: 'VH' }));
      store.insert(makePattern({ confidence: 'high', title: 'H' }));
      store.insert(makePattern({ confidence: 'medium', title: 'M' }));
      store.insert(makePattern({ confidence: 'low', title: 'L' }));

      const results = store.findRelevant({ minConfidence: 'medium' });
      expect(results).toHaveLength(3);
      expect(results.map((r) => r.title)).not.toContain('L');
      expect(results[0].title).toBe('VH');
      expect(results[1].title).toBe('H');
      expect(results[2].title).toBe('M');
    });
  });

  describe('findById', () => {
    it('returns undefined for non-existent ID', () => {
      const store = createMarkdownPlaybookStore(testDir);

      const result = store.findById('non-existent-id');
      expect(result).toBeUndefined();
    });
  });

  describe('count', () => {
    it('returns 0 for empty store, correct count after inserts', () => {
      const store = createMarkdownPlaybookStore(testDir);

      expect(store.count()).toBe(0);

      store.insert(makePattern());
      store.insert(makePattern());
      store.insert(makePattern());

      expect(store.count()).toBe(3);
    });
  });

  // Markdown-specific tests
  describe('markdown persistence', () => {
    it('pattern file exists on disk after insert', () => {
      const store = createMarkdownPlaybookStore(testDir);
      const pattern = makePattern();

      store.insert(pattern);

      expect(existsSync(join(testDir, pattern.id + '.md'))).toBe(true);
    });

    it('pattern file content is valid Markdown with YAML frontmatter', () => {
      const store = createMarkdownPlaybookStore(testDir);
      const pattern = makePattern();

      store.insert(pattern);

      const content = readFileSync(join(testDir, pattern.id + '.md'), 'utf-8');
      expect(content.startsWith('---\n')).toBe(true);
      // Has closing frontmatter delimiter
      const secondDelimiter = content.indexOf('---', 4);
      expect(secondDelimiter).toBeGreaterThan(0);
    });

    it('creates playbook directory if it does not exist', () => {
      const nonExistentDir = join(testDir, 'nested', 'playbook');

      const store = createMarkdownPlaybookStore(nonExistentDir);
      const pattern = makePattern();
      store.insert(pattern);

      expect(existsSync(join(nonExistentDir, pattern.id + '.md'))).toBe(true);
    });
  });
});

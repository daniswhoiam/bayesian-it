import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { PatternSchema } from '../../storage/schema.js';
import { markdownToPattern, patternToMarkdown } from '../../storage/markdown.js';
import { SEED_PATTERNS } from '../catalog.js';
import { seedPlaybook, needsSeeding } from '../index.js';
import type { Pattern } from '../../storage/types.js';

/** UUIDv7 regex: 8-4-7xxx-[89ab]xxx-12 hex chars */
const UUIDV7_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('Seed catalog validation', () => {
  it('has between 10 and 15 entries', () => {
    expect(SEED_PATTERNS.length).toBeGreaterThanOrEqual(10);
    expect(SEED_PATTERNS.length).toBeLessThanOrEqual(15);
  });

  it('every entry passes PatternSchema.parse()', () => {
    for (const pattern of SEED_PATTERNS) {
      expect(() => PatternSchema.parse(pattern)).not.toThrow();
    }
  });

  it('every entry has metadata.source === "pre-seeded"', () => {
    for (const pattern of SEED_PATTERNS) {
      expect(pattern.metadata.source).toBe('pre-seeded');
    }
  });

  it('every entry has confidence === "medium"', () => {
    for (const pattern of SEED_PATTERNS) {
      expect(pattern.confidence).toBe('medium');
    }
  });

  it('every entry has observation_count === 3', () => {
    for (const pattern of SEED_PATTERNS) {
      expect(pattern.observation_count).toBe(3);
    }
  });

  it('patterns have success_count: 3, failure_count: 0', () => {
    const patterns = SEED_PATTERNS.filter((p) => p.pattern_type === 'pattern');
    expect(patterns.length).toBeGreaterThan(0);
    for (const pattern of patterns) {
      expect(pattern.success_count).toBe(3);
      expect(pattern.failure_count).toBe(0);
    }
  });

  it('anti-patterns have success_count: 0, failure_count: 3', () => {
    const antiPatterns = SEED_PATTERNS.filter((p) => p.pattern_type === 'anti_pattern');
    expect(antiPatterns.length).toBeGreaterThan(0);
    for (const pattern of antiPatterns) {
      expect(pattern.success_count).toBe(0);
      expect(pattern.failure_count).toBe(3);
    }
  });

  it('all IDs are unique', () => {
    const ids = SEED_PATTERNS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('all IDs are valid UUIDv7 format', () => {
    for (const pattern of SEED_PATTERNS) {
      expect(pattern.id).toMatch(UUIDV7_REGEX);
    }
  });

  it('covers at least 4 different context_types', () => {
    const contextTypes = new Set(SEED_PATTERNS.map((p) => p.context_type));
    expect(contextTypes.size).toBeGreaterThanOrEqual(4);
  });
});

describe('needsSeeding()', () => {
  let testDir: string;

  beforeEach(() => {
    testDir = mkdtempSync(join(tmpdir(), 'seeds-test-'));
  });

  afterEach(() => {
    rmSync(testDir, { recursive: true, force: true });
  });

  it('returns true for non-existent directory', () => {
    const nonExistent = join(testDir, 'does-not-exist');
    expect(needsSeeding(nonExistent)).toBe(true);
  });

  it('returns true for empty directory', () => {
    expect(needsSeeding(testDir)).toBe(true);
  });

  it('returns true for directory with only pre-seeded patterns', () => {
    // Write a pre-seeded pattern
    const pattern: Pattern = {
      id: '019500a0-ffff-7000-8000-ffffffffffff',
      pattern_type: 'pattern',
      title: 'Test Pre-seeded',
      context_type: 'testing',
      confidence: 'medium',
      rule: 'A rule',
      evidence_summary: 'Pre-seeded',
      observation_count: 3,
      success_count: 3,
      failure_count: 0,
      metadata: { source: 'pre-seeded' },
      created_at: 1000000,
      updated_at: 1000000,
    };
    writeFileSync(join(testDir, `${pattern.id}.md`), patternToMarkdown(pattern), 'utf-8');
    expect(needsSeeding(testDir)).toBe(true);
  });

  it('returns false when at least one learned pattern exists', () => {
    // Write a learned pattern (no source field)
    const learned: Pattern = {
      id: '019500a0-fffe-7000-8000-ffffffffffff',
      pattern_type: 'pattern',
      title: 'Learned Pattern',
      context_type: 'testing',
      confidence: 'medium',
      rule: 'A learned rule',
      evidence_summary: 'Observed in sessions',
      observation_count: 5,
      success_count: 4,
      failure_count: 1,
      metadata: {},
      created_at: 1000000,
      updated_at: 1000000,
    };
    writeFileSync(join(testDir, `${learned.id}.md`), patternToMarkdown(learned), 'utf-8');
    expect(needsSeeding(testDir)).toBe(false);
  });
});

describe('seedPlaybook()', () => {
  let testDir: string;

  beforeEach(() => {
    testDir = mkdtempSync(join(tmpdir(), 'seeds-test-'));
  });

  afterEach(() => {
    rmSync(testDir, { recursive: true, force: true });
  });

  it('seeds empty directory and returns count > 0', () => {
    const count = seedPlaybook(testDir);
    expect(count).toBeGreaterThan(0);
    const files = readdirSync(testDir).filter((f) => f.endsWith('.md'));
    expect(files.length).toBe(SEED_PATTERNS.length);
  });

  it('is idempotent: second call returns 0, file count unchanged', () => {
    const firstCount = seedPlaybook(testDir);
    expect(firstCount).toBeGreaterThan(0);
    const filesAfterFirst = readdirSync(testDir).filter((f) => f.endsWith('.md'));

    const secondCount = seedPlaybook(testDir);
    expect(secondCount).toBe(0);
    const filesAfterSecond = readdirSync(testDir).filter((f) => f.endsWith('.md'));
    expect(filesAfterSecond.length).toBe(filesAfterFirst.length);
  });

  it('no-op when learned patterns exist: returns 0', () => {
    // Write a learned pattern first
    const learned: Pattern = {
      id: '019500a0-fffe-7000-8000-ffffffffffff',
      pattern_type: 'pattern',
      title: 'Learned Pattern',
      context_type: 'testing',
      confidence: 'high',
      rule: 'A learned rule',
      evidence_summary: 'Observed in sessions',
      observation_count: 8,
      success_count: 7,
      failure_count: 1,
      metadata: {},
      created_at: 1000000,
      updated_at: 1000000,
    };
    writeFileSync(join(testDir, `${learned.id}.md`), patternToMarkdown(learned), 'utf-8');

    const count = seedPlaybook(testDir);
    expect(count).toBe(0);
  });

  it('all seeded files are valid Markdown patterns', () => {
    seedPlaybook(testDir);
    const files = readdirSync(testDir).filter((f) => f.endsWith('.md'));
    for (const file of files) {
      const content = readFileSync(join(testDir, file), 'utf-8');
      const parsed = markdownToPattern(content);
      expect(() => PatternSchema.parse(parsed)).not.toThrow();
    }
  });

  it('seeded patterns have created_at and updated_at set', () => {
    seedPlaybook(testDir);
    const files = readdirSync(testDir).filter((f) => f.endsWith('.md'));
    for (const file of files) {
      const content = readFileSync(join(testDir, file), 'utf-8');
      const parsed = markdownToPattern(content);
      expect(parsed.created_at).toBeDefined();
      expect(parsed.created_at).toBeGreaterThan(0);
      expect(parsed.updated_at).toBeDefined();
      expect(parsed.updated_at).toBeGreaterThan(0);
    }
  });
});

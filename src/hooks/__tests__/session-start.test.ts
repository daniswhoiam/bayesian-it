import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { patternToMarkdown } from '../../storage/markdown.js';
import { STORAGE_DIR, PLAYBOOK_DIR } from '../../storage/index.js';
import type { Pattern } from '../../storage/types.js';
import { buildSessionContext, formatPattern, formatPatterns } from '../session-start.js';

/** Create a test pattern with sensible defaults. */
function makePattern(overrides: Partial<Pattern> = {}): Pattern {
  return {
    id: randomUUID(),
    pattern_type: 'pattern',
    title: 'Test pattern',
    context_type: 'testing',
    confidence: 'high',
    rule: 'Use small focused commits',
    evidence_summary: 'Observed across sessions',
    observation_count: 5,
    success_count: 4,
    failure_count: 1,
    metadata: {},
    created_at: 1700000000,
    updated_at: 1700000000,
    ...overrides,
  };
}

/** Create a temporary project directory with optional playbook patterns. */
function createTestProject(patterns?: Pattern[]): string {
  const dir = join(tmpdir(), `bayesian-test-${randomUUID()}`);
  if (patterns !== undefined) {
    const playbookDir = join(dir, STORAGE_DIR, PLAYBOOK_DIR);
    mkdirSync(playbookDir, { recursive: true });
    for (const p of patterns) {
      const md = patternToMarkdown(p);
      const { writeFileSync } = require('node:fs');
      writeFileSync(join(playbookDir, `${p.id}.md`), md, 'utf-8');
    }
  }
  return dir;
}

describe('buildSessionContext', () => {
  const dirs: string[] = [];

  afterEach(() => {
    for (const dir of dirs) {
      rmSync(dir, { recursive: true, force: true });
    }
    dirs.length = 0;
  });

  it('returns null when playbook directory does not exist', () => {
    const dir = join(tmpdir(), `bayesian-test-${randomUUID()}`);
    mkdirSync(dir, { recursive: true });
    dirs.push(dir);
    const result = buildSessionContext({ cwd: dir });
    expect(result).toBeNull();
  });

  it('returns null when playbook is empty', () => {
    const dir = createTestProject([]);
    dirs.push(dir);
    const result = buildSessionContext({ cwd: dir });
    expect(result).toBeNull();
  });

  it('returns null when no patterns meet confidence threshold', () => {
    const dir = createTestProject([
      makePattern({ confidence: 'low', rule: 'Low confidence rule' }),
      makePattern({ confidence: 'medium', rule: 'Medium confidence rule' }),
    ]);
    dirs.push(dir);
    const result = buildSessionContext({ cwd: dir });
    expect(result).toBeNull();
  });

  it('injects very_high confidence patterns with directive framing', () => {
    const dir = createTestProject([
      makePattern({
        confidence: 'very_high',
        pattern_type: 'pattern',
        rule: 'Write failing tests before implementation',
      }),
    ]);
    dirs.push(dir);
    const result = buildSessionContext({ cwd: dir });
    expect(result).not.toBeNull();
    const ctx = result!.hookSpecificOutput.additionalContext;
    expect(ctx).toContain('Always write failing tests before implementation');
  });

  it('injects very_high anti-patterns with Never framing', () => {
    const dir = createTestProject([
      makePattern({
        confidence: 'very_high',
        pattern_type: 'anti_pattern',
        rule: 'Test private methods directly',
      }),
    ]);
    dirs.push(dir);
    const result = buildSessionContext({ cwd: dir });
    expect(result).not.toBeNull();
    const ctx = result!.hookSpecificOutput.additionalContext;
    expect(ctx).toContain('Never test private methods directly');
  });

  it('injects high confidence patterns with observational framing', () => {
    const dir = createTestProject([
      makePattern({
        confidence: 'high',
        pattern_type: 'pattern',
        rule: 'Use small focused commits',
      }),
    ]);
    dirs.push(dir);
    const result = buildSessionContext({ cwd: dir });
    expect(result).not.toBeNull();
    const ctx = result!.hookSpecificOutput.additionalContext;
    expect(ctx).toContain('This codebase tends to use small focused commits');
  });

  it('injects high confidence anti-patterns with observational warning', () => {
    const dir = createTestProject([
      makePattern({
        confidence: 'high',
        pattern_type: 'anti_pattern',
        rule: 'Skip error handling at boundaries',
      }),
    ]);
    dirs.push(dir);
    const result = buildSessionContext({ cwd: dir });
    expect(result).not.toBeNull();
    const ctx = result!.hookSpecificOutput.additionalContext;
    expect(ctx).toContain('This codebase has problems when skip error handling at boundaries');
  });

  it('excludes spurious patterns', () => {
    const dir = createTestProject([
      makePattern({
        confidence: 'high',
        rule: 'Spurious rule should not appear',
        metadata: { causation_label: 'spurious' },
      }),
    ]);
    dirs.push(dir);
    const result = buildSessionContext({ cwd: dir });
    expect(result).toBeNull();
  });

  it('enforces 500-character budget', () => {
    const patterns = Array.from({ length: 12 }, (_, i) =>
      makePattern({
        confidence: 'high',
        pattern_type: 'pattern',
        rule: `This is a very long rule number ${i + 1} that should take up a lot of characters in the output to test the budget enforcement mechanism`,
      }),
    );
    const dir = createTestProject(patterns);
    dirs.push(dir);
    const result = buildSessionContext({ cwd: dir });
    expect(result).not.toBeNull();
    const ctx = result!.hookSpecificOutput.additionalContext;
    expect(ctx.length).toBeLessThanOrEqual(500);
  });

  it('very_high patterns get priority over high', () => {
    const dir = createTestProject([
      makePattern({
        confidence: 'high',
        pattern_type: 'pattern',
        rule: 'High confidence rule here',
      }),
      makePattern({
        confidence: 'very_high',
        pattern_type: 'pattern',
        rule: 'Very high confidence rule here',
      }),
    ]);
    dirs.push(dir);
    const result = buildSessionContext({ cwd: dir });
    expect(result).not.toBeNull();
    const ctx = result!.hookSpecificOutput.additionalContext;
    const vhIndex = ctx.indexOf('Always very high confidence rule here');
    const hIndex = ctx.indexOf('This codebase tends to high confidence rule here');
    expect(vhIndex).toBeLessThan(hIndex);
  });

  it('returns correct JSON structure', () => {
    const dir = createTestProject([
      makePattern({ confidence: 'high', rule: 'Some rule' }),
    ]);
    dirs.push(dir);
    const result = buildSessionContext({ cwd: dir });
    expect(result).not.toBeNull();
    expect(result).toHaveProperty('hookSpecificOutput');
    expect(result!.hookSpecificOutput).toHaveProperty('hookEventName', 'SessionStart');
    expect(result!.hookSpecificOutput).toHaveProperty('additionalContext');
    expect(typeof result!.hookSpecificOutput.additionalContext).toBe('string');
  });

  it('includes preamble', () => {
    const dir = createTestProject([
      makePattern({ confidence: 'high', rule: 'Some rule' }),
    ]);
    dirs.push(dir);
    const result = buildSessionContext({ cwd: dir });
    expect(result).not.toBeNull();
    const ctx = result!.hookSpecificOutput.additionalContext;
    expect(ctx).toMatch(/^Learned patterns for this project:\n/);
  });

  it('never throws — returns null on any error', () => {
    // Pass cwd pointing to a file (not a directory)
    const dir = join(tmpdir(), `bayesian-test-${randomUUID()}`);
    mkdirSync(dir, { recursive: true });
    dirs.push(dir);
    const filePath = join(dir, 'not-a-dir.txt');
    require('node:fs').writeFileSync(filePath, 'hello');

    expect(() => {
      const result = buildSessionContext({ cwd: filePath });
      expect(result).toBeNull();
    }).not.toThrow();
  });
});

describe('formatPattern', () => {
  it('formats very_high pattern with Always prefix', () => {
    const p = makePattern({
      confidence: 'very_high',
      pattern_type: 'pattern',
      rule: 'Write tests first',
    });
    expect(formatPattern(p)).toBe('- Always write tests first');
  });

  it('formats very_high anti_pattern with Never prefix', () => {
    const p = makePattern({
      confidence: 'very_high',
      pattern_type: 'anti_pattern',
      rule: 'Test private methods',
    });
    expect(formatPattern(p)).toBe('- Never test private methods');
  });

  it('formats high pattern with observational prefix', () => {
    const p = makePattern({
      confidence: 'high',
      pattern_type: 'pattern',
      rule: 'Use small commits',
    });
    expect(formatPattern(p)).toBe('- This codebase tends to use small commits');
  });

  it('formats high anti_pattern with warning prefix', () => {
    const p = makePattern({
      confidence: 'high',
      pattern_type: 'anti_pattern',
      rule: 'Skip validation',
    });
    expect(formatPattern(p)).toBe('- This codebase has problems when skip validation');
  });

  it('strips "Do not" prefix on very_high anti-patterns', () => {
    const p = makePattern({
      confidence: 'very_high',
      pattern_type: 'anti_pattern',
      rule: 'Do not test private methods',
    });
    expect(formatPattern(p)).toBe('- Never test private methods');
  });

  it('strips "Avoid" prefix on very_high anti-patterns', () => {
    const p = makePattern({
      confidence: 'very_high',
      pattern_type: 'anti_pattern',
      rule: 'Avoid testing implementation details',
    });
    expect(formatPattern(p)).toBe('- Never testing implementation details');
  });

  it('preserves acronyms (uppercase start)', () => {
    const p = makePattern({
      confidence: 'very_high',
      pattern_type: 'pattern',
      rule: 'IO operations should be batched',
    });
    expect(formatPattern(p)).toBe('- Always IO operations should be batched');
  });
});

describe('formatPatterns', () => {
  it('starts with preamble', () => {
    const patterns = [makePattern({ confidence: 'high', rule: 'Some rule' })];
    const result = formatPatterns(patterns);
    expect(result).toMatch(/^Learned patterns for this project:\n/);
  });

  it('stops before exceeding 500 characters', () => {
    const patterns = Array.from({ length: 15 }, (_, i) =>
      makePattern({
        confidence: 'high',
        pattern_type: 'pattern',
        rule: `This is long rule number ${i + 1} with extra text to fill up the character budget`,
      }),
    );
    const result = formatPatterns(patterns);
    expect(result.length).toBeLessThanOrEqual(500);
    // Should have at least the preamble and one line
    expect(result).toContain('- This codebase tends to');
  });

  it('returns empty string for empty input', () => {
    const result = formatPatterns([]);
    expect(result).toBe('');
  });
});

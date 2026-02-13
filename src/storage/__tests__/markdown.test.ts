import { describe, it, expect } from 'vitest';
import { v7 as uuidv7 } from 'uuid';
import type { Pattern } from '../types.js';
import { patternToMarkdown, markdownToPattern } from '../markdown.js';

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
    created_at: 1739450000,
    updated_at: 1739460000,
    ...overrides,
  };
}

describe('patternToMarkdown', () => {
  it('returns a string containing YAML frontmatter delimiters', () => {
    const pattern = makePattern();
    const md = patternToMarkdown(pattern);
    expect(md).toContain('---');
    expect(md.startsWith('---')).toBe(true);
  });
});

describe('markdownToPattern', () => {
  it('parses a known Markdown string back to a Pattern with all fields correct', () => {
    const md = [
      '---',
      'id: "019361a2-7b4c-7d1e-8f5a-2c3d4e5f6a7b"',
      'pattern_type: pattern',
      'title: Run tests after editing test files',
      'context_type: testing',
      'confidence: high',
      'rule: Run tests after editing test files to catch regressions immediately.',
      'evidence_summary: Observed in 12 sessions. 10 successful, 2 failed.',
      'observation_count: 12',
      'success_count: 10',
      'failure_count: 2',
      'metadata: {}',
      'created_at: 1739450000',
      'updated_at: 1739460000',
      '---',
      '',
    ].join('\n');

    const pattern = markdownToPattern(md);
    expect(pattern.id).toBe('019361a2-7b4c-7d1e-8f5a-2c3d4e5f6a7b');
    expect(pattern.pattern_type).toBe('pattern');
    expect(pattern.title).toBe('Run tests after editing test files');
    expect(pattern.context_type).toBe('testing');
    expect(pattern.confidence).toBe('high');
    expect(pattern.rule).toBe('Run tests after editing test files to catch regressions immediately.');
    expect(pattern.evidence_summary).toBe('Observed in 12 sessions. 10 successful, 2 failed.');
    expect(pattern.observation_count).toBe(12);
    expect(pattern.success_count).toBe(10);
    expect(pattern.failure_count).toBe(2);
    expect(pattern.metadata).toEqual({});
    expect(pattern.created_at).toBe(1739450000);
    expect(pattern.updated_at).toBe(1739460000);
  });
});

describe('round-trip', () => {
  it('markdownToPattern(patternToMarkdown(pattern)) equals the original pattern', () => {
    const original = makePattern();
    const roundTripped = markdownToPattern(patternToMarkdown(original));

    expect(roundTripped.id).toBe(original.id);
    expect(roundTripped.pattern_type).toBe(original.pattern_type);
    expect(roundTripped.title).toBe(original.title);
    expect(roundTripped.context_type).toBe(original.context_type);
    expect(roundTripped.confidence).toBe(original.confidence);
    expect(roundTripped.rule).toBe(original.rule);
    expect(roundTripped.evidence_summary).toBe(original.evidence_summary);
    expect(roundTripped.observation_count).toBe(original.observation_count);
    expect(roundTripped.success_count).toBe(original.success_count);
    expect(roundTripped.failure_count).toBe(original.failure_count);
    expect(roundTripped.metadata).toEqual(original.metadata);
    expect(roundTripped.created_at).toBe(original.created_at);
    expect(roundTripped.updated_at).toBe(original.updated_at);
  });
});

describe('YAML coercion edge cases', () => {
  it('context_type "null" (string) does not become JS null after round-trip', () => {
    const pattern = makePattern({ context_type: 'null' });
    const roundTripped = markdownToPattern(patternToMarkdown(pattern));
    expect(roundTripped.context_type).toBe('null');
    expect(roundTripped.context_type).not.toBeNull();
  });

  it('context_type "true" (string) does not become JS true after round-trip', () => {
    const pattern = makePattern({ context_type: 'true' });
    const roundTripped = markdownToPattern(patternToMarkdown(pattern));
    expect(roundTripped.context_type).toBe('true');
    expect(typeof roundTripped.context_type).toBe('string');
  });

  it('empty metadata {} round-trips correctly', () => {
    const pattern = makePattern({ metadata: {} });
    const roundTripped = markdownToPattern(patternToMarkdown(pattern));
    expect(roundTripped.metadata).toEqual({});
  });

  it('metadata with nested objects/arrays round-trips correctly', () => {
    const pattern = makePattern({
      metadata: {
        tags: ['typescript', 'testing'],
        stats: { avg_duration: 3.5, runs: 10 },
        flag: true,
      },
    });
    const roundTripped = markdownToPattern(patternToMarkdown(pattern));
    expect(roundTripped.metadata).toEqual({
      tags: ['typescript', 'testing'],
      stats: { avg_duration: 3.5, runs: 10 },
      flag: true,
    });
  });

  it('multi-line rule and evidence_summary text round-trips correctly', () => {
    const pattern = makePattern({
      rule: 'First line of rule.\n\nSecond paragraph with **bold** and `code`.\n\n```typescript\nconst x = 1;\n```',
      evidence_summary: 'Evidence line one.\n\nEvidence with *italic* formatting.\n\n- Bullet 1\n- Bullet 2',
    });
    const roundTripped = markdownToPattern(patternToMarkdown(pattern));
    expect(roundTripped.rule).toBe(pattern.rule);
    expect(roundTripped.evidence_summary).toBe(pattern.evidence_summary);
  });
});

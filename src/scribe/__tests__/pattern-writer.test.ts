import { describe, it, expect, vi, beforeEach } from 'vitest';
import { writePatterns } from '../pattern-writer.js';
import type { ExtractedPattern } from '../types.js';
import type { Pattern, PlaybookStore } from '../../storage/types.js';

/** Helper to create a mock PlaybookStore. */
function createMockStore(existingPatterns: Pattern[] = []): PlaybookStore {
  return {
    insert: vi.fn(),
    update: vi.fn(),
    findByType: vi.fn().mockReturnValue([]),
    findByContext: vi.fn().mockImplementation((contextType: string) =>
      existingPatterns.filter((p) => p.context_type === contextType)
    ),
    findByConfidence: vi.fn().mockReturnValue([]),
    findRelevant: vi.fn().mockReturnValue([]),
    findById: vi.fn().mockReturnValue(undefined),
    count: vi.fn().mockReturnValue(existingPatterns.length),
  };
}

/** Helper to create a mock extracted pattern. */
function makeExtracted(overrides: Partial<ExtractedPattern> = {}): ExtractedPattern {
  return {
    pattern_type: 'pattern',
    title: 'Run Tests After Edits',
    context_type: 'testing',
    rule: 'Always run tests after editing source files',
    evidence_summary: 'Observed in 3 sessions',
    observation_count: 3,
    success_count: 2,
    failure_count: 1,
    ...overrides,
  };
}

/** Helper to create a mock existing pattern. */
function makeExistingPattern(overrides: Partial<Pattern> = {}): Pattern {
  return {
    id: '01900000-0000-7000-8000-000000000099',
    pattern_type: 'pattern',
    title: 'run tests after edits',
    context_type: 'testing',
    confidence: 'low',
    rule: 'Always run tests after editing source files',
    evidence_summary: 'Observed in 5 sessions',
    observation_count: 5,
    success_count: 4,
    failure_count: 1,
    metadata: {},
    ...overrides,
  };
}

describe('writePatterns', () => {
  it('inserts new pattern when no similar exists in store', () => {
    const store = createMockStore();
    const extracted = [makeExtracted({ observation_count: 3 })];

    const result = writePatterns(extracted, store, {});

    expect(store.insert).toHaveBeenCalledTimes(1);
    expect(result.patternsExtracted).toBe(1);
  });

  it('updates existing pattern when title+context_type match (case-insensitive)', () => {
    const existing = makeExistingPattern({
      title: 'run tests after edits',
      context_type: 'testing',
    });
    const store = createMockStore([existing]);
    const extracted = [
      makeExtracted({
        title: 'Run Tests After Edits',
        context_type: 'testing',
      }),
    ];

    const result = writePatterns(extracted, store, {});

    expect(store.update).toHaveBeenCalledTimes(1);
    expect(store.insert).not.toHaveBeenCalled();
    expect(result.patternsUpdated).toBe(1);
  });

  it('filters out patterns with observation_count below minimum', () => {
    const store = createMockStore();
    const extracted = [
      makeExtracted({ title: 'Low Count', observation_count: 1 }),
      makeExtracted({ title: 'High Count', observation_count: 3 }),
    ];

    const result = writePatterns(extracted, store, {});

    // Only the one with count >= 2 (default) should be processed
    expect(store.insert).toHaveBeenCalledTimes(1);
    expect(result.patternsExtracted).toBe(1);
  });

  it('correctly merges observation counts on update', () => {
    const existing = makeExistingPattern({
      observation_count: 5,
      success_count: 4,
      failure_count: 1,
    });
    const store = createMockStore([existing]);
    const extracted = [
      makeExtracted({
        observation_count: 3,
        success_count: 2,
        failure_count: 1,
      }),
    ];

    writePatterns(extracted, store, {});

    expect(store.update).toHaveBeenCalledWith(
      existing.id,
      expect.objectContaining({
        observation_count: 8,
        success_count: 6,
        failure_count: 2,
        confidence: expect.stringMatching(/^(very_high|high|medium|low)$/),
      })
    );
  });

  it('computes valid confidence level for newly created patterns', () => {
    const store = createMockStore();
    const extracted = [makeExtracted()];

    writePatterns(extracted, store, {});

    expect(store.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        confidence: expect.stringMatching(/^(very_high|high|medium|low)$/),
      })
    );
  });

  it('computes confidence for new pattern based on observation data', () => {
    const store = createMockStore();
    // obs=3, s=2, f=1 → Wilson LB on 2/3 ≈ 0.29, obs=3 but score < 0.35 → 'low'
    const extracted = [makeExtracted({
      observation_count: 3,
      success_count: 2,
      failure_count: 1,
    })];

    writePatterns(extracted, store, {});

    expect(store.insert).toHaveBeenCalledWith(
      expect.objectContaining({ confidence: 'low' })
    );
  });

  it('computes confidence for new anti-pattern based on failure data', () => {
    const store = createMockStore();
    // Anti-pattern: obs=3, s=0, f=3 → Wilson LB on 3/3 ≈ 0.56, obs=3 meets medium (0.35, 3) → 'medium'
    const extracted = [makeExtracted({
      pattern_type: 'anti_pattern',
      title: 'Never Skip Tests',
      observation_count: 3,
      success_count: 0,
      failure_count: 3,
    })];

    writePatterns(extracted, store, {});

    expect(store.insert).toHaveBeenCalledWith(
      expect.objectContaining({ confidence: 'medium' })
    );
  });

  it('handles mix of new and existing patterns', () => {
    const existing = makeExistingPattern({
      title: 'existing pattern',
      context_type: 'testing',
    });
    const store = createMockStore([existing]);
    const extracted = [
      makeExtracted({ title: 'Existing Pattern', context_type: 'testing', observation_count: 2 }),
      makeExtracted({ title: 'Brand New Pattern', context_type: 'debugging', observation_count: 3 }),
      makeExtracted({ title: 'Another New One', context_type: 'refactoring', observation_count: 2 }),
    ];

    const result = writePatterns(extracted, store, {});

    expect(store.update).toHaveBeenCalledTimes(1);
    expect(store.insert).toHaveBeenCalledTimes(2);
    expect(result.patternsUpdated).toBe(1);
    expect(result.patternsExtracted).toBe(2);
  });

  it('counts patterns and anti-patterns separately in AnalysisResult', () => {
    const store = createMockStore();
    const extracted = [
      makeExtracted({ pattern_type: 'pattern', title: 'Good Pattern 1', observation_count: 2 }),
      makeExtracted({ pattern_type: 'pattern', title: 'Good Pattern 2', observation_count: 3 }),
      makeExtracted({ pattern_type: 'anti_pattern', title: 'Bad Pattern', observation_count: 2 }),
    ];

    const result = writePatterns(extracted, store, {});

    expect(result.patternsExtracted).toBe(2);
    expect(result.antiPatternsExtracted).toBe(1);
  });
});

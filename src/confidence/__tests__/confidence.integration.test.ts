import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { v7 as uuidv7 } from 'uuid';
import { recalculateAllConfidence } from '../index.js';
import { createMarkdownPlaybookStore } from '../../storage/playbook.js';
import type { PlaybookStore } from '../../storage/types.js';

describe('recalculateAllConfidence integration', () => {
  let testDir: string;
  let store: PlaybookStore;

  beforeEach(() => {
    testDir = mkdtempSync(join(tmpdir(), 'confidence-test-'));
    store = createMarkdownPlaybookStore(testDir);
  });

  afterEach(() => {
    rmSync(testDir, { recursive: true, force: true });
  });

  it('updates stale patterns to correct confidence levels', () => {
    // Insert 3 patterns all hardcoded to 'low' with varying observation data
    // Pattern A: obs=2, s=2, f=0 → Wilson LB ~0.34, obs=2 < 3 → stays 'low'
    store.insert({
      id: uuidv7(),
      pattern_type: 'pattern',
      title: 'Pattern A - small sample',
      context_type: 'testing',
      confidence: 'low',
      rule: 'Small sample pattern',
      evidence_summary: 'Seen twice',
      observation_count: 2,
      success_count: 2,
      failure_count: 0,
      metadata: {},
    });

    // Pattern B: obs=10, s=9, f=1 → Wilson LB ~0.60, obs=10 >= 5 → 'high'
    const patternBId = uuidv7();
    store.insert({
      id: patternBId,
      pattern_type: 'pattern',
      title: 'Pattern B - good evidence',
      context_type: 'debugging',
      confidence: 'low',
      rule: 'Well-supported pattern',
      evidence_summary: 'Seen ten times',
      observation_count: 10,
      success_count: 9,
      failure_count: 1,
      metadata: {},
    });

    // Pattern C: obs=20, s=19, f=1 → Wilson LB ~0.76, obs=20 >= 10 → 'very_high'
    const patternCId = uuidv7();
    store.insert({
      id: patternCId,
      pattern_type: 'pattern',
      title: 'Pattern C - strong evidence',
      context_type: 'refactoring',
      confidence: 'low',
      rule: 'Strongly supported pattern',
      evidence_summary: 'Seen twenty times',
      observation_count: 20,
      success_count: 19,
      failure_count: 1,
      metadata: {},
    });

    const changed = recalculateAllConfidence(store);

    expect(changed).toBe(2); // B and C changed, A stays 'low'

    const patternB = store.findById(patternBId);
    expect(patternB?.confidence).toBe('high');

    const patternC = store.findById(patternCId);
    expect(patternC?.confidence).toBe('very_high');
  });

  it('handles anti-patterns correctly', () => {
    // Anti-pattern: obs=15, s=2, f=13 → Wilson LB on 13/15 ~0.62, obs=15 >= 5 → 'high'
    const antiPatternId = uuidv7();
    store.insert({
      id: antiPatternId,
      pattern_type: 'anti_pattern',
      title: 'Anti-pattern with strong failure evidence',
      context_type: 'testing',
      confidence: 'low',
      rule: 'Do not do this',
      evidence_summary: 'Failed 13 out of 15 times',
      observation_count: 15,
      success_count: 2,
      failure_count: 13,
      metadata: {},
    });

    const changed = recalculateAllConfidence(store);

    expect(changed).toBe(1);
    const antiPattern = store.findById(antiPatternId);
    expect(antiPattern?.confidence).toBe('high');
  });

  it('is idempotent — second call returns 0 changes', () => {
    // Insert a pattern that will change
    store.insert({
      id: uuidv7(),
      pattern_type: 'pattern',
      title: 'Idempotent test pattern',
      context_type: 'testing',
      confidence: 'low',
      rule: 'Test idempotency',
      evidence_summary: 'Seen many times',
      observation_count: 10,
      success_count: 9,
      failure_count: 1,
      metadata: {},
    });

    const firstRun = recalculateAllConfidence(store);
    expect(firstRun).toBe(1);

    const secondRun = recalculateAllConfidence(store);
    expect(secondRun).toBe(0);
  });
});

import { describe, it, expect } from 'vitest';
import { computeConfidence } from '../index.js';

describe('computeConfidence', () => {
  it('returns low for no data (obs: 0, s: 0, f: 0)', () => {
    expect(computeConfidence({
      pattern_type: 'pattern',
      observation_count: 0,
      success_count: 0,
      failure_count: 0,
    })).toBe('low');
  });

  it('returns low for too few observations despite 100% rate (obs: 2, s: 2, f: 0)', () => {
    expect(computeConfidence({
      pattern_type: 'pattern',
      observation_count: 2,
      success_count: 2,
      failure_count: 0,
    })).toBe('low');
  });

  it('returns medium for 3/3 (Wilson LB ~0.44, 3 obs meets medium gate)', () => {
    expect(computeConfidence({
      pattern_type: 'pattern',
      observation_count: 3,
      success_count: 3,
      failure_count: 0,
    })).toBe('medium');
  });

  it('returns high for 9/10 success (Wilson LB ~0.60, 10 obs meets high gate)', () => {
    expect(computeConfidence({
      pattern_type: 'pattern',
      observation_count: 10,
      success_count: 9,
      failure_count: 1,
    })).toBe('high');
  });

  it('returns very_high for 19/20 success (Wilson LB ~0.78, 20 obs meets very_high gate)', () => {
    expect(computeConfidence({
      pattern_type: 'pattern',
      observation_count: 20,
      success_count: 19,
      failure_count: 1,
    })).toBe('very_high');
  });

  it('uses failure_count for anti-patterns: (obs: 10, s: 2, f: 8) → medium', () => {
    // Wilson LB on (8, 10) ≈ 0.49, 10 obs → meets high minObs but score < 0.55 → medium
    expect(computeConfidence({
      pattern_type: 'anti_pattern',
      observation_count: 10,
      success_count: 2,
      failure_count: 8,
    })).toBe('medium');
  });

  it('uses failure_count for anti-patterns: (obs: 20, s: 3, f: 17) → high', () => {
    // Wilson LB on (17, 20) ≈ 0.65, 20 obs → high
    expect(computeConfidence({
      pattern_type: 'anti_pattern',
      observation_count: 20,
      success_count: 3,
      failure_count: 17,
    })).toBe('high');
  });

  it('returns medium or high for 5/5 success (Wilson LB ~0.57, 5 obs meets high gate)', () => {
    const result = computeConfidence({
      pattern_type: 'pattern',
      observation_count: 5,
      success_count: 5,
      failure_count: 0,
    });
    expect(['medium', 'high']).toContain(result);
  });

  it('uses observation_count (not success+failure) for threshold minObservations', () => {
    // observation_count is 10 (meets high gate), but only 5 known outcomes
    // Wilson LB on (5, 5) ≈ 0.57, observation_count=10 → high
    const result = computeConfidence({
      pattern_type: 'pattern',
      observation_count: 10,
      success_count: 5,
      failure_count: 0,
    });
    expect(result).toBe('high');
  });
});

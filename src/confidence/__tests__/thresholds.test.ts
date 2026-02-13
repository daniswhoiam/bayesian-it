import { describe, it, expect } from 'vitest';
import { scoreToLabel, DEFAULT_THRESHOLDS } from '../thresholds.js';

describe('scoreToLabel', () => {
  it('returns very_high for score 0.80 with 15 observations', () => {
    expect(scoreToLabel(0.80, 15)).toBe('very_high');
  });

  it('returns very_high for score 0.75 with 10 observations (boundary)', () => {
    expect(scoreToLabel(0.75, 10)).toBe('very_high');
  });

  it('returns high for score 0.75 with 9 observations (meets score but not minObservations for very_high)', () => {
    expect(scoreToLabel(0.75, 9)).toBe('high');
  });

  it('returns high for score 0.60 with 5 observations', () => {
    expect(scoreToLabel(0.60, 5)).toBe('high');
  });

  it('returns high for score 0.55 with 5 observations (boundary)', () => {
    expect(scoreToLabel(0.55, 5)).toBe('high');
  });

  it('returns medium for score 0.55 with 4 observations (meets score but not minObservations for high)', () => {
    expect(scoreToLabel(0.55, 4)).toBe('medium');
  });

  it('returns medium for score 0.40 with 3 observations', () => {
    expect(scoreToLabel(0.40, 3)).toBe('medium');
  });

  it('returns medium for score 0.35 with 3 observations (boundary)', () => {
    expect(scoreToLabel(0.35, 3)).toBe('medium');
  });

  it('returns low for score 0.35 with 2 observations (meets score but not minObservations for medium)', () => {
    expect(scoreToLabel(0.35, 2)).toBe('low');
  });

  it('returns low for score 0.10 with 1 observation', () => {
    expect(scoreToLabel(0.10, 1)).toBe('low');
  });

  it('returns low for score 0.0 with 0 observations', () => {
    expect(scoreToLabel(0.0, 0)).toBe('low');
  });

  it('accepts custom thresholds', () => {
    const custom = {
      very_high: { minScore: 0.90, minObservations: 20 },
      high: { minScore: 0.70, minObservations: 10 },
      medium: { minScore: 0.50, minObservations: 5 },
    };
    // Score 0.80 with 15 obs would be very_high with defaults, but only high with custom
    expect(scoreToLabel(0.80, 15, custom)).toBe('high');
  });
});

describe('DEFAULT_THRESHOLDS', () => {
  it('has calibrated values', () => {
    expect(DEFAULT_THRESHOLDS.very_high).toEqual({ minScore: 0.75, minObservations: 10 });
    expect(DEFAULT_THRESHOLDS.high).toEqual({ minScore: 0.55, minObservations: 5 });
    expect(DEFAULT_THRESHOLDS.medium).toEqual({ minScore: 0.35, minObservations: 3 });
  });
});

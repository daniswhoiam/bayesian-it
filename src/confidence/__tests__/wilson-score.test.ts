import { describe, it, expect } from 'vitest';
import { wilsonScoreLowerBound } from '../wilson-score.js';

describe('wilsonScoreLowerBound', () => {
  it('returns 0 for zero observations', () => {
    expect(wilsonScoreLowerBound(0, 0)).toBe(0);
  });

  it('penalizes small samples — 1/1 returns less than 0.25', () => {
    const score = wilsonScoreLowerBound(1, 1);
    expect(score).toBeLessThan(0.25);
    expect(score).toBeGreaterThanOrEqual(0);
  });

  it('still penalizes 3/3 — returns between 0.30 and 0.65', () => {
    const score = wilsonScoreLowerBound(3, 3);
    expect(score).toBeGreaterThanOrEqual(0.30);
    expect(score).toBeLessThanOrEqual(0.65);
  });

  it('returns strong signal for 9/10 — between 0.55 and 0.80', () => {
    const score = wilsonScoreLowerBound(9, 10);
    expect(score).toBeGreaterThanOrEqual(0.55);
    expect(score).toBeLessThanOrEqual(0.80);
  });

  it('returns very strong signal for 19/20 — greater than 0.75', () => {
    const score = wilsonScoreLowerBound(19, 20);
    expect(score).toBeGreaterThan(0.75);
  });

  it('returns close to 0 for 0/10 (no successes)', () => {
    const score = wilsonScoreLowerBound(0, 10);
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThan(0.05);
  });

  it('returns between 0.20 and 0.50 for 5/10 (coin flip)', () => {
    const score = wilsonScoreLowerBound(5, 10);
    expect(score).toBeGreaterThanOrEqual(0.20);
    expect(score).toBeLessThanOrEqual(0.50);
  });

  it('always returns a value in [0, 1]', () => {
    const cases = [
      [0, 0], [1, 1], [0, 100], [100, 100],
      [50, 100], [1, 1000], [999, 1000],
    ];
    for (const [s, t] of cases) {
      const score = wilsonScoreLowerBound(s, t);
      expect(score).toBeGreaterThanOrEqual(0);
      expect(score).toBeLessThanOrEqual(1);
    }
  });

  it('uses default z-score of 1.96 (95% confidence interval)', () => {
    const defaultScore = wilsonScoreLowerBound(9, 10);
    const explicitScore = wilsonScoreLowerBound(9, 10, 1.96);
    expect(defaultScore).toBe(explicitScore);
  });
});

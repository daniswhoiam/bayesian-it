/**
 * Wilson score interval lower bound calculation.
 *
 * Provides a conservative estimate of the true success rate that
 * naturally penalizes small sample sizes. Used to compute confidence
 * levels from raw observation counts.
 *
 * Formula:
 *   lower = (p + z²/(2n) - z * sqrt((p(1-p) + z²/(4n)) / n)) / (1 + z²/n)
 *
 * Where p = successes/total, z = z-score, n = total observations.
 *
 * Reference: Wilson (1927), "Probable Inference, the Law of Succession,
 * and Statistical Inference"
 */

/**
 * Compute the Wilson score interval lower bound.
 *
 * Given `successes` out of `total` trials, returns the lower bound
 * of the confidence interval for the true success rate. This is
 * conservative: it penalizes small samples and rewards consistency.
 *
 * Important: `total` must be `success_count + failure_count` (trials with
 * known outcomes), NOT `observation_count` (which may include ambiguous outcomes).
 *
 * @param successes - Number of positive outcomes
 * @param total - Total number of trials with known outcomes (successes + failures)
 * @param z - Z-score for confidence level (default: 1.96 for 95%)
 * @returns Score in [0, 1], or 0 if total is 0
 */
export function wilsonScoreLowerBound(
  successes: number,
  total: number,
  z: number = 1.96,
): number {
  if (total === 0) return 0;

  const phat = successes / total;
  const denominator = 1 + (z * z) / total;
  const centre = phat + (z * z) / (2 * total);
  const spread = z * Math.sqrt(
    (phat * (1 - phat) + (z * z) / (4 * total)) / total,
  );

  return Math.max(0, (centre - spread) / denominator);
}

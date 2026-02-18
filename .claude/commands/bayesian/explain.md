---
name: bayesian:explain
description: Get a deep explanation of a specific pattern including confidence breakdown, causation assessment, and evidence
disable-model-invocation: true
argument-hint: "[pattern-name or keyword]"
allowed-tools:
  - mcp__bayesian-playbook__query_playbook
---

Provide a deep narrative explanation of a specific Bayesian playbook pattern. This command walks the user through a pattern's rule, evidence, confidence breakdown (with computed Wilson score), causation assessment, source provenance, and related patterns.

## Step 1: Find the Pattern

Call `query_playbook` with `{ limit: 100, causation_filter: "all" }` to retrieve all patterns.

**If `$ARGUMENTS` is provided:**

Search the returned patterns for those whose `title` contains the argument text (case-insensitive substring match).

- **Exactly one match:** Proceed to Step 2 with that pattern.
- **Multiple matches:** Present a numbered list and ask the user to pick one:
  ```
  Multiple patterns match "$ARGUMENTS":

  1. [title] ([confidence])
  2. [title] ([confidence])
  ...

  Which pattern would you like explained? Enter a number.
  ```
- **No matches:** Show all available pattern titles as a numbered list and ask the user to pick or refine their search:
  ```
  No patterns match "$ARGUMENTS". Available patterns:

  1. [title] ([confidence])
  2. [title] ([confidence])
  ...

  Pick a number or refine your search.
  ```

**If `$ARGUMENTS` is empty:**

Present all patterns as a numbered list for the user to select from:
```
Available patterns:

1. [title] ([confidence])
2. [title] ([confidence])
...

Which pattern would you like explained? Enter a number.
```

## Step 2: Compute Wilson Score

The Wilson score is NOT stored in pattern data. You must compute it from the raw counts returned by `query_playbook`.

**Formula (Wilson score interval lower bound at 95% confidence):**

```
lower = (p + z^2/(2n) - z * sqrt((p(1-p) + z^2/(4n)) / n)) / (1 + z^2/n)
```

Where:
- `n = success_count + failure_count` (total trials with known outcomes)
- For **patterns**: `p = success_count / n` (success is the relevant outcome)
- For **anti-patterns**: `p = failure_count / n` (failure is the relevant outcome for anti-patterns)
- `z = 1.96` (z-score for 95% confidence interval)
- If `n` is 0, the Wilson score is **0**

Compute the score and round to 2 decimal places for display.

**Important:** Use `success_count + failure_count` as `n`, not `observations` (which may include ambiguous outcomes).

## Step 3: Determine Confidence Threshold

Map the computed Wilson score and observation count to a confidence level using these thresholds:

| Level | Min Wilson Score | Min Observations |
|-------|-----------------|------------------|
| very_high | >= 0.75 | >= 10 |
| high | >= 0.55 | >= 5 |
| medium | >= 0.35 | >= 3 |
| low | Below all thresholds | Any |

The pattern already has a stored `confidence` field from the system. Your computed value should match. If it does not, show both and note the discrepancy.

Also determine the **next upgrade path** if the pattern is not already `very_high`:
- If `low`: what score/observations needed for `medium` (0.35, 3 obs)
- If `medium`: what score/observations needed for `high` (0.55, 5 obs)
- If `high`: what score/observations needed for `very_high` (0.75, 10 obs)

## Step 4: Format the Deep Explanation

Present the explanation in this format:

```
## [title]

**Type:** [pattern or anti-pattern] | **Context:** [context_type] | **Confidence:** [confidence]

### Rule
> [rule]

### Evidence
[evidence_summary]

- Observations: [observation_count]
- Success rate: [success_count]/[success_count + failure_count] ([percentage]%)
- Extracted: [created_at as human-readable date, if available from pattern data]

### Confidence Breakdown
- **Wilson score:** [computed score] (lower bound of 95% confidence interval)
- **Current threshold:** [confidence] requires >= [minScore] with >= [minObservations] observations
- **Current status:** Score of [score] with [observation_count] observations -> [confidence]
- [If the pattern could upgrade with more evidence, add:]
  "Needs [N] more observations at current rate to reach [next_level]"
  [Or if the score needs to increase:]
  "Needs Wilson score >= [target] (currently [score]) to reach [next_level]"

### Causation Assessment
- **Assessment:** [causation_label from pattern metadata, or "unassessed" if not present]
- [If causation_label exists AND counterfactual_reasoning exists in metadata:]
  > [counterfactual_reasoning]
- [If causation_label is "spurious":]
  Note: This pattern is flagged as a likely coincidence. Its correlation may not reflect a true cause-effect relationship.
- [If unassessed:]
  Note: Counterfactual analysis has not been applied to this pattern yet. The causation assessment will be updated as more evidence is gathered.

### Source
- **Origin:** [source from metadata: "learned" or "pre-seeded"]
- [If learned:] Extracted by the Scribe from your coding sessions.
- [If pre-seeded:] Included as a default pattern from the seed catalog. Will be validated against your project-specific evidence.
```

## Step 5: Related Patterns

After the main explanation, check if other patterns from the Step 1 results share the same `context_type` as the explained pattern. If one or more exist, show:

```
### Related Patterns
- **[title]** [confidence] -- [first ~80 characters of the rule]
- **[title]** [confidence] -- [first ~80 characters of the rule]
```

Limit to 3 related patterns maximum. If no other patterns share the same context type, omit this section entirely.

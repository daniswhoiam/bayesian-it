---
name: bayesian:analyze
description: Trigger Scribe analysis of accumulated episodes to extract patterns
disable-model-invocation: true
argument-hint: "[--force]"
allowed-tools:
  - mcp__bayesian-playbook__analyze_episodes
  - mcp__bayesian-playbook__query_playbook
---

Trigger Scribe episode analysis to extract patterns from your coding sessions.

## Step 1: Parse Arguments

Check if `$ARGUMENTS` contains `--force`:
- If yes: set `force` to `true` (re-analyze all episodes, not just unprocessed ones)
- If no arguments or anything else: set `force` to `false` (analyze only unprocessed episodes)

## Step 2: Capture Pre-Analysis State

Call `query_playbook` with `{ "limit": 100, "causation_filter": "all" }` to get the current set of patterns.

Store the pattern titles and their confidence levels for comparison after analysis.

## Step 3: Run Analysis

Call `analyze_episodes` with `{ "force": [determined value from Step 1] }`.

If the analysis returns an error (e.g., no database, no API key, no episodes), display the error message clearly and stop. Do not proceed to Steps 4-5.

## Step 4: Capture Post-Analysis State

Call `query_playbook` again with `{ "limit": 100, "causation_filter": "all" }` to get the updated patterns.

Compare pre-analysis and post-analysis results to identify:
- **New patterns**: titles that appear in post but not in pre
- **New anti-patterns**: titles that appear in post but not in pre, with `type: "anti_pattern"`
- **Updated patterns**: titles that exist in both but with a different confidence level

## Step 5: Format Change Summary

Present the results:

```
## Analysis Complete

- Episodes processed: [episodesProcessed]
- Sessions analyzed: [sessionsAnalyzed]
- Spurious patterns filtered: [spuriousFiltered]

### New Patterns
- **[title]** [confidence] — [context_type]

### New Anti-Patterns
- **[title]** [confidence] — [context_type]

### Updated Patterns
- **[title]** [old_confidence] -> [new_confidence]
```

Use the fields from the `analyze_episodes` response: `episodesProcessed`, `sessionsAnalyzed`, `spuriousFiltered`.

**Edge cases:**
- If `episodesProcessed` is 0, respond with: "No new episodes to analyze. Keep coding — the system captures episodes automatically during your sessions."
- If there are no new patterns, omit the "New Patterns" section
- If there are no new anti-patterns, omit the "New Anti-Patterns" section
- If there are no updated patterns, omit the "Updated Patterns" section
- If all three sections would be empty but episodes were processed, say: "Analysis complete. No new or updated patterns were extracted from the processed episodes."

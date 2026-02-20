---
name: bayesian:analyze
description: Trigger Scribe analysis of accumulated episodes to extract patterns
disable-model-invocation: false
argument-hint: "[--force]"
allowed-tools:
  - mcp__bayesian-playbook__get_unanalyzed_episodes
  - mcp__bayesian-playbook__write_patterns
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

## Step 3: Fetch Episode Data

Call `get_unanalyzed_episodes` with `{ "force": [determined value from Step 1] }`.

If the response has `episode_count: 0` or `run_id: null`, display: "No new episodes to analyze. Keep coding — the system captures episodes automatically during your sessions." and STOP. Do not proceed to Steps 4-6.

If the response is an error (no database, concurrency conflict), display the error message clearly and STOP.

Extract from the response:
- `run_id` — tracking ID for this analysis run
- `episode_count` — total episodes to analyze
- `session_count` — number of sessions
- `analysis_prompt` — formatted episode data and existing patterns
- `system_prompt` — the Scribe persona and methodology (including counterfactual reasoning)
- `output_schema` — the required JSON structure for extracted patterns

## Step 4: Analyze Episodes (Claude Reasoning)

This is the key step — you perform the analysis directly in this conversation.

1. Adopt the Scribe persona by following the `system_prompt` field from the response above. It contains the full Scribe methodology including counterfactual reasoning — follow it precisely.
2. Read the `analysis_prompt` field. It contains the session data (episodes grouped by session) and any existing patterns for deduplication awareness.
3. Read the `output_schema` field. It defines the required JSON structure for your output.
4. Reason through the episodes applying counterfactual reasoning for each candidate pattern. Show your reasoning process: which sessions you examined, what candidate patterns you found, and your counterfactual assessment for each. This makes the analysis transparent to the user.
5. After showing your reasoning, output a JSON object matching the `output_schema` structure — an object with a `patterns` array where each pattern has: `pattern_type`, `title`, `context_type`, `rule`, `evidence_summary`, `observation_count`, `success_count`, `failure_count`, `causation_label`, `counterfactual_reasoning`.

## Step 5: Persist Patterns

Call `write_patterns` with:
- `run_id`: the `run_id` from the Step 3 response
- `patterns`: the `patterns` array from the JSON output in Step 4
- `episodes_processed`: the `episode_count` from the Step 3 response
- `last_episode_timestamp`: use the current time as a Unix timestamp in seconds

If the response is an error, display the error message and note that the analysis may need to be re-run.

## Step 6: Format Change Summary

Call `query_playbook` with `{ "limit": 100, "causation_filter": "all" }` to get the post-analysis patterns.

Compare the pre-analysis patterns (from Step 2) and post-analysis patterns to identify:
- **New patterns**: titles that appear in post but not in pre
- **New anti-patterns**: titles that appear in post but not in pre, with `type: "anti_pattern"`
- **Updated patterns**: titles that exist in both but with a different confidence level

Present the results:

```
## Analysis Complete

- Episodes processed: [episode_count from Step 3]
- Sessions analyzed: [session_count from Step 3]
- Spurious patterns filtered: [spurious_filtered from Step 5 response]

### New Patterns
- **[title]** [confidence] — [context_type]

### New Anti-Patterns
- **[title]** [confidence] — [context_type]

### Updated Patterns
- **[title]** [old_confidence] -> [new_confidence]
```

**Edge cases:**
- If all three sections would be empty but episodes were processed, say: "Analysis complete. No new or updated patterns were extracted from the processed episodes."
- If there are no new patterns, omit the "New Patterns" section
- If there are no new anti-patterns, omit the "New Anti-Patterns" section
- If there are no updated patterns, omit the "Updated Patterns" section

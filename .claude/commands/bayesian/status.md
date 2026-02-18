---
name: bayesian:status
description: Show learning system status dashboard with episode count, pattern count, confidence distribution, and recent analysis history
disable-model-invocation: true
allowed-tools:
  - mcp__bayesian-playbook__get_status
  - mcp__bayesian-playbook__query_playbook
---

Show the Bayesian learning system status dashboard.

## Step 1: Gather Data

Call `get_status` (no parameters) to retrieve the system overview. This returns:
- `episode_count` — total episodes captured
- `pattern_count` — object with `total`, `learned`, and `pre_seeded` counts
- `learning_mode` — either "learning" or "active"
- `learning_message` — human-readable mode explanation
- `scribe_runs` — array of recent analysis runs (up to 3)

Also call `query_playbook` with `{ "limit": 100, "causation_filter": "all" }` to get all patterns for distribution analysis.

## Step 2: Compute Statistics from query_playbook Response

From the `patterns` array returned by `query_playbook`, compute:

**Pattern distribution by context_type:**
- Group patterns by their `context` field
- For each context type, count how many are `type: "pattern"` vs `type: "anti_pattern"`

**Confidence distribution:**
- Count how many patterns have each confidence level: `very_high`, `high`, `medium`, `low`

## Step 3: Format as Dashboard

Present the data using this layout:

```
## Bayesian Learning System Status

### Mode
**[learning_mode]** — [learning_message]

### Counts
- Episodes captured: [episode_count]
- Total patterns: [total] ([learned] learned, [pre_seeded] pre-seeded)

### Pattern Distribution by Context
| Context | Patterns | Anti-Patterns |
|---------|----------|---------------|
| [type]  | N        | N             |

### Confidence Distribution
| Level     | Count |
|-----------|-------|
| very_high | N     |
| high      | N     |
| medium    | N     |
| low       | N     |

### Recent Analysis History
| Run | Date | Episodes | New Patterns | New Anti-Patterns | Status |
|-----|------|----------|--------------|-------------------|--------|
| 1   | ...  | N        | N            | N                 | ...    |
```

**For the Recent Analysis History table:**
- Use the `scribe_runs` array from `get_status`
- Format `started_at` as a readable date
- Map fields: `episodes_processed`, `patterns_extracted`, `anti_patterns_extracted`, `status`
- Number runs starting from the most recent

**Edge cases:**
- If `scribe_runs` is empty, show: "No analysis runs yet. Run `/bayesian:analyze` to start."
- If no patterns exist (total is 0), show: "No patterns yet. The system is capturing episodes — run `/bayesian:analyze` after a few coding sessions."
- If the Pattern Distribution or Confidence Distribution tables would be empty, omit those sections and show the "no patterns" message instead.

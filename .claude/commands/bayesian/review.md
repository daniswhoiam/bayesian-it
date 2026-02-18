---
name: bayesian:review
description: Review and validate extracted patterns with human oversight (approve, reject, or skip)
disable-model-invocation: true
argument-hint: "[all]"
allowed-tools:
  - mcp__bayesian-playbook__query_playbook
  - mcp__bayesian-playbook__update_pattern
---

Review and validate Bayesian playbook patterns with human oversight. This is a conversational workflow -- you will present patterns, the user will choose actions, and you will persist their decisions.

## Step 1: Determine Scope

Check the value of `$ARGUMENTS`:

- If `$ARGUMENTS` contains "all": **Show all patterns** (including previously approved and rejected).
- Otherwise (empty or anything else): **Show only unreviewed patterns** -- those without a `review_status` field in their metadata, or where `review_status` is null/undefined.

## Step 2: Fetch All Patterns

Call `query_playbook` with `{ limit: 100, causation_filter: "all" }` to retrieve all patterns regardless of causation status.

## Step 3: Filter Based on Scope

From the returned patterns, apply the scope filter:

**Default scope (unreviewed only):**
Keep patterns where the pattern data does NOT have a `review_status` field, or where `review_status` is null/undefined. Patterns with `review_status: "approved"` or `review_status: "rejected"` should be excluded.

Note: The `review_status` field lives in the pattern's metadata. The `query_playbook` response may format patterns differently from raw storage. Check all available fields for `review_status`. If the field is simply absent, the pattern is unreviewed.

**"all" scope:**
Keep all patterns. For patterns that have been previously reviewed, include their review status in the display.

## Step 4: Present Batch List

If there are reviewable patterns, present them:

```
## Pattern Review

Showing [N] [unreviewed/all] patterns. Select patterns to review by number.

| # | Title | Type | Confidence | Context | Source | Status |
|---|-------|------|------------|---------|--------|--------|
| 1 | [title] | [pattern/anti_pattern] | [confidence] | [context_type] | [source] | [review_status or "unreviewed"] |
| 2 | ...   | ...  | ...        | ...     | ...    | ... |

**Actions:** Approve (a), Reject (r), Skip (s)

Which pattern(s) would you like to review? Enter number(s) or "done" to finish.
```

**If no unreviewed patterns exist** (default scope only):

```
All patterns have been reviewed. Run `/bayesian:review all` to see all patterns including previously approved ones, or `/bayesian:analyze` to extract new patterns.
```

## Step 5: Process User Selections

When the user picks a pattern number, show a brief summary of that pattern:

```
### [title]

**Type:** [pattern/anti_pattern] | **Confidence:** [confidence]

> [rule]

**Evidence:** [evidence_summary]
**Observations:** [observation_count] | **Success rate:** [success_rate]

**Approve** (a), **Reject** (r), or **Skip** (s)?
```

Wait for the user's response before taking action.

**Important:** Never auto-approve or auto-reject. Every action requires explicit user confirmation.

## Step 6: Execute Actions

Based on the user's response, take the appropriate action:

**Approve (a):**
Call `update_pattern` with:
```json
{
  "id": "[pattern_id]",
  "metadata_updates": {
    "review_status": "approved",
    "reviewed_at": "[current ISO 8601 timestamp, e.g. 2026-02-18T12:00:00Z]"
  }
}
```

**Reject (r):**
Call `update_pattern` with:
```json
{
  "id": "[pattern_id]",
  "metadata_updates": {
    "review_status": "rejected",
    "reviewed_at": "[current ISO 8601 timestamp, e.g. 2026-02-18T12:00:00Z]"
  }
}
```

Rejected patterns are **soft-deleted**: they remain in storage with their metadata marked as rejected. They are not physically removed. They may resurface if new evidence supports them in future Scribe analysis runs.

**Skip (s):**
Do nothing. Move on to the next selection.

**Pattern ID resolution:** The `query_playbook` tool returns patterns with title, type, confidence, context, etc. The underlying pattern data includes an `id` field. If the formatted response does not include the ID directly, look for it in the raw pattern data. If IDs are not available in the response, you may need to call `query_playbook` again or match by title to identify the correct pattern for the `update_pattern` call.

## Step 7: Confirm and Continue

After each action, confirm the result:

```
[title] -- [approved/rejected/skipped]
```

Then return to the pattern list and ask:

```
Which pattern(s) would you like to review next? Enter number(s) or "done" to finish.
```

## Step 8: Review Summary

When the user says "done" (or all patterns have been processed), show a summary:

```
## Review Complete

- Approved: N pattern(s)
- Rejected: N pattern(s)
- Skipped: N pattern(s)

Rejected patterns are soft-deleted and may resurface if new evidence supports them.
```

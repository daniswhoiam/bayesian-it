---
name: bayesian:query
description: Query the playbook for patterns relevant to your current task
disable-model-invocation: true
argument-hint: "[task-description or context-type]"
allowed-tools:
  - mcp__bayesian-playbook__query_playbook
---

Query the Bayesian playbook for patterns relevant to: $ARGUMENTS

## Step 1: Validate Input

If `$ARGUMENTS` is empty, respond with:

> Please provide a task description or context type. Example: `/bayesian:query refactoring` or `/bayesian:query How should I handle error boundaries in React?`

Do not call any tools if no arguments were provided.

## Step 2: Determine Query Parameters

Analyze the user's input (`$ARGUMENTS`) to determine how to call `query_playbook`:

- If the input matches a known context_type keyword exactly — `testing`, `debugging`, `refactoring`, `error-handling`, `general` — use it as the `context_type` filter
- Otherwise, do NOT set a `context_type` filter. Instead, query broadly and use the task description to select the most relevant results from the response

Always use these defaults:
- `causation_filter`: `"exclude_spurious"`
- `min_confidence`: `"medium"`
- `limit`: `10`

## Step 3: Call query_playbook

Call `query_playbook` with the determined parameters.

## Step 4: Format as Actionable Numbered List

If the query matched a context_type, note at the top:

> Patterns for context: **[context_type]**

For each pattern in the response, format as:

```
N. **[title]** [confidence]
   > [rule]
   Source: [source] | [observations] observations | [success_rate] success rate
```

Where:
- `[confidence]` is displayed as a badge: `[very_high]`, `[high]`, `[medium]`, `[low]`
- `[source]` is either "learned" or "pre-seeded"
- `[observations]` is the `observations` field from the response
- `[success_rate]` is the `success_rate` field from the response

**If no patterns match**, respond with:

> No patterns found matching your query. Try a broader description or run `/bayesian:analyze` to extract patterns from recent sessions.

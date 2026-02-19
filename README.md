<p align="center">
  <img src="https://img.shields.io/badge/Claude_Code-Plugin-7C3AED?style=for-the-badge&logo=anthropic&logoColor=white" alt="Claude Code Plugin" />
  <img src="https://img.shields.io/badge/TypeScript-strict-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/License-MIT-22C55E?style=for-the-badge" alt="MIT License" />
</p>

<h1 align="center">bayesian-it</h1>

<p align="center">
  <strong>A Bayesian learning engine that makes Claude Code progressively smarter in your codebase.</strong>
</p>

<p align="center">
  Silently observes coding sessions &bull; Extracts patterns with counterfactual reasoning &bull; Builds an evidence-backed playbook
</p>

---

## The Idea

Every coding session is a data point. Strategies that repeatedly lead to success become **patterns**; those correlated with failure become **anti-patterns**. bayesian-it treats the growing playbook as a natural-language posterior, updated as more evidence accumulates — so Claude's advice gets sharper the more you use it.

## How It Works

```
  Claude Code Session
        │
        ▼
  ┌─────────────┐     hooks (PostToolUse / Stop)
  │   Episode    │◄──── silently captures every tool call
  │   Capture    │      and session outcome
  └──────┬──────┘
         │
         ▼
  ┌─────────────┐     on-demand via /bayesian:analyze
  │   Scribe    │◄──── LLM-powered analysis with
  │   Analysis   │      counterfactual reasoning
  └──────┬──────┘
         │
         ▼
  ┌─────────────┐     .bayesian/playbook/*.md
  │  Playbook   │◄──── human-readable Markdown patterns
  │   Store     │      with YAML frontmatter + confidence
  └──────┬──────┘
         │
         ▼
  ┌─────────────┐     query_playbook MCP tool
  │  Claude     │◄──── patterns surfaced at session start
  │  Context    │      and on-demand via slash commands
  └─────────────┘
```

## Features

| Feature | Description |
|---------|-------------|
| **Bayesian Confidence** | Wilson score interval calculations with observation-count thresholds (`low` → `very_high`) |
| **Counterfactual Reasoning** | The Scribe classifies causation as `causal`, `likely_causal`, `correlational`, or `spurious` — spurious patterns are auto-filtered |
| **Cold Start Mitigation** | 12 pre-seeded language-agnostic patterns across testing, debugging, refactoring, and error handling |
| **Source Provenance** | Every pattern tagged as `pre-seeded` or `learned` so you know what came from evidence |
| **Silent Hooks** | Episode capture never blocks Claude Code — errors are swallowed, exit code is always 0 |
| **Markdown Playbook** | Patterns stored as `.md` files with YAML frontmatter — human-readable, git-diffable, versionable |
| **Slash Commands** | 5 built-in commands for interacting with the playbook without leaving your flow |

## Slash Commands

| Command | What it does |
|---------|-------------|
| `/bayesian:status` | Dashboard — episode count, pattern stats, confidence distribution, recent Scribe runs |
| `/bayesian:query` | Query the playbook for patterns relevant to a task or context type |
| `/bayesian:analyze` | Trigger Scribe analysis and see a before/after summary |
| `/bayesian:explain` | Deep-dive into a pattern — Wilson score math, causation assessment, full evidence |
| `/bayesian:review` | Batch review workflow — approve, reject, or skip patterns one by one |

## MCP Tools

| Tool | Description |
|------|-------------|
| `query_playbook` | Query patterns by type, context, confidence, and causation filter |
| `analyze_episodes` | Trigger the Scribe to analyze unprocessed episodes |
| `update_pattern` | Update pattern metadata (used internally by the review command) |
| `get_status` | Get a dashboard overview of the system state |

## Quick Start

### Prerequisites

- **Node.js** >= 18
- [**Claude Code**](https://docs.anthropic.com/en/docs/claude-code) CLI
- An `ANTHROPIC_API_KEY` (for the Scribe's LLM calls)

### 1. Clone and install

```bash
git clone https://github.com/daniswhoiam/bayesian-it.git
cd bayesian-it
npm install
```

### 2. Register the MCP server

Add to your target project's `.mcp.json`:

```json
{
  "mcpServers": {
    "bayesian-playbook": {
      "command": "npx",
      "args": ["tsx", "/absolute/path/to/bayesian-it/src/mcp/index.ts"],
      "env": {
        "ANTHROPIC_API_KEY": "<your-key>"
      }
    }
  }
}
```

### 3. Register the hooks

Add to your target project's `.claude/settings.json` or `.claude/settings.local.json`:

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "*",
        "hooks": [
          {
            "type": "command",
            "command": "npx tsx /absolute/path/to/bayesian-it/hooks/capture-episode.ts",
            "timeout": 10
          }
        ]
      }
    ],
    "Stop": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "npx tsx /absolute/path/to/bayesian-it/hooks/capture-episode.ts",
            "timeout": 10
          }
        ]
      }
    ]
  }
}
```

### 4. Verify

Start a Claude Code session. After a few tool calls, check:

```bash
ls .bayesian/
# episodes.db  playbook/
```

The `playbook/` directory will contain 12 pre-seeded patterns. You're ready to go.

## Architecture

```
bayesian-it/
├── hooks/
│   ├── capture-episode.ts    # Hook entry point — reads stdin, routes events
│   └── hooks.json            # Plugin hook configuration
├── src/
│   ├── hooks/                # Episode capture logic
│   ├── storage/              # SQLite episodes + Markdown playbook store
│   ├── scribe/               # LLM-powered pattern extraction pipeline
│   │   ├── episode-grouper   # Groups episodes by session, filters completed
│   │   ├── prompt-builder    # Builds analysis prompts with dedup context
│   │   └── pattern-writer    # Writes/merges patterns to playbook
│   ├── confidence/           # Wilson score interval calculations
│   ├── seeds/                # 12 pre-seeded pattern catalog
│   └── mcp/                  # MCP server + 4 registered tools
└── .claude/
    └── commands/bayesian/    # 5 slash commands
```

### Storage Layout

```
.bayesian/                    # auto-created, auto-gitignored
├── episodes.db               # SQLite (WAL mode) — append-heavy session data
└── playbook/
    ├── pattern-abc123.md     # learned pattern
    ├── pattern-def456.md     # pre-seeded pattern
    └── ...
```

Each pattern file looks like:

```yaml
---
id: 01234567-89ab-cdef-0123-456789abcdef
pattern_type: pattern
title: Write tests before implementation
context_type: testing
confidence: high
observation_count: 7
success_count: 6
failure_count: 1
metadata:
  source: learned
  causation_label: likely_causal
---

**Rule:** Write failing tests first, then implement the minimum code to make them pass.

**Evidence:** Observed across 7 sessions. When TDD was followed, implementations had
fewer regressions and cleaner interfaces. Success rate: 85.7%.
```

## Confidence System

Confidence is calculated using the **Wilson score interval** lower bound:

```
lower = (p + z²/2n - z√((p(1-p) + z²/4n) / n)) / (1 + z²/n)
```

Where `z = 1.96` (95% CI), `p = success_rate`, `n = total_observations`.

| Level | Score Threshold | Min Observations |
|-------|----------------|------------------|
| `very_high` | >= 0.75 | 10 |
| `high` | >= 0.55 | 5 |
| `medium` | >= 0.35 | 3 |
| `low` | below thresholds | — |

For anti-patterns, the **failure rate** is used instead of the success rate.

## Development

```bash
npm test          # run tests (vitest)
npm run build     # compile TypeScript to dist/
npm run typecheck # type-check without emitting
```

### Tech Stack

| Dependency | Purpose |
|-----------|---------|
| `@anthropic-ai/sdk` | Claude API calls for the Scribe |
| `@modelcontextprotocol/sdk` | MCP server + stdio transport |
| `better-sqlite3` | Synchronous SQLite for episode storage |
| `gray-matter` | YAML frontmatter parsing for Markdown playbook |
| `zod` | Schema validation for episodes and patterns |
| `vitest` | Test framework |
| `tsx` | TypeScript execution (no compile step for hooks) |

## License

MIT

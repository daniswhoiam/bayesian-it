# Execution Workflow

Quick reference for the GSD + Ralph parallel execution workflow.

## The Loop (For Each Phase)

```
┌─────────────────────────────────────────────────────────────┐
│  1. PLAN    →  /gsd:plan-phase N                            │
│  2. SETUP   →  ./scripts/gsd-execute N                      │
│  3. RUN     →  cd worktree && ralph  (in each terminal)     │
│  4. MONITOR →  ./scripts/check-phase-status.sh N            │
│  5. MERGE   →  ./scripts/merge-phase.sh N                   │
│  6. CLEAN   →  ./scripts/cleanup-phase.sh N                 │
│  7. NEXT    →  Repeat for Phase N+1                         │
└─────────────────────────────────────────────────────────────┘
```

## Commands Reference

| Step | Command | What It Does |
|------|---------|--------------|
| Plan | `/gsd:plan-phase N` | Create detailed tasks for phase N |
| Setup | `./scripts/gsd-execute N` | Create worktrees, shows next steps |
| Run | `cd ../bayesian-it-pN-01 && ralph` | Start Ralph in a worktree |
| Status | `./scripts/check-phase-status.sh N` | Check all worktrees for phase N |
| Merge | `./scripts/merge-phase.sh N` | Merge all branches back to main |
| Cleanup | `./scripts/cleanup-phase.sh N` | Remove worktrees and branches |

## Worktree Layout

After running `gsd-execute 1`, you'll have:

```
~/Projects/
├── bayesian-it/              # Planning checkout (main)
│   ├── .planning/            # Plans, roadmap, requirements
│   ├── scripts/              # Execution scripts
│   └── WORKFLOW.md           # This file
├── bayesian-it-p1-01/        # Phase 1, Plan 01 worktree
│   ├── .ralph/               # Ralph state (isolated)
│   ├── PROMPT.md             # Execution rules
│   └── @fix_plan.md          # Tasks for this plan
└── bayesian-it-p1-02/        # Phase 1, Plan 02 worktree (if multiple plans)
    └── ...
```

## Blocked Plans

If a plan blocks on a dependency:
1. Ralph writes BLOCKED to `.ralph/status.json`
2. Waits 2 minutes, then rechecks
3. Continues automatically when dependency resolves

Check blocked plans: `./scripts/check-phase-status.sh N`

## Troubleshooting

**Plan not found:**
```
Error: Phase N not planned yet.
```
→ Run `/gsd:plan-phase N` first

**Merge conflict:**
```
✗ Merge conflict!
```
→ Resolve manually in main checkout, then `git add . && git commit`

**Worktree already exists:**
→ Choose option 2 to remove and recreate, or 1 to reuse

**Ralph not installed:**
```
command not found: ralph
```
→ Install: https://github.com/frankbria/ralph-claude-code

## Quick Start

```bash
# Phase 1
/gsd:plan-phase 1              # Plan the phase
./scripts/gsd-execute 1        # Setup worktrees
# Open terminals and run ralph in each worktree
./scripts/check-phase-status.sh 1  # Monitor
./scripts/merge-phase.sh 1     # Merge when done
./scripts/cleanup-phase.sh 1   # Clean up

# Phase 2
/gsd:plan-phase 2
./scripts/gsd-execute 2
# ... repeat
```

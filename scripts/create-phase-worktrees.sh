#!/bin/bash
# create-phase-worktrees.sh
# Creates git worktrees for parallel plan execution within a phase
#
# Usage: ./scripts/create-phase-worktrees.sh <phase_number>
# Example: ./scripts/create-phase-worktrees.sh 1

set -e

PHASE_NUM="$1"
REPO_NAME=$(basename "$PWD")
PARENT_DIR=$(dirname "$PWD")
PLANNING_DIR="$PWD"

if [ -z "$PHASE_NUM" ]; then
    echo "Usage: $0 <phase_number>"
    echo "Example: $0 1"
    exit 1
fi

# Validate phase plan exists
PHASE_DIR=".planning/phases/phase-${PHASE_NUM}"
if [ ! -d "$PHASE_DIR" ]; then
    echo "Error: Phase ${PHASE_NUM} not planned yet."
    echo "Run: /gsd:plan-phase ${PHASE_NUM}"
    exit 1
fi

# Count plans in the phase
PLAN_COUNT=$(ls -1 "$PHASE_DIR"/*.md 2>/dev/null | grep -c "PLAN" || echo "0")
if [ "$PLAN_COUNT" -eq 0 ]; then
    # Check for single PLAN.md
    if [ -f "$PHASE_DIR/PLAN.md" ]; then
        PLAN_COUNT=1
    else
        echo "Error: No plans found in $PHASE_DIR"
        exit 1
    fi
fi

echo "Phase ${PHASE_NUM}: Found ${PLAN_COUNT} plan(s)"
echo ""

# Create branches and worktrees for each plan
for i in $(seq 1 $PLAN_COUNT); do
    PLAN_ID=$(printf "%02d" $i)
    BRANCH_NAME="phase/${PHASE_NUM}/plan-${PLAN_ID}"
    WORKTREE_PATH="${PARENT_DIR}/${REPO_NAME}-p${PHASE_NUM}-${PLAN_ID}"

    echo "Creating worktree for Plan ${PHASE_NUM}-${PLAN_ID}..."

    # Create branch if it doesn't exist
    if ! git show-ref --verify --quiet "refs/heads/${BRANCH_NAME}"; then
        git branch "$BRANCH_NAME"
        echo "  Created branch: $BRANCH_NAME"
    else
        echo "  Branch exists: $BRANCH_NAME"
    fi

    # Create worktree if it doesn't exist
    if [ ! -d "$WORKTREE_PATH" ]; then
        git worktree add "$WORKTREE_PATH" "$BRANCH_NAME"
        echo "  Created worktree: $WORKTREE_PATH"
    else
        echo "  Worktree exists: $WORKTREE_PATH"
    fi

    # Copy planning docs to worktree
    cp -r .planning "$WORKTREE_PATH/"

    # Create execution-specific PROMPT.md
    cat > "$WORKTREE_PATH/PROMPT.md" << EOF
# EXECUTION-ONLY (Phase ${PHASE_NUM}, Plan ${PLAN_ID})

## Read First (Every Iteration)
- .planning/PROJECT.md
- .planning/REQUIREMENTS.md
- .planning/ROADMAP.md
- .planning/STATE.md
- .planning/phases/phase-${PHASE_NUM}/PLAN.md (or PLAN-${PLAN_ID}.md)

## Read-Only Peer Visibility
Do NOT edit these files — only read to check status:
EOF

    # Add peer worktree paths for this phase
    for j in $(seq 1 $PLAN_COUNT); do
        if [ "$j" -ne "$i" ]; then
            PEER_ID=$(printf "%02d" $j)
            PEER_PATH="${PARENT_DIR}/${REPO_NAME}-p${PHASE_NUM}-${PEER_ID}"
            echo "- ${PEER_PATH}/.planning/STATE.md" >> "$WORKTREE_PATH/PROMPT.md"
            echo "- ${PEER_PATH}/.ralph/status.json" >> "$WORKTREE_PATH/PROMPT.md"
        fi
    done

    # Add dependency phase worktrees (read from ROADMAP.md)
    # For now, add placeholder — will be populated based on actual deps
    cat >> "$WORKTREE_PATH/PROMPT.md" << 'EOF'

## Dependency Checking
Before starting work, check if dependent phases are complete:
1. Read .planning/ROADMAP.md to identify phase dependencies
2. Check if dependency phase worktrees have STATE.md marked "complete"
3. If dependencies are not met, write BLOCKED status and wait 2 minutes before retry

## Execution Rules
1. I (human) own planning: do NOT rewrite ROADMAP/REQUIREMENTS
2. Pick the next unchecked item from the plan and complete exactly that one item
3. If a dependency is missing, write BLOCKED in STATE.md with reason
4. Make progress measurable: ensure real file changes, run checks, commit
5. Update STATE.md: what changed, commands run, decisions made
6. Mark the item done in the plan file
7. If BLOCKED, sleep 2 minutes then re-check dependencies

## Blocked State Template
If blocked, update STATE.md with:
```
## Status: BLOCKED
**Reason:** [dependency description]
**Waiting for:** [phase/plan that must complete]
**Last check:** [timestamp]
**Next retry:** [timestamp + 2 minutes]
```
EOF

    # Create @fix_plan.md with tasks from the plan
    if [ -f "$PHASE_DIR/PLAN.md" ]; then
        # Extract tasks from PLAN.md (lines starting with - [ ])
        grep -E "^- \[ \]" "$PHASE_DIR/PLAN.md" > "$WORKTREE_PATH/@fix_plan.md" 2>/dev/null || true
    fi

    # Ensure .ralph directory exists
    mkdir -p "$WORKTREE_PATH/.ralph/logs"

    # Create initial status.json
    cat > "$WORKTREE_PATH/.ralph/status.json" << EOF
{
  "phase": ${PHASE_NUM},
  "plan": "${PLAN_ID}",
  "status": "ready",
  "started_at": null,
  "blocked_reason": null,
  "last_activity": "$(date -Iseconds)"
}
EOF

    echo "  Setup complete for Plan ${PHASE_NUM}-${PLAN_ID}"
    echo ""
done

# Update PHASES.md in planning checkout
PHASES_FILE="${PLANNING_DIR}/PHASES.md"
if [ ! -f "$PHASES_FILE" ]; then
    echo "# Phase Worktrees" > "$PHASES_FILE"
    echo "" >> "$PHASES_FILE"
    echo "Index of all phase worktrees for parallel execution." >> "$PHASES_FILE"
    echo "" >> "$PHASES_FILE"
fi

# Add/update this phase's entries
echo "" >> "$PHASES_FILE"
echo "## Phase ${PHASE_NUM}" >> "$PHASES_FILE"
echo "" >> "$PHASES_FILE"
echo "| Plan | Branch | Worktree Path | Status |" >> "$PHASES_FILE"
echo "|------|--------|---------------|--------|" >> "$PHASES_FILE"
for i in $(seq 1 $PLAN_COUNT); do
    PLAN_ID=$(printf "%02d" $i)
    BRANCH_NAME="phase/${PHASE_NUM}/plan-${PLAN_ID}"
    WORKTREE_PATH="${PARENT_DIR}/${REPO_NAME}-p${PHASE_NUM}-${PLAN_ID}"
    echo "| ${PLAN_ID} | ${BRANCH_NAME} | ${WORKTREE_PATH} | Ready |" >> "$PHASES_FILE"
done

echo "========================================="
echo "Phase ${PHASE_NUM} worktrees created!"
echo "========================================="
echo ""
echo "To start Ralph in each worktree:"
echo ""
for i in $(seq 1 $PLAN_COUNT); do
    PLAN_ID=$(printf "%02d" $i)
    WORKTREE_PATH="${PARENT_DIR}/${REPO_NAME}-p${PHASE_NUM}-${PLAN_ID}"
    echo "  cd ${WORKTREE_PATH} && ralph"
done
echo ""
echo "Monitor progress:"
echo "  ralph --status  (in each worktree)"
echo "  tail -f .ralph/logs/ralph.log"
echo ""

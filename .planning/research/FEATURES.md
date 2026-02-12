# Feature Research

**Domain:** Agentic Coding Learning/Memory Systems
**Researched:** 2026-02-13
**Confidence:** MEDIUM

## Feature Landscape

### Table Stakes (Users Expect These)

Features users assume exist. Missing these = product feels incomplete.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| **Episode Capture** | Users expect the system to actually record what happens during coding sessions. Without this, there's nothing to learn from. | MEDIUM | Must capture: task description, strategy taken, key decisions, outcome (success/failure). Storage format matters for downstream analysis. |
| **Cross-Session Persistence** | The "goldfish memory" problem is the #1 user complaint with AI assistants. Users expect learnings to survive session restarts. | LOW | File-based storage (CLAUDE.md style) is proven. DB adds complexity without clear benefit for single-user systems. |
| **Pattern Retrieval at Session Start** | Users expect relevant past learnings to be injected into new sessions. Claude Code's Session Memory sets this expectation. | MEDIUM | Challenge: determining relevance without flooding context. First 200 lines of CLAUDE.md is Claude Code's approach. |
| **Manual Memory Addition** | Users expect ability to explicitly tell the system "remember this". Claude's `/remember` command sets this baseline. | LOW | Simple append to storage. The complexity is in integration with existing patterns. |
| **Codebase Scoping** | Memory must be project-specific. Users expect different projects to have different learned patterns. | LOW | Directory-based isolation (e.g., `.claude/projects/<project>/memory/`) is the established pattern. |
| **Human-Readable Storage** | Users expect to be able to read, edit, and version-control what the system "knows". Opaque databases are rejected. | LOW | Markdown files are the ecosystem standard. Enables git versioning, manual editing, and transparency. |

### Differentiators (Competitive Advantage)

Features that set the product apart. Not required, but valuable.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| **Bayesian Confidence Levels** | Most systems treat all memories as equally valid. Explicit confidence levels (HIGH/MEDIUM/LOW) with evidence tracking distinguish patterns that worked once vs. many times. This is YOUR core value proposition. | MEDIUM | Requires tracking: observation count, success rate, recency. Update on each new observation. Display confidence in playbook entries. |
| **Pattern + Anti-Pattern Extraction** | Systems typically only capture "what worked". Capturing "what failed and why" is equally valuable. Prevents repeating mistakes. | MEDIUM | Requires outcome labeling (success/failure). Anti-patterns need: failure description, why it failed, what to do instead. |
| **Automatic Pattern Consolidation** | Episodic memories (specific events) consolidate into semantic knowledge (general patterns) over time. Reduces storage bloat, improves retrieval. | HIGH | Research concept from AgeMem and Mem0. Requires: similarity detection, pattern merging, source tracking. |
| **Playbook Generation** | Natural-language documentation of "how to work in THIS codebase" that evolves from observations. Not just memory storage but actionable guidance. | MEDIUM | Your stated core value. Differentiation: other tools store memories, you generate actionable guidance with confidence levels. |
| **Strategy Documentation** | Recording not just what was done but the reasoning/strategy behind it. Enables learning from the "why" not just the "what". | MEDIUM | Episode schema must include strategy field. Extraction prompts must ask "why did you approach it this way?" |
| **Feedback Loop Integration** | System learns from whether its suggestions worked. If playbook guidance led to success, increase confidence. If it failed, decrease or add anti-pattern. | HIGH | Requires: tracking which playbook entries were used, outcome observation, confidence adjustment algorithm. |
| **Uncertainty Quantification** | Explicitly acknowledging "I don't know enough about X yet" rather than giving confident-sounding bad advice. Distinguishes epistemic (need more data) vs aleatoric (inherently unpredictable) uncertainty. | MEDIUM | Research shows LLMs are "overconfident". Differentiator: system that admits uncertainty is more trustworthy. |
| **Pattern Decay** | Information that hasn't been reinforced or accessed becomes less prominent over time. Prevents stale patterns from polluting recommendations. | MEDIUM | Mem0 implements this. Requires: access timestamps, decay scoring, archival/deletion of stale entries. |

### Anti-Features (Commonly Requested, Often Problematic)

Features that seem good but create problems.

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| **"Remember Everything"** | Users think more data = better learning. | Context flooding degrades LLM performance. Research shows "sometimes less context produces better results." Storage bloat, slow retrieval, irrelevant pattern injection. | Intelligent filtering: priority scoring, relevance gating, decay mechanisms. Quality over quantity. |
| **Real-time Learning** | Users want instant adaptation. | Creates feedback loops where early (potentially wrong) observations immediately influence behavior. No time for validation. Allows "memory poisoning" attacks. | Batch consolidation: accumulate observations, consolidate periodically (daily/weekly), require multiple observations before high confidence. |
| **Cross-Project Learning** | Users want patterns from project A to help in project B. | Codebases are different. What works in one project may be wrong in another. This is the opposite of your core value ("what works in YOUR codebase"). | Explicit pattern migration: user manually promotes a pattern from project-specific to global, with clear labeling of its origin. |
| **Automatic Behavior Modification** | Users want the agent to automatically apply learned patterns. | Removes user control. What if the pattern is wrong? What if context is different? "Unsafe autonomy" is a documented anti-pattern. | Suggestions with confidence: present patterns as recommendations with confidence levels, let user accept/reject/modify. |
| **Complex Knowledge Graphs** | Seems sophisticated and capable. | Complexity without clear benefit for the use case. Simple file-based storage handles the playbook use case. Graphs add query complexity, storage overhead, harder debugging. | Start with structured Markdown. Migrate to graphs only if specific graph-query needs emerge. |
| **Cloud Sync** | Users want cross-device access. | Security/privacy concerns (code patterns are sensitive). Adds infrastructure complexity. Conflicts with "distribution-focused" (others install) model. | Local-first with optional user-managed sync (git, Dropbox). Not your problem to solve. |
| **Fine-Tuning the Model** | Seems like the "right" way to teach an LLM. | Requires massive data, compute, and expertise. Loses generalization. Can't be done by end users. Contradicts "distribution-focused" model. | Context injection: playbook in system prompt is sufficient, proven, and user-controllable. |

## Feature Dependencies

```
[Episode Capture]
    |
    v
[Cross-Session Persistence] ──> [Pattern Retrieval at Session Start]
    |
    +──> [Manual Memory Addition]
    |
    v
[Pattern + Anti-Pattern Extraction]
    |
    v
[Bayesian Confidence Levels] ──> [Playbook Generation]
                                      |
                                      v
                               [Feedback Loop Integration]
                                      |
                                      v
                               [Pattern Decay] (optional enhancement)
                               [Automatic Pattern Consolidation] (optional enhancement)

[Codebase Scoping] ──parallel──> [Human-Readable Storage]
   (both are infrastructure, not sequential dependencies)

[Strategy Documentation] ──enhances──> [Episode Capture]

[Uncertainty Quantification] ──enhances──> [Bayesian Confidence Levels]
```

### Dependency Notes

- **Episode Capture is foundational:** Without capturing what happened, there's nothing to learn from. This must be the first capability built.
- **Persistence before retrieval:** Can't retrieve patterns that weren't persisted.
- **Confidence before playbook:** Playbook value proposition depends on confidence levels distinguishing "worked once" from "always works."
- **Feedback loop requires playbook:** Need to track which playbook entries were used before measuring their effectiveness.
- **Consolidation and decay are enhancements:** These optimize a working system. Don't build before basic capture/persist/retrieve works.

## MVP Definition

### Launch With (v1)

Minimum viable product - what's needed to validate the concept.

- [x] **Episode Capture** - Without this, no learning happens. Must capture task, approach, outcome.
- [x] **Cross-Session Persistence** - Learnings must survive session restarts or the system has no memory.
- [x] **Codebase Scoping** - Project isolation is critical for the "YOUR codebase" value proposition.
- [x] **Human-Readable Storage** - Markdown files. Users must be able to see and edit what's stored.
- [x] **Pattern Retrieval at Session Start** - Basic injection of relevant patterns into new sessions.
- [x] **Basic Confidence Tracking** - Observation count at minimum. "This pattern was observed N times."

### Add After Validation (v1.x)

Features to add once core is working.

- [ ] **Bayesian Confidence Levels (full)** - Trigger: Users want to know "how reliable is this pattern?" Requires success/failure tracking.
- [ ] **Anti-Pattern Extraction** - Trigger: Users keep repeating mistakes. Need explicit "don't do this" guidance.
- [ ] **Playbook Generation** - Trigger: Users want actionable documentation, not just memory dump.
- [ ] **Manual Memory Addition** - Trigger: Users want to explicitly teach the system something.
- [ ] **Strategy Documentation** - Trigger: Users want to understand "why" past approaches were taken.

### Future Consideration (v2+)

Features to defer until product-market fit is established.

- [ ] **Automatic Pattern Consolidation** - Why defer: High complexity, requires mature pattern extraction first.
- [ ] **Feedback Loop Integration** - Why defer: Requires robust tracking infrastructure and careful design to avoid bad feedback loops.
- [ ] **Pattern Decay** - Why defer: Only matters at scale. Premature optimization for v1.
- [ ] **Uncertainty Quantification** - Why defer: Sophisticated feature that builds on mature confidence tracking.

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Episode Capture | HIGH | MEDIUM | P1 |
| Cross-Session Persistence | HIGH | LOW | P1 |
| Codebase Scoping | HIGH | LOW | P1 |
| Human-Readable Storage | HIGH | LOW | P1 |
| Pattern Retrieval | HIGH | MEDIUM | P1 |
| Basic Confidence Tracking | MEDIUM | LOW | P1 |
| Bayesian Confidence (full) | HIGH | MEDIUM | P2 |
| Anti-Pattern Extraction | HIGH | MEDIUM | P2 |
| Playbook Generation | HIGH | MEDIUM | P2 |
| Manual Memory Addition | MEDIUM | LOW | P2 |
| Strategy Documentation | MEDIUM | MEDIUM | P2 |
| Automatic Consolidation | MEDIUM | HIGH | P3 |
| Feedback Loop | HIGH | HIGH | P3 |
| Pattern Decay | LOW | MEDIUM | P3 |
| Uncertainty Quantification | MEDIUM | MEDIUM | P3 |

**Priority key:**
- P1: Must have for launch
- P2: Should have, add when possible
- P3: Nice to have, future consideration

## Competitor Feature Analysis

| Feature | Claude Code Session Memory | Cursor AI | Mem0 | MCP Memory Servers | Our Approach |
|---------|---------------------------|-----------|------|-------------------|--------------|
| Episode Capture | Implicit (conversation summaries) | Codebase indexing | User/session memories | Varies by server | Explicit episode schema with task/strategy/outcome |
| Persistence | Auto-memory directory | Rules files | Platform storage | SQLite/local files | Markdown files in project |
| Confidence Levels | None | None | Priority scoring | None | Bayesian confidence with observation tracking |
| Pattern vs Anti-Pattern | Patterns only | Patterns only | Memories only | Varies | Explicit separation of patterns and anti-patterns |
| Playbook Generation | None (raw memories) | Rules are manual | None | None | **Differentiator**: Generated natural-language playbook |
| Codebase-Specific | Yes (project directories) | Yes (codebase indexing) | Scopes (user/session/agent) | Project detection | Yes (project isolation) |
| Feedback Loop | None | None | Limited | None | **Differentiator**: Explicit outcome-based confidence updates |

## Sources

**High Confidence (Official docs, research papers):**
- [Claude Code Memory Docs](https://code.claude.com/docs/en/memory) - Official auto-memory documentation
- [Mem0 Platform](https://mem0.ai/) - Production memory layer features and architecture
- [arXiv: Agentic Memory](https://arxiv.org/abs/2601.01885) - Unified LTM/STM management research
- [arXiv: Memory in the Age of AI Agents](https://arxiv.org/abs/2512.13564) - Survey of memory types and approaches

**Medium Confidence (Multiple sources agree):**
- [Machine Learning Mastery: 3 Types of Long-term Memory](https://machinelearningmastery.com/beyond-short-term-memory-the-3-types-of-long-term-memory-ai-agents-need/) - Episodic/semantic/procedural taxonomy
- [Digital Applied: AI Agent Memory Systems](https://www.digitalapplied.com/blog/ai-agent-memory-systems-complete-guide) - Anti-patterns and best practices
- [The New Stack: Memory for AI Agents](https://thenewstack.io/memory-for-ai-agents-a-new-paradigm-of-context-engineering/) - Context engineering paradigm

**Lower Confidence (Single sources, WebSearch only):**
- [Medium: AI Anti-Patterns That Explode](https://medium.com/@connect.hashblock/10-ai-anti-patterns-that-seem-brilliant-then-explode-1c97248fa11d) - Anti-pattern catalog
- [MCP Memory Service GitHub](https://github.com/doobidoo/mcp-memory-service) - Implementation reference
- [claude-mem GitHub](https://github.com/thedotmack/claude-mem) - Third-party Claude Code memory plugin

---
*Feature research for: Bayesian Learning System for Agentic Coding*
*Researched: 2026-02-13*

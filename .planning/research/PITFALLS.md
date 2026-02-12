# Pitfalls Research

**Domain:** Agentic coding learning system with Bayesian-inspired pattern extraction
**Researched:** 2026-02-13
**Confidence:** MEDIUM (synthesized from multiple sources; domain is emerging)

## Critical Pitfalls

### Pitfall 1: Spurious Pattern Extraction

**What goes wrong:**
The system extracts patterns from coding sessions that appear correlated but are not causally related. For example: "When fixing TypeScript errors, always restart the dev server" when the actual fix was a code change that happened to coincide with a restart. The LLM learns "shortcut" patterns rather than causal, generalizable rules.

**Why it happens:**
LLMs exploit superficial cues in training/fine-tuning data. When analyzing coding sessions, timestamps, tool usage, and outcomes create spurious correlations. A pattern like "user opened file X before fixing bug Y" may be coincidental, not causal. Research shows LLMs are particularly susceptible to this in extraction tasks (source: [Spurious Correlations in LLM Extraction](https://arxiv.org/html/2506.00134)).

**How to avoid:**
- Require multiple independent occurrences (3+) before pattern elevation
- Implement counterfactual reasoning: "Would this outcome have occurred without this action?"
- Use explicit Chain-of-Thought reasoning during extraction to force evidence-based conclusions
- Track pattern "survival rate" - patterns that stop being observed should decay
- Build causality-aware extraction prompts that ask "what caused the outcome" not just "what preceded the outcome"

**Warning signs:**
- Playbook entries that mention tool/environment state rather than code changes
- Patterns that reference time-based or session-based factors
- Rules that don't transfer when team members or projects change
- High initial confidence that drops rapidly after a few contrary examples

**Phase to address:**
Phase 1 (Core extraction) - Must be built into the fundamental pattern extraction logic. Retrofitting causality awareness is expensive.

---

### Pitfall 2: Context Window Poisoning Through Accumulated Playbook

**What goes wrong:**
As the playbook grows, injecting all relevant rules into context overwhelms the model. "Context rot" causes the LLM to ignore critical rules, hallucinate, or produce contradictory behavior. The system becomes less effective as it learns more.

**Why it happens:**
Even with 200K+ token context windows, LLMs don't process all tokens equally. Attention concentrates on beginning and end ("primacy/recency bias"), causing middle content to be underweighted. Research shows effective context is often 1-10% of advertised maximum (source: [Context Rot Research](https://research.trychroma.com/context-rot)). As playbooks grow, critical rules get lost in the middle.

**How to avoid:**
- Design for on-demand retrieval from the start, not static injection
- Implement dynamic tool search (MCP pattern) to load rules only when relevant
- Set hard limits on injected context (e.g., 5-10 rules maximum)
- Use confidence-weighted selection: only inject highest-confidence rules
- Structure playbook with clear hierarchical categories for targeted retrieval
- Monitor "rule utilization" - if injected rules aren't being followed, they're adding noise

**Warning signs:**
- Agent behavior improves when you remove playbook injection
- Important rules placed in "middle" of system prompt get ignored
- Contradictory outputs despite clear rules
- Token usage approaching 50%+ of context window before task begins

**Phase to address:**
Phase 2 (Playbook storage/retrieval) - Architecture decision that affects all downstream phases. Must decide injection vs. on-demand strategy early.

---

### Pitfall 3: Confidence Miscalibration (Overconfidence on Wrong Patterns)

**What goes wrong:**
The Bayesian update mechanism produces confidence scores that don't match actual reliability. System claims 90% confidence on a pattern that fails 40% of the time. Users lose trust or, worse, blindly follow bad advice.

**Why it happens:**
LLMs are systematically overconfident (84.3% of scenarios per research). When LLM-generated confidence is combined with simple Bayesian counting, errors compound. Additionally, "hard" patterns (edge cases, complex interactions) receive inflated confidence while "easy" patterns get underestimated (source: [LLM Confidence Calibration](https://arxiv.org/html/2502.11028v1)).

**How to avoid:**
- Never use LLM-verbalized confidence as primary signal
- Implement outcome-based calibration: track predicted vs. actual success rates
- Use conformal calibration methods (post-hoc adjustment based on held-out data)
- Display uncertainty ranges, not point estimates ("60-80% confidence" not "70%")
- Build in explicit "unknown/uncertain" category - don't force confidence on ambiguous patterns
- Separate "evidence strength" (how many observations) from "pattern reliability" (how often it worked)

**Warning signs:**
- High-confidence patterns that users frequently override or ignore
- Confidence scores that cluster at extremes (90%+ or <20%) with little middle ground
- Patterns where confidence increases but user satisfaction decreases
- System cannot express "I don't know" for genuinely novel situations

**Phase to address:**
Phase 1-2 (Core extraction and storage) - Confidence model must be designed before patterns accumulate. Recalibrating an existing system requires reprocessing all historical data.

---

### Pitfall 4: Cold Start Bootstrapping Failure

**What goes wrong:**
System is useless for weeks/months while accumulating enough episodes. Early patterns based on 2-3 examples are wrong, creating negative first impressions. Users abandon before value materializes.

**Why it happens:**
Bayesian systems need evidence to update beliefs. With zero observations, all patterns have uniform (low) confidence. Few-shot generalization from 1-3 examples is unreliable. Research on cold-start shows circular dependency: need engagement to get data, need data to provide value (source: [Cold Start Problem](https://www.expressanalytics.com/blog/cold-start-problem)).

**How to avoid:**
- Pre-seed with community/public patterns (language-specific, framework-specific best practices)
- Use transfer learning: patterns from similar projects as initial priors
- Design for explicit "learning mode" - tell users system is learning, not authoritative
- Implement progressive disclosure: only surface patterns after 5+ confirming observations
- Allow manual pattern injection (user says "always do X") to bootstrap quickly
- Track and communicate "system maturity" metric

**Warning signs:**
- Users asking "why is the playbook empty?" in first weeks
- Early patterns being consistently wrong
- High abandonment rate in first 10 sessions
- System making confident recommendations with N=1 evidence

**Phase to address:**
Phase 1 (Core extraction) for pre-seeding strategy; Phase 3 (Integration) for progressive disclosure UX.

---

### Pitfall 5: Feedback Loop Amplification (Learning Wrong Lessons from Own Suggestions)

**What goes wrong:**
System suggests a pattern, user follows it, system records this as "evidence" supporting the pattern. Self-reinforcing loop causes mediocre patterns to become entrenched while better alternatives are never discovered.

**Why it happens:**
When agent suggestions influence user behavior, observational data becomes contaminated. The system can't distinguish "user did X because system suggested it" from "user did X because it's the right approach." This is a known problem in recommender systems and reinforcement learning (source: [Feedback Loops in AI](https://irisagent.com/blog/the-power-of-feedback-loops-in-ai-learning-from-mistakes/)).

**How to avoid:**
- Track provenance: mark actions taken after system suggestion separately from organic actions
- Implement exploration/exploitation balance: occasionally withhold suggestions to get unbiased observations
- Weight "organic" observations higher than "suggested" observations
- Build in explicit negative feedback mechanism ("this suggestion was wrong")
- Decay confidence on patterns that only have suggested-action evidence
- Periodically test patterns by showing alternatives to subset of users

**Warning signs:**
- Patterns with high confidence that users complain about
- No pattern ever losing confidence once established
- Evidence counts that grow faster than actual coding sessions
- Homogenization of behavior across all users/projects

**Phase to address:**
Phase 1 (Core extraction) for provenance tracking; Phase 3 (Integration) for feedback collection mechanisms.

---

### Pitfall 6: Knowledge Drift and Pattern Staleness

**What goes wrong:**
Patterns learned in 2024 become wrong in 2026 as frameworks evolve, but system keeps recommending outdated approaches. "Always use useEffect for data fetching" persists after React Server Components become standard.

**Why it happens:**
Training data and learned patterns don't automatically update. Unlike model drift (where real-world changes quietly invalidate a model), pattern staleness is the same phenomenon in a learning system. Without active maintenance, knowledge bases "rot" faster than the things they document (source: [AI Knowledge Base Staleness](https://itbusinessnet.com/2026/02/the-next-ai-failure-mode-isnt-hallucinations-its-bloat/)).

**How to avoid:**
- Implement time-decay on pattern confidence (older evidence counts less)
- Track "last confirmed" date for each pattern
- Build recency weighting into Bayesian updates
- Monitor for patterns that stop being observed (may indicate obsolescence)
- Version patterns with framework/library version context
- Alert on patterns that haven't been confirmed in N months
- Allow patterns to "retire" gracefully rather than persist forever

**Warning signs:**
- Playbook recommendations that contradict current documentation
- Patterns referencing deprecated APIs or libraries
- Growing gap between "most used" and "most recently confirmed" patterns
- Users overriding old patterns but system not learning from overrides

**Phase to address:**
Phase 2 (Storage/management) for decay mechanisms; Phase 4 (Maintenance) for staleness detection and retirement workflows.

---

### Pitfall 7: Episode Boundary Confusion

**What goes wrong:**
System can't determine where one "learning episode" ends and another begins. A debugging session that spans multiple days, gets interrupted, or involves context switches gets parsed as multiple unrelated episodes or one mega-episode. Pattern extraction fails on both extremes.

**Why it happens:**
Coding work doesn't have clean boundaries. A "session" might span multiple Claude Code interactions, git commits, or even days. Without explicit episode markers, the system must infer boundaries from timestamps, commits, or context switches - all of which are noisy signals.

**How to avoid:**
- Provide explicit episode boundaries via hooks (session start/end commands)
- Use git commits as natural episode boundaries (one commit = one learnable unit)
- Implement heuristic grouping (time-based clustering with configurable thresholds)
- Allow post-hoc episode boundary correction
- Design extraction to be robust to boundary errors (extract patterns at multiple granularities)
- Track episode confidence alongside pattern confidence

**Warning signs:**
- Extracted patterns that reference steps from unrelated work
- Episode summaries that are either trivially short or impossibly long
- Patterns that only make sense in specific ordering contexts
- High variance in episode length (some 5 min, some 5 hours)

**Phase to address:**
Phase 1 (Core capture/extraction) - Episode definition affects all downstream analysis. Must have clear model before storing episodes.

---

## Technical Debt Patterns

Shortcuts that seem reasonable but create long-term problems.

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Store raw transcripts only | Simple, complete data | Can't query/search efficiently; re-extraction expensive | Never - always extract structured data alongside raw |
| Single global playbook | Simple to implement | Patterns that apply to Project A pollute Project B | MVP only - must scope by project/language/framework |
| LLM confidence as ground truth | No calibration needed | Systematically wrong confidence; erodes trust | Never - always track outcomes and calibrate |
| Inject full playbook always | No retrieval logic needed | Context rot kills effectiveness at scale | First 10 rules only - must switch to retrieval |
| No version tracking | Simpler schema | Can't detect staleness or framework evolution | Never - timestamp and version from day one |
| Binary success/failure outcomes | Simple Bayesian math | Real outcomes are nuanced; loses learning signal | MVP only - move to graded outcomes |

## Integration Gotchas

Common mistakes when connecting to external services.

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| Claude Code hooks | Capturing too much context (full files) | Capture diffs and summaries only; fetch full files on demand |
| MCP servers | Preloading all tools/resources | Use dynamic tool search; load on demand based on task |
| Git integration | Treating every commit as equal episode | Weight merge commits and large refactors differently than bug fixes |
| LLM for extraction | Single-shot extraction | Use multi-step extraction: summarize, extract patterns, validate patterns |
| Vector store for playbook | Generic embeddings | Domain-specific embeddings tuned for code patterns |
| Feedback collection | Implicit signals only | Require explicit feedback for high-stakes patterns; implicit for low-stakes |

## Performance Traps

Patterns that work at small scale but fail as usage grows.

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Full playbook injection | Works great with 5 rules | Design retrieval-first architecture | >20 rules (context rot starts) |
| Synchronous LLM extraction | Fine for one episode | Background job queue for extraction | >10 episodes/day (latency compounds) |
| Re-embed on every query | Low latency initially | Pre-compute embeddings; incremental updates | >100 playbook entries (search slows) |
| Store all episodes indefinitely | Complete history | Implement episode archival/summarization | >1000 episodes (storage + retrieval cost) |
| Single LLM call for extraction | Simple implementation | Batch similar episodes; parallelize | >50 episodes (API cost and latency) |

## Security Mistakes

Domain-specific security issues beyond general web security.

| Mistake | Risk | Prevention |
|---------|------|------------|
| Storing API keys captured in sessions | Key leakage if playbook exposed | Redact secrets before storage; never pattern-match on credentials |
| Playbook injection without sanitization | Prompt injection via stored patterns | Treat playbook content as untrusted data; use delimiters |
| Cross-project pattern leakage | Confidential patterns visible to wrong projects | Strict project scoping; never aggregate without permission |
| MCP tool execution without sandboxing | Malicious patterns trigger harmful actions | Sandbox all tool execution; require confirmation for sensitive ops |
| Storing full code context | IP/proprietary code in learning corpus | Store summaries and diffs, not full files |

## UX Pitfalls

Common user experience mistakes in this domain.

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Playbook injection without explanation | User doesn't know why agent behaves certain way | Show active rules with attribution ("Based on pattern X from session Y") |
| Silent learning | User doesn't know system is learning from them | Explicit "learning from this session" indicators |
| No way to correct patterns | Wrong patterns persist forever | Easy "this is wrong" feedback mechanism |
| Confidence shown as percentages | Numbers feel authoritative when wrong | Use qualitative bands: "strong evidence", "some evidence", "emerging" |
| All-or-nothing playbook | Can't selectively enable/disable patterns | Per-pattern toggle with easy bulk controls |
| No cold start communication | Users expect value immediately | Explicit "warming up" state with progress indicator |

## "Looks Done But Isn't" Checklist

Things that appear complete but are missing critical pieces.

- [ ] **Pattern extraction:** Often missing counterfactual validation - verify extraction includes "would outcome differ without this action" reasoning
- [ ] **Confidence scores:** Often missing calibration - verify predicted confidence matches observed success rate on held-out data
- [ ] **Playbook retrieval:** Often missing relevance filtering - verify retrieval actually improves over random selection
- [ ] **Episode capture:** Often missing boundary detection - verify episodes represent coherent units of work
- [ ] **Feedback loop:** Often missing provenance tracking - verify system distinguishes organic from suggested actions
- [ ] **Staleness handling:** Often missing decay mechanism - verify old patterns lose confidence without new evidence
- [ ] **Context injection:** Often missing usage monitoring - verify injected rules are actually influencing outputs

## Recovery Strategies

When pitfalls occur despite prevention, how to recover.

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Spurious patterns entrenched | MEDIUM | Add counterfactual filter; reprocess recent episodes; decay affected patterns; allow user correction |
| Context overflow | LOW | Implement retrieval immediately; reduce injection to top 5 rules; monitor for improvement |
| Confidence miscalibration | HIGH | Rebuild confidence model; reprocess all patterns with outcome tracking; requires significant data |
| Cold start abandonment | MEDIUM | Pre-seed from templates; communicate learning phase; offer manual pattern input |
| Feedback loop contamination | HIGH | Tag historical data by provenance; discount suggested-action evidence; may need fresh start |
| Pattern staleness | LOW | Add timestamps retroactively; implement decay; retire patterns not seen in 6 months |
| Episode boundary errors | MEDIUM | Reprocess with improved heuristics; offer manual boundary correction; preserve raw data |

## Pitfall-to-Phase Mapping

How roadmap phases should address these pitfalls.

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| Spurious pattern extraction | Phase 1: Core extraction | Run counterfactual tests; compare causal vs. correlational extraction on labeled examples |
| Context window poisoning | Phase 2: Storage/retrieval | A/B test retrieval vs. injection; measure task success rate at various playbook sizes |
| Confidence miscalibration | Phase 1-2: Extraction + storage | Track calibration curve; predicted vs. actual success rate should align |
| Cold start bootstrapping | Phase 1 + 3: Extraction + integration | Time-to-first-useful-pattern metric; user retention in first 2 weeks |
| Feedback loop amplification | Phase 1 + 3: Extraction + integration | Compare pattern confidence with/without provenance weighting |
| Knowledge drift | Phase 2 + 4: Storage + maintenance | Staleness alerts firing; patterns retiring appropriately |
| Episode boundary confusion | Phase 1: Core capture | Episode length distribution reasonable; no 1-minute or 8-hour outliers |

## Sources

- [The 80% Problem in Agentic Coding - Addy Osmani](https://addyo.substack.com/p/the-80-problem-in-agentic-coding) - MEDIUM confidence
- [Effective Context Engineering for AI Agents - Anthropic](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) - HIGH confidence
- [Context Rot - Chroma Research](https://research.trychroma.com/context-rot) - HIGH confidence
- [LLM Confidence Calibration Research](https://arxiv.org/html/2502.11028v1) - HIGH confidence
- [Spurious Correlations in LLM Extraction](https://arxiv.org/html/2506.00134) - HIGH confidence
- [Memory for AI Agents - The New Stack](https://thenewstack.io/memory-for-ai-agents-a-new-paradigm-of-context-engineering/) - MEDIUM confidence
- [AI Coding Degrades - IEEE Spectrum](https://spectrum.ieee.org/ai-coding-degrades) - MEDIUM confidence
- [Cold Start Problem](https://www.expressanalytics.com/blog/cold-start-problem) - MEDIUM confidence
- [MCP Security Whitepaper - CoSAI](https://adversa.ai/blog/mcp-security-whitepaper-2026-cosai-top-insights/) - MEDIUM confidence
- [AI Knowledge Base Staleness](https://itbusinessnet.com/2026/02/the-next-ai-failure-mode-isnt-hallucinations-its-bloat/) - MEDIUM confidence
- [RAG at Scale - Redis](https://redis.io/blog/rag-at-scale/) - MEDIUM confidence
- [Ten Simple Rules for AI-Assisted Coding](https://arxiv.org/html/2510.22254v1) - HIGH confidence

---
*Pitfalls research for: Bayesian agentic coding learning system*
*Researched: 2026-02-13*

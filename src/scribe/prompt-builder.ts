/**
 * Prompt builder for the Scribe analysis pipeline.
 *
 * Constructs the analysis prompt sent to the LLM from episode
 * session batches and existing playbook patterns. This is the
 * second step in the Scribe pipeline, after episode grouping
 * and before the LLM call.
 */

import type { Pattern } from '../storage/types.js';
import type { SessionBatch } from './types.js';
import { summarizeEpisode } from './episode-grouper.js';

/**
 * System prompt for the Scribe LLM call.
 * Based on foundational document Section 5.2 methodology.
 */
export const SCRIBE_SYSTEM_PROMPT = `You are the Scribe — a pattern analysis engine for a Bayesian learning system.

Your task: Analyze batches of coding episodes and extract recurring behavioral patterns and anti-patterns.

## Definitions
- **Episode**: A recorded event from a coding session (tool calls, actions, outcomes).
- **Session**: A group of episodes from one coding attempt, ending with a stop event.
- **Pattern**: A recurring behavior associated with SUCCESSFUL outcomes.
- **Anti-pattern**: A recurring behavior associated with FAILED outcomes.

## Rules
1. Only extract patterns that appear in 2 or more sessions.
2. A "pattern" must correlate with success. A behavior that appears in both successes and failures is not a clear pattern.
3. An "anti-pattern" must correlate with failure. It should appear predominantly in failed sessions.
4. Be specific: "Run tests after editing test files" not "Run tests often."
5. Count observations accurately — observation_count = sessions where this behavior appeared, success_count = those that succeeded, failure_count = those that failed.
6. context_type should be a short category: testing, refactoring, debugging, error-handling, feature-development, etc.
7. Write evidence_summary as a natural-language sentence with approximate counts.

## Existing Patterns
If existing patterns are provided, check whether the new evidence reinforces or contradicts them. Reference existing patterns by title in your evidence_summary when relevant.

## Output
Return only the extracted patterns. If no patterns can be reliably extracted, return an empty array.`;

/** Configuration for prompt building. */
export interface PromptConfig {
  /** Maximum characters per summarized episode (default: 200). */
  maxCharsPerEpisode?: number;
  /** Maximum total characters for session data in the prompt. */
  maxBatchChars?: number;
}

/**
 * Build the analysis prompt from session batches and existing patterns.
 *
 * @param batches - Session batches to include in the prompt
 * @param existingPatterns - Existing playbook patterns for deduplication awareness
 * @param config - Prompt configuration
 * @returns The complete user-message prompt string
 */
export function buildAnalysisPrompt(
  batches: SessionBatch[],
  existingPatterns: Pattern[],
  config: PromptConfig
): string {
  const maxCharsPerEpisode = config.maxCharsPerEpisode ?? 200;
  const maxBatchChars = config.maxBatchChars;

  // Build session sections
  const sessionSections: string[] = [];
  let totalChars = 0;

  for (const batch of batches) {
    const section = buildSessionSection(batch, maxCharsPerEpisode);

    if (maxBatchChars != null && totalChars + section.length > maxBatchChars) {
      break;
    }

    sessionSections.push(section);
    totalChars += section.length;
  }

  // Build the prompt
  const parts: string[] = [];

  parts.push(`## Sessions Analyzed: ${sessionSections.length}`);
  parts.push('');
  parts.push(sessionSections.join('\n'));

  // Include existing patterns if any
  if (existingPatterns.length > 0) {
    parts.push('');
    parts.push(`## Existing Patterns (${existingPatterns.length})`);
    parts.push('');
    for (const pattern of existingPatterns) {
      parts.push(`- **${pattern.title}** [${pattern.pattern_type}] (${pattern.context_type}): ${pattern.rule}`);
    }
  }

  parts.push('');
  parts.push('## Instructions');
  parts.push('Analyze the sessions above and extract recurring behavioral patterns and anti-patterns. Return structured pattern objects.');

  return parts.join('\n');
}

/**
 * Build a single session section for the prompt.
 */
function buildSessionSection(
  batch: SessionBatch,
  maxCharsPerEpisode: number
): string {
  const lines: string[] = [];
  lines.push(`### Session: ${batch.sessionId}`);
  lines.push('| # | Event | Tool | Input Summary | Success |');
  lines.push('|---|-------|------|---------------|---------|');

  for (let i = 0; i < batch.episodes.length; i++) {
    const summary = summarizeEpisode(batch.episodes[i], maxCharsPerEpisode);
    const toolName = summary.tool_name ?? '-';
    const success = summary.success ? 'Yes' : 'No';
    lines.push(`| ${i + 1} | ${summary.event_type} | ${toolName} | ${summary.input_summary} | ${success} |`);
  }

  lines.push('');
  return lines.join('\n');
}

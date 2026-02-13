import { describe, it, expect } from 'vitest';
import { buildAnalysisPrompt, SCRIBE_SYSTEM_PROMPT } from '../prompt-builder.js';
import type { SessionBatch } from '../types.js';
import type { Pattern } from '../../storage/types.js';
import type { Episode } from '../../storage/types.js';

/** Helper to create a mock episode. */
function makeEpisode(overrides: Partial<Episode> = {}): Episode {
  return {
    id: '01900000-0000-7000-8000-000000000001',
    session_id: 'session-1',
    timestamp: 1700000000000,
    event_type: 'tool_use',
    payload: {
      tool_name: 'Read',
      tool_input: 'src/index.ts',
      tool_output: 'file contents here',
    },
    ...overrides,
  };
}

/** Helper to create a mock session batch. */
function makeBatch(
  sessionId: string,
  episodes: Episode[]
): SessionBatch {
  return {
    sessionId,
    episodes,
    hasStopEvent: true,
  };
}

/** Helper to create a mock pattern. */
function makePattern(overrides: Partial<Pattern> = {}): Pattern {
  return {
    id: '01900000-0000-7000-8000-000000000099',
    pattern_type: 'pattern',
    title: 'Run Tests After Edits',
    context_type: 'testing',
    confidence: 'medium',
    rule: 'Always run tests after editing source files',
    evidence_summary: 'Observed in 3 sessions',
    observation_count: 3,
    success_count: 2,
    failure_count: 1,
    metadata: {},
    ...overrides,
  };
}

describe('buildAnalysisPrompt', () => {
  it('returns prompt containing session data for a single session batch', () => {
    const episodes = [
      makeEpisode({ event_type: 'tool_use', payload: { tool_name: 'Read', tool_input: 'src/foo.ts', tool_output: 'ok' } }),
      makeEpisode({
        id: '01900000-0000-7000-8000-000000000002',
        event_type: 'tool_use',
        payload: { tool_name: 'Write', tool_input: 'src/bar.ts', tool_output: 'ok' },
      }),
    ];
    const batches = [makeBatch('session-1', episodes)];

    const prompt = buildAnalysisPrompt(batches, [], {});

    expect(prompt).toContain('session-1');
    expect(prompt).toContain('Read');
    expect(prompt).toContain('Write');
  });

  it('includes existing patterns section when patterns are provided', () => {
    const episodes = [makeEpisode()];
    const batches = [makeBatch('session-1', episodes)];
    const existingPatterns = [
      makePattern({ title: 'Run Tests After Edits', rule: 'Always run tests' }),
      makePattern({
        id: '01900000-0000-7000-8000-000000000100',
        title: 'Use Type Guards',
        context_type: 'type-safety',
        rule: 'Prefer type guards over type assertions',
      }),
    ];

    const prompt = buildAnalysisPrompt(batches, existingPatterns, {});

    expect(prompt).toContain('Existing Patterns');
    expect(prompt).toContain('Run Tests After Edits');
    expect(prompt).toContain('Use Type Guards');
  });

  it('returns prompt without existing patterns section when none exist', () => {
    const episodes = [makeEpisode()];
    const batches = [makeBatch('session-1', episodes)];

    const prompt = buildAnalysisPrompt(batches, [], {});

    expect(prompt).not.toContain('Existing Patterns');
  });

  it('respects maxBatchChars limit by truncating sessions', () => {
    // Create 10 batches with large episode payloads
    const batches: SessionBatch[] = [];
    for (let i = 0; i < 10; i++) {
      const episodes = [
        makeEpisode({
          id: `01900000-0000-7000-8000-${String(i).padStart(12, '0')}`,
          session_id: `session-${i}`,
          payload: {
            tool_name: 'Read',
            tool_input: 'x'.repeat(500),
            tool_output: 'y'.repeat(500),
          },
        }),
      ];
      batches.push(makeBatch(`session-${i}`, episodes));
    }

    const prompt = buildAnalysisPrompt(batches, [], { maxBatchChars: 1000 });

    // The prompt should be reasonably bounded — not contain all 10 sessions fully
    // (headers + instructions add overhead, so we check the total is bounded)
    expect(prompt.length).toBeLessThan(3000);
  });

  it('uses summarizeEpisode to truncate episode payloads', () => {
    const longInput = 'a'.repeat(1000);
    const episodes = [
      makeEpisode({
        payload: { tool_name: 'Read', tool_input: longInput, tool_output: 'ok' },
      }),
    ];
    const batches = [makeBatch('session-1', episodes)];

    const prompt = buildAnalysisPrompt(batches, [], {});

    // The full 1000-char input should NOT appear in the prompt
    expect(prompt).not.toContain(longInput);
    // But a truncated version should
    expect(prompt).toContain('...');
  });

  it('SCRIBE_SYSTEM_PROMPT contains key instructions', () => {
    expect(SCRIBE_SYSTEM_PROMPT).toContain('2 or more sessions');
    expect(SCRIBE_SYSTEM_PROMPT).toContain('pattern');
    expect(SCRIBE_SYSTEM_PROMPT).toContain('anti-pattern');
    expect(SCRIBE_SYSTEM_PROMPT).toContain('observation_count');
  });

  it('SCRIBE_SYSTEM_PROMPT contains counterfactual reasoning section', () => {
    expect(SCRIBE_SYSTEM_PROMPT).toContain('Counterfactual Reasoning');
    expect(SCRIBE_SYSTEM_PROMPT).toContain('Necessity test');
    expect(SCRIBE_SYSTEM_PROMPT).toContain('Sufficiency test');
    expect(SCRIBE_SYSTEM_PROMPT).toContain('Confounding test');
  });

  it('SCRIBE_SYSTEM_PROMPT contains all four causation labels', () => {
    expect(SCRIBE_SYSTEM_PROMPT).toContain('"causal"');
    expect(SCRIBE_SYSTEM_PROMPT).toContain('"likely_causal"');
    expect(SCRIBE_SYSTEM_PROMPT).toContain('"correlational"');
    expect(SCRIBE_SYSTEM_PROMPT).toContain('"spurious"');
  });

  it('SCRIBE_SYSTEM_PROMPT contains calibration guidance', () => {
    expect(SCRIBE_SYSTEM_PROMPT).toContain('30-50%');
    expect(SCRIBE_SYSTEM_PROMPT).toContain('counterfactual_reasoning');
  });
});

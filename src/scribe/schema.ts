/**
 * Shared Zod and JSON Schema definitions for Scribe structured output.
 *
 * Extracted from scribe/index.ts so that both the original Anthropic-powered
 * analyzeEpisodes pipeline and the new MCP data-plane tools can reference
 * the same schema without duplication.
 */

import { z } from 'zod';

/** Zod schema for validating the LLM structured output. */
export const ExtractedPatternsSchema = z.object({
  patterns: z.array(z.object({
    pattern_type: z.enum(['pattern', 'anti_pattern']),
    title: z.string(),
    context_type: z.string(),
    rule: z.string(),
    evidence_summary: z.string(),
    observation_count: z.number().int(),
    success_count: z.number().int(),
    failure_count: z.number().int(),
    causation_label: z.enum(['causal', 'likely_causal', 'correlational', 'spurious']),
    counterfactual_reasoning: z.string(),
  })),
});

/**
 * JSON Schema for the Anthropic structured output API.
 * Manually defined since zodOutputFormat requires Zod v4 (project uses v3).
 */
export const EXTRACTED_PATTERNS_JSON_SCHEMA = {
  type: 'json_schema' as const,
  schema: {
    type: 'object',
    properties: {
      patterns: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            pattern_type: { type: 'string', enum: ['pattern', 'anti_pattern'] },
            title: { type: 'string' },
            context_type: { type: 'string' },
            rule: { type: 'string' },
            evidence_summary: { type: 'string' },
            observation_count: { type: 'integer' },
            success_count: { type: 'integer' },
            failure_count: { type: 'integer' },
            causation_label: { type: 'string', enum: ['causal', 'likely_causal', 'correlational', 'spurious'] },
            counterfactual_reasoning: { type: 'string' },
          },
          required: [
            'pattern_type', 'title', 'context_type', 'rule',
            'evidence_summary', 'observation_count', 'success_count', 'failure_count',
            'causation_label', 'counterfactual_reasoning',
          ],
          additionalProperties: false,
        },
      },
    },
    required: ['patterns'],
    additionalProperties: false,
  },
};

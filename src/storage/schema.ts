/**
 * Zod validation schemas for episode data.
 *
 * These schemas provide runtime validation at the storage boundary,
 * ensuring data integrity before writing to SQLite.
 */

import { z } from 'zod';

/** Schema for episode context information. */
export const EpisodeContextSchema = z.object({
  project_path: z.string().min(1),
  workflow_phase: z.string().optional(),
  workflow_step: z.string().optional(),
});

/** Schema for episode payload data. */
export const EpisodePayloadSchema = z.object({
  tool_name: z.string().optional(),
  tool_input: z.unknown().optional(),
  tool_output: z.unknown().optional(),
  context: EpisodeContextSchema.optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

/** Schema for event type enumeration. */
export const EventTypeSchema = z.enum(['tool_use', 'prompt', 'stop', 'error']);

/** Schema for a complete episode record. */
export const EpisodeSchema = z.object({
  id: z.string().uuid(),
  session_id: z.string().min(1),
  timestamp: z.number().int().positive(),
  event_type: EventTypeSchema,
  payload: EpisodePayloadSchema,
  created_at: z.number().int().positive().optional(),
});

/** Inferred types from schemas (for use when schema-derived types are preferred). */
export type EpisodeContextInput = z.input<typeof EpisodeContextSchema>;
export type EpisodePayloadInput = z.input<typeof EpisodePayloadSchema>;
export type EpisodeInput = z.input<typeof EpisodeSchema>;

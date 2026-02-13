/**
 * Episode storage type definitions.
 *
 * Defines the core data model for episodes — the basic units of
 * experience in the Bayesian learning system.
 */

/** Event types captured during agentic coding sessions. */
export type EventType = 'tool_use' | 'prompt' | 'stop' | 'error';

/** Contextual information about where an episode occurred. */
export interface EpisodeContext {
  /** Absolute path to the project root. */
  project_path: string;
  /** Current workflow phase, if applicable. */
  workflow_phase?: string;
  /** Current workflow step, if applicable. */
  workflow_step?: string;
}

/** Payload data associated with an episode event. */
export interface EpisodePayload {
  /** Name of the tool invoked (for tool_use events). */
  tool_name?: string;
  /** Input provided to the tool. */
  tool_input?: unknown;
  /** Output returned by the tool. */
  tool_output?: unknown;
  /** Contextual information about the episode. */
  context?: EpisodeContext;
  /** Arbitrary metadata for extensibility. */
  metadata?: Record<string, unknown>;
}

/** A single episode — one event captured during an agentic coding session. */
export interface Episode {
  /** UUIDv7 identifier for ordering and uniqueness. */
  id: string;
  /** Session identifier grouping related episodes. */
  session_id: string;
  /** Unix timestamp (milliseconds) of when the event occurred. */
  timestamp: number;
  /** The type of event captured. */
  event_type: EventType;
  /** Event-specific payload data. */
  payload: EpisodePayload;
  /** Unix timestamp (seconds) of when the record was created in the database. */
  created_at?: number;
}

/** Configuration for initializing storage. */
export interface StorageConfig {
  /** Absolute path to the project root directory. */
  projectRoot: string;
  /** If true, open the database in read-only mode. */
  readonly?: boolean;
}

/** Interface for episode persistence operations. */
export interface EpisodeStore {
  /** Insert a new episode into the store. Validates via Zod schema. */
  insert(episode: Episode): void;
  /** Find all episodes for a given session, ordered by timestamp ASC. */
  findBySession(sessionId: string): Episode[];
  /** Find episodes within a time range, ordered by timestamp ASC. */
  findByTimeRange(start: number, end: number): Episode[];
  /** Find the most recent episodes, ordered by timestamp DESC. */
  findRecent(limit: number): Episode[];
  /** Return the total number of stored episodes. */
  count(): number;
}

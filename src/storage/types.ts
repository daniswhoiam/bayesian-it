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

// --- Pattern types (Plan 03-01 provides full implementation) ---

/** Classification of a pattern as positive or negative. */
export type PatternType = 'pattern' | 'anti_pattern';

/** Confidence level for a pattern based on observation evidence. */
export type ConfidenceLevel = 'very_high' | 'high' | 'medium' | 'low';

/** A single pattern — an evidence-based strategy extracted from episodes. */
export interface Pattern {
  /** UUIDv7 identifier for ordering and uniqueness. */
  id: string;
  /** Whether this is a positive pattern or an anti-pattern. */
  pattern_type: PatternType;
  /** Short descriptive title for the pattern. */
  title: string;
  /** The context in which this pattern applies. */
  context_type: string;
  /** Confidence level based on accumulated evidence. */
  confidence: ConfidenceLevel;
  /** The actionable rule this pattern encodes. */
  rule: string;
  /** Summary of the evidence supporting this pattern. */
  evidence_summary: string;
  /** Number of observations supporting this pattern. */
  observation_count: number;
  /** Number of successful outcomes observed. */
  success_count: number;
  /** Number of failure outcomes observed. */
  failure_count: number;
  /** Arbitrary metadata for extensibility. */
  metadata: Record<string, unknown>;
  /** Unix timestamp (seconds) of when the pattern was created. */
  created_at?: number;
  /** Unix timestamp (seconds) of when the pattern was last updated. */
  updated_at?: number;
}

/** Query parameters for filtering patterns. */
export interface PatternQuery {
  /** Filter by pattern type. */
  patternType?: PatternType;
  /** Filter by context type. */
  contextType?: string;
  /** Minimum confidence level (includes this level and above). */
  minConfidence?: ConfidenceLevel;
  /** Maximum number of results to return. */
  limit?: number;
}

/** Updatable fields of a pattern (excludes id and timestamps). */
export type PatternUpdate = Partial<Omit<Pattern, 'id' | 'created_at' | 'updated_at'>>;

/** Interface for playbook persistence operations. */
export interface PlaybookStore {
  /** Insert a new pattern into the store. Validates via Zod schema. */
  insert(pattern: Pattern): void;
  /** Update an existing pattern by ID. Only provided fields are updated. */
  update(id: string, updates: PatternUpdate): void;
  /** Find all patterns of a given type. */
  findByType(type: PatternType): Pattern[];
  /** Find all patterns for a given context type. */
  findByContext(contextType: string): Pattern[];
  /** Find all patterns at a given confidence level. */
  findByConfidence(confidence: ConfidenceLevel): Pattern[];
  /** Find patterns matching a compound query with dynamic filters. */
  findRelevant(query: PatternQuery): Pattern[];
  /** Find a single pattern by ID. */
  findById(id: string): Pattern | undefined;
  /** Return the total number of stored patterns. */
  count(): number;
}

/**
 * TypeScript interfaces for Claude Code hook stdin JSON input.
 *
 * These types represent the JSON payloads that Claude Code sends
 * to hooks via stdin for different hook events.
 */

/** Common fields present in all hook event inputs. */
export interface HookBaseInput {
  session_id: string;
  transcript_path: string;
  cwd: string;
  permission_mode: string;
  hook_event_name: string;
}

/** Input for PostToolUse hook events. */
export interface PostToolUseInput extends HookBaseInput {
  hook_event_name: 'PostToolUse';
  tool_name: string;
  tool_input: Record<string, unknown>;
  tool_response: Record<string, unknown>;
  tool_use_id: string;
}

/** Input for Stop hook events. */
export interface StopInput extends HookBaseInput {
  hook_event_name: 'Stop';
  stop_hook_active: boolean;
}

/** Input for SessionStart hook events. */
export interface SessionStartInput extends HookBaseInput {
  hook_event_name: 'SessionStart';
  source: string; // "startup", "clear", "compact"
}

/** Union of all supported hook inputs. */
export type HookInput = PostToolUseInput | StopInput | SessionStartInput;

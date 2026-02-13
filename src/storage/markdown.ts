import matter from 'gray-matter';
import type { Pattern, PatternType, ConfidenceLevel } from './types.js';

/** Serialize a Pattern to a Markdown string with YAML frontmatter.
 *  All fields are stored in frontmatter for MVP safety (no body section parsing). */
export function patternToMarkdown(pattern: Pattern): string {
  const frontmatter: Record<string, unknown> = {
    id: pattern.id,
    pattern_type: pattern.pattern_type,
    title: pattern.title,
    context_type: pattern.context_type,
    confidence: pattern.confidence,
    rule: pattern.rule,
    evidence_summary: pattern.evidence_summary,
    observation_count: pattern.observation_count,
    success_count: pattern.success_count,
    failure_count: pattern.failure_count,
    metadata: pattern.metadata,
    created_at: pattern.created_at,
    updated_at: pattern.updated_at,
  };

  return matter.stringify('', frontmatter);
}

/** Parse a Markdown string with YAML frontmatter into a Pattern.
 *  Extracts all fields from frontmatter, handling type coercion safely. */
export function markdownToPattern(content: string): Pattern {
  const { data } = matter(content);

  return {
    id: String(data.id),
    pattern_type: data.pattern_type as PatternType,
    title: String(data.title),
    context_type: String(data.context_type),
    confidence: data.confidence as ConfidenceLevel,
    rule: String(data.rule ?? ''),
    evidence_summary: String(data.evidence_summary ?? ''),
    observation_count: Number(data.observation_count),
    success_count: Number(data.success_count),
    failure_count: Number(data.failure_count),
    metadata: (data.metadata as Record<string, unknown>) ?? {},
    created_at: data.created_at != null ? Number(data.created_at) : undefined,
    updated_at: data.updated_at != null ? Number(data.updated_at) : undefined,
  };
}

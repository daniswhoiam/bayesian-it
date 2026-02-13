/**
 * Pre-seeded pattern catalog for cold start mitigation.
 *
 * Contains 12 language-agnostic patterns covering common software engineering
 * practices. These patterns bootstrap an empty playbook so users get value
 * from the system immediately, before any episodes have been analyzed.
 */

import type { Pattern } from '../storage/types.js';

const EVIDENCE = 'Pre-seeded pattern based on common software engineering practice. Will be strengthened or weakened by project-specific evidence.';

/** Base fields shared by all seed patterns. */
function seedPattern(
  id: string,
  title: string,
  contextType: string,
  rule: string,
): Pattern {
  return {
    id,
    pattern_type: 'pattern',
    title,
    context_type: contextType,
    confidence: 'medium',
    rule,
    evidence_summary: EVIDENCE,
    observation_count: 3,
    success_count: 3,
    failure_count: 0,
    metadata: { source: 'pre-seeded' },
  };
}

/** Base fields shared by all seed anti-patterns. */
function seedAntiPattern(
  id: string,
  title: string,
  contextType: string,
  rule: string,
): Pattern {
  return {
    id,
    pattern_type: 'anti_pattern',
    title,
    context_type: contextType,
    confidence: 'medium',
    rule,
    evidence_summary: EVIDENCE,
    observation_count: 3,
    success_count: 0,
    failure_count: 3,
    metadata: { source: 'pre-seeded' },
  };
}

/**
 * Pre-seeded patterns for cold start mitigation.
 *
 * 12 language-agnostic patterns covering 5 context_types:
 * testing (3), debugging (2), refactoring (2), error-handling (2), general (3).
 * Includes 2 anti-patterns.
 */
export const SEED_PATTERNS: readonly Pattern[] = [
  // --- testing (3) ---
  seedPattern(
    '019500a0-0001-7000-8000-000000000001',
    'Write tests before implementation',
    'testing',
    'Write failing tests before implementing new functionality. This catches requirement misunderstandings early and ensures testable design.',
  ),
  seedPattern(
    '019500a0-0002-7000-8000-000000000002',
    'Test edge cases explicitly',
    'testing',
    'Include explicit test cases for boundary values, empty inputs, null/undefined, and error conditions — not just the happy path.',
  ),
  seedAntiPattern(
    '019500a0-0003-7000-8000-000000000003',
    'Avoid testing implementation details',
    'testing',
    'Do not test private methods or internal state directly. Test behavior through public interfaces so refactoring does not break tests.',
  ),

  // --- debugging (2) ---
  seedPattern(
    '019500a0-0004-7000-8000-000000000004',
    'Reproduce before fixing',
    'debugging',
    'Always create a reliable reproduction of the bug before attempting a fix. A failing test that demonstrates the bug is ideal.',
  ),
  seedPattern(
    '019500a0-0005-7000-8000-000000000005',
    'Read the error message carefully',
    'debugging',
    'Read the full error message and stack trace before hypothesizing causes. The error often points directly to the issue.',
  ),

  // --- refactoring (2) ---
  seedPattern(
    '019500a0-0006-7000-8000-000000000006',
    'Refactor with passing tests',
    'refactoring',
    'Ensure all tests pass before starting a refactor. Run tests after each small change to catch regressions immediately.',
  ),
  seedAntiPattern(
    '019500a0-0007-7000-8000-000000000007',
    'Avoid large refactors without tests',
    'refactoring',
    'Do not attempt large-scale refactoring without adequate test coverage. Add tests first if coverage is insufficient.',
  ),

  // --- error-handling (2) ---
  seedPattern(
    '019500a0-0008-7000-8000-000000000008',
    'Handle errors at system boundaries',
    'error-handling',
    'Validate and handle errors at system boundaries — user input, API calls, file I/O — rather than sprinkling checks throughout internal code.',
  ),
  seedPattern(
    '019500a0-0009-7000-8000-000000000009',
    'Use specific error types',
    'error-handling',
    'Throw and catch specific error types instead of generic Error. This enables targeted handling and clearer debugging.',
  ),

  // --- general (3) ---
  seedPattern(
    '019500a0-000a-7000-8000-00000000000a',
    'Small focused commits',
    'general',
    'Make small, focused commits that each address a single concern. This makes code review easier and git history more useful.',
  ),
  seedPattern(
    '019500a0-000b-7000-8000-00000000000b',
    'Read code before modifying',
    'general',
    'Read and understand existing code before making modifications. Check for existing patterns and conventions in the codebase.',
  ),
  seedPattern(
    '019500a0-000c-7000-8000-00000000000c',
    'Keep functions focused',
    'general',
    'Each function should do one thing well. If a function needs a comment explaining a section, that section may belong in its own function.',
  ),
];

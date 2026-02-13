# Phase 8, Plan 02 Summary — Source Provenance Tagging

## What was built

Added source provenance tagging to the Scribe's pattern-writer so that:
- **New patterns** inserted via `writePatterns()` are tagged with `metadata.source = 'learned'`
- **Updated patterns** preserve their original `metadata.source` value (e.g., `'pre-seeded'` stays `'pre-seeded'`)
- **Legacy patterns** (no source tag) default to `metadata.source = 'learned'` on update

## Files modified

| File | Change |
|------|--------|
| `src/scribe/pattern-writer.ts` | Added `source: 'learned'` on insert path; added `source: similar.metadata?.source ?? 'learned'` on update path |
| `src/scribe/__tests__/pattern-writer.test.ts` | Added 3 test cases for source provenance behavior |

## Test results

- **22 tests pass** in pattern-writer.test.ts (19 existing + 3 new)
- **124 tests pass** across full test suite (zero regressions)
- TypeScript typecheck passes clean

## How it works

The `source` field is placed **last** in the metadata spread to ensure it is not overwritten by `buildCausationMetadata()` (which does not set `source`). On updates, the existing pattern's source is preserved via `similar.metadata?.source ?? 'learned'`, which:
1. Keeps `'pre-seeded'` for patterns created by the seed catalog (Plan 01)
2. Keeps `'learned'` for patterns already tagged
3. Defaults to `'learned'` for legacy patterns with no source tag

## Dependencies

- Enables Plan 03 (MCP Integration) to distinguish pre-seeded from learned patterns in query responses
- Compatible with Plan 01's seed catalog which sets `metadata.source = 'pre-seeded'`

# Phase 3, Plan 02 Summary — Schema Migration & PlaybookStore Integration

## What Was Done

Updated `src/storage/index.ts` to add schema migration from v1 to v2 and integrate the PlaybookStore into the storage module's public API.

### Changes

1. **SCHEMA_VERSION bumped to 2** — Reflects the addition of the patterns table.

2. **`initSchema` extended** — Fresh databases now create both the `episodes` table (existing) and the `patterns` table with 4 indexes and CHECK constraints on `pattern_type` and `confidence` columns.

3. **`migrateSchema` function added** — Upgrades existing v1 databases by creating the `patterns` table and indexes, then records version 2 in `schema_version`. Idempotent — safe to run on fresh v2 databases (no-op) or multiple times.

4. **`createStorage` calls `migrateSchema`** — After `initSchema(db)`, the function now also calls `migrateSchema(db)` to handle the v1→v2 upgrade path.

5. **Barrel re-exports added** — `createPlaybookStore` from `playbook.js`, Pattern types (`Pattern`, `PatternType`, `ConfidenceLevel`, `PatternQuery`, `PatternUpdate`, `PlaybookStore`) from `types.js`, and Pattern schemas (`PatternSchema`, `PatternTypeSchema`, `ConfidenceLevelSchema`) from `schema.js`.

6. **Stub files created** — Minimal `playbook.ts`, Pattern types in `types.ts`, and Pattern schemas in `schema.ts` added to satisfy imports. These will be replaced by Plan 01's full implementations at merge time.

### Verification

- All 11 existing episode-capture tests pass (no regressions)
- TypeScript compiles cleanly (`npx tsc --noEmit`)
- Migration logic verified via Node REPL:
  - Fresh database: both `episodes` and `patterns` tables created
  - v1→v2 migration: `patterns` table added, episode data preserved
  - Idempotency: second migration run is a no-op

## Files Modified

- `src/storage/index.ts` — Migration logic, updated initSchema, re-exports
- `src/storage/types.ts` — Pattern type stubs (Plan 01 replaces at merge)
- `src/storage/schema.ts` — Pattern schema stubs (Plan 01 replaces at merge)
- `src/storage/playbook.ts` — Stub factory (Plan 01 replaces at merge)

## Dependencies

- Depends on Plan 03-01 for full PlaybookStore implementation, Pattern types, and Zod schemas
- Stub files ensure this plan's changes compile and test independently

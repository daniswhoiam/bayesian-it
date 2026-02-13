import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import Database from 'better-sqlite3';
import { v7 as uuidv7 } from 'uuid';
import { recalculateAllConfidence } from '../index.js';
import { createPlaybookStore } from '../../storage/playbook.js';
import type { PlaybookStore } from '../../storage/types.js';

/** SQL to initialize the patterns table for integration tests. */
const INIT_SQL = `
  CREATE TABLE IF NOT EXISTS patterns (
    id TEXT PRIMARY KEY,
    pattern_type TEXT NOT NULL CHECK (pattern_type IN ('pattern', 'anti_pattern')),
    title TEXT NOT NULL,
    context_type TEXT NOT NULL,
    confidence TEXT NOT NULL CHECK (confidence IN ('very_high', 'high', 'medium', 'low')),
    rule TEXT NOT NULL,
    evidence_summary TEXT NOT NULL,
    observation_count INTEGER NOT NULL DEFAULT 0,
    success_count INTEGER NOT NULL DEFAULT 0,
    failure_count INTEGER NOT NULL DEFAULT 0,
    metadata TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER DEFAULT (unixepoch()),
    updated_at INTEGER DEFAULT (unixepoch())
  );
  CREATE INDEX IF NOT EXISTS idx_patterns_type ON patterns (pattern_type);
  CREATE INDEX IF NOT EXISTS idx_patterns_confidence ON patterns (confidence);
  CREATE INDEX IF NOT EXISTS idx_patterns_context_type ON patterns (context_type);
  CREATE INDEX IF NOT EXISTS idx_patterns_type_confidence ON patterns (pattern_type, confidence);

  CREATE TABLE IF NOT EXISTS schema_version (
    version INTEGER PRIMARY KEY,
    applied_at INTEGER DEFAULT (unixepoch())
  );
  INSERT OR IGNORE INTO schema_version (version) VALUES (1);
  INSERT OR IGNORE INTO schema_version (version) VALUES (2);
  INSERT OR IGNORE INTO schema_version (version) VALUES (3);
`;

describe('recalculateAllConfidence integration', () => {
  let db: Database.Database;
  let store: PlaybookStore;

  beforeEach(() => {
    db = new Database(':memory:');
    db.exec(INIT_SQL);
    store = createPlaybookStore(db);
  });

  afterEach(() => {
    db.close();
  });

  it('updates stale patterns to correct confidence levels', () => {
    // Insert 3 patterns all hardcoded to 'low' with varying observation data
    // Pattern A: obs=2, s=2, f=0 → Wilson LB ~0.34, obs=2 < 3 → stays 'low'
    store.insert({
      id: uuidv7(),
      pattern_type: 'pattern',
      title: 'Pattern A - small sample',
      context_type: 'testing',
      confidence: 'low',
      rule: 'Small sample pattern',
      evidence_summary: 'Seen twice',
      observation_count: 2,
      success_count: 2,
      failure_count: 0,
      metadata: {},
    });

    // Pattern B: obs=10, s=9, f=1 → Wilson LB ~0.60, obs=10 >= 5 → 'high'
    const patternBId = uuidv7();
    store.insert({
      id: patternBId,
      pattern_type: 'pattern',
      title: 'Pattern B - good evidence',
      context_type: 'debugging',
      confidence: 'low',
      rule: 'Well-supported pattern',
      evidence_summary: 'Seen ten times',
      observation_count: 10,
      success_count: 9,
      failure_count: 1,
      metadata: {},
    });

    // Pattern C: obs=20, s=19, f=1 → Wilson LB ~0.76, obs=20 >= 10 → 'very_high'
    const patternCId = uuidv7();
    store.insert({
      id: patternCId,
      pattern_type: 'pattern',
      title: 'Pattern C - strong evidence',
      context_type: 'refactoring',
      confidence: 'low',
      rule: 'Strongly supported pattern',
      evidence_summary: 'Seen twenty times',
      observation_count: 20,
      success_count: 19,
      failure_count: 1,
      metadata: {},
    });

    const changed = recalculateAllConfidence(store);

    expect(changed).toBe(2); // B and C changed, A stays 'low'

    const patternB = store.findById(patternBId);
    expect(patternB?.confidence).toBe('high');

    const patternC = store.findById(patternCId);
    expect(patternC?.confidence).toBe('very_high');
  });

  it('handles anti-patterns correctly', () => {
    // Anti-pattern: obs=15, s=2, f=13 → Wilson LB on 13/15 ~0.62, obs=15 >= 5 → 'high'
    const antiPatternId = uuidv7();
    store.insert({
      id: antiPatternId,
      pattern_type: 'anti_pattern',
      title: 'Anti-pattern with strong failure evidence',
      context_type: 'testing',
      confidence: 'low',
      rule: 'Do not do this',
      evidence_summary: 'Failed 13 out of 15 times',
      observation_count: 15,
      success_count: 2,
      failure_count: 13,
      metadata: {},
    });

    const changed = recalculateAllConfidence(store);

    expect(changed).toBe(1);
    const antiPattern = store.findById(antiPatternId);
    expect(antiPattern?.confidence).toBe('high');
  });

  it('is idempotent — second call returns 0 changes', () => {
    // Insert a pattern that will change
    store.insert({
      id: uuidv7(),
      pattern_type: 'pattern',
      title: 'Idempotent test pattern',
      context_type: 'testing',
      confidence: 'low',
      rule: 'Test idempotency',
      evidence_summary: 'Seen many times',
      observation_count: 10,
      success_count: 9,
      failure_count: 1,
      metadata: {},
    });

    const firstRun = recalculateAllConfidence(store);
    expect(firstRun).toBe(1);

    const secondRun = recalculateAllConfidence(store);
    expect(secondRun).toBe(0);
  });
});

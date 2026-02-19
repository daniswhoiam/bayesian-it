#!/usr/bin/env npx tsx
import { readFileSync } from 'node:fs';
import { buildSessionContext } from '../src/hooks/session-start.js';

try {
  const input = JSON.parse(readFileSync(0, 'utf8'));
  const result = buildSessionContext(input);
  if (result) {
    process.stdout.write(JSON.stringify(result));
  }
} catch {
  // Silently swallow all errors — never block Claude Code
}

process.exit(0);

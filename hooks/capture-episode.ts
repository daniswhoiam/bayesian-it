#!/usr/bin/env npx tsx
import { readFileSync } from 'node:fs';
import { capturePostToolUse, captureStop } from '../src/hooks/episode-capture.js';

try {
  const input = JSON.parse(readFileSync(0, 'utf8'));

  switch (input.hook_event_name) {
    case 'PostToolUse':
      capturePostToolUse(input);
      break;
    case 'Stop':
      captureStop(input);
      break;
  }
} catch {
  // Silently swallow all errors — never block Claude Code
}

process.exit(0);

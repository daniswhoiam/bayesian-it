/**
 * esbuild build script for bayesian-playbook.
 *
 * Produces self-contained CJS bundles for hook entry points and the MCP server.
 * Only better-sqlite3 is external (native addon). All other deps are bundled inline.
 *
 * Usage: node --import tsx scripts/build.ts
 */
import * as esbuild from 'esbuild';
import { rmSync } from 'node:fs';

// Clean previous output
rmSync('hooks/dist', { recursive: true, force: true });
rmSync('dist/mcp', { recursive: true, force: true });

// Strip shebangs from source entry points so only the banner shebang appears
const stripShebang: esbuild.Plugin = {
  name: 'strip-shebang',
  setup(build) {
    build.onLoad({ filter: /\.(ts|js)$/ }, async (args) => {
      const { readFile } = await import('node:fs/promises');
      const source = await readFile(args.path, 'utf8');
      if (source.startsWith('#!')) {
        return {
          contents: source.replace(/^#![^\n]*\n/, ''),
          loader: args.path.endsWith('.ts') ? 'ts' : 'js',
        };
      }
      return undefined;
    });
  },
};

const SHARED: esbuild.BuildOptions = {
  bundle: true,
  platform: 'node',
  target: 'node18',
  format: 'cjs',
  external: ['better-sqlite3'],
  banner: { js: '#!/usr/bin/env node' },
  plugins: [stripShebang],
  logLevel: 'info',
};

// 1. Hook entry points
await esbuild.build({
  ...SHARED,
  entryPoints: [
    'hooks/capture-episode.ts',
    'hooks/session-start.ts',
  ],
  outdir: 'hooks/dist',
  outExtension: { '.js': '.cjs' },
});

// 2. MCP server
await esbuild.build({
  ...SHARED,
  entryPoints: ['src/mcp/index.ts'],
  outdir: 'dist/mcp',
  outExtension: { '.js': '.cjs' },
});

console.log('Build complete.');

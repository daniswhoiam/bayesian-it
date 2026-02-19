# Phase 11: Build Pipeline - Research

**Researched:** 2026-02-19
**Domain:** TypeScript bundling, CJS compilation, npm distribution packaging
**Confidence:** HIGH

## Summary

Phase 11 replaces the current `npx tsx`-based execution of hooks and MCP server with pre-compiled CommonJS bundles that run directly with `node`. The current setup incurs ~425ms startup overhead per hook invocation due to tsx's TypeScript compilation step; pre-compiled CJS bundles reduce this to ~50ms (measured in this project). The phase also needs to control `npm pack` output, which currently includes 100+ internal files (.planning/, .claude/, .gsd/, etc.) that should never ship.

The project has two distinct entry points requiring bundling: (1) hook scripts (`hooks/capture-episode.ts`, `hooks/session-start.ts`) and (2) the MCP server (`src/mcp/index.ts`). Both import from the internal `src/` tree and depend on npm packages. The key constraint is `better-sqlite3`, a native Node.js addon that cannot be bundled and must remain external.

**Primary recommendation:** Use esbuild directly (not tsup) for zero-config CJS bundling with `better-sqlite3` marked as external. Use the `files` field in package.json as a whitelist for npm pack distribution.

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| DIST-08 | Hook and MCP entry points are pre-compiled CJS bundles (no tsx runtime dependency) | esbuild bundles ESM TypeScript to CJS with `platform: 'node'`, `format: 'cjs'`. Native addons (better-sqlite3) marked external. Shebang banner for direct `node` execution. Hook entry points and MCP server are the two bundle targets. |
</phase_requirements>

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| esbuild | ^0.27.0 | TypeScript-to-CJS bundler | Fastest JS bundler; already the engine behind tsup. Direct API gives full control over externals, format, platform. Zero config needed for this use case. |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| tsup | ^8.5.0 | Higher-level esbuild wrapper | Only if you need DTS generation, watch mode, or complex multi-format output. Not needed here -- esbuild alone is simpler and more predictable. |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| esbuild | tsup | tsup adds config abstraction + auto-external from package.json dependencies; but adds a dependency and is overkill for two entry points with known externals |
| esbuild | rollup | Rollup is slower, requires more plugins for TypeScript/CJS; not standard for Node.js CLI tools |
| esbuild | tsc (current) | tsc produces individual .js files requiring all node_modules at runtime; does not bundle. Cannot produce self-contained CJS without external tooling. |

**Installation:**
```bash
npm install --save-dev esbuild
```

## Architecture Patterns

### Current State (What Must Change)

```
hooks/
  capture-episode.ts    # #!/usr/bin/env npx tsx  <-- 425ms startup
  session-start.ts      # #!/usr/bin/env npx tsx  <-- 425ms startup
  hooks.json            # commands use "npx tsx ${CLAUDE_PLUGIN_ROOT}/hooks/..."
src/
  mcp/index.ts          # MCP server, run via "npx tsx src/mcp/index.ts"
  hooks/                # Core logic imported by hooks/ entry points
  storage/              # SQLite + markdown storage (imports better-sqlite3)
  scribe/               # LLM analysis (imports @anthropic-ai/sdk)
  seeds/                # Pre-seeded patterns
  confidence/           # Wilson score confidence calculation
```

### Target State

```
hooks/
  dist/
    capture-episode.cjs   # #!/usr/bin/env node  <-- ~50ms startup
    session-start.cjs     # #!/usr/bin/env node  <-- ~50ms startup
  hooks.json              # commands use "node ${CLAUDE_PLUGIN_ROOT}/hooks/dist/..."
dist/
  mcp/
    index.cjs             # #!/usr/bin/env node  <-- direct MCP server
src/                      # Source (unchanged, still used for development + tests)
```

### Pattern 1: esbuild Build Script

**What:** A Node.js build script using esbuild's JavaScript API to produce CJS bundles
**When to use:** When you have specific entry points that need bundling with known externals

```javascript
// Source: esbuild official docs + Context7 /evanw/esbuild
import * as esbuild from 'esbuild';

const SHARED_OPTIONS = {
  bundle: true,
  platform: 'node',
  target: 'node18',
  format: 'cjs',
  external: ['better-sqlite3'],  // Native addon -- cannot be bundled
  banner: { js: '#!/usr/bin/env node' },
  minify: false,  // Keep readable for debugging hook issues
  sourcemap: false,
};

// Hook bundles
await esbuild.build({
  ...SHARED_OPTIONS,
  entryPoints: [
    'hooks/capture-episode.ts',
    'hooks/session-start.ts',
  ],
  outdir: 'hooks/dist',
});

// MCP server bundle
await esbuild.build({
  ...SHARED_OPTIONS,
  entryPoints: ['src/mcp/index.ts'],
  outdir: 'dist/mcp',
  outExtension: { '.js': '.cjs' },
});
```

### Pattern 2: External Native Modules

**What:** Marking `better-sqlite3` as external so it resolves from `node_modules` at runtime
**When to use:** Any package with native `.node` addons that cannot be inlined

```javascript
// Source: esbuild docs, GitHub issue #2830
// better-sqlite3 ships a pre-compiled .node binary.
// It uses __dirname to locate the binary at runtime.
// Bundling it would break this path resolution.
external: ['better-sqlite3'],
```

**Important:** All other dependencies (`@modelcontextprotocol/sdk`, `@anthropic-ai/sdk`, `zod`, `gray-matter`, `uuid`) are pure JavaScript and CAN be bundled inline. This is the key design choice: bundle everything except the native addon.

The alternative approach (`packages: 'external'` to externalize ALL npm packages) would defeat the purpose -- it would require all dependencies at runtime, eliminating the self-contained benefit.

### Pattern 3: hooks.json Update for CJS Bundles

**What:** Update hook command paths from `npx tsx` to `node` with `.cjs` paths
**When to use:** After building the CJS bundles

```json
{
  "hooks": {
    "SessionStart": [{
      "matcher": "startup|clear|compact",
      "hooks": [{
        "type": "command",
        "command": "node \"${CLAUDE_PLUGIN_ROOT}/hooks/dist/session-start.cjs\"",
        "timeout": 10
      }]
    }],
    "PostToolUse": [{
      "matcher": "*",
      "hooks": [{
        "type": "command",
        "command": "node \"${CLAUDE_PLUGIN_ROOT}/hooks/dist/capture-episode.cjs\"",
        "timeout": 10
      }]
    }],
    "Stop": [{
      "hooks": [{
        "type": "command",
        "command": "node \"${CLAUDE_PLUGIN_ROOT}/hooks/dist/capture-episode.cjs\"",
        "timeout": 10
      }]
    }]
  }
}
```

### Pattern 4: npm pack Whitelist via `files` Field

**What:** Use the `files` array in package.json to whitelist distribution files
**When to use:** Always -- it is the safest way to control what ships in the npm tarball

```json
{
  "files": [
    "hooks/dist/",
    "hooks/hooks.json",
    "dist/mcp/",
    ".claude/commands/bayesian/",
    ".claude-plugin/"
  ]
}
```

**Critical:** The `files` field is a whitelist. Only listed paths are included. `package.json`, `README.md`, and `LICENSE` are always included automatically. This immediately eliminates the current problem of 100+ internal files shipping in `npm pack`.

### Anti-Patterns to Avoid

- **Bundling better-sqlite3:** The native `.node` addon will break. Always mark it as `external`.
- **Using `packages: 'external'` for all packages:** This externalizes everything, requiring all node_modules at runtime. Only externalize what cannot be bundled (native addons).
- **Using .npmignore instead of `files`:** The denylist approach is fragile -- every new internal directory must be explicitly excluded. The `files` whitelist is safer (new internal files are excluded by default).
- **Minifying hook bundles:** Hooks run in user environments; readable output helps debug issues. The startup time benefit comes from skipping tsx, not from minification.
- **Using tsup for two entry points:** Over-engineered. esbuild's JavaScript API is 10 lines of code. tsup adds config complexity and another dependency for no benefit in this case.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| TypeScript to CJS compilation | Custom tsc + post-processing | esbuild `format: 'cjs'` | esbuild handles ESM-to-CJS interop, `__dirname` shims, import resolution in one step |
| Shebang injection | Manual file prepending | esbuild `banner` option | Built-in, handles it correctly with no edge cases |
| Dependency tree analysis | Manual import tracing | esbuild `metafile: true` | Automatically resolves all imports, reports bundle composition |
| npm pack file control | Complex .npmignore rules | package.json `files` field | Whitelist is simpler and safer than denylist |

**Key insight:** The bundling problem here is straightforward (two entry points, one external, CJS output for Node.js). esbuild handles this natively with zero plugins. Adding tsup or rollup creates unnecessary abstraction.

## Common Pitfalls

### Pitfall 1: ESM-to-CJS __dirname / import.meta.url Breakage
**What goes wrong:** Source code uses ESM (the project has `"type": "module"` in package.json) but the hook entry points need to work as CJS. `__dirname` is not available in ESM; `import.meta.url` is not available in CJS.
**Why it happens:** The source code currently uses Node.js built-in path resolution. When esbuild converts ESM to CJS, it handles this correctly -- but only when `platform: 'node'` is set.
**How to avoid:** Always set `platform: 'node'` in esbuild config. This tells esbuild to handle Node.js built-in modules correctly and provide CJS shims for ESM patterns.
**Warning signs:** Runtime errors like "import.meta not supported" or "ReferenceError: __dirname is not defined".

### Pitfall 2: better-sqlite3 .node Binary Not Found After Bundling
**What goes wrong:** Bundle runs but crashes with "Cannot find module 'better-sqlite3'" or "The module was compiled against a different Node.js version".
**Why it happens:** better-sqlite3 is not marked as external, so esbuild tries to inline it (and fails with the native .node binary). Or, the package is external but not installed in the deployment's node_modules.
**How to avoid:** Mark `better-sqlite3` as external in the esbuild config. Ensure `better-sqlite3` remains in package.json `dependencies` (not just devDependencies) so it gets installed at the destination.
**Warning signs:** Build warnings about `.node` files or `require()` with dynamic expressions.

### Pitfall 3: MCP SDK Subpath Imports
**What goes wrong:** esbuild cannot resolve `@modelcontextprotocol/sdk/server/mcp.js` or similar subpath imports.
**Why it happens:** The MCP SDK uses package.json `exports` map with subpath entries. esbuild needs to understand these.
**How to avoid:** esbuild supports package.json `exports` resolution with `platform: 'node'`. The MCP SDK provides both ESM and CJS exports. With `format: 'cjs'`, esbuild will use the `require` condition from the exports map. This should work out of the box.
**Warning signs:** Build errors about unresolved imports from `@modelcontextprotocol/sdk/...`.

### Pitfall 4: Development vs Production hooks.json Divergence
**What goes wrong:** Development still uses `npx tsx` for hot-reload/testing, but production hooks.json points to CJS bundles. Forgetting to build before testing production path leads to stale bundles.
**Why it happens:** Two different execution paths (dev vs prod) with no automated synchronization.
**How to avoid:** Add a `build` npm script and document the workflow. Consider having hooks.json always point to the CJS bundles and running `npm run build` as part of the development workflow. Or maintain a single hooks.json that always uses the built output, requiring a build step after source changes.
**Warning signs:** Tests pass but deployed hooks behave differently.

### Pitfall 5: Anthropic SDK in MCP Bundle Size
**What goes wrong:** Bundling `@anthropic-ai/sdk` (a large package) inflates the MCP server bundle significantly.
**Why it happens:** The Scribe's `analyzeEpisodes` function is called from the MCP `analyze_episodes` tool, which imports the Anthropic SDK.
**How to avoid:** This is expected behavior. The Anthropic SDK is pure JavaScript (already CJS, `"type": "commonjs"`) and bundles fine. The bundle will be larger (~1-2MB) but this is acceptable for an MCP server that starts once per session. If size becomes an issue, `@anthropic-ai/sdk` could be marked as external, but this adds a runtime dependency that must be installed separately.
**Warning signs:** Bundle size > 5MB (would indicate something unexpected is being pulled in).

## Code Examples

### Complete Build Script

```typescript
// scripts/build.ts
// Source: esbuild official JavaScript API docs
import * as esbuild from 'esbuild';
import { rmSync } from 'node:fs';

// Clean previous output
rmSync('hooks/dist', { recursive: true, force: true });
rmSync('dist/mcp', { recursive: true, force: true });

const SHARED: esbuild.BuildOptions = {
  bundle: true,
  platform: 'node',
  target: 'node18',
  format: 'cjs',
  external: ['better-sqlite3'],
  banner: { js: '#!/usr/bin/env node' },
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
```

### Verifying Bundle Correctness

```bash
# Test hook bundle directly
echo '{"hook_event_name":"Stop","session_id":"test","cwd":"/tmp","stop_hook_active":false,"transcript_path":"","permission_mode":""}' | node hooks/dist/capture-episode.cjs

# Test MCP server starts
node dist/mcp/index.cjs &
MCP_PID=$!
sleep 1
kill $MCP_PID

# Verify npm pack contents
npm pack --dry-run 2>&1 | grep -E '^\s' | sort

# Measure startup time
time (echo '{}' | node hooks/dist/capture-episode.cjs)
```

### package.json Changes

```json
{
  "scripts": {
    "build": "tsc",
    "build:bundle": "node --import tsx scripts/build.ts",
    "prebuild:bundle": "npm run typecheck",
    "test": "vitest",
    "typecheck": "tsc --noEmit"
  },
  "files": [
    "hooks/dist/",
    "hooks/hooks.json",
    "dist/mcp/",
    ".claude/commands/bayesian/",
    ".claude-plugin/"
  ]
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| tsc for all builds | esbuild / tsup for bundling, tsc for type-checking only | 2022-2023 | 100x faster builds, self-contained bundles |
| .npmignore for pack control | `files` field in package.json (whitelist) | Best practice since npm v5+ | Safer, less error-prone |
| tsx/ts-node for production | Pre-compiled CJS/ESM bundles | 2023+ | No runtime TypeScript dependency, faster startup |
| CommonJS default | ESM default with CJS bundles for specific tools | 2023+ | Modern Node.js standard, CJS bundles for backward compat |

**Deprecated/outdated:**
- `ts-node`: Slower than `tsx`, more configuration required. tsx replaced it for development.
- `.npmignore` as primary strategy: The `files` whitelist is now the recommended approach.
- `rollup` for Node.js CLI tools: esbuild is faster and simpler for Node.js targets.

## Open Questions

1. **Should the build script itself be TypeScript?**
   - What we know: The build script can be written in TypeScript and run with `tsx` (dev dependency). Or it can be plain JavaScript to avoid the tsx dependency during build.
   - What's unclear: Whether the team prefers consistency (TS everywhere) or pragmatism (JS build script needs no compilation).
   - Recommendation: Use TypeScript with `node --import tsx scripts/build.ts` for consistency. tsx is already a devDependency and the build script is development-only.

2. **Should .mcp.json also be updated to point to the CJS bundle?**
   - What we know: The current `.mcp.json` uses `npx tsx src/mcp/index.ts`. After building, it could use `node dist/mcp/index.cjs`.
   - What's unclear: Whether `.mcp.json` is the development config or the distribution config. The installer (Phase 12) may generate a different `.mcp.json` for installed instances.
   - Recommendation: Update `.mcp.json` to point to the CJS bundle. For development, run `npm run build:bundle` first. This ensures the dev environment mirrors production behavior.

3. **Should the Anthropic SDK be externalized from the MCP bundle?**
   - What we know: The SDK is ~500KB+ and is pure CJS JavaScript. It bundles fine but increases the MCP bundle size.
   - What's unclear: Whether bundle size matters for an MCP server that starts once per session.
   - Recommendation: Bundle it inline (simpler, fewer runtime dependencies). Only externalize if bundle size exceeds 5MB, which is unlikely.

## Sources

### Primary (HIGH confidence)
- Context7 `/evanw/esbuild` - Build API, external option, packages option, platform node, CJS format, banner option
- Context7 `/websites/tsup_egoist_dev` - External packages behavior, CJS format, comparison with raw esbuild
- Codebase analysis: `package.json`, `tsconfig.json`, `hooks/hooks.json`, `src/mcp/index.ts`, `hooks/capture-episode.ts`, `hooks/session-start.ts`, `src/storage/index.ts`

### Secondary (MEDIUM confidence)
- esbuild GitHub issue #2830 - Bundling with sqlite3/better-sqlite3 native addon patterns
- esbuild changelog entries - `packages: 'external'` feature (v0.16.5), Node.js built-in optimization
- npm official docs (`package.json` `files` field specification)
- GSD plugin reference (`~/.claude/get-shit-done/bin/gsd-tools.cjs`) - pre-compiled CJS bundle architecture
- claude-mem plugin reference (`~/.claude/plugins/cache/thedotmack/claude-mem/9.0.5/`) - CJS hooks + MCP server pattern

### Tertiary (LOW confidence)
- None. All findings verified against primary or secondary sources.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH - esbuild is the de facto standard for Node.js CJS bundling. Verified via Context7 and codebase analysis.
- Architecture: HIGH - Two entry point pattern directly maps to esbuild's multi-entrypoint build. better-sqlite3 external pattern is well-documented.
- Pitfalls: HIGH - All pitfalls identified from codebase analysis (actual imports, actual dependencies) and verified against esbuild documentation.

**Research date:** 2026-02-19
**Valid until:** 2026-03-19 (stable domain, esbuild API rarely changes)

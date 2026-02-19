# Phase 13: Package & Distribution - Research

**Researched:** 2026-02-19
**Domain:** npm package publishing, Claude Code plugin manifests, README documentation, post-install onboarding
**Confidence:** HIGH

## Summary

Phase 13 prepares bayesian-it for npm publishing as `claude-bayesian-playbook`. The codebase is already 95% publish-ready thanks to Phase 11 (build pipeline) and Phase 12 (installer). The remaining work is: (1) rename `name` in package.json from `bayesian-it` to `claude-bayesian-playbook`, (2) create a minimal `.claude-plugin/plugin.json` manifest, (3) rewrite the README for npm consumers (the current README is developer-oriented with clone-and-install instructions), (4) add an onboarding message to the installer's post-install output, and (5) add an MIT LICENSE file.

The `npm pack --dry-run` already produces a valid 314KB tarball with all 13 required files. The `files` whitelist in package.json correctly includes `bin/`, `hooks/dist/`, `hooks/hooks.json`, `dist/mcp/`, `.claude/commands/bayesian/`, and `.claude-plugin/`. No new build tooling or dependencies are needed.

**Primary recommendation:** This is a configuration-and-content phase, not a code phase. The planner should structure tasks around file creation/editing, not new system design. Every deliverable is a known-format file with clear examples to follow.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions
- Onboarding message displayed immediately after `npx` install completes (terminal output, not session injection)
- Minimal & functional tone -- just the facts, no enthusiasm
- Briefly lists what was installed: hooks, MCP server, 5 slash commands
- Suggests two next steps: try `/bayesian:status` to confirm it works, then just code normally (episodes capture automatically)
- 3-5 lines max
- Primary audience: Claude Code users (assumes familiarity with Claude Code)
- Concept overview paragraph explaining the learning loop, followed by feature list with slash commands
- Include a brief "How it works" section explaining episodes -> scribe -> patterns -> playbook cycle
- Command documentation depth: Claude's Discretion
- npm package name: `claude-bayesian-playbook`
- Rename package.json `name` field to `claude-bayesian-playbook` (not just publishConfig)
- Description: Claude's Discretion
- Minimal `.claude-plugin/plugin.json` -- name, version, description only (no marketplace/category fields)
- License: MIT
- Version: 0.1.0 (signals early/beta, room to iterate)
- Publishing approach: Claude's Discretion -- prepare everything, actual publish is manual
- Prepare npm pack + verify, don't run `npm publish` in automation

### Claude's Discretion
- npm description wording
- Slash command documentation depth in README (table vs sections)
- Whether to do dry-run verification or just pack
- Exact onboarding message wording within the constraints above

### Deferred Ideas (OUT OF SCOPE)
None -- discussion stayed within phase scope.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| DIST-07 | Plugin manifest (.claude-plugin/plugin.json) enables marketplace distribution | Plugin.json schema fully documented from official Claude Code docs; minimal format (name, version, description) verified across multiple existing plugins |
| DOCS-01 | README includes installation instructions, feature overview, and usage guide | Current README exists but targets developers (clone+install). Must be rewritten for npm consumers (`npx claude-bayesian-playbook --global`). Structure and examples from existing plugins and npm best practices documented |
| DOCS-02 | First install shows onboarding message with next steps | Installer (`bin/install.cjs`) already prints a post-install summary. Onboarding message should be appended after the existing summary output, constrained to 3-5 lines |
</phase_requirements>

## Standard Stack

### Core

No new libraries needed. This phase edits existing files and creates new content files.

| File | Purpose | Why Standard |
|------|---------|--------------|
| `package.json` | npm package metadata | Already exists; rename `name` field, verify `files`, `bin`, `version`, `license` |
| `.claude-plugin/plugin.json` | Claude Code plugin manifest | Required for marketplace discovery; minimal format proven across official plugins |
| `README.md` | npm package documentation | Already exists; needs rewrite for npm consumer audience |
| `LICENSE` | MIT license file | Standard for open-source npm packages; npm includes automatically if present |
| `bin/install.cjs` | Installer with onboarding | Already exists; append onboarding message to post-install output |

### Supporting

| Tool | Purpose | When to Use |
|------|---------|-------------|
| `npm pack --dry-run` | Verify tarball contents | After all changes, before declaring phase complete |
| `npm pack` | Create actual `.tgz` for local testing | Optional verification step |

### Alternatives Considered

None -- this phase has no library choices. Everything is file creation/editing.

## Architecture Patterns

### Current Package Structure (already correct)

```
bayesian-it/                    (package root)
├── .claude-plugin/
│   ├── plugin.json             # NEW: Plugin manifest
│   └── CLAUDE.md               # EXISTS: Fragment injected into user's CLAUDE.md
├── .claude/
│   └── commands/bayesian/      # EXISTS: 5 slash commands
├── bin/
│   └── install.cjs             # EXISTS: Installer (modify for onboarding)
├── hooks/
│   ├── dist/
│   │   ├── capture-episode.cjs # EXISTS: CJS bundle
│   │   └── session-start.cjs   # EXISTS: CJS bundle
│   └── hooks.json              # EXISTS: Plugin hook config
├── dist/
│   └── mcp/
│       └── index.cjs           # EXISTS: CJS bundle
├── package.json                # EXISTS: Modify name, add license field
├── README.md                   # EXISTS: Rewrite for npm consumers
└── LICENSE                     # NEW: MIT license file
```

The `files` field in package.json already whitelists: `bin/`, `hooks/dist/`, `hooks/hooks.json`, `dist/mcp/`, `.claude/commands/bayesian/`, `.claude-plugin/`. README.md and LICENSE are automatically included by npm regardless of the `files` field. No changes to `files` needed.

### Pattern 1: Package.json Name Rename

**What:** Change the `name` field from `bayesian-it` to `claude-bayesian-playbook`.
**When to use:** Before publishing to npm to claim the desired package name.
**Key details:**
- The `name` field is what npm uses for the registry. It determines `npx claude-bayesian-playbook`.
- The `bin` field key must also be updated: `"claude-bayesian-playbook": "bin/install.cjs"` so the `npx` command matches the package name.
- Internal references to `PLUGIN_NAME = 'bayesian-it'` in `bin/install.cjs` stay as-is -- that's the directory name within `.claude/`, not the npm package name.
- The installer's `printUsage()` and any internal references to the npm invocation command need updating.

**Impact analysis:**
```
package.json:
  "name": "bayesian-it" -> "claude-bayesian-playbook"
  "bin": { "bayesian-it": ... } -> { "claude-bayesian-playbook": ... }
  + "license": "MIT"

bin/install.cjs:
  - printUsage() text references "npx bayesian-it" -> "npx claude-bayesian-playbook"
  - PLUGIN_NAME stays "bayesian-it" (directory name, not npm name)
  - readPackageVersion() still reads from local package.json (unchanged)
```

Source: [npm docs -- package.json name field](https://docs.npmjs.com/cli/v7/configuring-npm/package-json/)

### Pattern 2: Minimal Plugin Manifest

**What:** Create `.claude-plugin/plugin.json` with only name, version, description.
**When to use:** To enable Claude Code plugin marketplace discovery.

**Example (verified against official plugins):**
```json
{
  "name": "claude-bayesian-playbook",
  "version": "0.1.0",
  "description": "Bayesian learning engine that makes Claude Code progressively smarter in your codebase"
}
```

This is the minimal viable manifest. The `name` field is the only required field per the official docs. Adding `version` and `description` is standard practice across all official Anthropic plugins.

Source: [Claude Code Plugins Reference -- Plugin manifest schema](https://code.claude.com/docs/en/plugins-reference)

**Observed patterns in existing plugins:**

| Plugin | Fields Used |
|--------|-------------|
| example-plugin | name, description, author |
| code-simplifier | name, version, description, author |
| hookify | name, description, author |
| claude-mem | name, version, description, author, repository, license, keywords |

The user specified "name, version, description only" -- no author, repository, keywords, or other metadata fields.

### Pattern 3: Onboarding Message in Installer Output

**What:** Add a concise onboarding block after the installer's existing success summary.
**When to use:** At the end of the `install()` function in `bin/install.cjs`.

The installer currently ends with a detailed summary (lines 375-404 of install.cjs):
```
---
bayesian-it installed successfully (global)!

Installed files:
  [list of files]

Configuration updated:
  [list of configs]

Note: The MCP server was registered...
```

The onboarding message should appear after this summary, separated by a blank line. Constraints from CONTEXT.md:
- 3-5 lines max
- Minimal & functional tone
- Lists what was installed: hooks, MCP server, 5 slash commands
- Suggests next steps: `/bayesian:status` to confirm, then just code normally
- Terminal output only (not session injection)

**Recommended onboarding message:**
```
Installed: 2 hooks, 1 MCP server, 5 slash commands.
Try /bayesian:status to verify. Then just code -- episodes capture automatically.
Run /bayesian:analyze after a few sessions to extract patterns.
```

This is 3 lines, factual, no enthusiasm, and covers all required information.

### Anti-Patterns to Avoid

- **Publishing with the old package name:** If `name` stays as `bayesian-it`, the npm package will be `bayesian-it` not `claude-bayesian-playbook`. The rename must happen before `npm pack`.
- **Updating `PLUGIN_NAME` in install.cjs:** The internal constant `PLUGIN_NAME = 'bayesian-it'` is the directory name within `.claude/`, not the npm package name. Changing it would break all existing installations' directory structure.
- **Including dev files in the tarball:** The current `files` whitelist is correct. Do not add `src/`, `scripts/`, `.planning/`, or test files.
- **Creating a `.npmignore`:** Not needed when `files` in package.json is already set. Using both can cause confusion. The `files` field is an allowlist and takes precedence.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| LICENSE file | Custom license text | Standard MIT text from choosealicense.com | Must be exact legal text |
| npm pack verification | Custom script to list tarball contents | `npm pack --dry-run` | Built-in npm CLI tool, authoritative |
| plugin.json validation | Custom JSON schema checker | `claude plugin validate` or manual inspection | Official Claude Code CLI validates plugins |

**Key insight:** This phase has zero custom code to write. Everything is standard file creation with known formats.

## Common Pitfalls

### Pitfall 1: bin Field Mismatch After Rename

**What goes wrong:** The `bin` field key in package.json doesn't match the new package name, so `npx claude-bayesian-playbook` doesn't work.
**Why it happens:** Developer updates `name` but forgets `bin`.
**How to avoid:** Update both atomically in the same edit. The bin key should match the package name for `npx` invocation.
**Warning signs:** `npm pack --dry-run` output shows the old bin name.

### Pitfall 2: Installer Text Still References Old Name

**What goes wrong:** `npx claude-bayesian-playbook --help` prints "bayesian-it" in usage text.
**Why it happens:** The `printUsage()` function has hardcoded text referencing the old npx command.
**How to avoid:** Search `bin/install.cjs` for all occurrences of `npx bayesian-it` and replace with `npx claude-bayesian-playbook`.
**Warning signs:** Run `node bin/install.cjs --help` and check output.

### Pitfall 3: README Still Has Clone-and-Install Instructions

**What goes wrong:** npm consumers see "git clone" and "npm install" instructions instead of `npx claude-bayesian-playbook --global`.
**Why it happens:** README was written for development, not distribution.
**How to avoid:** Replace the Quick Start section entirely with npx-based installation instructions.
**Warning signs:** The words "git clone" appear in the README.

### Pitfall 4: Missing LICENSE File

**What goes wrong:** npm shows "no license" warning; package appears less trustworthy.
**Why it happens:** LICENSE file was never created despite `"license": "MIT"` in package.json.
**How to avoid:** Create a standard MIT LICENSE file. npm automatically includes it in the tarball.
**Warning signs:** `npm pack --dry-run` output doesn't include LICENSE.

### Pitfall 5: plugin.json Not in .claude-plugin/ Directory

**What goes wrong:** Claude Code doesn't recognize the plugin manifest.
**Why it happens:** Manifest placed at root or inside wrong directory.
**How to avoid:** Must be exactly at `.claude-plugin/plugin.json`. The `.claude-plugin/` directory already exists (contains CLAUDE.md).
**Warning signs:** `claude --debug` doesn't show plugin loading.

## Code Examples

### package.json Changes

```json
// Current:
{
  "name": "bayesian-it",
  "version": "0.1.0",
  "bin": {
    "bayesian-it": "bin/install.cjs"
  }
}

// After:
{
  "name": "claude-bayesian-playbook",
  "version": "0.1.0",
  "license": "MIT",
  "bin": {
    "claude-bayesian-playbook": "bin/install.cjs"
  }
}
```

### .claude-plugin/plugin.json (new file)

```json
{
  "name": "claude-bayesian-playbook",
  "version": "0.1.0",
  "description": "Bayesian learning engine that makes Claude Code progressively smarter in your codebase"
}
```

Source: Format verified against official plugins at `~/.claude/plugins/marketplaces/claude-plugins-official/`

### Onboarding Message Addition (bin/install.cjs)

```javascript
// Add at end of install() function, after the existing summary output:

console.log('');
console.log('Installed: 2 hooks, 1 MCP server, 5 slash commands.');
console.log('Try /bayesian:status to verify. Then just code -- episodes capture automatically.');
console.log('Run /bayesian:analyze after a few sessions to extract patterns.');
```

### MIT LICENSE File

```
MIT License

Copyright (c) 2026 [author name]

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### README Structure Recommendation

The existing README has the right content but wrong framing. Key changes:

1. **Installation section:** Replace "Clone and install" with `npx claude-bayesian-playbook --global`
2. **Remove development-oriented sections:** "Architecture" internals, "Development" commands, "Tech Stack" dependencies
3. **Keep:** "The Idea", "How It Works" diagram, "Features" table, "Slash Commands" table, "MCP Tools" table, "Confidence System"
4. **Add:** Prerequisites (Node >= 18, Claude Code CLI, ANTHROPIC_API_KEY), uninstall instructions
5. **Slash command docs:** A table with one-liners (already exists) is sufficient for the README. The `/bayesian:explain` command provides deep dives for users who want more detail.

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| Clone-and-install README | npm-first README | Phase 13 | Users install via `npx`, not git clone |
| No plugin manifest | `.claude-plugin/plugin.json` | Phase 13 | Enables Claude Code marketplace discovery |
| No post-install guidance | Onboarding message | Phase 13 | Users know what to do immediately after install |

**Deprecated/outdated:**
- The existing README Quick Start section (clone + manual hook registration) must be completely replaced.
- Any references to `npx bayesian-it` in help text must become `npx claude-bayesian-playbook`.

## Open Questions

1. **Author name in LICENSE file**
   - What we know: MIT license requires a copyright holder name.
   - What's unclear: Whether to use the user's real name or a project name.
   - Recommendation: Use the repository owner's name (from git config or GitHub profile). The planner can ask, or use a placeholder that the user fills in before publishing.

2. **README badge URLs**
   - What we know: Current README has shields.io badges. After rename, the npm badge should reflect `claude-bayesian-playbook`.
   - What's unclear: Whether badges should reference an npm package that doesn't exist yet.
   - Recommendation: Keep badges but update the package name reference. They won't resolve until the package is actually published, which is acceptable for a pre-publish README.

## Sources

### Primary (HIGH confidence)
- [Claude Code Plugins Reference](https://code.claude.com/docs/en/plugins-reference) -- Complete plugin.json schema, hooks.json format, directory structure, all component specifications
- Local inspection of `~/.claude/plugins/marketplaces/claude-plugins-official/` -- 15+ official Anthropic plugin.json files examined for format patterns
- Local inspection of `~/.claude/plugins/cache/thedotmack/claude-mem/10.2.5/` -- Third-party plugin with full metadata for comparison
- Local codebase inspection -- package.json, bin/install.cjs, .gitignore, build.ts, all slash commands, hooks, existing README.md

### Secondary (MEDIUM confidence)
- [npm docs -- package.json](https://docs.npmjs.com/cli/v7/configuring-npm/package-json/) -- name field rules, files field behavior, bin field semantics
- [npm pack best practices](https://www.freecodecamp.org/news/how-to-publish-an-npm-package/) -- dry-run verification, local testing with .tgz
- [npm security cheatsheet (OWASP)](https://cheatsheetseries.owasp.org/cheatsheets/NPM_Security_Cheat_Sheet.html) -- `--dry-run` before publish

### Tertiary (LOW confidence)
None -- all findings verified against primary or secondary sources.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH -- no new libraries; all changes are to existing files with known formats
- Architecture: HIGH -- plugin manifest schema directly from official Claude Code docs; package.json patterns are standard npm
- Pitfalls: HIGH -- pitfalls identified from actual codebase inspection and verified against npm documentation

**Research date:** 2026-02-19
**Valid until:** 2026-03-19 (stable domain, no fast-moving dependencies)

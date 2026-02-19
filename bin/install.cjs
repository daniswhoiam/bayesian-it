#!/usr/bin/env node

'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execSync } = require('child_process');

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const PLUGIN_NAME = 'bayesian-it';
const MCP_SERVER_NAME = 'bayesian-playbook';
const FRAGMENT_START = '<!-- bayesian-it:start -->';
const FRAGMENT_END = '<!-- bayesian-it:end -->';

// Package root is one level up from bin/
const PKG_ROOT = path.join(__dirname, '..');

// ---------------------------------------------------------------------------
// Usage
// ---------------------------------------------------------------------------

function printUsage() {
  const pkg = readPackageVersion();
  console.log(`
bayesian-it v${pkg} -- Adaptive coding pattern learning for Claude Code

Usage:
  npx bayesian-it --global     Install globally to ~/.claude/
  npx bayesian-it --local      Install locally to ./.claude/
  npx bayesian-it --uninstall  Remove bayesian-it configuration

Options:
  --global       Install to ~/.claude/ (shared across projects)
  --local        Install to ./.claude/ (project-scoped)
  --uninstall    Remove bayesian-it hooks, MCP server, and files
  --help, -h     Show this help message
`.trim());
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function readPackageVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(PKG_ROOT, 'package.json'), 'utf8'));
    return pkg.version || '0.0.0';
  } catch {
    return '0.0.0';
  }
}

function getGlobalDir() {
  if (process.env.CLAUDE_CONFIG_DIR) {
    return process.env.CLAUDE_CONFIG_DIR;
  }
  return path.join(os.homedir(), '.claude');
}

function backupFile(filePath) {
  if (fs.existsSync(filePath)) {
    const timestamp = Date.now();
    const backupPath = `${filePath}.bak-bayesian-${timestamp}`;
    fs.copyFileSync(filePath, backupPath);
    console.log(`  Backed up: ${path.basename(filePath)} -> ${path.basename(backupPath)}`);
  }
}

function copyDir(src, dest) {
  if (!fs.existsSync(src)) {
    console.warn(`  Warning: source not found: ${src}`);
    return;
  }
  fs.mkdirSync(dest, { recursive: true });
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ---------------------------------------------------------------------------
// settings.json read-merge-write
// ---------------------------------------------------------------------------

function readSettings(settingsPath) {
  if (fs.existsSync(settingsPath)) {
    try {
      return JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    } catch {
      return {};
    }
  }
  return {};
}

function writeSettings(settingsPath, settings) {
  fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
  fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + '\n');
}

function hasBayesianEntry(hookArray) {
  return hookArray.some(
    (entry) =>
      entry.hooks &&
      entry.hooks.some(
        (h) => h.command && h.command.includes(PLUGIN_NAME)
      )
  );
}

function buildHookCommand(bayesianDir, scriptName, isGlobal) {
  const scriptPath = path.join(bayesianDir, 'hooks', 'dist', scriptName);
  if (isGlobal) {
    // Absolute path for global installs (hooks run from arbitrary CWD)
    return `node "${scriptPath}"`;
  }
  // Relative path for local installs (relative to project root)
  return `node ".claude/${PLUGIN_NAME}/hooks/dist/${scriptName}"`;
}

function registerHooks(settings, bayesianDir, isGlobal) {
  if (!settings.hooks) {
    settings.hooks = {};
  }

  // SessionStart
  if (!Array.isArray(settings.hooks.SessionStart)) {
    settings.hooks.SessionStart = [];
  }
  if (!hasBayesianEntry(settings.hooks.SessionStart)) {
    settings.hooks.SessionStart.push({
      matcher: 'startup|clear|compact',
      hooks: [
        {
          type: 'command',
          command: buildHookCommand(bayesianDir, 'session-start.cjs', isGlobal),
          timeout: 10,
        },
      ],
    });
    console.log('  Registered SessionStart hook');
  } else {
    console.log('  SessionStart hook already registered (skipped)');
  }

  // PostToolUse
  if (!Array.isArray(settings.hooks.PostToolUse)) {
    settings.hooks.PostToolUse = [];
  }
  if (!hasBayesianEntry(settings.hooks.PostToolUse)) {
    settings.hooks.PostToolUse.push({
      matcher: '*',
      hooks: [
        {
          type: 'command',
          command: buildHookCommand(bayesianDir, 'capture-episode.cjs', isGlobal),
          timeout: 10,
        },
      ],
    });
    console.log('  Registered PostToolUse hook');
  } else {
    console.log('  PostToolUse hook already registered (skipped)');
  }

  // Stop
  if (!Array.isArray(settings.hooks.Stop)) {
    settings.hooks.Stop = [];
  }
  if (!hasBayesianEntry(settings.hooks.Stop)) {
    settings.hooks.Stop.push({
      hooks: [
        {
          type: 'command',
          command: buildHookCommand(bayesianDir, 'capture-episode.cjs', isGlobal),
          timeout: 10,
        },
      ],
    });
    console.log('  Registered Stop hook');
  } else {
    console.log('  Stop hook already registered (skipped)');
  }
}

// ---------------------------------------------------------------------------
// .mcp.json read-merge-write
// ---------------------------------------------------------------------------

function registerMcp(mcpPath, bayesianDir, isGlobal) {
  let mcp = {};
  if (fs.existsSync(mcpPath)) {
    try {
      mcp = JSON.parse(fs.readFileSync(mcpPath, 'utf8'));
    } catch {
      mcp = {};
    }
  }

  if (!mcp.mcpServers) {
    mcp.mcpServers = {};
  }

  if (mcp.mcpServers[MCP_SERVER_NAME]) {
    console.log('  MCP server already registered (skipped)');
  } else {
    const mcpScriptPath = isGlobal
      ? path.join(bayesianDir, 'dist', 'mcp', 'index.cjs')
      : '.claude/' + PLUGIN_NAME + '/dist/mcp/index.cjs';

    mcp.mcpServers[MCP_SERVER_NAME] = {
      command: 'node',
      args: [mcpScriptPath],
      cwd: '${CLAUDE_PROJECT_DIR}',
    };
    console.log('  Registered MCP server: ' + MCP_SERVER_NAME);
  }

  fs.writeFileSync(mcpPath, JSON.stringify(mcp, null, 2) + '\n');
}

// ---------------------------------------------------------------------------
// CLAUDE.md fragment injection
// ---------------------------------------------------------------------------

function injectFragment(claudeMdPath) {
  // Read the fragment from the package source
  const fragmentSrc = path.join(PKG_ROOT, '.claude-plugin', 'CLAUDE.md');
  if (!fs.existsSync(fragmentSrc)) {
    console.warn('  Warning: .claude-plugin/CLAUDE.md not found in package, skipping fragment injection');
    return;
  }
  const fragmentContent = fs.readFileSync(fragmentSrc, 'utf8').trim();

  const delimitedFragment = `${FRAGMENT_START}\n${fragmentContent}\n${FRAGMENT_END}`;

  let content = '';
  if (fs.existsSync(claudeMdPath)) {
    content = fs.readFileSync(claudeMdPath, 'utf8');
    // Remove any existing fragment (idempotent)
    const regex = new RegExp(
      `${escapeRegex(FRAGMENT_START)}[\\s\\S]*?${escapeRegex(FRAGMENT_END)}\\n?`,
      'g'
    );
    content = content.replace(regex, '');
  }

  content = content.trimEnd() + '\n\n' + delimitedFragment + '\n';
  fs.writeFileSync(claudeMdPath, content);
  console.log('  Injected CLAUDE.md fragment');
}

// ---------------------------------------------------------------------------
// better-sqlite3 installation
// ---------------------------------------------------------------------------

function installBetterSqlite3(bayesianDir) {
  const miniPkg = {
    private: true,
    dependencies: {
      'better-sqlite3': '^12.0.0',
    },
  };

  const pkgPath = path.join(bayesianDir, 'package.json');
  fs.writeFileSync(pkgPath, JSON.stringify(miniPkg, null, 2) + '\n');

  console.log('  Installing better-sqlite3 native dependency...');
  try {
    execSync('npm install --production', {
      cwd: bayesianDir,
      stdio: 'pipe',
      timeout: 120000,
    });
    console.log('  better-sqlite3 installed successfully');
  } catch (err) {
    console.warn('  Warning: Failed to install better-sqlite3. The MCP server and hooks');
    console.warn('  may not work until better-sqlite3 is available. You can manually run:');
    console.warn(`  cd ${bayesianDir} && npm install --production`);
    console.warn('  Error: ' + (err.message || String(err)));
  }
}

// ---------------------------------------------------------------------------
// VERSION file
// ---------------------------------------------------------------------------

function writeVersionFile(bayesianDir) {
  const version = readPackageVersion();
  fs.writeFileSync(path.join(bayesianDir, 'VERSION'), version + '\n');
  console.log(`  Wrote VERSION file (${version})`);
}

// ---------------------------------------------------------------------------
// Install
// ---------------------------------------------------------------------------

function install(isGlobal) {
  const targetDir = isGlobal
    ? getGlobalDir()
    : path.join(process.cwd(), '.claude');

  const bayesianDir = path.join(targetDir, PLUGIN_NAME);
  const mode = isGlobal ? 'global' : 'local';

  console.log(`\nInstalling bayesian-it (${mode}) to ${bayesianDir}\n`);

  // 1. Create target directory
  fs.mkdirSync(bayesianDir, { recursive: true });

  // 2. Copy hook bundles
  console.log('Copying files:');
  copyDir(
    path.join(PKG_ROOT, 'hooks', 'dist'),
    path.join(bayesianDir, 'hooks', 'dist')
  );
  console.log('  hooks/dist/ -> bayesian-it/hooks/dist/');

  // 3. Copy MCP server bundle
  copyDir(
    path.join(PKG_ROOT, 'dist', 'mcp'),
    path.join(bayesianDir, 'dist', 'mcp')
  );
  console.log('  dist/mcp/ -> bayesian-it/dist/mcp/');

  // 4. Copy slash commands
  copyDir(
    path.join(PKG_ROOT, '.claude', 'commands', 'bayesian'),
    path.join(targetDir, 'commands', 'bayesian')
  );
  console.log('  .claude/commands/bayesian/ -> commands/bayesian/');

  // 5. Write VERSION file
  console.log('\nConfiguring:');
  writeVersionFile(bayesianDir);

  // 6. Install better-sqlite3
  installBetterSqlite3(bayesianDir);

  // 7. Register hooks in settings.json
  console.log('\nRegistering hooks:');
  const settingsPath = path.join(targetDir, 'settings.json');
  backupFile(settingsPath);
  const settings = readSettings(settingsPath);
  registerHooks(settings, bayesianDir, isGlobal);
  writeSettings(settingsPath, settings);

  // 8. Register MCP server in .mcp.json
  console.log('\nRegistering MCP server:');
  const mcpPath = path.join(process.cwd(), '.mcp.json');
  backupFile(mcpPath);
  registerMcp(mcpPath, bayesianDir, isGlobal);

  // 9. Inject CLAUDE.md fragment
  console.log('\nCLAUDE.md:');
  const claudeMdPath = path.join(process.cwd(), 'CLAUDE.md');
  backupFile(claudeMdPath);
  injectFragment(claudeMdPath);

  // 10. Print summary
  console.log('\n---');
  console.log(`bayesian-it installed successfully (${mode})!\n`);
  console.log('Installed files:');
  console.log(`  ${bayesianDir}/hooks/dist/session-start.cjs`);
  console.log(`  ${bayesianDir}/hooks/dist/capture-episode.cjs`);
  console.log(`  ${bayesianDir}/dist/mcp/index.cjs`);
  console.log(`  ${path.join(targetDir, 'commands', 'bayesian')}/`);
  console.log(`  ${bayesianDir}/VERSION`);
  console.log('');
  console.log('Configuration updated:');
  console.log(`  ${settingsPath} (hooks registered)`);
  console.log(`  ${mcpPath} (MCP server registered)`);
  console.log(`  ${claudeMdPath} (fragment injected)`);

  if (isGlobal) {
    console.log('\nNote: The MCP server was registered in this project\'s .mcp.json.');
    console.log('For other projects, add this to their .mcp.json:');
    console.log('');
    console.log('  {');
    console.log('    "mcpServers": {');
    console.log('      "bayesian-playbook": {');
    console.log('        "command": "node",');
    console.log(`        "args": ["${path.join(bayesianDir, 'dist', 'mcp', 'index.cjs')}"],`);
    console.log('        "cwd": "${CLAUDE_PROJECT_DIR}"');
    console.log('      }');
    console.log('    }');
    console.log('  }');
  }

  console.log('');
}

// ---------------------------------------------------------------------------
// Arg parsing and main
// ---------------------------------------------------------------------------

function main() {
  const args = process.argv.slice(2);

  const hasHelp = args.includes('--help') || args.includes('-h');
  const hasGlobal = args.includes('--global');
  const hasLocal = args.includes('--local');
  const hasUninstall = args.includes('--uninstall');

  if (hasHelp) {
    printUsage();
    process.exit(0);
  }

  if (hasUninstall) {
    console.log('Uninstall not yet implemented');
    process.exit(1);
  }

  if (hasGlobal && hasLocal) {
    console.error('Error: Cannot use both --global and --local. Choose one.');
    process.exit(1);
  }

  if (!hasGlobal && !hasLocal) {
    printUsage();
    process.exit(0);
  }

  try {
    install(hasGlobal);
  } catch (err) {
    console.error('\nError during installation:');
    console.error(err.message || String(err));
    process.exit(1);
  }
}

main();

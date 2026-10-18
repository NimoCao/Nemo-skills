#!/usr/bin/env node

import {spawnSync} from 'node:child_process';
import {existsSync, readFileSync, realpathSync, statSync} from 'node:fs';
import path from 'node:path';

const argumentsList = process.argv.slice(2);
const jsonOutput = takeFlag('--json');
const repositoryArgument = takeOption('--repo');
const targetArguments = takeRepeatedOption('--path');

if (argumentsList.length > 0) failUsage();

function failUsage() {
  console.error('usage: sorange-project-context.mjs --repo <path> [--path <target>]... [--json]');
  process.exit(64);
}

function takeFlag(name) {
  const index = argumentsList.indexOf(name);
  if (index < 0) return false;
  argumentsList.splice(index, 1);
  return true;
}

function takeOption(name) {
  const index = argumentsList.indexOf(name);
  if (index < 0) return undefined;
  const value = argumentsList[index + 1];
  if (!value || value.startsWith('--')) failUsage();
  argumentsList.splice(index, 2);
  return value;
}

function takeRepeatedOption(name) {
  const values = [];
  while (argumentsList.includes(name)) values.push(takeOption(name));
  return values;
}

function run(program, args, cwd) {
  const result = spawnSync(program, args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return {
    ok: result.status === 0,
    stdout: String(result.stdout ?? '').trim(),
    stderr: String(result.stderr ?? '').trim(),
  };
}

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, 'utf8'));
}

function inside(candidate, parent) {
  const relative = path.relative(parent, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function resolveRepository() {
  const candidate = repositoryArgument
    ? path.resolve(repositoryArgument)
    : process.cwd();
  if (!candidate || !existsSync(candidate)) throw new Error('Unable to resolve repository root.');
  const candidateDirectory = realpathSync(candidate);
  const gitRootResult = run('git', ['rev-parse', '--show-toplevel'], candidateDirectory);
  if (!gitRootResult.ok || !gitRootResult.stdout) {
    throw new Error(`Not a Git checkout or worktree: ${candidateDirectory}`);
  }
  const root = realpathSync(gitRootResult.stdout);
  if (repositoryArgument && candidateDirectory !== root) {
    throw new Error(`--repo must be the exact Git root (${root}), not ${candidateDirectory}`);
  }
  const manifestPath = path.join(root, 'package.json');
  const markers = [
    manifestPath,
    path.join(root, 'AGENTS.md'),
    path.join(root, 'README.md'),
    path.join(root, 'apps/desktop/scripts/dev.mjs'),
    path.join(root, 'integrations/deepseek-harness/runtime.json'),
  ];
  if (!markers.every((item) => existsSync(item))) {
    throw new Error(`Not the SOrange Origin desktop repository: ${root}`);
  }
  if (readJson(manifestPath).name !== 'sorange') {
    throw new Error(`Unexpected root package identity in ${manifestPath}`);
  }
  return root;
}

function localLinksInSection(filePath, heading) {
  const lines = readFileSync(filePath, 'utf8').split(/\r?\n/);
  const headingIndex = lines.findIndex((line) => line.trim() === heading);
  if (headingIndex < 0) return [];
  const links = [];
  for (const line of lines.slice(headingIndex + 1)) {
    if (/^##\s+/.test(line)) break;
    for (const match of line.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
      const raw = match[1].split('#')[0].trim();
      if (!raw || /^[a-z]+:/i.test(raw)) continue;
      links.push(decodeURIComponent(raw));
    }
  }
  return links;
}

function normalizeTarget(repositoryRoot, target) {
  const absolute = path.resolve(repositoryRoot, target);
  if (!inside(absolute, repositoryRoot)) {
    throw new Error(`Target is outside the repository: ${target}`);
  }
  return {
    input: target,
    absolute,
    relative: path.relative(repositoryRoot, absolute) || '.',
  };
}

function ancestorDirectories(repositoryRoot, targetPath) {
  let targetDirectory = targetPath;
  if (existsSync(targetPath) && !statSync(targetPath).isDirectory()) targetDirectory = path.dirname(targetPath);
  if (!existsSync(targetPath) && path.extname(targetPath)) targetDirectory = path.dirname(targetPath);
  const relative = path.relative(repositoryRoot, targetDirectory);
  const segments = relative === '' ? [] : relative.split(path.sep);
  const directories = [repositoryRoot];
  let current = repositoryRoot;
  for (const segment of segments) {
    current = path.join(current, segment);
    directories.push(current);
  }
  return directories;
}

function addRead(store, filePath, reason) {
  if (!filePath || !existsSync(filePath)) return;
  const absolute = realpathSync(filePath);
  const existing = store.get(absolute);
  if (existing) {
    if (!existing.reasons.includes(reason)) existing.reasons.push(reason);
    return;
  }
  store.set(absolute, {path: absolute, reasons: [reason]});
}

function classifyTargetReads(repositoryRoot, targets, requiredRead, suggestedStore) {
  const relativeTargets = targets.map((target) => target.relative);
  const any = (predicate) => relativeTargets.some(predicate);

  if (any((item) => item === 'apps/desktop' || item.startsWith('apps/desktop/')
      || item === 'packages/product-ui' || item.startsWith('packages/product-ui/'))) {
    requiredRead(path.join(repositoryRoot, 'docs/testing.md'), 'Desktop and Product UI validation contract');
  }

  if (any((item) => item.startsWith('integrations/deepseek-harness/')
      || item.startsWith('packages/dsh-')
      || item.startsWith('agent-resources/'))) {
    requiredRead(path.join(repositoryRoot, 'integrations/deepseek-harness/README.md'), 'DSH source, Artifact, Profile, Skill, Tool, and Workspace boundary');
    requiredRead(path.join(repositoryRoot, 'docs/design/2026-09-02-dsh-native-performance-cleanup-design.md'), 'Current DSH performance and ownership constraints');
  }

  if (any((item) => item.startsWith('apps/server/')
      || item.startsWith('packages/workbench-')
      || item.startsWith('packages/product-ui/'))) {
    addRead(suggestedStore, path.join(repositoryRoot, 'docs/sorange-data-flow-and-logic.md'), 'Current product data flow and business ownership when the changed capability uses these entities or workflows');
  }

  if (any((item) => item.startsWith('docs/features/'))) {
    requiredRead(path.join(repositoryRoot, 'docs/features/README.md'), 'Feature fact-source format and merge gate');
  }

  if (any((item) => item.startsWith('.github/workflows/'))) {
    requiredRead(path.join(repositoryRoot, 'docs/features/2026-09-03-repository-documentation-governance.md'), 'Repository governance and CI behavior');
  }
}

function discover(repositoryRoot) {
  const targets = targetArguments.map((target) => normalizeTarget(repositoryRoot, target));
  const required = new Map();
  const suggested = new Map();
  const missingRequiredReads = [];
  const rootReadme = path.join(repositoryRoot, 'README.md');

  const requireRead = (filePath, reason) => {
    const absolute = path.resolve(filePath);
    if (!inside(absolute, repositoryRoot)) {
      missingRequiredReads.push({path: absolute, reason: `${reason}; path escapes repository`});
      return;
    }
    if (!existsSync(absolute)) {
      missingRequiredReads.push({path: absolute, reason});
      return;
    }
    const resolved = realpathSync(absolute);
    if (!inside(resolved, repositoryRoot)) {
      missingRequiredReads.push({path: absolute, reason: `${reason}; symlink resolves outside repository`});
      return;
    }
    addRead(required, resolved, reason);
  };

  requireRead(path.join(repositoryRoot, 'AGENTS.md'), 'Repository hard requirements');
  requireRead(rootReadme, 'Repository identity, ownership map, and required reading order');
  requireRead(path.join(repositoryRoot, 'docs/README.md'), 'Current documentation index and fact-source hierarchy');

  for (const link of localLinksInSection(rootReadme, '## 开发前必读')) {
    requireRead(path.resolve(path.dirname(rootReadme), link), 'Root README development prerequisite');
  }

  for (const target of targets) {
    for (const directory of ancestorDirectories(repositoryRoot, target.absolute)) {
      addRead(required, path.join(directory, 'AGENTS.md'), `Applicable instructions for ${target.relative}`);
      if (directory !== repositoryRoot) {
        addRead(required, path.join(directory, 'README.md'), `Module documentation for ${target.relative}`);
      }
    }
    const packageDirectory = existsSync(target.absolute) && statSync(target.absolute).isDirectory()
      ? target.absolute
      : path.dirname(target.absolute);
    let current = packageDirectory;
    while (inside(current, repositoryRoot)) {
      if (existsSync(path.join(current, 'package.json'))) {
        addRead(required, path.join(current, 'package.json'), `Owning package contract for ${target.relative}`);
        break;
      }
      if (current === repositoryRoot) break;
      current = path.dirname(current);
    }
  }

  classifyTargetReads(repositoryRoot, targets, requireRead, suggested);
  for (const item of required.keys()) suggested.delete(item);

  const statusOutput = run('git', ['status', '--porcelain=v1'], repositoryRoot).stdout;
  const commit = run('git', ['rev-parse', 'HEAD'], repositoryRoot).stdout;
  const branch = run('git', ['branch', '--show-current'], repositoryRoot).stdout;

  return {
    schemaVersion: 1,
    status: missingRequiredReads.length ? 'blocked' : 'ok',
    repositoryRoot,
    identity: 'sorange-origin-desktop',
    git: {
      branch: branch || null,
      commit,
      dirtyPaths: statusOutput ? statusOutput.split('\n').filter(Boolean) : [],
    },
    targets,
    requiredReads: [...required.values()],
    missingRequiredReads,
    suggestedReads: [...suggested.values()],
  };
}

function humanReport(report) {
  const lines = [
    `SOrange project context: ${report.repositoryRoot}`,
    `git: ${report.git.branch ?? '(detached)'} ${report.git.commit.slice(0, 12)} dirty=${report.git.dirtyPaths.length}`,
    `targets: ${report.targets.length ? report.targets.map((item) => item.relative).join(', ') : '(not selected yet)'}`,
    'required reads:',
    ...report.requiredReads.map((item) => `- ${item.path} — ${item.reasons.join('; ')}`),
  ];
  if (report.suggestedReads.length) {
    lines.push('suggested reads:', ...report.suggestedReads.map((item) => `- ${item.path} — ${item.reasons.join('; ')}`));
  }
  if (report.missingRequiredReads.length) {
    lines.push('missing required reads:', ...report.missingRequiredReads.map((item) => `- ${item.path} — ${item.reason}`));
  }
  return lines.join('\n');
}

let repositoryRoot;
try {
  repositoryRoot = resolveRepository();
  const report = discover(repositoryRoot);
  console.log(jsonOutput ? JSON.stringify(report, null, 2) : humanReport(report));
  if (report.status !== 'ok') process.exitCode = 2;
} catch (error) {
  const report = {
    schemaVersion: 1,
    status: 'invalid_repository',
    error: error instanceof Error ? error.message : String(error),
  };
  console.log(jsonOutput ? JSON.stringify(report, null, 2) : report.error);
  process.exit(2);
}

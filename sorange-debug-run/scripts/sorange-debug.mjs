#!/usr/bin/env node

import {spawn, spawnSync} from 'node:child_process';
import {
  closeSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  rmdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {performance} from 'node:perf_hooks';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';

const timingsMs = {};
let inspectionDeadline = Infinity;

function measure(label, operation) {
  const startedAt = performance.now();
  const value = operation();
  timingsMs[label] = Math.round((performance.now() - startedAt) * 10) / 10;
  return value;
}

export function parseArguments(input) {
  const args = [...input];
  const command = args[0] && !args[0].startsWith('--') ? args.shift() : 'inspect';
  const options = {command, json: false, verbose: false};
  while (args.length) {
    const flag = args.shift();
    if (flag === '--json') options.json = true;
    else if (flag === '--verbose') options.verbose = true;
    else if (['--repo', '--artifact', '--state'].includes(flag) && args[0] && !args[0].startsWith('--')) {
      options[flag.slice(2)] = args.shift();
    } else throw new Error('usage: sorange-debug.mjs [inspect|start|status|verify-artifact] [--repo <path>] [--artifact <path>] [--state <state.json>] [--json] [--verbose]');
  }
  if (!['inspect', 'start', 'status', 'verify-artifact'].includes(command)) throw new Error(`Unknown command: ${command}`);
  return options;
}

export function debugCallbackPort(state, environment = process.env) {
  const port = Number(state?.callbackPort ?? environment.PORT ?? 5189);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Debug callback PORT must be an integer from 1 to 65535');
  return port;
}

export function run(program, programArgs, options = {}) {
  if (performance.now() >= inspectionDeadline) return {ok: false, status: null, stdout: '', stderr: 'Inspection time budget exceeded', timedOut: true};
  const result = spawnSync(program, programArgs, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: Math.max(1, Math.floor(Math.min(3000, inspectionDeadline - performance.now()))),
    maxBuffer: 4 * 1024 * 1024,
    ...options,
  });
  return {
    ok: result.status === 0,
    status: result.status,
    stdout: String(result.stdout ?? '').trim(),
    stderr: String(result.stderr ?? '').trim(),
    timedOut: result.error?.code === 'ETIMEDOUT',
    error: result.error?.message ?? null,
  };
}

function readJson(filePath) {
  return JSON.parse(readFileSync(filePath, 'utf8'));
}

export function inside(candidate, parent) {
  const relative = path.relative(parent, candidate);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function resolveRepositoryRoot(repositoryArgument) {
  const candidate = repositoryArgument
    ? path.resolve(repositoryArgument)
    : run('git', ['rev-parse', '--show-toplevel'], {cwd: process.cwd()}).stdout;
  if (!candidate || !existsSync(candidate)) {
    throw new Error('Unable to resolve a repository root. Pass --repo explicitly.');
  }
  const root = realpathSync(candidate);
  return root;
}

function validateRepository(root) {
  const packagePath = path.join(root, 'package.json');
  const markers = [
    packagePath,
    path.join(root, 'apps/desktop/scripts/dev.mjs'),
    path.join(root, 'integrations/deepseek-harness/runtime.json'),
  ];
  if (!markers.every(existsSync)) {
    throw new Error(`Not a SOrange desktop repository: ${root}`);
  }
  const manifest = readJson(packagePath);
  if (!manifest.scripts?.['dev:app:debug']) {
    throw new Error(`Missing scripts.dev:app:debug in ${packagePath}`);
  }
}

function cwdSnapshot() {
  const result = run('lsof', ['-nP', '-d', 'cwd', '-Fpfn']);
  const cwdByPid = new Map();
  if (!result.ok) return cwdByPid;
  let pid;
  let isCwd = false;
  for (const line of result.stdout.split('\n')) {
    if (line.startsWith('p')) {
      pid = Number(line.slice(1));
      isCwd = false;
    } else if (line === 'fcwd') {
      isCwd = true;
    } else if (pid && isCwd && line.startsWith('n')) {
      cwdByPid.set(pid, line.slice(1));
      isCwd = false;
    }
  }
  return cwdByPid;
}

function classifyProcess(commandLine) {
  if (commandLine.startsWith('/Applications/SOrange.app/Contents/MacOS/SOrange')) return 'packaged-app';
  if (commandLine.includes('@deepseek-ai/dsh/lib/bin.js')) return 'dsh';
  if (/(?:^|[ /])scripts\/dev-renderer\.mjs\s+\d+$/.test(commandLine)) return 'vite';
  if (commandLine.includes('renderer/vite.config.ts') && commandLine.includes('vite')) return 'vite';
  if (/Electron(?:\.app\/Contents\/MacOS\/Electron)? \.$/.test(commandLine)
      || commandLine.includes('electron/cli.js .')) return 'electron-dev';
  if (/\bpnpm(?:\.cjs)?\s+dev:app:debug(?:\s|$)/.test(commandLine)) return 'debug-launcher';
  if (/\bpnpm(?:\.cjs)?\s+--filter\s+@sorange\/desktop\s+dev(?:\s|$)/.test(commandLine)) return 'desktop-dev';
  if (/\bpnpm(?:\.cjs)?\s+install(?:\s|$)/.test(commandLine)) return 'installer';
  if (/\bnode\s+(?:\S*\/)?scripts\/dev\.mjs(?:\s|$)/.test(commandLine)) return 'desktop-dev';
  if (/\b(?:pnpm(?:\.cjs)?\s+(?:run\s+)?build|node\s+-e\s+.*rmSync|copy-runtime-assets\.mjs)/.test(commandLine)) return 'build';
  return undefined;
}

export function processBelongsToRepository(cwd, commandLine, repositoryRoot) {
  if (cwd) return inside(cwd, repositoryRoot);
  // An unknown cwd is not sufficient ownership evidence, even when argv mentions the repo.
  return false;
}

export function parseProcessSnapshot(stdout, repositoryRoot, cwdByPid) {
  const processes = [];
  const parentByPid = new Map();
  const startedByPid = new Map();
  const ownedPids = new Set();
  for (const line of stdout.split('\n')) {
    const identity = line.match(/^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\w{3}\s+\w{3}\s+\d{1,2}\s+[\d:]+\s+\d{4})\s+(\S+)\s+(.+)$/);
    // Legacy/missing platform identity remains visible but can never prove a session.
    const match = identity ? [identity[0], identity[1], identity[2], identity[5], identity[6]]
      : line.match(/^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.+)$/);
    if (!match) continue;
    const pid = Number(match[1]);
    parentByPid.set(pid, Number(match[2]));
    if (identity) startedByPid.set(pid, Date.parse(identity[4]));
    if (processBelongsToRepository(cwdByPid.get(pid), match[4], repositoryRoot)) ownedPids.add(pid);
    const kind = classifyProcess(match[4]);
    if (!kind) continue;
    const cwd = cwdByPid.get(Number(match[1])) ?? '';
    const matchesRepository = processBelongsToRepository(cwd, match[4], repositoryRoot);
    const portMatch = kind === 'vite' ? match[4].match(/--port\s+(\d+)/) : undefined;
    processes.push({
      pid: Number(match[1]),
      ppid: Number(match[2]),
      elapsed: match[3],
      pgid: identity ? Number(identity[3]) : null,
      startedAtMs: identity ? Date.parse(identity[4]) : null,
      kind,
      cwd,
      matchesRepository,
      ...(portMatch ? {port: Number(portMatch[1])} : {}),
    });
  }
  // DSH may work in a user workspace outside the source repo. Only a proven parent
  // chain to this repo may establish ownership; mentioning a path in argv may not.
  for (const process of processes) {
    process.groupLeaderStartedAtMs = startedByPid.get(process.pgid) ?? null;
    let parent = process.ppid;
    const visited = new Set();
    while (parent && !visited.has(parent)) {
      if (ownedPids.has(parent)) { process.matchesRepository = true; break; }
      visited.add(parent);
      parent = parentByPid.get(parent);
    }
  }
  return processes;
}

function listRelevantProcesses(repositoryRoot, cwdByPid) {
  const result = run('ps', ['-axo', 'pid=,ppid=,pgid=,lstart=,etime=,command='], {env: {...process.env, LC_ALL: 'C'}});
  return result.ok ? parseProcessSnapshot(result.stdout, repositoryRoot, cwdByPid) : [];
}

function stdoutPaths(processes) {
  if (!processes.length) return new Map();
  const result = run('lsof', ['-nP', '-a', '-p', processes.map((item) => item.pid).join(','), '-d', '1', '-Fpn']);
  const paths = new Map();
  let pid;
  for (const line of result.stdout.split('\n')) {
    if (line.startsWith('p')) pid = Number(line.slice(1));
    else if (pid && line.startsWith('n')) paths.set(pid, line.slice(1));
  }
  return paths;
}

export function associateRun(state, processes, outputs, metadata = statSync) {
  const owned = processes.filter((item) => item.matchesRepository);
  if (!owned.length) return {status: 'inactive', reason: 'No repository-owned processes remain.', processIds: []};
  const unknown = (reason) => ({status: 'unknown', reason, processIds: []});
  if (!state || state.pgid !== state.pid || !Number.isFinite(state.launcherStartedAtMs) || !state.logIdentity) {
    return unknown('The recorded run lacks verifiable process-group/start/log identity. Preserve existing processes and diagnose.');
  }
  const members = owned.filter((item) => item.pgid === state.pgid);
  if (!members.length) return unknown('Live repository processes are not associated with the recorded process group.');
  if (members.some((item) => item.groupLeaderStartedAtMs !== null
    && item.groupLeaderStartedAtMs !== state.launcherStartedAtMs)) return unknown('The process-group leader identity differs from the recorded launch.');
  try {
    const info = metadata(state.logPath);
    if (info.dev !== state.logIdentity.dev || info.ino !== state.logIdentity.ino) return unknown('The recorded log file identity has changed.');
    const ownsLog = members.some((item) => {
      const output = outputs.get(item.pid);
      if (!output || !path.isAbsolute(output)) return false;
      try {
        const stdout = metadata(output);
        return stdout.dev === info.dev && stdout.ino === info.ino;
      } catch { return false; }
    });
    if (!ownsLog) return unknown('No live process in the recorded group owns the recorded stdout log.');
  } catch { return unknown('The recorded log file is unavailable.'); }
  return {status: 'verified', reason: 'Process group and inherited stdout match this run log.', processIds: members.map((item) => item.pid)};
}

function listeningSnapshot(repositoryRoot, cwdByPid) {
  const result = run('lsof', ['-nP', '-iTCP', '-sTCP:LISTEN', '-Fpcn']);
  const listenersByPort = new Map();
  if (!result.ok || !result.stdout) return listenersByPort;
  let current;
  for (const line of result.stdout.split('\n')) {
    if (line.startsWith('p')) {
      const pid = Number(line.slice(1));
      const cwd = cwdByPid.get(pid) ?? '';
      current = {pid, cwd, matchesRepository: Boolean(cwd && inside(cwd, repositoryRoot))};
    } else if (current && line.startsWith('c')) {
      current.command = line.slice(1);
    } else if (current && line.startsWith('n')) {
      const listener = {...current, address: line.slice(1)};
      const portMatch = listener.address.match(/:(\d+)$/);
      if (!portMatch) continue;
      const port = Number(portMatch[1]);
      const values = listenersByPort.get(port) ?? [];
      values.push(listener);
      listenersByPort.set(port, values);
    }
  }
  return listenersByPort;
}

export function rendererPort(processes, listenersByPort) {
  const renderer = processes.find((item) => item.kind === 'vite');
  if (renderer) {
    // Vite may select the next free port when the requested one is occupied.
    for (const [port, listeners] of listenersByPort) {
      if (listeners.some((item) => item.pid === renderer.pid)) return port;
    }
  }
  return renderer?.port ?? 5173;
}

function launchAgents() {
  if (process.platform !== 'darwin') return [];
  const result = run('launchctl', ['list']);
  if (!result.ok) return [];
  return result.stdout.split('\n').flatMap((line) => {
    const match = line.match(/^([^\t]+)\t([^\t]+)\t(.+)$/);
    if (!match || !/sorange/i.test(match[3])) return [];
    return [{
      pid: match[1] === '-' ? null : Number(match[1]),
      lastExitStatus: match[2] === '-' ? null : Number(match[2]),
      label: match[3],
    }];
  });
}

export function inspectPathSafety(target, {execute = run, platform = process.platform, domainCache = new Map()} = {}) {
  const result = {path: path.resolve(target), provider: null, dataless: false, unknown: false};
  try { result.canonicalPath = realpathSync(result.path); } catch { result.canonicalPath = result.path; }
  if (platform !== 'darwin') return result;
  const flags = execute('/usr/bin/stat', ['-f', '%Sf', result.canonicalPath]);
  if (flags.timedOut) result.unknown = true;
  result.dataless = /(?:^|,)dataless(?:,|$)/.test(flags.stdout);
  let current = result.canonicalPath;
  const traversed = [];
  while (current !== path.dirname(current)) {
    if (domainCache.has(current)) { result.provider = domainCache.get(current); break; }
    const domain = execute('/usr/bin/xattr', ['-p', 'com.apple.file-provider-domain-id', current]);
    if (domain.timedOut) { result.unknown = true; break; }
    traversed.push(current);
    if (domain.ok && domain.stdout) { result.provider = domain.stdout; break; }
    current = path.dirname(current);
  }
  if (!result.unknown) for (const ancestor of traversed) domainCache.set(ancestor, result.provider);
  return result;
}

export function classifyResidue(name) {
  if (/(?:\.sorange-debug-quarantine-|\.stale-debug-)/.test(name)) return 'quarantine';
  if (/ (?:[2-9]|[1-9]\d+)(?:\.[^.]+)?$/.test(name)) return 'conflict_copy';
  return null;
}

function resolveGitDirectory(repositoryRoot, probe) {
  const marker = path.join(repositoryRoot, '.git');
  const markerSafety = probe(marker);
  if (markerSafety.provider || markerSafety.dataless || markerSafety.unknown) return {directory: marker, common: null};
  const metadata = lstatSync(marker);
  const directory = metadata.isDirectory() ? marker : path.resolve(repositoryRoot,
    readFileSync(marker, 'utf8').trim().replace(/^gitdir:\s*/, ''));
  const safety = probe(directory);
  if (safety.provider || safety.dataless || safety.unknown) return {directory, common: null};
  const commonFile = path.join(directory, 'commondir');
  const common = existsSync(commonFile) && !probe(commonFile).dataless
    ? path.resolve(directory, readFileSync(commonFile, 'utf8').trim()) : directory;
  return {directory, common};
}

export function inspectFilesystem(repositoryRoot, artifactPath, {
  probe = inspectPathSafety, list = (directory) => readdirSync(directory, {withFileTypes: true}),
  resolveGit = resolveGitDirectory,
} = {}) {
  const checked = new Map();
  const check = (target) => {
    if (!checked.has(target)) checked.set(target, probe(target));
    return checked.get(target);
  };
  const rootSafety = check(repositoryRoot);
  const residue = [];
  let gitDirectories = null;
  let truncated = false;
  // Never enumerate a cloud-managed tree: readdir itself can materialize it.
  if (!rootSafety.provider && !rootSafety.dataless && !rootSafety.unknown) {
    try {
      gitDirectories = resolveGit(repositoryRoot, check);
      check(gitDirectories.directory);
      if (gitDirectories.common) check(gitDirectories.common);
    } catch (error) { checked.set(path.join(repositoryRoot, '.git'), {path: path.join(repositoryRoot, '.git'), unknown: true, reason: error.message}); }
    let visited = 0;
    const packageParents = [path.join(repositoryRoot, 'apps'), path.join(repositoryRoot, 'packages')];
    const queue = [repositoryRoot, ...packageParents, path.join(repositoryRoot, 'apps/desktop'), path.join(repositoryRoot, 'apps/server'),
      path.join(repositoryRoot, 'node_modules'), path.join(repositoryRoot, 'apps/desktop/dist'),
      path.join(repositoryRoot, 'apps/server/dist'), path.join(repositoryRoot, 'apps/desktop/node_modules')];
    for (const directory of queue) {
      const safety = check(directory);
      if (safety.provider || safety.dataless || safety.unknown) continue;
      try {
        for (const entry of list(directory)) {
          if (++visited > 2000) { truncated = true; break; }
          const entryPath = path.join(directory, entry.name);
          const kind = classifyResidue(entry.name);
          if (kind) residue.push({path: entryPath, kind});
          if (entry.isDirectory()) {
            const entrySafety = check(entryPath);
            if (packageParents.includes(directory) && !entrySafety.provider && !entrySafety.dataless && !entrySafety.unknown && !kind) {
              queue.push(entryPath, path.join(entryPath, 'node_modules'));
            }
          }
        }
      } catch (error) {
        if (error.code !== 'ENOENT') checked.set(directory, {...safety, unknown: true, reason: error.message});
      }
      if (truncated) break;
    }
  }
  if (artifactPath) check(artifactPath);
  const paths = [...checked.values()];
  return {
    safe: !truncated && !paths.some((item) => item.provider || item.dataless || item.unknown) && residue.length === 0,
    paths, residue, gitDirectories, truncated,
    requiresMigration: paths.some((item) => Boolean(item.provider)),
  };
}

function dependencyRoots(repositoryRoot) {
  const roots = [path.join(repositoryRoot, 'node_modules')];
  for (const parentName of ['apps', 'packages']) {
    const parent = path.join(repositoryRoot, parentName);
    if (!existsSync(parent)) continue;
    for (const entry of readdirSync(parent, {withFileTypes: true})) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const nodeModules = path.join(parent, entry.name, 'node_modules');
      if (existsSync(nodeModules)) roots.push(nodeModules);
    }
  }
  return roots;
}

function inspectDependencies(repositoryRoot, probe) {
  const required = [
    path.join(repositoryRoot, 'node_modules/.modules.yaml'),
    path.join(repositoryRoot, 'apps/desktop/node_modules/.bin/electron'),
    path.join(repositoryRoot, 'apps/desktop/node_modules/.bin/vite'),
  ];
  const missing = required.filter((item) => !existsSync(item));
  const brokenLinks = [];
  const temporaryLinks = [];
  const conflictCopies = [];
  const unsafePaths = [];
  function safelyList(item, options) {
    const safety = probe(item);
    if (safety.provider || safety.dataless || safety.unknown) { unsafePaths.push(item); return []; }
    return readdirSync(item, options);
  }

  function inspectLink(item) {
    let metadata;
    try {
      metadata = lstatSync(item);
    } catch {
      return;
    }
    if (!metadata.isSymbolicLink()) return;
    const target = path.resolve(path.dirname(item), readlinkSync(item));
    const safety = probe(target);
    if (safety.provider || safety.dataless || safety.unknown) { unsafePaths.push(target); return; }
    if (!existsSync(item)) {
      brokenLinks.push(item);
      return;
    }
    const isTemporary = target.startsWith('/private/tmp/') || target.startsWith('/tmp/');
    if (isTemporary && !inside(target, repositoryRoot)) {
      temporaryLinks.push({link: item, target});
    }
  }

  for (const root of dependencyRoots(repositoryRoot)) {
    let entries = [];
    try {
      entries = safelyList(root, {withFileTypes: true});
    } catch {
      continue;
    }
    for (const entry of entries) {
      const item = path.join(root, entry.name);
      inspectLink(item);
      if (/^(?:\.modules \d+\.yaml|\.bin \d+|\.pnpm \d+)$/.test(entry.name)) {
        conflictCopies.push(item);
      }
      if ((entry.name.startsWith('@') || entry.name === '.bin') && !entry.isSymbolicLink()) {
        let children = [];
        try {
          children = safelyList(item);
        } catch {
          continue;
        }
        for (const child of children) inspectLink(path.join(item, child));
      }
    }
  }

  return {
    ok: missing.length === 0 && brokenLinks.length === 0
      && temporaryLinks.length === 0 && conflictCopies.length === 0 && unsafePaths.length === 0,
    missing: missing.slice(0, 20),
    brokenLinks: brokenLinks.slice(0, 20),
    temporaryLinks: temporaryLinks.slice(0, 20),
    conflictCopies: conflictCopies.slice(0, 20),
    unsafePaths: unsafePaths.slice(0, 20),
  };
}

export function chooseArtifact({explicit, environment, stateArtifact}) {
  const chosen = explicit ?? environment ?? stateArtifact;
  return chosen ? path.resolve(chosen) : null;
}

export function artifactFreshness(dirtyOutput) {
  if (dirtyOutput === null || dirtyOutput === undefined) return {status: 'unknown', reason: 'Workspace source inspection was skipped or failed; neither cleanliness nor source freshness is established.'};
  return {status: 'unknown', reason: dirtyOutput
    ? 'The worktree contains uncommitted changes; commit identity cannot establish source freshness.'
    : 'The current artifact manifest does not record a SOrange source-input fingerprint; source freshness requires separate evidence.'};
}

export function inspectArtifact(directory, repositoryRoot, dirtyOutput) {
  const absolute = path.resolve(directory);
  const result = {
    path: absolute,
    valid: false,
    integrity: 'unknown',
    freshness: artifactFreshness(dirtyOutput),
  };
  try {
    const artifactPath = path.join(absolute, 'artifact.json');
    const artifact = readJson(artifactPath);
    const launcher = artifact.runtime?.launcher;
    const required = [
      artifactPath,
      launcher ? path.join(absolute, launcher) : '',
      path.join(absolute, 'profile/package.json'),
    ].filter(Boolean);
    result.target = artifact.target;
    result.upstreamCommit = artifact.upstream?.commit;
    const pin = readJson(path.join(repositoryRoot, 'integrations/deepseek-harness/upstream.json'));
    const pinnedCommit = pin.commit ?? pin.sourceCommit;
    result.valid = artifact.schemaVersion === 1
      && artifact.runtime?.profile === 'sorange'
      && artifact.target?.platform === process.platform
      && artifact.target?.arch === process.arch
      && typeof pinnedCommit === 'string' && artifact.upstream?.commit === pinnedCommit
      && (!pin.version || artifact.upstream?.version === pin.version)
      && required.every(existsSync);
    if (!result.valid) result.reason = 'manifest, target, or required runtime files are invalid';
  } catch (error) {
    result.reason = error instanceof Error ? error.message : String(error);
  }
  return result;
}

function repositoryRuns(repositoryRoot) {
  const candidates = [];
  const temporaryRoots = [...new Set(['/tmp', os.tmpdir()])];
  for (const temporaryRoot of temporaryRoots) {
    for (const entry of readdirSync(temporaryRoot, {withFileTypes: true})) {
      if (!entry.isDirectory() || !entry.name.startsWith('sorange-debug-run-')) continue;
      const file = path.join(temporaryRoot, entry.name, 'state.json');
      try { const state = readRunState(file, repositoryRoot); candidates.push(state); } catch { /* unrelated or incomplete run */ }
    }
  }
  const unique = new Map(candidates.map((item) => [item.statePath, item]));
  return [...unique.values()].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
}

export function readRunState(filename, repositoryRoot) {
  const state = readJson(filename);
  if (state.repositoryRoot !== repositoryRoot || !Number.isSafeInteger(state.pid) || state.pid <= 0
    || !Number.isFinite(Date.parse(state.startedAt))
    || path.resolve(state.logPath ?? '') !== path.join(path.dirname(path.resolve(filename)), 'debug.log')) {
    throw new Error('Run state does not belong to this repository or has invalid log identity');
  }
  return {...state, statePath: path.resolve(filename)};
}

function readBoundedLog(filename, size) {
  if (size <= 2 * 1024 * 1024) return readFileSync(filename, 'utf8');
  const descriptor = openSync(filename, 'r');
  try {
    const head = Buffer.alloc(256 * 1024), tail = Buffer.alloc(64 * 1024);
    const headBytes = readSync(descriptor, head, 0, head.length, 0);
    const tailBytes = readSync(descriptor, tail, 0, tail.length, Math.max(0, size - tail.length));
    return `${head.subarray(0, headBytes).toString()}\n[bounded log excerpt]\n${tail.subarray(0, tailBytes).toString()}`;
  } finally { closeSync(descriptor); }
}

export function logReadiness(text) {
  return {
    vite: /^\[dev\] renderer: http:\/\/127\.0\.0\.1:\d+\/?\s*$/m.test(text) || /\bVITE\b[^\n]*\bready in\b/i.test(text),
    oauth: /SOrange OAuth callback listener at http:\/\/127\.0\.0\.1:\d+/.test(text),
    dsh: /\[desktop-dsh-client\]\s+ready\s+origin=http:\/\/127\.0\.0\.1:\d+/.test(text),
  };
}

export function progressSnapshot(state, {now = Date.now(), metadata = statSync, read = readBoundedLog} = {}) {
  const info = metadata(state.logPath);
  const idleSeconds = Math.max(0, (now - Math.max(info.mtimeMs, Date.parse(state.startedAt))) / 1000);
  // Logs are generated locally in the run directory, never source or cloud trees.
  const log = read(state.logPath, info.size);
  const lines = log.trim().split('\n');
  const lastLine = lines.at(-1)?.slice(0, 500) ?? null;
  return {elapsedSeconds: Math.max(0, (now - Date.parse(state.startedAt)) / 1000), idleSeconds,
    needsDiagnosis: idleSeconds >= 60, lastLine, readySignals: logReadiness(log),
    phase: /rmSync/.test(lastLine ?? '') ? 'build_cleanup_or_build_pending' : 'launching_or_running',
    phaseEvidence: 'log_hint_only'};
}

export function readiness({healthy, issues}) {
  return {status: healthy ? 'healthy' : issues.length ? 'blocked' : 'ready_to_start',
    blockers: healthy ? [] : issues, warnings: healthy ? issues : [], shouldLaunch: !healthy && issues.length === 0};
}

export function sessionHealth({association, processes, ports, progress}) {
  const bound = new Set(association.processIds);
  const members = processes.filter((item) => bound.has(item.pid));
  const has = (kind) => members.some((item) => item.kind === kind);
  const listener = (role) => ports.find((item) => item.role === role)?.listeners.some((item) => bound.has(item.pid));
  return association.status === 'verified'
    && (has('debug-launcher') || has('desktop-dev')) && has('vite') && has('electron-dev') && has('dsh')
    && Boolean(listener('vite') && listener('oauth'))
    && Boolean(progress?.readySignals?.vite && progress?.readySignals?.oauth && progress?.readySignals?.dsh);
}

export function inspectSession({association, state, processes, ports}, snapshot = progressSnapshot) {
  let progress = null, logError = null;
  const owned = processes.filter((item) => item.matchesRepository);
  if (association.status === 'verified') {
    try { progress = {...snapshot(state), active: true}; }
    catch (error) { logError = error.message; }
  }
  if (!progress && owned.length > 0) {
    progress = {active: true, elapsedSeconds: null, idleSeconds: null, lastLine: null, needsDiagnosis: true,
      phase: association.status === 'verified' ? 'run_log_unavailable' : 'session_identity_unknown',
      phaseEvidence: 'processes_without_bound_log', readySignals: null};
  } else if (!progress && state) {
    progress = {active: false, elapsedSeconds: null, idleSeconds: null, lastLine: null, needsDiagnosis: false,
      phase: 'stopped', phaseEvidence: 'no_repository_processes', readySignals: null};
  }
  const healthy = sessionHealth({association, processes, ports, progress});
  if (healthy) { progress.needsDiagnosis = false; progress.phase = 'running'; }
  return {healthy, progress, logError};
}

export function gitSummary({inspection, branch, commit, dirtyOutput}) {
  return {inspection, branch: branch || null, commit: commit || null,
    dirtyEntries: inspection === 'complete' && dirtyOutput !== null ? dirtyOutput.split('\n').filter(Boolean).length : null};
}

export function inspect(repositoryRoot, options = {}) {
  inspectionDeadline = performance.now() + 30_000;
  for (const key of Object.keys(timingsMs)) delete timingsMs[key];
  const runs = options.state ? [readRunState(options.state, repositoryRoot)] : repositoryRuns(repositoryRoot);
  const cwdByPid = measure('cwdSnapshot', cwdSnapshot);
  const listenersByPort = measure('listeningSnapshot', () => listeningSnapshot(repositoryRoot, cwdByPid));
  const processes = measure('processes', () => listRelevantProcesses(repositoryRoot, cwdByPid));
  const repositoryProcesses = processes.filter((item) => item.matchesRepository);
  const outputs = measure('stdoutIdentity', () => stdoutPaths(repositoryProcesses));
  const associations = runs.map((state) => ({state, association: associateRun(state, processes, outputs)}));
  const recorded = associations.find((item) => item.association.status === 'verified') ?? associations[0];
  const runState = recorded?.state ?? null;
  const association = recorded?.association ?? associateRun(null, processes, outputs);
  const reusableStateArtifact = association.status === 'verified' || repositoryProcesses.length === 0 ? runState?.artifact : undefined;
  const artifactPath = chooseArtifact({explicit: options.artifact, environment: process.env.SORANGE_DSH_ARTIFACT_DIR, stateArtifact: reusableStateArtifact});
  const vitePort = rendererPort(association.status === 'verified'
    ? repositoryProcesses.filter((item) => association.processIds.includes(item.pid))
    : repositoryProcesses, listenersByPort);
  const callbackPort = debugCallbackPort(association.status === 'verified' ? runState : null);
  const ports = [{port: vitePort, role: 'vite'}, {port: callbackPort, role: 'oauth'}].map(({port, role}) => ({
    port, role,
    listeners: listenersByPort.get(port) ?? [],
  }));
  const {progress, healthy, logError} = inspectSession({association, state: runState, processes, ports});
  if (healthy) {
    inspectionDeadline = Infinity;
    return {
      schemaVersion: 2,
      status: 'healthy',
      repositoryRoot,
      git: gitSummary({inspection: 'skipped', branch: null, commit: runState.commit ?? null, dirtyOutput: null}),
      packageManager: {skipped: 'healthy_session_reused'},
      dependencies: {ok: null, skipped: 'healthy_session_reused'},
      filesystem: {safe: null, skipped: 'healthy_session_reused'},
      selectedArtifact: {
        path: runState.artifact,
        valid: true,
        integrity: runState.artifactIntegrity ?? 'unknown',
        freshness: runState.sourceFreshness ?? artifactFreshness(null),
      },
      processes,
      ports,
      launchAgents: [],
      runState,
      recordedRunState: runState,
      sessionAssociation: association,
      runningSession: {pgid: runState.pgid, artifact: runState.artifact, logPath: runState.logPath, statePath: runState.statePath},
      progress,
      timingsMs: {...timingsMs, fastPath: true},
      warnings: logError ? [{code: 'run_log_unavailable', message: 'The current session log could not be read; readiness is unproven.'}] : [],
      blockers: [],
    };
  }
  const domainCache = new Map();
  const pathSafetyCache = new Map();
  const probe = (target) => {
    let canonical;
    try { canonical = realpathSync(target); } catch { canonical = path.resolve(target); }
    if (!pathSafetyCache.has(canonical)) pathSafetyCache.set(canonical, inspectPathSafety(canonical, {domainCache}));
    return {...pathSafetyCache.get(canonical), path: path.resolve(target)};
  };
  const filesystem = measure('filesystem', () => inspectFilesystem(repositoryRoot, artifactPath, {
    probe,
  }));
  const issues = [];
  const warnings = [];
  if (!filesystem.safe) issues.push({code: filesystem.requiresMigration ? 'cloud_managed_development_tree' : 'filesystem_unsafe',
    message: filesystem.requiresMigration ? 'The development tree, Git metadata or selected artifact is cloud-managed. Migration outside the sync domain is required before a new launch.'
      : 'Generated outputs contain conflict copies, quarantine residue, dataless paths or could not be inspected safely.'});
  let gitCommit = null, gitBranch = null, dirtyOutput = null, gitInspection = 'skipped', runtime = {}, dependencies = {ok: false, skipped: 'filesystem safety not established'};
  let selectedArtifact = artifactPath ? {path: artifactPath, valid: false, integrity: 'unknown', freshness: artifactFreshness(null), reason: 'Filesystem safety not established'} : null;
  if (filesystem.safe) {
    validateRepository(repositoryRoot);
    const gitResults = [['rev-parse', 'HEAD'], ['branch', '--show-current'], ['status', '--porcelain=v1', '--untracked-files=normal']]
      .map((argv) => run('git', argv, {cwd: repositoryRoot}));
    [gitCommit, gitBranch, dirtyOutput] = gitResults.map((item) => item.stdout);
    gitInspection = gitResults.every((item) => item.ok) ? 'complete' : 'failed';
    if (gitInspection === 'failed') {
      dirtyOutput = null;
      issues.push({code: 'git_inspection_failed', message: 'Git inspection failed or exceeded its time budget.'});
    }
    runtime = readJson(path.join(repositoryRoot, 'integrations/deepseek-harness/runtime.json'));
    dependencies = measure('dependencies', () => inspectDependencies(repositoryRoot, probe));
    if (artifactPath) selectedArtifact = measure('artifactMetadata', () => inspectArtifact(artifactPath, repositoryRoot, dirtyOutput));
    if (!dependencies.ok) issues.push({code: 'dependencies_invalid', message: 'Dependencies are missing, broken, temporary-worktree linked, or contain conflict copies.'});
    if (!selectedArtifact?.valid) issues.push({code: 'artifact_not_selected_or_invalid', message: 'Select one exact artifact with --artifact; metadata must match the pinned upstream and platform. No cache is chosen automatically.'});
  }
  const pnpmPath = run('which', ['pnpm']).stdout;
  const pnpmVersion = filesystem.safe && pnpmPath ? run(pnpmPath, ['--version'], {cwd: repositoryRoot}).stdout : '';
  const corepackPath = run('which', ['corepack']).stdout;
  if (logError) warnings.push({code: 'run_log_unavailable', message: 'The current session log could not be read; readiness is unproven.'});
  if (association.status === 'unknown' && repositoryProcesses.length) issues.push({code: 'session_identity_unverified', message: association.reason});
  if (!healthy && association.status === 'verified') issues.push({code: 'session_not_ready', message: 'The bound session has not proven all required processes, ports and Vite/OAuth/DSH ready log signals. Preserve it and diagnose; do not launch again.'});
  if (dirtyOutput) warnings.push({code: 'dirty_worktree', message: 'The worktree has local changes; run will not modify them.'});
  if (selectedArtifact) warnings.push({code: 'artifact_freshness_unknown', message: selectedArtifact.freshness.reason});
  if (pnpmVersion && runtime.sorangePackageManager && !runtime.sorangePackageManager.endsWith(`@${pnpmVersion}`)) {
    issues.push({
      code: 'pnpm_version_differs',
      message: `pnpm ${pnpmVersion} differs from ${runtime.sorangePackageManager}; put the pinned manager on PATH before launch.`,
    });
  }
  if (!healthy) {
    if (!pnpmPath) issues.push({code: 'pnpm_missing', message: 'pnpm is not available on PATH.'});
    if (repositoryProcesses.length > 0) issues.push({code: 'partial_repository_session', message: 'A partial SOrange debug session already exists for this repository; inspect its run state, do not retry.'});
    const oauthForeign = ports.find((item) => item.role === 'oauth')?.listeners.some((item) => !item.matchesRepository);
    if (oauthForeign) issues.push({code: 'oauth_port_conflict', message: 'The OAuth callback port is owned by another process.'});
  }
  if (performance.now() >= inspectionDeadline) issues.push({code: 'inspection_timeout', message: 'Inspection reached its 30 second budget; unknown is not safe to launch.'});
  inspectionDeadline = Infinity;
  const decision = readiness({healthy, issues});
  if (progress?.needsDiagnosis) warnings.push({code: association.status === 'verified' ? 'launch_no_progress' : 'session_needs_diagnosis',
    message: association.status === 'verified' ? 'No log progress for at least 60 seconds. Diagnose the exact launch group; do not launch a second process.'
      : 'Repository processes remain but their current run log/identity is unproven. Diagnose the live processes; do not use an older run log or start another session.'});
  return {
    schemaVersion: 2,
    status: decision.status,
    repositoryRoot,
    git: gitSummary({inspection: gitInspection, branch: gitBranch, commit: gitCommit, dirtyOutput}),
    packageManager: {
      pnpmPath: pnpmPath || null,
      pnpmVersion: pnpmVersion || null,
      pinnedSorangeManager: runtime.sorangePackageManager ?? null,
      corepackPath: corepackPath || null,
    },
    dependencies,
    filesystem,
    selectedArtifact: selectedArtifact ?? null,
    processes,
    ports,
    launchAgents: measure('launchAgents', launchAgents),
    runState: association.status === 'verified' ? runState : null,
    recordedRunState: runState,
    sessionAssociation: association,
    runningSession: association.status === 'verified' ? {pgid: runState.pgid, artifact: runState.artifact, logPath: runState.logPath, statePath: runState.statePath} : null,
    progress,
    timingsMs,
    warnings: [...warnings, ...decision.warnings],
    blockers: decision.blockers,
  };
}

export function compactReport(report) {
  if (!report?.filesystem?.paths) {
    if (!report?.runningSession) return report;
    return {
      schemaVersion: report.schemaVersion,
      status: report.status,
      repositoryRoot: report.repositoryRoot,
      selectedArtifact: report.selectedArtifact,
      runningSession: report.runningSession,
      progress: report.progress,
      timingsMs: report.timingsMs,
      warnings: report.warnings,
      blockers: report.blockers,
    };
  }
  const problematicPaths = report.filesystem.paths
    .filter((item) => item.provider || item.dataless || item.unknown)
    .slice(0, 20);
  const ownedProcesses = (report.processes ?? [])
    .filter((item) => item.matchesRepository)
    .map(({pid, ppid, pgid, elapsed, kind, cwd, port, startedAtMs}) => ({pid, ppid, pgid, elapsed, kind, cwd, port, startedAtMs}));
  const ports = (report.ports ?? []).map((item) => ({
    port: item.port,
    role: item.role,
    listeners: item.listeners.map(({pid, cwd, matchesRepository, command, address}) => ({pid, cwd, matchesRepository, command, address})),
  }));
  return {
    schemaVersion: report.schemaVersion,
    status: report.status,
    repositoryRoot: report.repositoryRoot,
    git: report.git,
    packageManager: report.packageManager,
    dependencies: report.dependencies,
    filesystem: {
      safe: report.filesystem.safe,
      checkedPathCount: report.filesystem.paths.length,
      problematicPaths,
      residue: report.filesystem.residue,
      gitDirectories: report.filesystem.gitDirectories,
      truncated: report.filesystem.truncated,
      requiresMigration: report.filesystem.requiresMigration,
    },
    selectedArtifact: report.selectedArtifact,
    processes: ownedProcesses,
    ports,
    launchAgents: report.launchAgents,
    sessionAssociation: report.sessionAssociation,
    runningSession: report.runningSession,
    progress: report.progress,
    timingsMs: report.timingsMs,
    warnings: report.warnings,
    blockers: report.blockers,
    detailHint: 'Pass --verbose only when a blocker requires exact inspected-path details.',
  };
}

function humanReport(report) {
  const lines = [
    `SOrange debug status: ${report.status}`,
    `repository: ${report.repositoryRoot}`,
    `git: ${report.git?.branch ?? '(not inspected)'} ${report.git?.commit?.slice(0, 12) ?? ''} dirty=${report.git?.dirtyEntries ?? 'unknown'}`,
    `dependencies: ${report.dependencies.ok === null ? 'not checked (healthy session)' : report.dependencies.ok ? 'ok' : 'invalid'}`,
    `artifact: ${report.selectedArtifact?.path ?? 'none for current commit'}`,
  ];
  const owned = report.processes.filter((item) => item.matchesRepository);
  if (owned.length) lines.push(`processes: ${owned.map((item) => `${item.kind}:${item.pid}`).join(', ')}`);
  for (const port of report.ports) {
    lines.push(`${port.role} port ${port.port}: ${port.listeners.length ? port.listeners.map((item) => `${item.pid}${item.matchesRepository ? ':repo' : ':foreign'}`).join(', ') : 'not listening'}`);
  }
  for (const warning of report.warnings) lines.push(`warning ${warning.code}: ${warning.message}`);
  for (const blocker of report.blockers) lines.push(`blocker ${blocker.code}: ${blocker.message}`);
  return lines.join('\n');
}

export function verifySelectedArtifact(repositoryRoot, artifact) {
  const verifier = path.join(repositoryRoot, 'packages/dsh-engine-adapter/dist/artifact.js');
  if (!existsSync(verifier)) return {...artifact, integrity: 'unknown', reason: 'The repository artifact verifier has not been built.'};
  const result = run(process.execPath, ['--input-type=module', '-e',
    'const {verifyDshRuntimeArtifact}=await import(process.argv[1]); const result=await verifyDshRuntimeArtifact({artifactDirectory:process.argv[2]}); process.stdout.write(JSON.stringify(result));',
    pathToFileURL(verifier).href, artifact.path], {cwd: repositoryRoot, timeout: 60_000});
  return {...artifact, integrity: result.ok ? 'verified' : result.timedOut ? 'unknown' : 'invalid',
    reason: result.ok ? undefined : result.timedOut ? 'Artifact verification exceeded 60 seconds; do not retry blindly.' : result.stderr.slice(-2000)};
}

export async function startDetached(report) {
  const repositoryRoot = report.repositoryRoot;
  const runDirectory = mkdtempSync(path.join(os.tmpdir(), 'sorange-debug-run-'));
mkdirSync(runDirectory, {recursive: true});
const logPath = path.join(runDirectory, 'debug.log');
const statePath = path.join(runDirectory, 'state.json');
const logDescriptor = openSync(logPath, 'a');
let child;
try {
  child = spawn(report.packageManager.pnpmPath, ['dev:app:debug'], {
    cwd: repositoryRoot,
    detached: true,
    env: {
      ...process.env,
      SORANGE_DSH_ARTIFACT_DIR: report.selectedArtifact.path,
      PORT: String(report.ports.find(item => item.role === 'oauth').port),
    },
    stdio: ['ignore', logDescriptor, logDescriptor],
  });
  await new Promise((resolve, reject) => { child.once('spawn', resolve); child.once('error', reject); });
  child.unref();
} finally {
  closeSync(logDescriptor);
}

const started = {
  schemaVersion: 2,
  status: 'started',
  pid: child.pid,
  pgid: process.platform === 'win32' ? null : child.pid,
  launcherStartedAtMs: (() => {
    const identity = run('ps', ['-p', String(child.pid), '-o', 'lstart='], {env: {...process.env, LC_ALL: 'C'}});
    const started = Date.parse(identity.stdout);
    return identity.ok && Number.isFinite(started) ? started : null;
  })(),
  logIdentity: (() => { const info = statSync(logPath); return {dev: info.dev, ino: info.ino}; })(),
  repositoryRoot,
  commit: report.git.commit,
  artifact: report.selectedArtifact.path,
  artifactIntegrity: report.selectedArtifact.integrity,
  callbackPort: report.ports.find(item => item.role === 'oauth').port,
  sourceFreshness: report.selectedArtifact.freshness,
  quarantines: report.runState?.quarantines ?? [],
  logPath,
  statePath,
  startedAt: new Date().toISOString(),
};
writeFileSync(statePath, `${JSON.stringify(started, null, 2)}\n`);
return started;
}

export async function main(args = process.argv.slice(2), {inspectRun = inspect, launch = startDetached, verify = verifySelectedArtifact} = {}) {
  const options = parseArguments(args);
  const repositoryRoot = resolveRepositoryRoot(options.repo);
  const report = inspectRun(repositoryRoot, options);
  if (options.command === 'inspect' || options.command === 'status' || (report.status === 'healthy' && options.command === 'start')) return report;
  if (options.command === 'verify-artifact') {
    if (!report.filesystem.safe || !report.selectedArtifact?.valid) return {...report, status: 'blocked', blockers: [...report.blockers,
      {code: 'artifact_verification_blocked', message: 'Artifact verification requires a safe local tree and a valid, explicitly selected artifact.'}]};
    report.selectedArtifact = verify(repositoryRoot, report.selectedArtifact);
    return {...report, status: report.selectedArtifact.integrity === 'verified' ? 'artifact_verified' : 'blocked'};
  }
  if (report.status !== 'ready_to_start') return report;
  const lockPath = path.join(os.tmpdir(), `sorange-debug-start-${process.getuid?.() ?? 'user'}-${createHash('sha256').update(repositoryRoot).digest('hex').slice(0, 20)}.lock`);
  try { mkdirSync(lockPath, {mode: 0o700}); } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    return {...report, status: 'blocked', blockers: [...report.blockers, {code: 'start_in_progress', message: `Another start owns ${lockPath}. Inspect it; do not remove a lock based on age alone.`}]};
  }
  try {
  const verificationStarted = performance.now();
  report.selectedArtifact = verify(repositoryRoot, report.selectedArtifact);
  report.timingsMs.artifactVerification = Math.round(performance.now() - verificationStarted);
  if (report.selectedArtifact.integrity !== 'verified') return {...report, status: 'blocked', blockers: [...report.blockers,
    {code: 'artifact_verification_failed', message: report.selectedArtifact.reason}]};
  // A manual launcher may have appeared while checksumming the artifact.
  const rechecked = inspectRun(repositoryRoot, {...options, artifact: report.selectedArtifact.path});
  if (rechecked.status !== 'ready_to_start') return rechecked;
  return await launch(report);
  } finally { rmdirSync(lockPath); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await main();
    const options = parseArguments(process.argv.slice(2));
    const output = options.verbose ? result : compactReport(result);
    console.log(options.json || !result.git ? JSON.stringify(output, null, options.verbose ? 2 : 0) : humanReport(result));
    if (result.status === 'blocked') process.exitCode = 2;
  } catch (error) {
    console.error(JSON.stringify({schemaVersion: 2, status: 'error', error: error.message}));
    process.exitCode = 2;
  }
}

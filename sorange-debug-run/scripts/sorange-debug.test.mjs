import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync, openSync, closeSync, statSync} from 'node:fs';
import {spawn} from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  parseArguments, chooseArtifact, artifactFreshness, inspectArtifact, inspectFilesystem,
  inspectPathSafety, readiness, processBelongsToRepository, main, run, readRunState,
  progressSnapshot, classifyResidue, verifySelectedArtifact, inspect,
  associateRun, parseProcessSnapshot, rendererPort, logReadiness, inspectSession, gitSummary, compactReport, debugCallbackPort,
} from './sorange-debug.mjs';

function fixture(t) {
  const directory = mkdtempSync(path.join(os.tmpdir(), 'sorange-debug-test-'));
  t.after(() => rmSync(directory, {recursive: true, force: true}));
  return directory;
}
const safe = (filename) => ({path: filename, provider: null, dataless: false, unknown: false});
const directoryEntry = (name) => ({name, isDirectory: () => true});
const noGit = (root) => ({directory: `${root}/.git`, common: `${root}/.git`});

test('callback port follows the existing launcher PORT and stays bound to a recorded session', () => {
  assert.equal(debugCallbackPort(null, {}), 5189);
  assert.equal(debugCallbackPort(null, {PORT: '5190'}), 5190);
  assert.equal(debugCallbackPort({callbackPort: 5190}, {}), 5190);
  assert.equal(debugCallbackPort({callbackPort: 5190}, {PORT: '5191'}), 5190);
  for (const PORT of ['0', '-1', 'NaN', '1.5', '65536', '']) assert.throws(() => debugCallbackPort(null, {PORT}));
});

test('explicit artifact is pinned even when the environment or prior run points elsewhere', () => {
  assert.equal(chooseArtifact({explicit: '/tmp/chosen', environment: '/tmp/newer', stateArtifact: '/tmp/newest'}), '/tmp/chosen');
  assert.equal(chooseArtifact({environment: '/tmp/env', stateArtifact: '/tmp/newer'}), '/tmp/env');
  assert.equal(chooseArtifact({}), null);
  assert.deepEqual(parseArguments(['start', '--artifact', '/tmp/chosen', '--repo', '/tmp/repo', '--json']),
    {command: 'start', artifact: '/tmp/chosen', repo: '/tmp/repo', json: true, verbose: false});
  assert.equal(parseArguments(['status', '--verbose']).verbose, true);
});

test('compact report omits safe path dumps while preserving blockers and problematic paths', () => {
  const report = {
    schemaVersion: 2,
    status: 'blocked',
    repositoryRoot: '/repo',
    git: {inspection: 'complete'},
    packageManager: {},
    dependencies: {ok: true},
    filesystem: {
      safe: false,
      paths: [safe('/repo'), {...safe('/repo/cloud'), provider: 'icloud'}, {...safe('/repo/unknown'), unknown: true}],
      residue: [],
      gitDirectories: null,
      truncated: false,
      requiresMigration: true,
    },
    selectedArtifact: null,
    processes: [
      {pid: 1, kind: 'vite', matchesRepository: true, cwd: '/repo'},
      {pid: 2, kind: 'vite', matchesRepository: false, cwd: '/other'},
    ],
    ports: [],
    launchAgents: [],
    sessionAssociation: {status: 'inactive'},
    runningSession: null,
    progress: null,
    timingsMs: {},
    warnings: [],
    blockers: [{code: 'filesystem_unsafe'}],
  };
  const compact = compactReport(report);
  assert.equal(compact.filesystem.checkedPathCount, 3);
  assert.equal(compact.filesystem.problematicPaths.length, 2);
  assert.equal('paths' in compact.filesystem, false);
  assert.deepEqual(compact.processes.map((item) => item.pid), [1]);
  assert.deepEqual(compact.blockers, report.blockers);
});

test('compact healthy report keeps session identity without duplicate run state', () => {
  const report = {
    schemaVersion: 2,
    status: 'healthy',
    repositoryRoot: '/repo',
    filesystem: {safe: null, skipped: 'healthy_session_reused'},
    selectedArtifact: {path: '/artifact', integrity: 'verified'},
    runningSession: {pgid: 10, logPath: '/tmp/debug.log', statePath: '/tmp/state.json'},
    runState: {large: true},
    recordedRunState: {large: true},
    progress: {phase: 'running'},
    timingsMs: {fastPath: true},
    warnings: [],
    blockers: [],
  };
  const compact = compactReport(report);
  assert.equal(compact.runningSession.pgid, 10);
  assert.equal('runState' in compact, false);
  assert.equal('recordedRunState' in compact, false);
});

test('dirty and clean commit identities never manufacture source freshness', () => {
  assert.equal(artifactFreshness(' M packages/product-ui/src/view.tsx').status, 'unknown');
  assert.equal(artifactFreshness('').status, 'unknown');
  assert.match(artifactFreshness(null).reason, /skipped or failed/);
  assert.deepEqual(gitSummary({inspection: 'skipped', branch: null, commit: null, dirtyOutput: null}),
    {inspection: 'skipped', branch: null, commit: null, dirtyEntries: null});
  assert.equal(gitSummary({inspection: 'failed', dirtyOutput: ''}).dirtyEntries, null);
});

test('artifact metadata must match the actual pinned upstream and platform, not directory name', (t) => {
  const root = fixture(t);
  mkdirSync(path.join(root, 'integrations/deepseek-harness'), {recursive: true});
  writeFileSync(path.join(root, 'integrations/deepseek-harness/upstream.json'), JSON.stringify({commit: 'pinned'}));
  const artifact = path.join(root, 'same-commit-newer');
  mkdirSync(path.join(artifact, 'profile'), {recursive: true});
  writeFileSync(path.join(artifact, 'profile/package.json'), '{}');
  writeFileSync(path.join(artifact, 'launcher.js'), '');
  const manifest = {schemaVersion: 1, target: {platform: process.platform, arch: process.arch},
    upstream: {commit: 'wrong'}, runtime: {profile: 'sorange', launcher: 'launcher.js'}};
  writeFileSync(path.join(artifact, 'artifact.json'), JSON.stringify(manifest));
  assert.equal(inspectArtifact(artifact, root, '').valid, false);
  manifest.upstream.commit = 'pinned';
  writeFileSync(path.join(artifact, 'artifact.json'), JSON.stringify(manifest));
  const result = inspectArtifact(artifact, root, ' M source.ts');
  assert.equal(result.valid, true);
  assert.equal(result.integrity, 'unknown');
  assert.equal(result.freshness.status, 'unknown');
});

test('cloud-managed root is blocked without enumerating or reading Git metadata', () => {
  let listed = false;
  const result = inspectFilesystem('/work/repo', '/artifacts/selected', {
    probe: (filename) => ({...safe(filename), provider: filename === '/work/repo' ? 'icloud' : null}),
    list: () => { listed = true; throw new Error('must not enumerate'); },
    resolveGit: () => { throw new Error('must not read Git'); },
  });
  assert.equal(result.safe, false);
  assert.equal(result.requiresMigration, true);
  assert.equal(listed, false);
});

test('dataless dist is never enumerated, and conflict/quarantine outputs block', () => {
  const listed = [];
  const result = inspectFilesystem('/work/repo', null, {
    probe: (filename) => ({...safe(filename), dataless: filename === '/work/repo/apps/desktop/dist'}),
    resolveGit: noGit,
    list: (filename) => { listed.push(filename); return filename === '/work/repo/apps/desktop'
      ? [directoryEntry('node_modules.sorange-debug-quarantine-20260904'), directoryEntry('dist 3')] : []; },
  });
  assert.equal(listed.includes('/work/repo/apps/desktop/dist'), false);
  assert.equal(result.safe, false);
  assert.equal(result.residue.length, 2);
  assert.equal(classifyResidue('renderer 3'), 'conflict_copy');
  assert.equal(classifyResidue('dist'), null);
});

test('Git common directory and external selected artifact are checked independently', () => {
  const checked = [];
  const result = inspectFilesystem('/local/repo', '/cloud/artifact', {
    probe: (filename) => { checked.push(filename); return {...safe(filename), provider: filename.startsWith('/cloud') ? 'icloud' : null}; },
    resolveGit: () => ({directory: '/local/repo/.git', common: '/cloud/git'}), list: () => [],
  });
  assert.equal(result.safe, false);
  assert(checked.includes('/cloud/git'));
  assert(checked.includes('/cloud/artifact'));
});

test('ancestor File Provider marker is found without a recursive provider dump', () => {
  const calls = [];
  const result = inspectPathSafety('/Users/test/Desktop/repo', {platform: 'darwin', execute: (command, args) => {
    calls.push([command, args]);
    return {ok: true, stdout: command.endsWith('stat') ? 'dataless' : args.at(-1) === '/Users/test/Desktop' ? 'icloud-domain' : ''};
  }});
  assert.equal(result.provider, 'icloud-domain');
  assert.equal(result.dataless, true);
  assert.equal(calls.some(([command]) => command.includes('fileproviderctl')), false);
});

test('metadata probe timeout becomes unknown, not safe', () => {
  const result = inspectPathSafety('/work/repo', {platform: 'darwin', execute: () => ({ok: false, stdout: '', timedOut: true})});
  assert.equal(result.unknown, true);
});

test('healthy session converts blockers to warnings and can never authorize another launch', async (t) => {
  const root = fixture(t);
  const decision = readiness({healthy: true, issues: [{code: 'cloud_managed_development_tree'}]});
  assert.equal(decision.shouldLaunch, false);
  assert.equal(decision.blockers.length, 0);
  assert.equal(decision.warnings.length, 1);
  let launched = false;
  const report = {status: 'healthy', repositoryRoot: root};
  assert.equal(await main(['start', '--repo', root], {inspectRun: () => report, launch: () => { launched = true; }}), report);
  assert.equal(launched, false);
});

test('foreign cwd and prefix-similar repo are never owned by this invocation', () => {
  assert.equal(processBelongsToRepository('/repo-other', 'pnpm /repo', '/repo'), false);
  assert.equal(processBelongsToRepository('/other', 'node --file /repo/script.js', '/repo'), false);
  assert.equal(processBelongsToRepository('', 'pnpm /repo', '/repo'), false);
  assert.equal(processBelongsToRepository('/repo/apps/desktop', 'pnpm', '/repo'), true);
});

test('bounded subprocess is terminated on timeout', () => {
  const started = Date.now();
  const result = run(process.execPath, ['-e', 'setTimeout(()=>{}, 10000)'], {timeout: 30});
  assert.equal(result.timedOut, true);
  assert(Date.now() - started < 2000);
});

test('run state rejects a different repository or log escape', (t) => {
  const root = fixture(t);
  const filename = path.join(root, 'state.json');
  const state = {pid: 123, startedAt: new Date().toISOString(), repositoryRoot: '/repo', logPath: path.join(root, 'debug.log')};
  writeFileSync(filename, JSON.stringify(state));
  assert.equal(readRunState(filename, '/repo').pid, 123);
  assert.throws(() => readRunState(filename, '/other'));
  writeFileSync(filename, JSON.stringify({...state, logPath: '/other/debug.log'}));
  assert.throws(() => readRunState(filename, '/repo'));
});

test('60 seconds without progress requests diagnosis without retrying or guessing exact build phase', () => {
  const result = progressSnapshot({startedAt: new Date(0).toISOString(), logPath: '/fixture/debug.log'}, {
    now: 61_000, metadata: () => ({mtimeMs: 0, size: 50}), read: () => 'node -e fs.rmSync(dist)\n',
  });
  assert.equal(result.needsDiagnosis, true);
  assert.equal(result.idleSeconds, 61);
  assert.equal(result.phaseEvidence, 'log_hint_only');
});

function sessionFixture() {
  const state = {pid: 100, pgid: 100, launcherStartedAtMs: 1000, logIdentity: {dev: 1, ino: 2}, logPath: '/fixture/debug.log'};
  const processes = ['debug-launcher', 'desktop-dev', 'vite', 'electron-dev', 'dsh'].map((kind, index) => ({
    pid: 100 + index, pgid: 100, groupLeaderStartedAtMs: 1000, kind, matchesRepository: true,
  }));
  const outputs = new Map(processes.map((item) => [item.pid, state.logPath]));
  const metadata = () => ({dev: 1, ino: 2});
  const ports = [{role: 'vite', listeners: [{pid: 102}]}, {role: 'oauth', listeners: [{pid: 103}]}];
  return {state, processes, outputs, metadata, ports};
}

test('healthy requires current-group ownership and all three ready log signals', () => {
  const fixture = sessionFixture();
  const association = associateRun(fixture.state, fixture.processes, fixture.outputs, fixture.metadata);
  assert.equal(association.status, 'verified');
  const missing = inspectSession({...fixture, association}, () => ({idleSeconds: 90, needsDiagnosis: true,
    readySignals: logReadiness('Desktop build started; no ready signals')}));
  assert.equal(missing.healthy, false);
  assert.equal(missing.progress.needsDiagnosis, true);
  const signals = logReadiness('VITE v7 ready in 97 ms\nSOrange OAuth callback listener at http://127.0.0.1:5189\n[desktop-dsh-client] ready origin=http://127.0.0.1:60629');
  const healthy = inspectSession({...fixture, association}, () => ({idleSeconds: 900, needsDiagnosis: true, readySignals: signals}));
  assert.equal(healthy.healthy, true);
  assert.equal(healthy.progress.needsDiagnosis, false);
  assert.equal(healthy.progress.phase, 'running');
  const missingLog = inspectSession({...fixture, association}, () => { throw new Error('not readable'); });
  assert.equal(missingLog.healthy, false);
  assert.equal(missingLog.progress.needsDiagnosis, true);
});

test('desktop forked renderer becomes ready on its actual port once the conversation service is ready', () => {
  const fixture = sessionFixture();
  const [renderer] = parseProcessSnapshot(
    '102 101 100 Sun Sep  6 01:00:00 2026 00:02 node /repo/apps/desktop/scripts/dev-renderer.mjs 5173',
    '/repo', new Map([[102, '/repo/apps/desktop']]));
  const processes = fixture.processes.map((item) => item.pid === renderer.pid ? renderer : item);
  const listeners = new Map([[5173, [{pid: 999}]], [5174, [{pid: renderer.pid}]]]);
  const port = rendererPort(processes, listeners);
  assert.equal(port, 5174);
  const ports = [{role: 'vite', listeners: listeners.get(port)}, fixture.ports[1]];
  const association = associateRun(fixture.state, processes, fixture.outputs, fixture.metadata);
  const ready = (log) => inspectSession({...fixture, association, processes, ports},
    () => ({readySignals: logReadiness(log)})).healthy;
  const shellReady = '[dev] renderer: http://127.0.0.1:5174/\nSOrange OAuth callback listener at http://127.0.0.1:5189';
  assert.equal(ready(shellReady), false);
  assert.equal(ready(shellReady + '\n[desktop-dsh-client] ready origin=http://127.0.0.1:60300'), true);
});

test('surviving original-group dev child stays active and stalled after wrapper exits', () => {
  const fixture = sessionFixture();
  const processes = [{...fixture.processes[1], groupLeaderStartedAtMs: null}];
  const association = associateRun(fixture.state, processes, fixture.outputs, fixture.metadata);
  assert.equal(association.status, 'verified');
  const result = inspectSession({...fixture, processes, association}, () => ({idleSeconds: 90, needsDiagnosis: true, readySignals: {}}));
  assert.equal(result.healthy, false);
  assert.equal(result.progress.active, true);
  assert.equal(result.progress.needsDiagnosis, true);
  assert.notEqual(result.progress.phase, 'stopped');
});

test('legacy or unrelated state never contributes its ready log or artifact to a live group', () => {
  const fixture = sessionFixture();
  for (const state of [{pid: 100, logPath: fixture.state.logPath}, {...fixture.state, pid: 99, pgid: 99}]) {
    const association = associateRun(state, fixture.processes, fixture.outputs, fixture.metadata);
    assert.equal(association.status, 'unknown');
    let logRead = false;
    const result = inspectSession({...fixture, state, association}, () => { logRead = true; return {readySignals: {vite: true, oauth: true, dsh: true}}; });
    assert.equal(logRead, false);
    assert.equal(result.healthy, false);
    assert.equal(result.progress.needsDiagnosis, true);
    assert.equal(result.progress.lastLine, null);
  }
  const reusedPid = fixture.processes.map((item) => ({...item, groupLeaderStartedAtMs: 9999}));
  assert.equal(associateRun(fixture.state, reusedPid, fixture.outputs, fixture.metadata).status, 'unknown');
  assert.equal(associateRun(fixture.state, fixture.processes, fixture.outputs, () => ({dev: 1, ino: 3})).status, 'unknown');
});

test('process snapshot retains PGID/start identity and descendant ownership for DSH', () => {
  const text = '100 1 100 Sun Sep  6 01:00:00 2026 01:10 pnpm dev:app:debug\n104 100 100 Sun Sep  6 01:00:02 2026 01:08 node /runtime/@deepseek-ai/dsh/lib/bin.js';
  const processes = parseProcessSnapshot(text, '/repo', new Map([[100, '/repo'], [104, '/user-workspace']]));
  assert.equal(processes[1].matchesRepository, true);
  assert.equal(processes[1].pgid, 100);
  assert.equal(processes[1].groupLeaderStartedAtMs, processes[0].startedAtMs);
});

test('real macOS stdout aliases /tmp and /private/tmp bind by file identity', {skip: process.platform !== 'darwin'}, async (t) => {
  const root = mkdtempSync('/tmp/sorange-debug-alias-test-');
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const logPath = path.join(root, 'debug.log');
  const descriptor = openSync(logPath, 'w');
  const child = spawn('/bin/sleep', ['3'], {cwd: root, detached: true, stdio: ['ignore', descriptor, descriptor]});
  closeSync(descriptor);
  try {
    await new Promise((resolve, reject) => { child.once('spawn', resolve); child.once('error', reject); });
    const observed = run('/usr/sbin/lsof', ['-nP', '-a', '-p', String(child.pid), '-d', '1', '-Fn']);
    assert.equal(observed.ok, true);
    const actualStdout = observed.stdout.split('\n').find((line) => line.startsWith('n'))?.slice(1);
    assert.equal(actualStdout, logPath.replace(/^\/tmp\//, '/private/tmp/'));
    const info = statSync(logPath);
    const state = {pid: child.pid, pgid: child.pid, launcherStartedAtMs: 1000, logIdentity: {dev: info.dev, ino: info.ino}, logPath};
    const member = {pid: child.pid, pgid: child.pid, groupLeaderStartedAtMs: 1000, matchesRepository: true};
    assert.equal(associateRun(state, [member], new Map([[child.pid, actualStdout]])).status, 'verified');
    const otherLog = path.join(root, 'other.log');
    writeFileSync(otherLog, 'unrelated');
    assert.equal(associateRun(state, [member], new Map([[child.pid, otherLog]])).status, 'unknown');
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise((resolve) => child.once('exit', resolve));
      child.kill('SIGTERM');
      await exited;
    }
  }
});

test('verification delegates to repository-owned verifier rather than duplicating hashing', (t) => {
  const root = fixture(t);
  const directory = path.join(root, 'packages/dsh-engine-adapter/dist');
  mkdirSync(directory, {recursive: true});
  writeFileSync(path.join(root, 'package.json'), '{"type":"module"}');
  writeFileSync(path.join(directory, 'artifact.js'), 'export async function verifyDshRuntimeArtifact({artifactDirectory}) { if (!artifactDirectory.endsWith("expected")) throw new Error("bad path"); return {profile:"sorange"}; }');
  const result = verifySelectedArtifact(root, {path: path.join(root, 'expected'), freshness: {status: 'unknown'}});
  assert.equal(result.integrity, 'verified');
  assert.equal(result.freshness.status, 'unknown');
  assert.equal(verifySelectedArtifact(root, {path: path.join(root, 'wrong')}).integrity, 'invalid');
});

test('failed full verification blocks start and no second launcher is created', async (t) => {
  const root = fixture(t);
  let launches = 0;
  const result = await main(['start', '--repo', root], {
    inspectRun: () => ({repositoryRoot: root, status: 'ready_to_start', timingsMs: {}, selectedArtifact: {path: '/chosen'}, blockers: []}),
    verify: (_, artifact) => ({...artifact, integrity: 'invalid', reason: 'checksum mismatch'}),
    launch: () => { launches += 1; },
  });
  assert.equal(result.status, 'blocked');
  assert.equal(launches, 0);
});

test('a session appearing during verification is preserved instead of launching a duplicate', async (t) => {
  const root = fixture(t);
  let inspections = 0, launches = 0;
  const result = await main(['start', '--repo', root], {
    inspectRun: () => (++inspections === 1
      ? {repositoryRoot: root, status: 'ready_to_start', timingsMs: {}, selectedArtifact: {path: '/chosen'}, blockers: []}
      : {repositoryRoot: root, status: 'healthy'}),
    verify: (_, artifact) => ({...artifact, integrity: 'verified'}),
    launch: () => { launches += 1; },
  });
  assert.equal(result.status, 'healthy');
  assert.equal(launches, 0);
});

test('read-only inspection remains bounded for repeated dependency links in a local fixture', (t) => {
  const root = fixture(t);
  for (const directory of ['.git', 'apps/desktop/scripts', 'apps/desktop/node_modules/.bin', 'integrations/deepseek-harness', 'node_modules']) {
    mkdirSync(path.join(root, directory), {recursive: true});
  }
  writeFileSync(path.join(root, 'package.json'), JSON.stringify({scripts: {'dev:app:debug': 'fixture-only'}}));
  writeFileSync(path.join(root, 'apps/desktop/scripts/dev.mjs'), '');
  writeFileSync(path.join(root, 'integrations/deepseek-harness/runtime.json'), '{}');
  for (const file of ['node_modules/.modules.yaml', 'apps/desktop/node_modules/.bin/electron', 'apps/desktop/node_modules/.bin/vite']) writeFileSync(path.join(root, file), '');
  for (let dependency = 0; dependency < 8; dependency += 1) mkdirSync(path.join(root, `node_modules/dependency-${dependency}`));
  for (let number = 0; number < 32; number += 1) {
    const directory = path.join(root, `packages/package-${number}/node_modules`);
    mkdirSync(directory, {recursive: true});
    for (let dependency = 0; dependency < 8; dependency += 1) symlinkSync(path.join(root, `node_modules/dependency-${dependency}`), path.join(directory, `dependency-${dependency}`));
  }
  const started = Date.now();
  const result = inspect(root);
  assert.equal(result.status, 'blocked'); // No actual Git repo or Artifact: never eligible to launch.
  assert.equal(result.filesystem.requiresMigration, false);
  assert.equal(result.blockers.some((item) => item.code === 'inspection_timeout'), false);
  assert(Date.now() - started < 10_000);
});

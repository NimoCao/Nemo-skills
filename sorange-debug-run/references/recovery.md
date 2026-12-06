# Recovery Routing

Read only the section matching the actual blocker. A run request is not permission to perform every recovery action.

## Unsafe filesystem / recurring historical copies

- Inspect the reported exact paths and ancestors. The worktree, linked Git administration/common directory, dependencies, output and selected Artifact must all be considered; moving just a linked worktree can leave its Git data on cloud storage.
- Do not treat `.cache`, `.gitignore`, Keep Downloaded, an empty-looking placeholder or a same-parent rename as exclusion from sync.
- Do not recursively read, delete or reinstall through dataless/cloud-managed build paths. Do not clear File Provider databases, evict files, stop system sync services, or change account sync settings.
- Preserve a healthy app. For a new build, request an explicit migration choice before changing the project's path; preserve tracked and untracked source changes and linked-worktree relationships. Rebuild dependencies in their final location rather than borrowing a temporary worktree's links.
- If a directory reappears after a verified removal, retain the original operation result and current path/inode evidence. Investigate the filesystem provider instead of producing another quarantine name.
- Numeric suffixes alone do not prove duplication. Distinguish rebuildable generated output from unique source, sessions, uploads and account state. Never delete the latter as “cache.”

## Existing or partial sessions

- Resolve PIDs by current working directory, parent and recorded run identity before acting. A name, argv substring or old PID alone is insufficient ownership evidence.
- The helper binds a current session using its process group, launch identity and stdout log file identity. `recordedRunState` is historical evidence, not proof of a running session; use `runningSession` only when association is verified. Legacy records without sufficient identity remain unverified, and their live processes must still be protected.
- A wrapper PID exiting does not mean all of its children stopped. Diagnose surviving owned processes instead of reading a dead run's log as current or launching another copy.
- A manual or Antigravity launch may have no helper state file. Match the live launcher and its descendants by checkout cwd, parent chain, actual listener ownership, selected runtime and current launch output. For a plain start, reuse it once readiness is confirmed. For an explicit restart, gracefully stop only the verified Debug process tree, confirm its listeners have closed, then use the helper. A process group shared with the editor or shell must never receive a group signal. If ownership is ambiguous, preserve the session.
- For a failed launch owned by this operation, save the last phase/log/process evidence, stop only its verified group, and reinspect. A health check that cannot establish ownership must fail closed.
- Never install keepalive/auto-restart jobs for a one-off run. Existing launchd jobs require checking their definition, target and state; plain run does not authorize deleting them.

## Missing or broken dependencies

1. Require a safe local filesystem and confirm no installer or healthy session is using the affected dependency tree.
2. Read `sorangePackageManager` from `integrations/deepseek-harness/runtime.json`. Use the exact pinned manager through existing Corepack or a pinned non-global invocation.
3. Use only `install --frozen-lockfile`. Never accept lockfile/workspace-policy rewrites or solve a pin mismatch by changing global pnpm.
4. If repair requires replacing dependencies, resolve only the confirmed broken generated directories. Prefer the native recoverable Trash operation; do not create sibling quarantine/backup trees. Record exact original paths, reason, operation result and recovery location in this run's evidence.
5. Confirm removal, install once, then reinspect links and health. Confirm no repair copies remain. Never recursively copy dependencies from a temporary worktree.
6. If safe replacement is unavailable, unique data is encountered, or the same problem recurs, stop and report it. Do not repeat the entire pipeline unchanged.

Ordinary run does not authorize a broad cache cleanup. Explicit cleanup requests still preserve unique user data and active outputs. Do not empty the user's Trash.

## Missing or invalid Artifact

- Use the exact path selected by the user or by this checkout's desktop runtime resolver. Older checkouts can reuse the recorded same-repository path. An invalid explicit selection is a blocker, never permission to switch to another cached candidate.
- For a full standalone integrity check:

  ```bash
  node <skill-directory>/scripts/sorange-debug.mjs verify-artifact --repo <repository-root> --artifact <artifact-path> --json
  ```

- Default JSON is compact. Add `--verbose` only when the compact blocker does not contain the exact unsafe path needed for diagnosis; do not paste verbose output into the user-facing response.

- When a replacement must be prepared, read `integrations/deepseek-harness/README.md`, `upstream.json`, `runtime.json` and current builder usage. Use a verified upstream checkout, safe local output location and new immutable Artifact directory.
- Announce and time this cold path separately. Build once; preserve the log and diagnose any failure rather than immediately rebuilding.
- Keep the old healthy session and its Artifact until replacement verification succeeds. Afterwards, remove only superseded outputs owned by this operation and not referenced by another session; do not accumulate copied cache trees.

## New UI / Artifact freshness

- Apply this procedure to requested changes that ship in the immutable Artifact, including the root UI and Agent surface. Desktop-only changes use the warm restart in the main workflow.
- Record the relevant source inputs before and after the build, including uncommitted changes. Confirm that inputs did not change during the build, the relevant source was actually compiled, and the copied payload equals that fresh output. Reuse existing builder provenance if available.
- Do not infer freshness from Git commit, directory name/mtime, checksum integrity alone, or comparison with an output that may itself predate the source. The current Artifact manifest does not provide a complete SOrange source-input fingerprint; the helper reports this as `unknown`.
- If source-to-output provenance cannot be established, keep the old healthy session and explicitly report the missing evidence. Do not bypass the uncertainty by another warm restart.
- Once replacement integrity and freshness are established, stop only the exact same-repository old launcher group, inspect/start with the same explicit Artifact, and verify the new run's readiness.
- For a UI-motivated run, report which current source/output comparison established freshness. If visual validation was requested, inspect the real Electron window. Otherwise state that runtime readiness and payload freshness are verified, not the visible interaction.

## No startup progress / port conflicts

- If the packaged App owns the default callback port, preserve it and select a free explicit `PORT` for Debug through the existing launcher, for example `PORT=5190 node .../sorange-debug.mjs inspect/start ...`. The helper records that callback port and uses it for later status; never resolve the conflict by killing a foreign listener. A nondefault Connector callback still requires its provider to accept that callback URL; readiness alone does not prove Connector OAuth acceptance.

- Use the returned state/log pair, not an unrelated newest log in a global temporary directory.
- After 60 seconds without progress during incomplete startup, inspect the exact command, CPU/wait state, last meaningful log and relevant filesystem metadata. Lack of output alone is not proof of deadlock or permission to kill a healthy app.
- Log-derived phase hints are not authoritative stage timings. Do not call a deletion wait TypeScript compilation or count Artifact preparation as Desktop startup.
- Preserve evidence; when the owned attempt is genuinely stuck, terminate that verified group and recheck its processes/ports before any repaired retry. No identical retry and no second concurrent launcher.
- Identify a conflicting listener and its owning session. Leave foreign listeners untouched; only stop an owned failed session after ownership verification. OAuth conflicts must be reported.

## Failure report

State the exact phase, command, elapsed time, last meaningful log, process ownership, filesystem blocker and log/state path. List anything retained for recovery or still requiring user action. Repository build optimizations and source changes require the project-development workflow; this Skill must not create a parallel build implementation.

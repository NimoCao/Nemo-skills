---
name: sorange-debug-run
description: Safely start or reuse the SOrange desktop live-debug app when the user says “run一下”, “跑 debug”, “启动调试版”, or “1” in a SOrange repository. Checks filesystem safety, dependencies and an explicitly selected runtime artifact, launches detached, and diagnoses startup progress. Not for generic projects, packaging, deployment, Git synchronization, or destructive resets.
---

# SOrange Debug Run

A run request authorizes starting or reusing this repository's debug app, not discarding source changes, migrating the repository, changing cloud sync settings, packaging, or replacing another worktree's app. If source/build files need changes, load `$sorange-project-development` before editing them.

Use only when the repository has `scripts.dev:app:debug`, `apps/desktop/scripts/dev.mjs`, and `integrations/deepseek-harness/runtime.json`.

## Operating contract

- Preserve a healthy same-repository debug session. A packaged `/Applications/SOrange.app` is not that session. Never restart or reinstall merely because the user says run again.
- Inspect first. A cloud-managed/dataless source, Git administration, dependency or output location is not a safe new-build environment. `.gitignore` and a directory named `.cache` do not exclude cloud sync. Do not enumerate or delete placeholder trees to make inspection pass.
- Select an exact Artifact path with `--artifact` or `SORANGE_DSH_ARTIFACT_DIR`; absent these, only the same repository's recorded run can supply a path. Never pick the newest cache directory, and never silently replace an explicit selection.
- Artifact integrity and source freshness are different. Commit, directory name, timestamp, process health and an old workspace build output do not prove current uncommitted source was compiled. Never call `freshness: unknown` current.
- Keep one installer and one launcher per repository. Use the repository-pinned package manager; never let global pnpm repair workspace policy.
- Use the repository's existing build/launch entrypoint. Do not create another build pipeline, overlay a verified immutable Artifact, or silently skip builds.
- Do not create `dist.stale-debug-*` or `node_modules.sorange-debug-quarantine-*` in the worktree. Recovery must account for every removed/replaced generated directory and leave no repair copies there.
- Never kill by process name. Protect other worktrees, persistent launch jobs and user data. Run does not authorize installing launchd keepalive jobs.
- Do not package or perform visual/Computer Use validation unless requested. Runtime readiness alone is not visual acceptance.

## Fast default workflow

Keep ordinary run requests short. Do not read the recovery reference, dump full logs, or inspect source documentation unless the helper reports a blocker that requires it. A pure run request does not repeat repository-wide `pnpm check`/`pnpm test` or a prior development review.

Decide the target before inspecting: **reuse** means the user only wants the app running; **refresh** means they explicitly expect recently changed source in the app (including a run immediately after implementation). Reuse never triggers a cold Artifact build. Refresh requires source-to-Artifact provenance; a healthy but older app is not completion of refresh. Do not infer refresh merely from a dirty worktree.

1. Inspect the exact repository, passing the intended Artifact when known:

   ```bash
   node <skill-directory>/scripts/sorange-debug.mjs inspect --repo <repository-root> --artifact <artifact-path> --json
   ```

   Omit `--artifact` only when reusing the same repository's recorded selection. `--json` is intentionally compact: it reports counts plus problematic paths, not every safe path. Use `--verbose` only after a blocker requires exact inspected-path evidence. Do not convert an incomplete/timed-out check into success.

   In refresh mode, establish Artifact freshness **before any new launch or replacement** using **New UI / Artifact freshness** in the recovery reference. If the selected Artifact is provably current, reuse a healthy app or start it once. If it is stale **or its freshness is unknown**, prepare one fresh Artifact using the repository's existing builder, then verify source-to-output provenance and integrity before replacing the old app. If fresh provenance cannot be established safely, preserve the old app and report the missing evidence; do not start an old build first. An `inspect` fast path may report the running Artifact even when another `--artifact` was supplied; do not mistake that for verification of the new candidate.

2. Route on the result:

   - `healthy` in reuse mode: stop immediately and preserve the existing app. Do not run repository, dependency, Artifact, visual, or source-freshness checks merely to reconfirm a healthy session. Report the actual session identity and its recorded Artifact/log; do not describe an unrelated selected candidate as already running. In refresh mode, preserve it while checking the requested source/Artifact provenance as above.
   - `blocked`: read only the matching section of [references/recovery.md](references/recovery.md). Never print the whole reference or retry the full inspection unchanged. In particular, do not repair dependencies or build inside a reported cloud-managed tree.
   - `ready_to_start`: launch using the same exact selection:

     ```bash
     node <skill-directory>/scripts/sorange-debug.mjs start --repo <repository-root> --artifact <artifact-path> --json
     ```

     Start performs the repository's full Artifact integrity verification before launching detached. This is a separate timed phase; inspect is not a replacement for checksum verification.

3. Poll the returned run state at roughly 30-second intervals:

   ```bash
   node <skill-directory>/scripts/sorange-debug.mjs status --repo <repository-root> --state <returned-state.json> --json
   ```

   Status is a read-only snapshot, not a background watchdog. Do not separately `tail` the log while status shows continuing progress. For an ordinary warm start, three compact status reads are normally enough to cover the current full Desktop build. When an incomplete startup has no progress for 60 seconds, read only a short tail from its exact log and diagnose its exact process. Healthy idle apps are not stalled. Preserve evidence and stop only the verified failed launch group when a stage is genuinely stuck; do not leave it unattended and do not restart the same failed command unchanged. Print only status, phase and blockers from the JSON; do not feed the full process inventory or logs back into the conversation on every poll.

4. Require the repository-owned launch group, Vite listener, OAuth listener, Electron and DSH process, plus the current run log's Vite-ready, OAuth-listener and `desktop-dsh-client` ready signals. A started PID is not success. Report Artifact integrity/freshness separately.

A diagnosed, in-scope repair can be followed by a controlled retry after reinspection. Stop when the same failure recurs without a changed condition, recovery would affect user data/another session, or new authority is needed.

## Timing and completion

Inspection is bounded to 30 seconds, with bounded child commands. A verified healthy session uses the process/log fast path and skips filesystem, dependency, Git and Artifact scans. The cold inspection needs this allowance for large dependency trees on a busy machine; exceeding it still blocks launch. Report detailed phase timings only for a cold build, a failure diagnosis, or when the user asks. Artifact preparation is a cold build, not dependency installation. The current repository entrypoint still performs a full Desktop build; changing that algorithm belongs in the repository, not this Skill.

Before a cold build, tell the user that the existing builder may take many minutes and that the old healthy app will remain available until verification. Run the builder once, capturing its full output in a unique temporary log outside the worktree; wait on that process without streaming build output into model context. During a long build, give a concise progress update roughly once per minute as required for user visibility, based on a bounded log tail or process status only when needed. On failure, inspect a short relevant tail and diagnose; do not repeat the same build unchanged. Do not run extra checksum sweeps, source snapshots, or repeated verifiers after the required provenance and integrity checks have succeeded.

Keep the completion report concise: state the running session or blocker, selected Artifact, freshness when material, and log/state path. Include repair cleanup only when repair occurred. Never claim permanent absence of cloud-restored files from a single successful deletion.

After changing this Skill, run `node --test <skill-directory>/scripts/sorange-debug.test.mjs` and the Skill Creator validator. Validate behavior with isolated fixtures; do not use real iCloud files or user sessions as destructive test data.

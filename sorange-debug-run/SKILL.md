---
name: sorange-debug-run
description: Start or refresh the local SOrange desktop Debug preview for “重新 run debug”, “跑 debug”, “启动调试版”, or the established “1” shortcut. Reuse the selected Agent runtime for desktop-only changes and tell the user as soon as they can try the UI. Covers local preview and startup diagnosis.
---

# SOrange Debug Run

A run request authorizes starting or reusing this repository's debug app, not discarding source changes, migrating the repository, changing cloud sync settings, packaging, or replacing another worktree's app. If source/build files need changes, load `$sorange-project-development` before editing them.

Use only when the repository has `scripts.dev:app:debug`, `apps/desktop/scripts/dev.mjs`, and `integrations/deepseek-harness/runtime.json`.

## Operating contract

- Reuse a healthy same-repository Debug session for a plain start. An explicit restart authorizes replacing that checkout's verified Debug launcher. Preserve the packaged app, other worktrees and unrelated processes.
- Inspect first. A cloud-managed/dataless source, Git administration, dependency or output location is not a safe new-build environment. `.gitignore` and a directory named `.cache` do not exclude cloud sync. Do not enumerate or delete placeholder trees to make inspection pass.
- Honor an explicit Artifact selection. Otherwise use this checkout's desktop runtime resolver (including its local environment and registered `.cache/deepseek-harness-runtime/dev-selection.json`) and pass the resolved path to the helper. Older checkouts can use their verified same-repository run record. Never pick the newest cache directory or silently substitute for an invalid selection.
- Artifact integrity and source freshness are different. Commit, directory name, timestamp, process health and an old workspace build output do not prove current uncommitted source was compiled. Never call `freshness: unknown` current.
- Keep one installer and one launcher per repository. Use the repository-pinned package manager; never let global pnpm repair workspace policy.
- Use the repository's existing build/launch entrypoint. Do not create another build pipeline, overlay a verified immutable Artifact, or silently skip builds.
- Do not create `dist.stale-debug-*` or `node_modules.sorange-debug-quarantine-*` in the worktree. Recovery must account for every removed/replaced generated directory and leave no repair copies there.
- Never kill by process name. Protect other worktrees, persistent launch jobs and user data. Run does not authorize installing launchd keepalive jobs.
- Do not package or perform visual/Computer Use validation unless requested. Runtime readiness alone is not visual acceptance.

## Fast default workflow

“重新 run debug” or “把刚改的这版跑起来，我点一下” means deliver a local interactive preview. Keep the launcher's own build and startup checks. Omit full-repository `pnpm check` / `pnpm test`, real-model acceptance and packaging from a preview-only request. If the task separately requires broader validation, notify the user when the preview is ready, then continue that work independently of the live session. Honor an explicit request to test before launch.

Choose the build from the changes the user wants to try, using the actual build inputs when ownership is unclear.

- **Start or show Debug.** If the current checkout's session is healthy, hand it back immediately.
- **Restart or preview desktop changes.** For an explicit restart, relaunch once via the normal `pnpm dev:app:debug` entrypoint with the same verified runtime. The entrypoint builds the desktop shell, Electron main/preload and desktop-side dependencies. For a preview without an explicit restart, an already healthy renderer with verified hot reload of the requested edit also suffices. The helper's generic Artifact freshness of `unknown` does not trigger a runtime rebuild for desktop-only changes.
- **Preview changes shipped inside the Agent runtime.** Bundled root UI, Agent surface, plugins, tools and bundled Skills come from the immutable Artifact. For changes to these inputs (including mixed desktop/runtime edits), use a verified Artifact that contains the requested edits. If that evidence is missing or the payload is stale, follow [the runtime freshness procedure](references/recovery.md#new-ui--artifact-freshness) and build once before switching. Unrelated dirty files do not justify a cold build.

1. Inspect the exact repository, passing the intended Artifact when known:

   ```bash
   node <skill-directory>/scripts/sorange-debug.mjs inspect --repo <repository-root> --artifact <artifact-path> --json
   ```

   For a plain start, inspect the running session first. When a new launch is needed, resolve the intended Artifact before stopping an old session. With the current checkout, run this from its root using the same Node as desktop, and pass its output as `--artifact` unless the user supplied a path:

   ```bash
   node --env-file-if-exists=.env.local --input-type=module -e 'import {resolveDevRuntimeArtifact} from "./apps/desktop/scripts/dev-runtime-selection.mjs"; console.log((await resolveDevRuntimeArtifact()).artifactDirectory)'
   ```

   A healthy inspection reports the **running** Artifact even when another path was supplied. Use the recovery reference only for a relevant blocker or a change to bundled inputs.

2. Route on the result:

   - `healthy`: hand back a suitable running session for a plain start or verified hot reload. When a restart or new build is needed, recheck ownership, stop only that checkout's verified old launcher and its children, then inspect/start once. For a session started by another tool, see [existing sessions](references/recovery.md#existing-or-partial-sessions).
   - `blocked`: read only the matching section of [references/recovery.md](references/recovery.md). Never print the whole reference or retry the full inspection unchanged. In particular, do not repair dependencies or build inside a reported cloud-managed tree.
   - `ready_to_start`: launch using the same exact selection:

     ```bash
     node <skill-directory>/scripts/sorange-debug.mjs start --repo <repository-root> --artifact <artifact-path> --json
     ```

     Start performs the repository's full Artifact integrity verification before launching detached. This is a separate timed phase; inspect is not a replacement for checksum verification.

3. For a warm start, check the returned run state after the desktop build is likely to have finished (typically within tens of seconds), then every few seconds near readiness. Space out checks during a cold build:

   ```bash
   node <skill-directory>/scripts/sorange-debug.mjs status --repo <repository-root> --state <returned-state.json> --json
   ```

   Status is a read-only snapshot. When startup has no progress for 60 seconds, read a short tail from its exact log and diagnose the owned process. Preserve evidence and stop only a verified failed launch group. Show only relevant phase and blockers.

4. Confirm the repository-owned Electron and DSH processes, renderer and OAuth listeners, and the current run's renderer, OAuth and `desktop-dsh-client` readiness signals. Immediately tell the user **“Debug 已就绪，可以点「目标入口」了”**, using their actual target when given. If other requested work remains, send this as an immediate update before doing it. If startup fails, identify the failing step and continue diagnosis.

A diagnosed, in-scope repair can be followed by a controlled retry after reinspection. Stop when the same failure recurs without a changed condition, recovery would affect user data/another session, or new authority is needed.

## Timing and completion

Inspection is bounded to 30 seconds, with bounded child commands. A verified healthy session uses the process/log fast path and skips filesystem, dependency, Git and Artifact scans. The cold inspection needs this allowance for large dependency trees on a busy machine; exceeding it still blocks launch. Report detailed phase timings only for a cold build, a failure diagnosis, or when the user asks. Artifact preparation is a cold build, not dependency installation. The current repository entrypoint still performs a full Desktop build; changing that algorithm belongs in the repository, not this Skill.

Before a cold build, tell the user that the existing builder may take many minutes and that the old healthy app will remain available until verification. Run the builder once, capturing its full output in a unique temporary log outside the worktree; wait on that process without streaming build output into model context. During a long build, give a concise progress update roughly once per minute as required for user visibility, based on a bounded log tail or process status only when needed. On failure, inspect a short relevant tail and diagnose; do not repeat the same build unchanged. Do not run extra checksum sweeps, source snapshots, or repeated verifiers after the required provenance and integrity checks have succeeded.

Keep the completion report concise: state the running session or blocker, selected Artifact, freshness when material, and log/state path. Include repair cleanup only when repair occurred. Never claim permanent absence of cloud-restored files from a single successful deletion.

After changing this Skill, run `node --test <skill-directory>/scripts/sorange-debug.test.mjs` and the Skill Creator validator. Validate behavior with isolated fixtures; do not use real iCloud files or user sessions as destructive test data.

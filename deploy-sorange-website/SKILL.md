---
name: deploy-sorange-website
description: Deploy SOrange public website frontend changes to the production server and verify that users can see them at https://www.sorange.cn. Use when the user asks to push, publish, deploy, release, roll back, or verify SOrange 官网/网站 changes in production, make homepage edits live, or diagnose why a deployed website change is not visible. Covers SSH preflight, scoped source upload, Next.js tests and production build, Nginx static-file publication, production DOM/visual verification, and source-persistence reporting.
---

# Deploy SOrange Website

Treat the release as complete only after the requested change is visible on the exact production URL. A local edit, Git commit, GitHub push, or successful build alone is not completion.

Read [references/production-topology.md](references/production-topology.md) completely at the start of every deployment. Re-verify mutable facts such as Git state, credentials, services, and routes rather than assuming the reference is current.

## Safety rules

- Never store or print SSH passwords, GitHub tokens, `.env` contents, or private keys. Enter credentials interactively or use existing secure authentication.
- Preserve `backend/.env`, its backups, databases, logs, certificates, and unrelated server changes.
- Never run `git reset --hard`, broad checkout/restore, blind stash, or destructive cleanup.
- Do not run `git pull` in a dirty or locally-ahead server checkout. Compare first and stop if the files being deployed overlap unknown server edits.
- Upload only the explicit source files changed for the request. Never upload `.git`, `.env`, `node_modules`, `.next`, `out`, `dist`, logs, or the whole checkout with `--delete`.
- Keep production publication separate from GitHub persistence. The website can be live even when GitHub push is unavailable; report both states explicitly.
- Do not restart or rebuild the backend for a frontend-only release.

## Deployment workflow

### 1. Establish the intended change

Identify the exact page, component, and user-visible acceptance condition. Prefer a concrete condition such as “`.partners-section` is absent and the footer remains present” over “deployment succeeded.”

### 2. Run a read-only preflight

Connect to the configured host and inspect:

```bash
cd /root/app/super-orange-web
git status --short --branch
git ls-remote --exit-code origin refs/heads/main
docker compose ps
docker compose exec -T nginx nginx -t
curl --connect-timeout 10 --max-time 30 -fsS -o /dev/null https://www.sorange.cn/
```

Do not display `.env` diffs. If a target source file already has unexpected server edits, compare it with the local version and resolve ownership before uploading.

### 3. Validate and upload the source change

Run scoped local checks such as `git diff --check` and project tests when dependencies are available. Build a short manifest of the exact files to publish.

From the local repository root, preserve relative paths while uploading only those files:

```bash
rsync -avR -e 'ssh -o StrictHostKeyChecking=accept-new' \
  frontend-next/src/path/to/changed-file.tsx \
  root@121.41.51.134:/root/app/super-orange-web/
```

Add every changed source file explicitly. Do not infer authorization to synchronize unrelated local changes.

### 4. Build and publish production assets

Run the bundled script on the production host after source upload:

```bash
ssh -o StrictHostKeyChecking=accept-new root@121.41.51.134 \
  'bash -s -- deploy' \
  < scripts/deploy_frontend_remote.sh
```

Resolve `scripts/deploy_frontend_remote.sh` relative to this Skill directory. The script:

- runs the Next.js test suite;
- performs a root-path production export with `NEXT_PUBLIC_BASE_PATH` unset;
- creates a recoverable hard-linked backup of the current static site;
- removes stale Next.js chunks while preserving legacy `/admin` and other Vite assets;
- validates Nginx and checks the production homepage without restarting the backend.

If tests or build fail, do not publish. Diagnose and fix the source, then rerun.

### 5. Verify what users actually see

Always verify `https://www.sorange.cn/` without query parameters. Use a cache-busting query only as a secondary diagnostic.

When browser control is available, follow the applicable browser-control Skill and inspect the live DOM or screenshot. Check the requested acceptance condition plus a nearby invariant so a failed page load cannot look like success. For example:

- target section count is `0`;
- target customer-logo count is `0`;
- footer count remains greater than `0`;
- page title and URL are correct;
- no relevant console errors appear.

If the exact production URL still shows old content, compare its referenced `_next/static/chunks/*` files with the newly built `out/index.html`, then check browser/CDN caching. Do not tell the user to refresh until the server-side production state is proven correct.

### 6. Persist and report source state

After production verification, stage and commit only the intended source files when source persistence is in scope. Never stage `.env` or backup files.

Attempt `git push` only with authorized write credentials. If the remote rejects a read-only deploy key, leave the verified production release intact and report:

1. the production result;
2. the server commit hash, if created;
3. that GitHub is not yet synchronized;
4. the exact credential or access change needed.

## Rollback

The deploy script prints the backup directory created before publication. If production verification fails and restoring the previous live site is appropriate, run:

```bash
ssh root@121.41.51.134 \
  'bash -s -- rollback /root/backups/sorange-frontend/<timestamp>' \
  < scripts/deploy_frontend_remote.sh
```

Resolve and validate the exact timestamped backup path before rollback. After rollback, repeat Nginx, HTTP, and browser verification and tell the user that the attempted release was reverted.

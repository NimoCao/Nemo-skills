---
name: github-commit-push-pr
description: "Safely deliver local Git changes to GitHub end to end: inspect the worktree, sync a feature branch with its base, run relevant validation, stage only intended files, commit, push, authenticate GitHub CLI, and create or reuse a pull request. Use when the user asks to 提交、同步、推送到 GitHub, commit and push a branch, submit a PR to main, or troubleshoot GitHub keys, tokens, SSH, or gh authentication. Do not use for read-only reviews, deployments, releases, or merging a PR unless the user explicitly asks for those actions."
---

# GitHub Commit, Push, and PR

Deliver the user's intended change from a local repository to a reviewable GitHub pull request. Preserve unrelated work, make authentication understandable, and leave a verifiable audit trail.

## Operating principles

- Match the user's language when reporting progress or requesting action.
- Treat commit, push, and PR creation as separate outcomes. Verify each one.
- Preserve user-owned and unrelated changes. Never clean, reset, discard, or overwrite them to simplify the workflow.
- Never force-push, rewrite published history, merge the PR, delete a branch, or deploy unless the user explicitly requests it.
- Prefer GitHub CLI (`gh`) for API operations and the repository's configured Git remote for Git operations.
- Ask the user only for choices or approvals that cannot be discovered safely. Do not ask for data already available in Git, repository instructions, or GitHub.
- Never request that a password, private SSH key, OAuth token, PAT, recovery code, or session cookie be pasted into chat or printed in command output.

## 1. Resolve the delivery target

1. Read applicable `AGENTS.md` files and repository instructions before changing Git state.
2. Resolve the repository root with `git rev-parse --show-toplevel` and work from that root.
3. Inspect:
   - `git status --short --branch`
   - `git branch --show-current`
   - `git remote -v`
   - the branch upstream, recent commits, and the proposed base branch
4. Use a branch explicitly named by the user. Otherwise keep the current non-default feature branch. If work is on the default branch and a new branch is appropriate, create a scoped feature branch following the host application's branch-prefix policy.
5. Before creating or switching branches, inspect whether the requested branch exists locally or remotely and whether the current dirty worktree can move without changing file contents or index state. If the requested branch differs from the current branch and dirty or staged changes make the move ambiguous, do not switch. Ask the user or use a separate-worktree strategy that preserves the original worktree exactly. Never let a branch switch implicitly decide ownership of dirty changes.
6. Determine the base from the user's request, an existing PR, repository configuration, the resolved remote's default branch, or GitHub metadata. Ask only if competing choices would materially change the result.
7. Derive and record the push remote, remote URL host, GitHub API host, target owner/repository, head owner/repository, and base repository. Represent a GitHub CLI repository selector as `[HOST/]OWNER/REPO`. Support multiple remotes, forks, and GitHub Enterprise instead of assuming `origin`, `github.com`, or a same-repository head.
8. Confirm the resolved push remote and base repository are the intended targets before any push or PR operation. Stop on a non-GitHub host because this skill's PR workflow is GitHub-specific.

Stop and explain the mismatch if the repository, branch, remote, or account clearly differs from the user's requested target.

## 2. Protect the worktree

1. Inventory modified, staged, untracked, and ignored files.
2. Separate files that implement the requested change from unrelated files. Existing changes belong to the user unless proven otherwise.
3. Record the pre-existing index separately. If unrelated paths are already staged, never use a normal all-index commit. When intended paths are path-disjoint and their complete working-tree contents belong to the requested change, an explicit-path commit such as `git commit --only -- <paths>` may preserve the unrelated index. If either side uses partial or overlapping edits, stop for direction rather than rebuilding the user's index implicitly.
4. If unrelated unstaged changes are present, stage explicit paths with `git add -- <paths>`; do not use broad staging such as `git add .`.
5. After staging and committing, verify that every unrelated file's working-tree and index state is unchanged.
6. Do not use `git reset --hard`, `git checkout --`, `git clean`, or an equivalent destructive command.
7. If target files contain overlapping edits whose ownership cannot be distinguished safely, stop and request direction instead of guessing.

## 3. Synchronize with the base branch

1. Synchronize only when the user or repository policy requires it, or when being behind materially affects deliverability. A PR may be opened from a behind branch when repository policy permits.
2. Fetch the relevant remote and inspect ahead/behind counts before deciding whether to integrate the base.
3. Do not merge or rebase while unrelated dirty or staged work remains in the worktree. If integration is required, first commit only the intended change and then use a clean or separate worktree, or ask the user how to park unrelated work without changing it.
4. If the feature branch is already shared or published, prefer merging the latest base into it. Resolve conflicts by preserving both the current base behavior and the intended feature; never accept an entire side blindly when doing so would remove newer functionality.
5. Rebase only when it is clearly safe for an unpublished branch or the user explicitly requested it.
6. Never use `--force` or `--force-with-lease` without explicit user authorization.
7. After synchronization, verify that the base is an ancestor when that is the chosen integration strategy and inspect the resulting diff against the base.

If the branch is already up to date, do not create a no-op merge.

## 4. Validate the change

1. Discover validation commands from repository instructions, package scripts, CI configuration, and the files changed.
2. Run tests, type checks, linters, builds, migrations, or focused checks in proportion to risk. Prefer focused checks first, then broader checks when practical.
3. Run `git diff --check` and inspect `git diff --stat`, `git diff --name-status`, and the actual patch against the base.
4. Check for accidental generated files, dependencies, build output, secrets, credentials, and unrelated edits before staging.
5. If required validation fails, diagnose and fix only when the user's request includes implementation. Otherwise stop before creating or representing a ready PR. Continue only with explicit user direction; if a PR is still requested, create it as a draft and disclose every failed check exactly.

Record the exact commands and results for the PR body and handoff.

## 5. Stage and commit

1. Stage only intended paths while preserving the recorded pre-existing index. If unrelated paths were already staged, use only a verified explicit-path strategy as described above; otherwise stop for direction.
2. Re-run `git diff --cached --check`, review the staged file list and tree that the proposed commit will contain, and inspect the staged diff summary.
3. Write a concise imperative commit subject that describes the outcome. Add a body only when it explains important context or tradeoffs.
4. Create the commit and verify its SHA and subject.
5. Check `git status --short --branch` again. Clearly distinguish any remaining unrelated local changes from the committed result.

Do not amend an existing commit unless the user asked for an amend or it is unquestionably part of the current unpublished work.

## 6. Push through SSH or HTTPS

1. Use the repository's configured remote transport. For SSH remotes, the local SSH private key performs `git fetch` and `git push` authentication.
2. Push the current feature branch explicitly, setting its upstream when needed:

   ```bash
   git push -u <push-remote> <branch>
   ```

3. Verify the local branch matches its upstream and report the pushed commit SHA.

### Distinguish GitHub credential types

- A string cannot be classified merely because it contains SHA256. A value formatted like `SHA256:<base64>` and shown by GitHub or `ssh-keygen` as an SSH public-key fingerprint is an identifier derived from a public key. It is not the public key, private key, or an API token, and it cannot authenticate `gh pr create`.
- The SSH private key stays on the machine and authenticates Git transport. Never ask the user to expose it.
- HTTPS Git transport may instead use a credential helper or token that is independent from GitHub CLI authentication.
- GitHub CLI uses an OAuth token or PAT for GitHub API operations such as creating a PR.
- A successful SSH push does not imply that `gh auth status` will succeed; validate both paths independently.

## 7. Authenticate GitHub CLI safely

For questions, explanations, and troubleshooting, default to read-only diagnosis. Do not start `gh auth login`, switch accounts, refresh scopes, or alter credentials unless the user explicitly asks to repair the login or complete an API operation that requires it.

1. Inspect only the presence, never the values, of `GH_TOKEN`, `GITHUB_TOKEN`, `GH_ENTERPRISE_TOKEN`, `GITHUB_ENTERPRISE_TOKEN`, and `GH_HOST`, because environment credentials can override stored credentials. Account for `GH_TOKEN`/`GITHUB_TOKEN` precedence on GitHub.com and supported `ghe.com` hosts, and `GH_ENTERPRISE_TOKEN`/`GITHUB_ENTERPRISE_TOKEN` on GitHub Enterprise Server. Inspect active and alternate `gh` accounts without token-display flags.
2. Run `gh auth status --hostname <github-host>` without any token-display flag.
3. Verify repository access against the resolved base repository, for example with `gh repo view <base-repo-selector> --json nameWithOwner,url`, and retain the failing command's sanitized stderr when diagnosis is needed.
4. Distinguish an expired or missing token, wrong host, wrong active account, environment-token override, missing repository or PR permission, organization SSO requirements, and incorrect repository/head/base resolution.
5. If the stored login is valid and has repository access, reuse it.
6. If it is missing or invalid and repair is authorized, derive `<git-protocol>` from the configured push remote and prefer the GitHub CLI browser/device flow. For SSH, use:

   ```bash
   gh auth login --hostname <github-host> --git-protocol ssh --web --skip-ssh-key
   ```

   For HTTPS, use `gh auth login --hostname <github-host> --git-protocol https --web` instead. Do not change the host-level Git protocol preference to a transport different from the resolved repository without telling the user.

7. Tell the user the one-time device code and ask them to approve GitHub CLI in GitHub's own page. The user should never send a token back to chat.
8. After approval, re-run `gh auth status` and confirm the authenticated account can access the resolved base repository.
9. Use a PAT only when browser/device login is unavailable or the user explicitly prefers it. In that case, direct the user to create it in GitHub and enter it locally through `gh auth login --with-token` or a secure `GH_TOKEN` environment, with the narrowest repository and PR permissions that work. Never embed a token in a command argument, file committed to Git, skill file, transcript, or PR body.
10. If the user ever pastes an actual token into chat, do not use or repeat it; advise immediate revocation and rotation.

The browser/device flow is the default because GitHub CLI stores the resulting credential in the system credential store when available and reuses it across local repositories for that GitHub account.

## 8. Create or reuse the pull request

1. Query for an existing open PR from the same head branch before creating one. `gh pr list --head` does not accept owner-qualified syntax, so retrieve the head repository owner and verify it after filtering by branch:

   ```bash
   gh pr list --repo <base-repo-selector> --head <branch> --state open --json number,title,url,baseRefName,headRefName,headRepositoryOwner
   ```

2. Compare `headRepositoryOwner.login` with the resolved head owner. If the branch-name result is ambiguous, query GitHub more precisely before acting. If the correct PR exists, reuse it and update its title or body only when necessary and within the user's request. Never create a duplicate.
3. Build a reviewable PR body with:
   - a concise outcome-focused summary
   - the important behavior changes
   - exact validation commands and results
   - known limitations, rollout requirements, or configuration caveats
4. Create a ready PR only when required validation passed and the user did not request a draft:

   ```bash
   gh pr create --repo <base-repo-selector> --base <base> --head <resolved-head> --title <title> --body-file <body-file>
   ```

   Use `<branch>` for a same-repository head and `<user>:<branch>` for a user-owned fork. GitHub CLI does not support an organization as the owner-qualified `--head` user; for an organization-owned fork, use a supported API or compare-page fallback rather than silently targeting the wrong repository.
5. Retain the PR number or URL returned by the reuse/create step. Verify that exact PR's state, base, head repository owner, mergeability, and checks with `gh pr view <number-or-url> --repo <base-repo-selector>`; never rely on current-branch inference for this verification.
6. Do not merge the PR. A request to "提个 PR" authorizes creation, not merge.

If GitHub CLI cannot be authorized, use GitHub's compare page as a fallback and give the user the smallest precise action needed to complete creation.

## 9. Hand off with evidence

Lead with the outcome and include:

- branch name and pushed commit SHA
- PR URL and whether it is ready or draft
- base and head branches
- validation results
- any remaining local changes or failed checks
- the exact user action still needed, if authentication or repository permission remains blocked

Never claim a push or PR succeeded based only on command intent. Require the successful command output or a verified GitHub URL.

## Common requests that should trigger this skill

- “把这些改动提交并推到 GitHub。”
- “同步 Nemo 分支，然后提 PR 到 main。”
- “帮我 commit、push，再开一个 pull request。”
- “GitHub Key 为什么能 push 但不能建 PR？”
- “检查是否已经有 PR，不要重复创建。”

Do not trigger for “只帮我看 diff”、ordinary code review, production deployment, release publishing, or PR merging unless commit/push/PR delivery is also requested.

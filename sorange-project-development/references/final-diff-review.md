# SOrange Final Diff Review

Read this checklist only after implementation and initial validation. Review the finished change, not the intended plan or the author's summary.

## Evidence To Load

1. Re-read the user's requested outcome and acceptance criteria.
2. Revisit the applicable `AGENTS.md`, README, Feature/design fact source, and public contracts identified before implementation.
3. Inspect all worktree state:
   - `git status --short`
   - `git diff --check`
   - `git diff --stat`
   - complete unstaged and staged diffs
   - full contents of relevant untracked files, because ordinary `git diff` omits them
4. Inspect changed callers, tests, schemas, persistence boundaries, and deletion/migration paths when the diff affects them.

Never treat generated output, test snapshots, or a successful build as proof that behavior and ownership are correct.

## Review Order

### 1. Observable Correctness

- Does the implemented behavior satisfy the exact user request, including empty, failure, cancellation, retry, and concurrent states that the changed boundary already supports?
- Are side effects authorized, idempotent where required, and reported truthfully?
- Did a fix accidentally change unrelated UI or runtime behavior?

### 2. Ownership And Dependency Direction

- Does each changed concept still have one canonical definition and clear owner?
- Are dependencies acyclic and directed toward the owner?
- Did the change duplicate a business method list, dispatch map, string union, request/response schema, projection, or state machine across transports?
- Can a replaced legacy path now be deleted completely, or has the change left a forwarding shim or fallback import without a removal condition?

### 3. DSH And Product Boundaries

- Does DSH remain the sole owner of Agent execution, Session history, Tool Pipeline, retry, compaction, cancel, Interaction, Jobs, and Subagent semantics?
- Is SOrange-specific behavior implemented through an official extension point or deterministic domain boundary rather than DSH kernel edits or Host/Adapter execution policy?
- Do product components depend only on product contracts and injected ports?
- Have internal DSH/Cordis/transport terms leaked into product prompts, UI copy, Tool descriptions, or user-visible errors?

### 4. Compatibility, Data, And Security

- Are existing local data, workspace formats, persisted events, cloud schemas, IPC/HTTP contracts, and readable/writable semantics preserved?
- Are migrations explicit, reversible where promised, and tested with the real persistence boundary when required?
- Are tenant, UID, Workspace, permission, credential, loopback-origin, and file-path boundaries fail-closed?
- Does retry avoid duplicating non-idempotent writes or external effects?

### 5. Documentation And Tests

- Does the canonical current Feature/design/reference document describe what the code now does, including non-goals and remaining gaps?
- Is current fact kept in one place, without a duplicate plan, TODO, archive, or work-memory document masquerading as specification?
- Do tests assert observable behavior, public contracts, and enforceable dependency rules rather than reading another subsystem's source text?
- Were the narrowest useful checks run first, followed by all repository-required gates for a delivery-ready change?
- If visual/Desktop, packaged, real-model, connector, or real-infrastructure validation was required, was it actually performed rather than inferred from unit tests?

### 6. Repository Hygiene

- Are temporary artifacts, caches, logs, PIDs, browser profiles, conflict copies, generated `dist`/`release`, and dead packages absent from the tracked diff?
- Are names and locations expressed in SOrange product language and discoverable under the capability they own?
- Are comments explaining non-obvious constraints rather than narrating obvious code?

## Findings And Closure

Classify findings by impact:

- `P0`: data loss, security boundary failure, unrecoverable corruption, or product-wide outage.
- `P1`: user-visible correctness failure, contract break, duplicated side effect, or major architecture violation.
- `P2`: bounded regression, missing important edge handling, misleading documentation, or maintainability defect likely to cause a future bug.
- `P3`: optional improvement with no current correctness or contract impact.

For each finding, cite the exact file and tight line range, explain the concrete failure scenario, and propose the smallest correction. Fix in-scope P0–P2 findings before completion, rerun affected checks, and inspect the new diff again. Do not silently expand into unrelated cleanup.

If no actionable findings remain, state that explicitly. Still report validation gaps and residual risks separately; “no findings” does not mean every external surface was tested.

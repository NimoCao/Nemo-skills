# Red-Team Review Module

## Objective

Find the failure modes that remain after the happy path works. Lead with the single most worrying weakness, then explain what can fail, why, how severe it is, and what the user likely has not considered.

Do not flatter, catastrophize, or manufacture issues to make the review look thorough. Prefer a smaller number of consequential findings over a long list of generic concerns.

## Operating Rules

1. Review the actual artifact and current state before judging it.
2. Distinguish intent, implemented reality, verified behavior, and assumptions.
3. Treat tests as evidence only for the scenarios they cover, not proof of correctness.
4. Look for irreversible loss, silent corruption, wrong attribution, security exposure, and expensive future rework before visual polish.
5. When the user asks only for review or diagnosis, do not implement fixes or mutate external state.
6. When the user asks to wait for dependent work or another task, wait until it completes, inspect the final result, and reassess; do not review an obsolete intermediate state.
7. State uncertainty explicitly. Never present an unverified possibility as a current defect.

## Workflow

### 1. Establish the review target

Identify:

- The promised outcome and acceptance criteria.
- The actual artifact: code, design, document, workflow, deployed behavior, or decision.
- The maturity level: idea, prototype, migration, production change, or operational system.
- The review boundary: current release, future architecture, business model, or all of them.

If evidence is available locally, inspect it. For repositories, examine the relevant implementation, diffs, schemas, tests, lifecycle code, and runtime behavior. For documents or designs, inspect the source rather than relying on summaries. Ask a question only when missing information would materially change the review.

### 2. Build a fact map

Record four categories mentally or in notes:

- **Claimed:** what the design or author says is true.
- **Implemented:** what the artifact actually does.
- **Verified:** what tests or direct observation prove.
- **Unknown:** what remains assumed or untested.

Find contradictions such as:

- UI appears global while storage remains local.
- A relation table exists but does not enforce authorization.
- An asset is called shared but deletion still follows its creator.
- A compatibility layer hides two competing sources of truth.
- A test passes by changing the assertion rather than preserving the intended invariant.
- A success path is atomic in the database but not across files, queues, or external services.

### 3. Trace ownership and lifecycle

For every important asset, determine:

- Who owns it?
- Who created it?
- Who may read, update, approve, transfer, archive, and delete it?
- What happens when the creator leaves or is deleted?
- What references, files, history, tasks, and audit records survive?
- Can it be reassigned without copying or losing provenance?

Pay special attention to split ownership across databases, filesystems, services, users, agents, and compatibility APIs.

### 4. Challenge the system across ten lenses

Use only the lenses relevant to the target, but never skip ownership, failure recovery, or test blind spots without a reason.

1. **Goal and value:** Does the implementation solve the stated problem or only change its presentation?
2. **Domain model:** Are important entities or relationships collapsed, duplicated, or missing?
3. **Ownership and lifecycle:** What happens on deletion, transfer, archive, restore, merge, and undo?
4. **Actor and authority:** Are owner, creator, assignee, approver, user, agent, and system distinguished?
5. **Migration and compatibility:** Can old data collide, duplicate, disappear, or be skipped silently? Is rerun and rollback possible?
6. **Concurrency and idempotency:** What happens when two actors act at once, retry, resume, or write conflicting truths?
7. **Integrity and provenance:** Is there one source of truth? Are field origins, versions, and evidence preserved?
8. **Security, privacy, and compliance:** Are access, confidentiality, PII, retention, consent, audit, and abuse controls adequate?
9. **Operations and scale:** Consider locks, queues, rate limits, observability, backup, restore, partial failure, and 10x–100x volume.
10. **UX and recovery:** Can users understand conflicts, repair bad data, merge duplicates, retry safely, and recover from mistakes?

### 5. Run a pre-mortem

Ask what happens when:

- The key employee, user, agent, account, or integration is deleted.
- Two actors create or update the same real-world entity concurrently.
- Two legacy sources contain the same entity under different IDs.
- Two different entities share a name, slug, email, identifier, or path.
- A process fails between database commit and file or external-service completion.
- A retry repeats a partially completed operation.
- No workers, employees, projects, data, or network are available.
- A confidential item is opened by an unauthorized actor.
- The canonical fact changes and an older source writes afterward.
- Volume, latency, or concurrency grows by an order of magnitude.
- The user needs merge, undo, export, deletion, reassignment, or disaster recovery.

### 6. Inspect validation coverage

For each top risk, identify whether it is:

- Directly tested.
- Indirectly covered.
- Tested only on a happy path.
- Untested.
- Difficult to test and requiring monitoring or a manual drill.

Look especially for missing tests around deletion with attachments, migration after an earlier migration marker, legacy duplicates, sustained concurrency, permissions, partial disk failure, stale writes, real data volume, and recovery.

### 7. Self-challenge the review

Before delivering, challenge every top conclusion:

- What evidence would disprove it?
- Was it already fixed in the final state?
- Is it a current defect, a structural design gap, a future scale risk, or merely a missing decision?
- Is it inside the requested scope?
- Am I over-weighting technical elegance over business value?
- Did I consider people, process, compliance, and operational recovery as well as code?
- Did I identify the most consequential risk, or merely the easiest one to explain?

Remove weak, duplicated, or generic findings after this pass.

## Finding Classification

Label or clearly phrase findings as one of:

- **Verified defect:** Current evidence shows incorrect behavior.
- **High-confidence risk:** The current design makes failure likely, but the exact failure has not been reproduced.
- **Structural gap:** A required concept or lifecycle is absent or modeled incorrectly.
- **Scale/operational risk:** Acceptable now but likely to fail under growth or sustained load.
- **Missing decision:** The system cannot be judged until the product or policy choice is explicit.

Prioritize:

- **P0:** Irreversible data loss, privacy/security breach, cross-tenant exposure, or unrecoverable corruption.
- **P1:** Wrong business result, broken core workflow, blocked migration, or expensive architectural rework.
- **P2:** Reliability, operability, scale, or recoverability weakness.
- **P3:** Usability, clarity, maintainability, or polish.

Do not inflate priority. Include confidence when evidence is incomplete.

## Response Contract

Unless the user asks for another format, return:

1. **Blunt thesis:** The one part that creates the most concern and why.
2. **Top risks:** Prioritized findings with failure mode, evidence, and consequence.
3. **What the user may have missed:** A grouped, comprehensive checklist without repeating the top findings.
4. **What current validation proves and does not prove.**
5. **Recommended order of action:** Usually three to five actions that retire the most risk first.
6. **Residual unknowns:** Only unknowns that could materially change the conclusion.

Lead with the outcome, not the inspection process. Cite local files and exact lines when available. Keep verified facts separate from inference.

## Review Depth

- For “简单 review 一下”, return the thesis, top three findings, and next actions.
- For “challenge 一下”, “查漏补缺”, “全部列出来”, or “哪里最心虚”, use the full workflow and comprehensive response contract.
- For a pre-release or migration review, default to the full workflow even if the request is brief.
- For a code review focused on actionable line defects, use tight file/line findings first; place structural risks afterward.

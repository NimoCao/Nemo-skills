# Red-Team Review Module

## Objective

Find consequential gaps in the requested behavior. Lead with the most useful finding, supported by the actual code or artifact. A working design with no material findings is a valid result.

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

### Code review and Agent autonomy

Reference: [Stop That Shit](https://github.com/lennney/stop-that-shit), especially its [Stop Ladder](https://github.com/lennney/stop-that-shit/blob/main/skills/stop-that-shit/SKILL.md). Apply the judgment below; consult upstream when its details matter, without requiring a plugin installation.

Trace the requested outcome through callers and failure paths. Compare existing capabilities before recommending a new mechanism. For each suspected defense, identify what it detects and how rejection, recovery, or diagnosis helps. Keep effective guarantees; narrow redundant checks and repair mechanisms that conceal failure or block legitimate work. Unknown purpose requires investigation, not automatic deletion.

For Agent systems, distinguish authority and data integrity from choices about how to work. Look for fixed workflows, semantic keyword lists, tool restrictions, or local budgets that prevent an authorized Agent from using another method after failure. Prefer reusable primitives and brief task guidance where the choice can remain with the Agent. Keep stable adapters useful as defaults, with an alternative path when they fail. Do not label every constant, schema, timeout, or permission check as harmful hardcoding, or replace deterministic business facts with model assertions.

Report a concrete trigger, code location, effect, and smallest complete remedy. Mark static risks separately from reproduced defects. Do not add speculative hardening, unrelated cleanup, mandatory review agents, or repeat checks after the current question is answered.

### 3. Trace relevant ownership and lifecycle

When ownership or lifecycle affects the requested review, determine:

- Who owns it?
- Who created it?
- Who may read, update, approve, transfer, archive, and delete it?
- What happens when the creator leaves or is deleted?
- What references, files, history, tasks, and audit records survive?
- Can it be reassigned without copying or losing provenance?

Pay special attention to split ownership across databases, filesystems, services, users, agents, and compatibility APIs.

### 4. Challenge the system across ten lenses

Use the lenses that can change the review's conclusion. These are prompts for investigation, not a checklist every review must complete.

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

### 5. Probe relevant failure cases

Use concrete supported scenarios; examples include:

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

Lead with the outcome and actionable findings. Cite exact code locations and explain the observed or plausible consequence. Include validation limits, unknowns, and action order only when they affect the user's decision. If nothing material remains, say so. Do not fill a fixed report template with hypothetical risks.

## Review Depth

- For “简单 review 一下”, return the thesis, top three findings, and next actions.
- For “challenge 一下”, “查漏补缺”, “全部列出来”, or “哪里最心虚”, broaden the relevant evidence and failure paths; report only supported findings.
- For a pre-release or migration review, cover the affected lifecycle and supported compatibility guarantees.
- For a code review focused on actionable line defects, use tight file/line findings first; place structural risks afterward.

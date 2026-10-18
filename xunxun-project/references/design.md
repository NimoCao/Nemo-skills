# 设计子 Skill 契约

Read this entire file for product, UX, information architecture, coach behavior, prompt/Skill/tool design, agent architecture, API/data/security design, technical proposals, trade-off analysis, or design review.

Every design task must also read [deepseek-harness.md](deepseek-harness.md) in full and complete its official-source inspection. This requirement applies even to non-AI design; “no applicable Harness pattern” is a valid conclusion, but skipping the inspection is not.

## Design sequence

1. Restate the user outcome and decision being made. Separate facts in the current repository from assumptions and open choices.
2. Inspect the current product/code path that constrains the design. Do not design an imaginary replacement while ignoring existing local-first, relay, persistence, auth, and UI behavior.
3. Resolve and inspect the official DeepSeek Harness repository at its current exact commit using [deepseek-harness.md](deepseek-harness.md). Read `docs/architecture.md` plus at least one relevant subsystem document and corresponding source file when a relevant subsystem exists.
4. Compare the upstream pattern with 循循's audited pinned baseline and current Swift implementation. Record `adopt`, `adapt`, `reject`, or `checked-no-candidate`; reference is not automatic adoption or upgrade.
5. Evaluate at least the user experience, data ownership, trust boundary, failure behavior, provider neutrality, migration/compatibility, deployment surface, observability, and testability that materially apply.
6. Give one recommended design with explicit trade-offs. Ask the user only when an unresolved choice would materially change the result or authority.

For a design-only request, stop after the design. Do not modify code, cloud configuration, dependencies, or deployed services.

## 循循 design boundaries

- Business data is iPhone local-first. The AI relay is stateless and should receive only the bounded context required for the current request.
- Design every runtime Agent/Harness model-first and plugin-first. The model owns semantic interpretation, routing, capability selection, query scope, order, and stopping. The permanent system prompt owns only identity, security, permissions, structural transaction rules, and protocol boundaries. Context, Skills, tools, memory, automation, provider adapters, and presentation are capabilities around the model; do not encode page/role/task-specific required paths or flatten optional domain methods into the permanent prompt.
- Tool capability, policy/guard, execution, canonical result, persistence, and user presentation are separate boundaries. A graceful UI must not disguise transport or validation failure as model success.
- Prefer the smallest useful Goal -> Project -> Task structure. Schedule is a Task time container, not a substitute for Goal or Project.
- Preserve provider-neutral product behavior. A provider adapter may differ in wire format, not weaken shared validation, security, or product semantics.
- Design safe failure and recovery before the happy path: cancellation, timeout, partial tool progress, duplicate/replayed request, malformed model output, app interruption, and offline/cold-start behavior as relevant.
- Do not introduce server-side user business persistence, static production secrets, hidden semantic filters, or automatic non-idempotent replay merely because an upstream framework supports a broader runtime.

## Required Harness evidence in the design output

Include a compact block in every delivered design:

```text
DeepSeek Harness reference
- Official ref: <tag if any> / <40-character commit>
- Inspected: <official docs/source paths>
- Decision: adopt | adapt | reject | checked-no-candidate
- Impact on 循循: <specific consequence, or why no pattern applies>
```

Do not claim the review happened without an exact official commit and inspected paths. If official GitHub access fails, label the review `incomplete`; a cached or audited pin may support a provisional design but is not a current-upstream check.

## Design deliverable

Use the smallest structure that makes the decision auditable:

- recommended outcome and user flow;
- system boundaries and source of truth;
- important alternatives and why they were rejected;
- Harness evidence and adaptation decision;
- failure/security/privacy behavior;
- implementation slices, compatibility/deployment impact, and acceptance tests.

Do not add sections that carry no decision value. When the user requests implementation after accepting the design, route to [development.md](development.md) and preserve this decision record while coding.

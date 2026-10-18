---
name: xunxun-project
description: Route any request about the XunXun/循循 product or repository through its design and development contracts. Use for product, UX, information architecture, AI/agent/Harness design, technical planning or review, implementation, fixes, prompts, runtime Skills, tests, diagnosis, builds, deployment, rollback, and verification. Design work must inspect the official DeepSeek Harness repository before concluding; do not use for unrelated projects.
---

# 循循项目

Repository: `/Users/gangzi/Documents/ChatGPT/X 2`.

This is the single discoverable project Skill. “设计子 Skill”和“开发子 Skill”是本目录内按需加载的契约，不是另外两个会竞争自动路由的顶层 Skill。

## Identity

- 用户可见中文项目名始终是「循循」，绝不写成「寻寻」。
- `XunXun` 仅用于现有英文代码、Scheme、Bundle ID、Schema 与文件标识。
- This project Skill governs engineering work. The App's bundled runtime Skills under `Backend/Sources/XunXunServer/Resources/Skills/` are optional product capabilities served to the planning model; never give one special routing status or merge their domain bodies into this personal Skill or the permanent Harness prompt.

## Route every request

Classify the requested outcome before acting:

- **Design**: product definition, user flow, UX, information architecture, coach behavior, prompt/Skill/tool design, agent or Harness architecture, API/data/security design, technical proposal, trade-off analysis, or architecture/product review. Read [references/design.md](references/design.md) in full. That contract always requires a current official DeepSeek Harness inspection, even when the final conclusion is “no applicable pattern”. A design-only request is read-only unless the user also asks to implement it.
- **Development**: implementation, refactor, bug fix, code/config/prompt/runtime-Skill edit, test, run, build, diagnosis, connectivity, deployment, rollback, or verification. Read [references/development.md](references/development.md) in full, then its matching conditional references.
- **Mixed design and implementation**: complete the Design contract first, state the chosen boundary and Harness decision, then follow the Development contract. Do not let implementation convenience silently replace the design decision.
- **Simple status or explanation**: use the branch whose evidence is needed. Reading code/runtime state is Development; evaluating what the product or architecture should become is Design.

If the classification changes while investigating, load the newly applicable contract before continuing.

## Shared boundaries

1. Inspect the worktree and relevant current implementation before conclusions or edits. Preserve unrelated user changes and active coordination invariants.
2. Match action to authorization. Design/review/diagnosis does not authorize code, cloud, deployment, or external mutations.
3. Keep iPhone local-first business data and the stateless AI relay as explicit architecture boundaries unless the user deliberately changes them.
4. Never mix local simulator, local physical-device, Aliyun staging, and production origins, authentication/bootstrap settings, or backend flags.
5. Prefer official sources, repository evidence, focused tests, and observable behavior over remembered assumptions.
6. Treat an unqualified request to run XunXun on the user's real iPhone as a model-capable Aliyun staging acceptance. Use the Mac-tethered local physical-device lane only when the user explicitly asks for LAN development or offline UI debugging, and never report a real-device run as successful when the selected lane cannot reach its AI relay.
7. Runtime Agent/Harness design is model-first and plugin-first: the model owns every semantic decision, while context sources, Skills, tools, memory, automation, provider adapters, and presentation are replaceable capabilities exposed to it. The Harness is only a role-neutral runtime plus general security, permission, data-integrity, transaction, and transport boundaries. Never add page/role/task-specific routing or other code that decides a Skill, tool, query, order, clarification, memory action, or answer on the model's behalf. Development work must follow the detailed invariant in [references/development.md](references/development.md).

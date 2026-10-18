# DeepSeek Harness 强制参考

Read this entire file during every Design route.

Official repository only: `https://github.com/deepseek-ai/deepseek-harness`. Do not substitute a mirror, fork, search summary, blog post, or similarly named repository for source inspection. The project is a rapidly changing developer preview, so resolve the exact current commit every time rather than hardcoding today's HEAD.

## Two distinct references

- **Current upstream**: used to discover new patterns worth adopting, adapting, or rejecting. Resolve it live with `scripts/inspect-deepseek-harness.sh` or an equivalent official GitHub read.
- **循循 audited implementation baseline**: `dsh-v0.1.1-rc.2`, commit `b150a551b8d465e31e418e1b2eaf5e79bbb7d28e`, recorded in `Backend/THIRD_PARTY_NOTICES.md`. This remains the compatibility and attribution baseline until an explicit, tested upgrade changes it.

Never silently replace the audited baseline with current upstream. A design review may learn from newer code without importing its runtime or changing production behavior.

## Mandatory inspection

Run:

```sh
/Users/gangzi/.codex/skills/xunxun-project/scripts/inspect-deepseek-harness.sh
```

The script resolves the official `master` HEAD and matching tag when available. Then open official raw/GitHub content at that exact commit. Always read `docs/architecture.md`; select at least one relevant subsystem document and its corresponding source:

| Design concern | Inspect at the resolved commit |
| --- | --- |
| Prompt layering, static instructions, dynamic context, tool-schema injection | `docs/subsystems/system-prompt.md`; `packages/core/system-prompt/src/index.ts` |
| Dynamic context snapshot/injection behavior | `packages/core/agent-loop/src/runtime-context.ts`; the contributing prompt/context plugin source |
| Tool schema, monotonic guards, policy, execution, canonical output, finalization, concurrency | `docs/subsystems/tools.md`; `packages/core/tools/src/index.ts`; `packages/core/tools/src/schema.ts`; relevant `packages/guard` policy source |
| Tool scheduling, call/result correlation and ordered commit | `packages/core/agent-loop/src/tool-calls.ts`; relevant timeout/repeat-call guard source |
| Agent loop, turn/step lifecycle, retries, cancellation, terminal behavior | `docs/subsystems/core.md`; `packages/core/agent-loop/src/agent.ts`; `packages/core/agent-loop/src/index.ts` |
| Durable history, replay, projections, model-visible facts | `docs/subsystems/session.md`; `packages/core/session/src/index.ts`; `packages/core/session/src/types.ts`; `packages/core/session/src/surface.ts`; `packages/core/session/src/request-header.ts` |
| Skill catalog, providers, identity, loading and prompt injection | `docs/subsystems/skills.md`; `packages/skill/skill/src/index.ts`; `packages/skill/tool-skill/src/index.ts`; provider source such as `skill-filesystem` when relevant |
| Scoped/provider-neutral capability boundaries | `docs/subsystems/scope.md`; `docs/capability-seams.md`; `packages/core/scope/src/index.ts`; `packages/core/scope/src/store.ts`; the relevant service definition/provider/consumer packages |
| User questions, approvals or interaction flow | the relevant `docs/subsystems` interaction page and `packages/interaction` source discovered from the current tree |
| UI/conversation presentation | `docs/subsystems/conversation.md` and the current client/conversation packages relevant to the surface |

For a design with no plausible matching subsystem, inspect `docs/architecture.md` and the current package catalog, then record `checked-no-candidate` with the reason. Do not manufacture a borrowed pattern merely to satisfy the requirement.

Prompt behavior is distributed across plugins. At the resolved commit, search the relevant tree for `systemPrompt.section(`, `systemPrompt.context(`, `systemPrompt.variable(`, `tools.guard(`, `tools.restrict(`, `tools/pre-execute`, and `tools/post-execute` instead of assuming one prompt or policy file owns everything.

## Pattern checklist

For each relevant design, check rather than automatically copy:

- **Single owner**: persona, static prompt rule, dynamic context, tool schema, and product Skill method should not duplicate one another.
- **Scope and permission**: scoped overrides must have explicit lifetime; policy may monotonically narrow capability and must not allow a later listener to reopen a denied action.
- **Session and privacy**: model-visible facts need reconstructable ownership, but 循循 adapts durable history to iPhone-local state or the bounded in-request relay loop. Do not introduce server Session/CRUD persistence or logs containing prompt, reasoning, user content, or tool data.
- **Tool pipeline**: validate lossless JSON arguments and canonical results; preserve cancellation, timeout, call/result identity, a single finalization point, and exclusive execution unless concurrency is explicitly safe.
- **Skill seam**: catalog/provider/loader stay separate; catalog carries validated summaries, full instructions load lazily, and only a trusted tool result proves loading.
- **Loop and termination**: retain explicit turn/step, retry and terminal boundaries, but do not copy an upstream unbounded loop. 循循 keeps independent round, call, byte, output-token, and elapsed-time limits.
- **Failure state**: structured protocol owns clarification; transport, schema, provider, tool-loop and invalid-tool failures remain failures.

## Compare with 循循

Inspect the relevant current files, commonly:

- `Backend/Sources/XunXunServer/PlanningSkills.swift`
- `Backend/Sources/XunXunServer/AgentTools.swift`
- `Backend/Sources/XunXunServer/DeepSeekPlanning.swift`
- `Backend/Sources/XunXunServer/Resources/Skills/goal-project-coach/SKILL.md`
- `Backend/AGENT_TOOLS.md`
- `Backend/THIRD_PARTY_NOTICES.md`
- the affected iOS client/persistence/UI files.

Record one decision per relevant upstream pattern:

- **adopt**: behavior and boundary fit directly; cite exact source and test it locally.
- **adapt**: preserve the architectural idea but implement it in Swift/Vapor and 循循's local-first/stateless constraints.
- **reject**: the pattern conflicts with product, privacy, runtime, deployment, or complexity constraints.
- **checked-no-candidate**: the required areas were inspected but no relevant upstream mechanism exists for this design.

For copied or materially adapted code, verify MIT obligations, update `Backend/THIRD_PARTY_NOTICES.md` and nearby source attribution, and record the exact upstream tag/commit and files. Do not execute upstream code, install its Node/Cordis runtime, or add dependencies merely to inspect it. Any runtime reuse or dependency is a separate design decision requiring security, size, deployment, and maintenance analysis.

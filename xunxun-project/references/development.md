# 开发子 Skill 契约

Read this entire file for implementation, refactoring, fixes, code/config/prompt/runtime-Skill edits, testing, running, building, diagnosis, deployment, rollback, or verification.

The current architecture is iPhone local-first: ordinary business data never requires a backend, while AI calls use a stateless relay. Select exactly one runtime lane and verify only the surfaces the request exercises.

## Model-first, plugin-first Harness invariant

Apply this invariant to every Agent/Harness implementation, refactor, prompt, runtime Skill, tool, provider adapter, memory path, automation, and test:

- **The model is the semantic controller.** Within the user's authorization and the general protocol/safety boundaries, it interprets intent and context; decides whether it needs more information; chooses zero, one, or multiple Skills and tools; chooses semantic arguments, query scope, order, and stopping point; and decides whether to answer, ask, remember, or propose an action.
- **The Harness is a role-neutral execution substrate.** It assembles trustworthy framing and model-visible context, advertises available capabilities, invokes the model, executes requested calls, returns canonical results, and continues or ends the bounded loop. It must not infer domain intent or prescribe a domain workflow.
- **Everything around the model is a plugin/capability seam.** Skills, tools, context and memory providers, automation triggers, model adapters, persistence, notifications, and presentation must have independently described interfaces and replaceable implementations. In 循循's Swift runtime, “plugin” means this architectural boundary; it does not require importing DeepSeek's Node/Cordis runtime or supporting arbitrary executable extensions.
- **Roles and entry points provide context, not routing or authority.** A page, coach role, shortcut, or user command may supply persona, context, and the initiating message. Authorization comes from the user's explicit request or trusted structured protocol state, never from a page or role label. A trusted scheduled trigger may carry previously granted scope, but it may not require a particular Skill/tool, force a query range or call order, or reject an otherwise valid model answer because the model chose another path.

Do not add or preserve:

- role/page/task/domain branches in the Agent loop or provider adapter that choose semantic routing, required capabilities, tool arguments, or final content; role-neutral context injection and trusted protocol-state authorization are allowed;
- required-Skill or required-tool lists, fixed read-before-write sequences chosen for business semantics, fixed query parameters/ranges, minimum tool rounds, or forced capability loading;
- semantic keyword, regex, substring, quote/evidence, confidence, classifier, message-count, or multi-turn-confirmation gates that decide routing, memory, clarification, acceptance, or final text; structural parsers, secret detection, and resource counters are not semantic gates;
- semantic fallbacks or post-processors that rewrite, extract, suppress, or replace a structurally valid model answer;
- tests that require one exact Skill/tool path when multiple model decisions can satisfy the user outcome.

When the model misses an expected behavior, improve the capability description, schema, available context, canonical tool result, general prompt framing, or evaluation coverage. Do not compensate with a feature-specific router or hidden semantic gate.

Only model-independent boundaries may constrain execution: user authorization, capability allowlists, privacy and secret handling, schema validity, transaction finalization, idempotency, call/result correlation, cancellation, timeouts, rate/cost limits, and byte/token/resource budgets. Such guards must apply by capability risk or protocol state rather than by role, page, topic, wording, or preferred reasoning path. A guard may reject an unsafe or malformed operation; it may not demand an unrelated Skill/read call as “proof” that the model reasoned correctly.

Before completing an AI change, verify all of the following:

1. A new domain ability can be added by registering/describing a capability without editing the generic Agent loop. If not, redesign the seam.
2. The prompt and catalog describe options without secretly selecting one for the model.
3. Tests assert user-visible outcomes, protocol integrity, and safety while permitting multiple valid model call paths.
4. Old specialized branches and their exact-path tests are removed rather than retained as undocumented compatibility, unless a real wire/data compatibility obligation requires them.

## Load conditional contracts

- Read [modes.md](modes.md) for the selected runtime lane.
- Read [staging-device.md](staging-device.md) before changing or diagnosing staging credentials, Keychain leases, AI request diagnostics, cold-start retries, signing, installation, or physical-device acceptance.
- Read [ai-agent-contract.md](ai-agent-contract.md) before changing the planning prompt, provider adapter, bundled product Skill, tool schemas or loop, clarification behavior, AI message persistence, or failed-message UI.
- If a change crosses areas, read every applicable reference. Do not infer one lane's authentication, timeout, or launch behavior from another.

## Select one lane

- **Local simulator** is the default for “本地开发、电脑调试、模拟器、build 一下”. The App reads and atomically writes its protected local file. `http://127.0.0.1:8080` is used only when the AI assistant is exercised.
- **Local physical device** is only for an explicitly requested Mac-tethered LAN development session or offline UI debugging. Business data remains on the phone. If AI is expected, use the Mac LAN address and a verified relay listening on `0.0.0.0`; never launch this lane with its relay offline and then call the phone run successful.
- **Aliyun staging** is the default for an unqualified “在我真机上跑一下 / 手机上运行 / 真机验收” request because the resulting App must remain able to reach the model without a Mac relay. It uses a private staging Scheme and the stateless FC 3.0 Web relay. Never guess its endpoint or put its access token in tracked files.
- **Production** is only for an explicitly requested production release. The current Release path remains fail-closed until HTTPS plus abuse-resistant device/user authentication and rate limits are complete.

If the request is ambiguous but says local/电脑/模拟器, choose local simulator.
If it says real phone without explicitly selecting LAN/offline debugging, choose Aliyun staging and complete the staging real-device acceptance chain.

## Determine the changed surface

Choose delivery from the compatibility boundary, not by habit:

| Changed surface | Required delivery when release is authorized |
| --- | --- |
| Relay-only prompt, bundled product Skill, model/provider parameter, tool-loop policy, server validation, or relay implementation; iOS API contract, origin and auth contract unchanged | Test and deploy the relay only. Do not rebuild or reinstall the App. |
| iOS UI, local persistence, Keychain, request construction, client timeout, or SDK behavior; relay contract unchanged | Build and cover-install the App only. Do not redeploy the relay. |
| Shared request/response schema, required header, authentication/bootstrap contract, or another wire-compatibility boundary | Deploy the relay and rebuild/install the App, then verify both ends together. |
| Staging token rotation with unchanged origin/header contract | Update the authorized cloud gate, then re-provision the installed App lease. Do not rebuild the App merely to rotate the token. |
| Client points to an already-deployed compatible relay origin | Rebuild/install the App; the old origin-bound lease must fail closed, so provision a new lease for the new origin. |
| Relay service moves to a new origin | Deploy and verify the target relay, then rebuild/install the App and provision a new origin-bound lease. |
| Tests or documentation only | Do not deploy either runtime unless the user separately requests it. |

Prefer repository scripts, CLI, and service APIs. A signed-in web console is a fallback only when the required cloud operation has no reliable CLI/API path; explain that limitation before using it. A browser is never intrinsically required to deploy the relay.

## Required execution order

1. Inspect `git status` and the relevant diff. If another worker owns the same lines, coordinate or wait instead of overwriting them.
2. Do not switch branches, commit, push, deploy, delete resources, or edit cloud settings unless requested. Resolve exact targets with read-only checks before an authorized mutation.
3. State the selected lane and changed surface in one short commentary update.
4. Verify the Xcode Scheme and local persistence boundary before building. Do not require a server for ordinary local CRUD.
5. If AI behavior is in scope, verify relay origin, health, stateless route contract, access gate, provider configuration, product Skill catalog, and tool-loop policy belong to the same lane.
6. Run focused tests first, then the full relevant suite. Build and launch when client code is affected. Verify observable behavior, not compilation alone.
7. Deploy or install only the identified surface. For relay deployment, verify the immutable artifact and absence of legacy account/CRUD/database routes. For real-device work, complete [staging-device.md](staging-device.md)'s CLI acceptance.

For a real-device request, state before building whether AI will work in the selected lane. Completion requires the intended bundle to be cover-installed, launched, still running, and connected to a verified relay/authentication path when model access is part of normal use. A successful build, install, or process launch by itself is not real-device acceptance.

For local simulator work, run `scripts/xunxun-dev.sh status` first. Start `serve-local` in a long-running session only when AI is in scope. After launch, capture and visually inspect a simulator screenshot. The helper stores build logs, screenshots, and DerivedData under `/tmp/xunxun-development`; its invalid-schema relay check proves route wiring without calling a paid provider.

## Diagnose by layer

- Local CRUD or launch: inspect the protected Application Support file, schema decoding, atomic persistence, and UI state before networking.
- AI connection failure: inspect process, origin, listener, firewall, and lane before prompts or provider keys.
- Staging `401/403`: inspect the access lease without printing it; do not replay the AI POST.
- Relay `404`: wrong service/version or missing `XUNXUN_SERVER_MODE=relay`.
- `502/503/504`: gateway, cold start, or provider availability; never redirect to another lane as a shortcut.
- A healthy relay with a failed AI call: inspect provider configuration, request bounds, tool loop, and upstream response only after the local and relay contracts pass.

AI diagnostics may contain only the fixed stage, fixed failure kind, and numeric code defined in [staging-device.md](staging-device.md). A delivery, provider, tool-loop, schema, decoding, or local-validation failure is not a coaching clarification.

Do not call a real provider merely to prove server health. A paid smoke test is appropriate only when AI behavior changed or the user explicitly requests end-to-end deployment verification; disclose quota use.

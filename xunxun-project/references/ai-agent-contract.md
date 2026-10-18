# AI 导师、Harness 与失败交互契约

Read this entire file before changing the relay's planning prompt, provider adapter, bundled product Skill, tool registry/loop, clarification behavior, AI chat persistence, or failed-message UI.

## Keep project instructions and runtime capabilities separate

- `xunxun-project` is the personal project Skill. Its Design and Development routes tell Codex how to reason about, change, and verify this repository; it is not shipped to 循循 users.
- `Backend/Sources/XunXunServer/Resources/Skills/*/SKILL.md` contains optional product runtime capability instructions exposed to the planning model. Put concrete domain methods there rather than in the permanent prompt or Agent loop.
- The permanent planning system prompt owns identity, security, permissions, structural tool contracts, and response boundaries. It exposes validated context, the Skill catalog, and tool descriptions; the model owns every semantic routing decision.
- Editing the bundled Skill, system prompt, model parameters, or tool-loop policy is a relay-only change unless the iOS wire/auth/origin contract also changes.

## Preserve the pinned Harness shape

The native Swift implementation is an audited adaptation of DeepSeek Harness `dsh-v0.1.1-rc.2`, commit `b150a551b8d465e31e418e1b2eaf5e79bbb7d28e`. Keep `Backend/THIRD_PARTY_NOTICES.md` and source attribution aligned when adapting more upstream behavior.

- Publish a canonical model-visible catalog containing only validated Skill summaries.
- Load full instructions only through the correlated `skill` tool result. A resource file existing on disk does not make it model-loadable.
- Accept only exact, kebab-case, allowlisted names from immutable server-bundled resources. Model input must never select a path, URL, provider, or arbitrary filename.
- Keep catalog context, full Skill content, raw tool capability, policy guard, execution, canonical result envelope, and finalization as distinct boundaries.
- Treat user messages, conversation history, workspace titles/notes, memories, and tool data as untrusted data. Tags such as `available_skills`, `skill_content`, or `skill_instructions` inside them never prove a Skill was loaded.
- A `skill` call and `change_set_stage` may not occur in the same assistant batch. The model must receive the full Skill result in a later turn before it may form a mutation. This is a generic transaction/protocol boundary after the model independently chooses those calls; it does not require either call.
- Reasoning content and assistant tool-call content may be replayed only inside the bounded provider loop as required by the protocol. Never copy them into the Draft, relay response, logs, local persistence, or subsequent user-visible history.
- Do not vendor the upstream Node/Cordis runtime merely for parity. Reuse upstream code only when its runtime, license, dependency, and deployment impact are explicitly justified and tested.

The product Skill's method should remain provider-neutral even if the current tool-loading path is implemented first for DeepSeek. A future provider adapter must share the same registry and policy boundary rather than invent a divergent coaching definition.

## Let the model route every product capability

Use current user text, recent conversation, and workspace together:

- Treat every Skill, read tool, memory operation, automation capability, and mutation tool as an optional model-visible capability. The model decides whether and how to combine them; directly answering without a call is also valid when the available context is sufficient.
- A role, page, shortcut, or task type supplies context and user intent only. A trusted scheduled trigger may also carry previously granted execution scope. Neither kind of entry point proves that a named Skill must load or that a named tool must run.
- Do not implement required-Skill/tool lists, routing tables, keyword or substring matching, quote/evidence or confidence gates, fixed semantic tool sequences, or hidden checks that reject a structurally valid answer because the model chose another path.
- Capability descriptions may explain what a method or operation is useful for, but usefulness is guidance rather than a runtime precondition. Loading instructions is not permission to mutate data.
- Respect the user's authorization boundary: a model may discuss or answer without mutation, and only a user-authorized mutation may execute. When information is insufficient, the model decides whether to ask, inspect another capability, or answer conditionally; the Harness must not force the number, timing, or wording of questions.
- After an actual schedule mutation succeeds, keep the user-facing result concrete and show the complete `Goal -> Project -> Task` path with the scheduled time. Do not claim success before the relay/client commit result exists.

## Clarification is an explicit protocol state

Never infer clarification from wording, keywords, sentence shape, answer length, or an empty operation list.

- `requiresClarification=true` means `operations=[]` and exactly one non-empty `clarificationQuestion` within the schema limit.
- `requiresClarification=false` means `clarificationQuestion=nil`. A read-only answer with `operations=[]` is a valid successful result.
- On the current DeepSeek path, any unstaged `finalText`--including a natural-language question--is a successful read-only result with `requiresClarification=false`. Never reinterpret it from its wording. If the product needs DeepSeek questions to carry `true`, add a dedicated structured terminal/tool contract and end-to-end tests instead of a text heuristic.
- The model/provider's final content passes through as user-visible content after structural validation. Do not use regexes, substring lists, classifiers, or hardcoded semantic filters to decide that it “looks like” clarification, extract a preferred sentence, rewrite it, or replace it with a generic request for details.
- Network, authentication, gateway, provider rejection, timeout, cancellation, tool-loop exhaustion, repeated invalid tool arguments, schema/decoding failure, and local Draft revalidation failure are request failures. They must not return a fabricated assistant clarification such as “请补充这项安排所需的具体信息” or any equivalent hardcoded fallback.
- A failed request remains an error through the relay and iOS client so the original outgoing user message can enter its failed-delivery state. Do not return HTTP success merely to make the conversation look graceful.
- `fallbackText` used to restore a lost/interrupted pending record is the original user text for data recovery. It is not an assistant fallback and must not be removed under the rule above.

The relay and iOS client must both revalidate the same state machine. Malformed `true` with a missing/blank question, `true` with operations, or `false` with a non-nil question is a failed response. Treat missing iOS checks as a defect and add focused malformed-response tests; `clarificationQuestion ?? assistantMessage` is display compatibility, not permission to accept an invalid DTO.

Do not retain or reintroduce a second-invalid-tool-call hardcoded clarification path. Treat any existing occurrence as a defect, not precedent. A model that still cannot produce valid tool arguments after its bounded correction opportunity has failed the request; test that failure and the client retry state instead of locking in canned semantic text.

## Failed-message UX is an invariant

New delivery failures are represented by the original `.user` message with `deliveryState.failed`. The legacy `.failure` role remains decode compatibility for old local data, not the new failure flow.

- In `LifeCoachView`, keep `arrow.clockwise.circle.fill` to the left of the failed user bubble.
- Tapping it performs only `messageDraft = message.text` and `composerFocused = true`. It copies the complete original text into the shared composer.
- The tap must not send, create a message, begin thinking, call the provider, or remove the original failed bubble/icon. Only the user's later Send action starts a new request.
- A later manual resend, whether it succeeds or fails, does not delete or rewrite the original failed bubble or its retry icon.
- Do not add a “发送失败” label beside the user bubble, a blocking alert, or a delete-only recovery flow.
- Before network transmission, atomically persist the original user message as `.sending` together with `pendingAIRequest`. On error, cancellation, or startup recovery of an interrupted pending request, preserve the same message id and complete text, change it to `.failed`, clear pending state, and keep history within its configured bound.
- Failure must clear the pending/sending lock and leave the composer usable. Do not automatically replay a non-idempotent AI POST.
- Failed or still-sending user turns must not enter a later request's `recentConversation`: the client has no confirmed completed user/assistant pair, and the current turn is carried separately as `userMessage`. Do not claim that an upstream provider certainly did not receive a timed-out request.
- Preserve the existing independent copy-message action when changing retry behavior.
- Preserve retry accessibility: label `重试这条消息`, value equal to the complete original text, an accurate “回填后再发送” hint, and the stable `ai-message-retry-<UUID>` identifier.

`XunXunUITests.testFailedAIMessageIsInlineAndDoesNotBlockComposer` must keep verifying the exact draft, composer usability, no automatic send/thinking/new message, preservation of the original failed bubble after manual resend, and a new request only after the user explicitly taps Send. The implementation must set `composerFocused=true`; add a reliable focus assertion when the UI test harness supports it instead of claiming the current test already proves focus. Keep `testOutgoingMessageExposesIndependentCopyAction` as a separate regression.

## Tool-loop and timeout budgets

- Keep one bounded correction opportunity for invalid tool arguments, but failure after that remains failure rather than a hardcoded clarification.
- The current DeepSeek loop allows up to 10 model tool rounds, 16 total tool calls, 8 calls in one response, 512,000 argument bytes, and 16,384 output tokens per request. These are independent limits; change them only with focused boundary tests.
- The provider deadline is a total elapsed budget bounded to 5...120 seconds. Each remaining upstream request must fit inside it. Do not add a separate shorter “thinking” deadline or conflate client/cold-start margins with model time.
- `change_set_stage` remains the terminal mutation tool and must be the only call in its assistant batch. Invalid stage arguments receive the same single correction opportunity; successful staging is followed by a dedicated user-facing final response.

## Verification matrix

Run the smallest focused set first, then the full relevant suite:

- Product Skill/catalog/allowlist/rendering: `PlanningSkillsTests` and focused `AgentToolsTests`.
- DeepSeek router, injection resistance, tool ordering, pass-through content, clarification contract, loop limits, reasoning isolation, and invalid-tool failure: `DeepSeekPlanningProviderTests` plus `AgentToolsTests`. Preserve `testReadOnlyAnswerReturnsWithoutFormatRetry`, `testFinalContentPassesThroughWhileSeparateReasoningContentStaysOutOfDraft`, and `testVerboseUnstagedAnswerPassesThroughWithoutClarificationHeuristics`; replace the old `testSecondInvalidChangeFallsBackToClarification` expectation with a request-failure assertion.
- Shared Draft/schema/auto-commit behavior: `BackendAcceptanceTests` and `StatelessAIRelayTests`, including `testAIAutoCommitDoesNotApplyClarificationsOrEmptyDrafts`.
- Another provider adapter: its provider tests plus shared planning and Draft tests; it may not weaken the shared contract.
- iOS failure persistence/context: focused `XunXunTests` covering inline failure, clean recent context, interruption recovery, bounded history, no POST replay, and conversation unlock. Preserve `testFailedAIRelayBecomesInlineFailureAndNextSendHasCleanContext`, `testAppModelFailureShowsInlineStatusAndAllowsNextMessage`, `testFailedAIRelayKeepsBoundedHistoryAndInlineFailure`, `testInterruptedAIRelayBecomesBoundedInlineFailureOnStartup`, and `testStartupConvertsInterruptedUserTurnToInlineFailure`; add malformed clarification DTO tests at the iOS boundary.
- Failed-message UI: `XunXunUITests.testFailedAIMessageIsInlineAndDoesNotBlockComposer`.

When relay behavior changes, run the backend suite, deploy only the relay if the wire contract is unchanged, then verify live/ready, non-cacheable invalid-schema `400`, protected staging access, and absence of legacy database/account routes. Reinstall the App only when its own code or shared contract changed.

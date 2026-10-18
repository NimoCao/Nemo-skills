# Staging 真机与安全诊断契约

Read this entire file for Aliyun staging credentials, Keychain leases, request diagnostics, cold-start retry changes, signing, installation, or physical-device acceptance.

## Credential lease boundary

This mechanism is compiled and wired only for the private `XunXun Staging` Scheme's `Staging` configuration, which defines both `DEBUG` and `STAGING`. Ordinary Debug/local and Production paths must not persist or consume this lease. Production must use an abuse-resistant short-lived authorization design and must never embed the staging secret.

For the current Aliyun FC staging ingress, the client uses the active lease token as the FC `Authorization: Bearer` credential on every external request. The relay POST additionally sends the same token as `X-XunXun-Staging-Access`; health requests bypass only this second application-level gate.

- Inject `XUNXUN_STAGING_ACCESS_TOKEN` only from an untracked private `XunXun Staging` Scheme or the helper script. Never place it in source, tracked Scheme files, Info.plist, xcconfig, build logs, screenshots, command output, or assistant text.
- A valid provisioning launch creates a fixed lease for at most 48 hours from injection. Reopening from the icon or launching without environment variables reuses the lease but never renews it.
- Persist the schema-versioned lease as a generic-password Keychain item bound to the canonical HTTPS origin. It must be non-synchronizable and use `kSecAttrAccessibleWhenUnlockedThisDeviceOnly` on both add and update.
- Validate schema version, exact canonical origin, `issuedAt <= now`, positive lifetime no greater than 48 hours, token length of at least 32 UTF-8 bytes, and `expiresAt > now`.
- When staging credentials are required, a token without a valid expiry is invalid. Never turn an unbounded token into a process-lifetime credential.
- An explicitly injected invalid token clears any cached lease and must not fall back to the previous item. Expiry, corruption, schema mismatch, and origin mismatch also clear the item.
- `errSecInteractionNotAllowed` and `errSecNotAvailable` are temporary Keychain availability failures: preserve the existing item and allow a later request after unlock to load it again. Other persistence failures fail closed and may clear an unsafe item.
- Refresh from Keychain before readiness preflight, rebuild the AI POST after readiness, and validate the lease before every transport attempt. If the lease expires while waiting, do not send the POST.
- Relay `401` or `403` invalidates the in-memory credential and Keychain lease. Do not automatically replay the AI POST; require a new provisioning launch.
- The private Scheme's TestAction must set `shouldUseLaunchSchemeArgsEnv="NO"` so unit/UI tests never inherit the LaunchAction secret.
- Tests must use generated non-secret tokens and isolated, randomized Keychain service/account names with deterministic cleanup. Never exercise the developer's real staging item in a test.

## Safe diagnostic boundary

Diagnostics may contain only bounded categorical data:

- Credential source: fixed enum values such as `injectedAndPersisted`, `keychain`, `expired`, `missing`, `invalidInjection`, `keychainUnavailable`, or `rejectedByServer`.
- Request stage: `requestPreparation`, `readiness`, or `relay`.
- Failure kind: a fixed internal category, never raw `Error.localizedDescription` or an upstream message.
- Code: an integer HTTP/URL/Keychain code when useful.

Never log or persist the token, `Authorization`, `X-XunXun-Staging-Access`, request URL/origin, request or response body, user text, recent conversation, system prompt, Skill body, reasoning content, tool arguments/results, provider content, or server `reason`. Never run a token-bearing launch under `set -x`. STAGING may mirror the same safe categorical line to stdout so `devicectl --console` can diagnose a phone; production must not add that stdout path.

After logging changes, scan the source and diff for forbidden values and perform one controlled real failure-log check. Classifier unit tests alone do not prove that a caller did not interpolate a secret or raw error before classification.

Classify the failing layer before changing behavior:

- `requestPreparation`: missing, expired, rejected, unavailable, or malformed local credential/request.
- `readiness`: DNS/TLS/gateway/cold-start or health probe failure before the AI POST.
- `relay`: the POST reached the relay and transport, status, provider, schema, or decoding failed.

Do not convert any of these failures into `requiresClarification`, a generic assistant message, or a prompt-filter fallback.

## Cold-start and replay safety

- Staging scale-to-zero readiness may retry safe health checks within a bounded elapsed deadline.
- Build the non-idempotent AI POST only after readiness succeeds. Never automatically replay it after transmission, on `401/403`, or merely because a provider call is slow.
- Keep provider, client request, and cold-start deadlines as separate budgets. The current DeepSeek provider deadline is bounded to 5...120 seconds, the iOS AI request allows a 150-second transport/serialization margin, and staging readiness uses a separate 180-second total budget with 30 seconds per health attempt. The AI POST itself has zero automatic retries. Do not describe the 150/180-second infrastructure budgets as model thinking time, and change these values only with their focused deadline/replay tests.
- Backoff schedules and tool-loop limits solve different problems. Do not reduce semantic tool rounds to compensate for infrastructure cold start, and do not extend infrastructure retries to hide provider or contract failures.

## CLI real-device acceptance

Use the CLI by default; a browser console is unnecessary for App build/install/launch.

This is the mandatory default chain for an unqualified request to run XunXun on the user's real iPhone. Do not substitute `XunXun Device Local` merely because the phone is connected, and do not declare success after only building, installing, or launching a process. Acceptance includes the relay/access preflight, cover-install, credential provisioning, a no-environment Keychain relaunch, and a final running-process check.

1. Inspect the worktree and private staging configuration without printing the token. Confirm the exact device, bundle ID `com.xunxun.app.staging`, HTTPS origin, signing configuration, `XunXun Staging` Scheme, and `Staging` build configuration. Resolve the team from the private configuration or installed signing identities; never hardcode it into a tracked file.
2. Build a signed Staging App with `xcodebuild` using the private configuration and an exact physical-device destination. Never guess the development team or rewrite signing settings to make a build pass. Keep build logs and DerivedData under `/tmp/xunxun-development`, then verify the produced binary does not contain the staging token.
3. Cover-install with `xcrun devicectl device install app`. Do not uninstall first when local App data and the Keychain lease must be preserved.
4. Provision once with:

   ```sh
   /Users/gangzi/.codex/skills/xunxun-project/scripts/xunxun-dev.sh launch-staging-device 'Nemo的iPhone'
   ```

5. Simulate an icon launch with no token environment:

   ```sh
   env -u DEVICECTL_CHILD_XUNXUN_STAGING_ACCESS_TOKEN \
     xcrun devicectl device process launch \
       --device 'Nemo的iPhone' \
       --terminate-existing \
       --console \
       com.xunxun.app.staging
   ```

   Require the safe line `Staging credential source=keychain`. Do not use an empty `--environment-variables '{}'`; supported `devicectl` versions may reject it, while `env -u` proves the child variable is absent.
6. End the console attachment, launch once more without the token and without `--console`, and verify the process remains running. Leave the App in this no-environment state. This proves the phone can be unplugged from the Mac for the lease lifetime; AI still requires the phone's own Wi-Fi or cellular internet connection.
7. Do not call the paid provider only to prove the lease. Run one minimal AI request only when AI behavior changed or the user explicitly asks for end-to-end verification, and disclose quota use.

## Required regression coverage

When lease/request code changes, cover at least:

- persistence across a no-environment relaunch without renewal;
- fixed 48-hour expiry and clearing;
- token rotation and canonical-origin binding;
- invalid injection clears and never falls back;
- request-time and wait-period expiry never send the POST;
- temporary Keychain unavailability recovers through the actual staging readiness path;
- `401/403` invalidates memory and Keychain and does not send a second POST;
- Keychain round-trip is device-only and non-synchronizable;
- a required token with nil expiry fails locally.

Then run the full `XunXunTests` suite, the relevant UI test when message behavior is touched, the ops staging validators, a signed Staging build, and this device acceptance flow when the user requests real-phone verification.

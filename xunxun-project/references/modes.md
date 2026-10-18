# 循循运行模式

Read only the section for the selected lane.

## Local simulator

Use for daily development unless the user explicitly asks for a phone or cloud.

Invariants:

- App Scheme: tracked shared `XunXun Local`, Debug.
- Business data: protected local Application Support file, atomically written and excluded from backup.
- AI relay origin: `http://127.0.0.1:8080`; ordinary CRUD does not access it.
- Backend when needed: `Backend/run-local.sh`, explicit `XUNXUN_SERVER_MODE=relay`, listener `127.0.0.1:8080`, no SQLite/PostgreSQL/migration/account/bootstrap.
- AI provider: `Backend/.env` may select a real provider. Without a provider, local app features work and AI fails explicitly.

Preferred commands:

```sh
/Users/gangzi/.codex/skills/xunxun-project/scripts/xunxun-dev.sh status
/Users/gangzi/.codex/skills/xunxun-project/scripts/xunxun-dev.sh serve-local
/Users/gangzi/.codex/skills/xunxun-project/scripts/xunxun-dev.sh verify-local
/Users/gangzi/.codex/skills/xunxun-project/scripts/xunxun-dev.sh boot-simulator 'iPhone 17 Pro'
/Users/gangzi/.codex/skills/xunxun-project/scripts/xunxun-dev.sh start-simulator
/Users/gangzi/.codex/skills/xunxun-project/scripts/xunxun-dev.sh screenshot-simulator
```

Run `status` first. `start-simulator` is allowed with no backend and reports that AI is offline. Reuse a healthy listener only when the helper confirms it belongs to this workspace. Otherwise use `serve-local` in a dedicated long-running terminal/session; do not detach it from a short-lived shell.

Before declaring local UI success, confirm the focused/full iOS tests as appropriate, launch the App, capture a screenshot and inspect it visually. When AI is in scope, also confirm live/ready, the invalid-schema `POST /v1/ai/plan` contract returns non-cacheable `400`, and legacy `/v1/dev/bootstrap` plus `/v1/hierarchy` return `404`. This verification does not call DeepSeek.

## Local physical device

Use only when the user explicitly asks for a Mac-tethered LAN development session or offline UI debugging on a real iPhone. Do not select this lane for an unqualified “run it on my phone” request; normal phone acceptance defaults to Aliyun staging so the model remains reachable.

The current `XunXun Local` Scheme is simulator-only because its optional relay origin is loopback. On a phone, `127.0.0.1` means the phone itself.

1. Keep all business data in the phone's local container.
2. If AI is needed, put Mac and iPhone on the same reachable network and run the relay on `0.0.0.0:8080`.
3. Use a separate private `XunXun Device Local` Debug Scheme with the Mac LAN relay origin.
4. Keep `NSAllowsLocalNetworking=true` in Debug, add `NSLocalNetworkUsageDescription`, accept the local-network prompt, configure signing and allow the relay through the macOS firewall.
5. If AI is not being tested, no Mac backend is required.

Environment variables supplied by Xcode are not durable installed-App configuration. For reopening without Xcode, use deliberate Debug configuration or staging.
Do not report this lane as a complete phone run when AI is expected but the LAN relay, reachability, or local-network permission has not been verified.

## Aliyun staging

Use for cloud relay integration, off-LAN AI testing, deployment artifact validation, and by default for an unqualified request to run XunXun on the user's real iPhone. This is the normal model-capable phone acceptance lane.

Before changing or diagnosing staging credentials, Keychain persistence, safe diagnostics, cold-start retries, signing, installation, or unplugged phone use, read [staging-device.md](staging-device.md) in full.

Invariants:

- iOS uses an untracked private `XunXun Staging` Scheme whose build configuration is `Staging` (that configuration defines both `DEBUG` and `STAGING`). It carries the exact current HTTPS origin and `XUNXUN_STAGING_ACCESS_TOKEN`; never call it the Debug configuration, track it, or print the token.
- FC 3.0 Web uses `XUNXUN_SERVER_MODE=relay` and `./XunXunServer serve --env staging --hostname 0.0.0.0 --port 8080`.
- The external FC HTTP trigger requires `Authorization: Bearer <staging token>` for every request. Exact `GET /health/live` and `GET /health/ready` bypass only the relay's second application-level gate. `POST /v1/ai/plan` requires both the Bearer credential and `X-XunXun-Staging-Access` with the same staging token.
- Do not configure `DATABASE_URL`, SQLite, migrations, schema-check, bootstrap, Apple login, accounts, sessions, CRUD or ChangeSets.
- Cost-aware target: FC 3.0 Web, `0.5 vCPU / 1 GiB`, concurrency 10, `0..2` instances, no RDS/VPC/NAT/EIP/new paid ACR/dedicated SLS.
- Images use immutable `staging-<short-commit>` identifiers. Do not overwrite a deployed artifact.
- Xcode or `xunxun-dev.sh launch-staging-device` injects the staging token for one provisioning launch. The Staging App persists an origin-bound, device-only Keychain lease for at most 48 hours; icon launches and bare `devicectl` launches may reuse that lease without renewing it. Re-provision after 48 hours, token rotation, a relay `401/403`, reinstall/Keychain clearing, or an explicit invalid token launch. Never track or print the token.

Provision or renew a previously installed staging build from the CLI without exposing the token:

```sh
/Users/gangzi/.codex/skills/xunxun-project/scripts/xunxun-dev.sh launch-staging-device 'Nemo的iPhone'
```

Read-only preflight:

1. Resolve the origin and access gate from the private Scheme/cloud configuration; compare secret length/digest without printing it.
2. Verify live/ready from outside FC with the staging token as the FC `Authorization: Bearer` credential. These health paths bypass only the relay's second application-level gate.
3. With both the Bearer credential and `X-XunXun-Staging-Access`, send an invalid-schema relay request and require a non-cacheable `400`; use both credentials when confirming legacy database routes return `404`.
4. Verify deployed image digest and actual FC scaling/network configuration against `ops/fc3-web-staging.desired.json`.
5. Measure scale-to-zero and cold start without periodic probes that keep the app awake.
6. Run one real, minimal provider request only when end-to-end AI behavior must be verified; disclose that this uses provider tokens.

Creating/deleting resources, publishing, migrating, changing FC or Secrets, triggering Flow, or rolling back are external mutations. Obtain action-time confirmation with exact resource scope. Never combine creation/cutover with deletion of legacy resources.

## Production

Use only for an explicitly requested production release or diagnosis.

Hard boundaries:

- Release build requires an HTTPS relay origin; the current placeholder fails closed.
- No development bootstrap, database, user CRUD or server-side business persistence.
- Production relay requires its server-side access gate to start, but a static secret must not be embedded in the public iOS binary.
- App Attest or an equivalent short-lived device/user authorization design, replay protection, per-device/IP rate limits, daily/monthly budget circuit breakers and log-redaction verification must be complete before public release.
- Verify provider privacy terms and the user consent copy for sending selected context to DeepSeek.
- Availability, rollback and cold-start expectations must be explicit; scale-to-zero is a product tradeoff.

Do not weaken production startup or client fail-closed checks to make an incomplete environment run. Report the unmet gate.

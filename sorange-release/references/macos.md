# macOS 公司签名、公证与升级验收

适用于本机 mac-arm64/mac-x64 正式包。先核对当前仓库 `docs/local-desktop-release.md`、`docs/features/2026-08-10-managed-local-apple-signing.md`，以及 `apps/desktop/src/appHost/temporaryAppleCredentialKeychain.ts` 和实际本机打包所有者。文件位置变化时用 rg 定位，不搬用上一轮缓存脚本或已过期凭证。

## 公司凭证链路

优先使用总控“本机打包”及现有 Desktop Host。需要自动化现有能力时，查看 Cloud Client 的 issue/consume/complete signing lease 方法及 `withTemporaryAppleCredentials`、`managedPackagingEnvironment`，复用它们，不重新实现一套凭证管理器。

租约绑定 `releaseId / target / machineId`，短期有效且领取一次。访问令牌、租约令牌、P12/P8 和密码只在进程内或专用 0600 临时文件，不能出现在 shell 参数、日志、Git 或交付报告。完成/失败均提交租约结果，finally 恢复 Keychain 搜索列表并删除临时凭证。记录本机初始状态，清理后与之比较。

正式签名使用临时 Keychain 中 Developer ID 身份的完整指纹，验证与原稳定公司身份/Team 一致，不按同名证书显示名随意选择。签名 Artifact 中原生文件时仅改经校验的暂存副本并重算清单，保留原不可变 Artifact。

以下是当前低层入口；通常由本机打包所有者调用，不直接跳过其预检：

```bash
SORANGE_DSH_ARTIFACT_DIR=<artifact> SORANGE_DESKTOP_RELEASE_ROOT=<release-directory> SORANGE_DESKTOP_TARGET_ARCH=<arm64-or-x64> RELEASE_CHANNEL=stable node apps/desktop/scripts/package-macos.mjs
SORANGE_DSH_ARTIFACT_DIR=<artifact> SORANGE_DESKTOP_RELEASE_ROOT=<release-directory> SORANGE_DESKTOP_TARGET_ARCH=<arm64-or-x64> RELEASE_CHANNEL=stable SORANGE_NOTARIZE=1 node apps/desktop/scripts/create-macos-dmg.mjs
```

凭证环境来自公司租约的 managedPackagingEnvironment，而非要求用户手工填写秘密。确认每次进程都显式传入同一 release root、Artifact 和版本环境；清除不适用于正式包的 Debug、dev identity、smoke 等开关。需要 bundled Chromium 时选择完整且架构匹配的 App，不以不完整浏览器目录放行。

正常公司签名不可用时不要静默换成个人身份或 ad-hoc。仓库的个人 GitHub 本机 fallback 仅在本轮用户授权、现有发布负责人凭证可用且身份保持时作为应急入口；它不是公司链路的自动替代。

## 公证等待与网络恢复

提交前保存 DMG 的 SHA、名称、大小和 sourceCommit，提交后立即保存 submission ID 与 `.notary.json`。查看仓库 `apps/desktop/scripts/notarization-session.mjs`；匹配状态和文件摘要后，续查同一 submission。In Progress 是处理中，传输超时或 5xx 不是 Apple 拒绝。不重新签名/构建/上传相同版本来重试等待。

遵循仓库有上限的公证等待和重试策略。超过等待预算时保存恢复状态、释放临时凭证；后续重新获得合法凭证仅续查原 submission。终态 Invalid/Rejected 时读取去密公证日志定位问题；修正后建立新的构建身份，不覆盖已公开版本。

先用正常 notarytool/本机入口。若确认该入口在当前网络持续无法上传，而已有可用公司 API 凭证，可使用本轮经审核的 Apple Notary API 恢复方式：

1. 从临时 P8 在内存生成短期 ES256 JWT（Key ID / Issuer ID，aud=appstoreconnect-v1），只向 Apple 发送。
2. `POST https://appstoreconnect.apple.com/notary/v2/submissions` 传 submissionName、上传前 SHA。保存返回的 data.id；短期 S3 凭证只传给上传进程的 stdin/内存，不输出完整响应。
3. 将精确 DMG 传至 Apple 返回的上传位置，确认上传完成，再 GET `/submissions/{id}` 轮询。未确认上传完成时不能把状态当作已经进入分析。
4. Accepted 后 GET `/submissions/{id}/logs` 并下载日志，核对 status、jobId 和上传前 SHA；记录 issues，不泄露临时签名下载链接或凭证。

采用该恢复路径前检查当前仓库是否已有维护的等价入口。不要把上轮缓存中的 S3 helper、代理地址或一次性 API 响应当作永久工具。若网络/凭证仍不可用，保留现场并说明缺项，不绕过公证。

## 签署票据及验包

Accepted 后 staple，再执行：

```bash
xcrun stapler staple <dmg>
xcrun stapler validate <dmg>
codesign --verify --strict <dmg>
spctl -a -t open --context context:primary-signature -v <dmg>
hdiutil verify <dmg>
```

临时 timestamp/stapler 网络失败使用仓库已有 `macos-codesign-retry.mjs` / `macos-stapler-retry.mjs`，不无限重试签名失败。**staple 会改变 DMG 字节**：上述完成后重算最终 SHA-256 和大小，上传、验收声明和推荐均使用最终摘要，Apple 日志仍按上传前摘要核对。

只读挂载 DMG 后校验内含 App：

- Info.plist 的 CFBundleShortVersionString、CFBundleVersion 和嵌入 package.json 对应选定版本；包内 sorangeReleaseChannel 正确。
- `codesign --verify --deep --strict`、`spctl --assess --type execute` 通过；Developer ID 和 Team 与本轮预期一致。
- 固定运行时完整清单和本轮修复代码/资源确实入包。

完成后卸载卷。不要原地修改已签名 Info.plist 或资源同步版本。

## 下载后的独立升级验收

重新下载上传的同一安装包并验 SHA 后，将稳定公司签名旧包复制到本轮独立目录；以独立用户数据根运行，随后用新包替换这一测试 App。需要覆盖日用 App 的测试，必须已有明确安装授权并保留恢复路径。

现有 `SORANGE_DESKTOP_USER_DATA_DIR` 覆盖只在允许的 smoke/development 边界生效，正常 App 启动不能假定接受它。未生效可能因单实例锁静默退出；退出 0 不等于启动验收通过。用日志检查实际 userDataPath 和 uid。

在独立用户数据根中放置现有真实 session 时限制权限，并确认未启用 mock/local identity bypass。先用旧版启动产生实际工作区状态，记录待保持数据（原绑定、已有历史或与修复相关状态），再升级。官方 packaged smoke 示例：

```bash
SORANGE_DESKTOP_PACKAGED_EXECUTABLE=<isolated-app>/Contents/MacOS/SOrange SORANGE_DESKTOP_USER_DATA_DIR=<isolated-user-data> SORANGE_DESKTOP_SMOKE_TIMEOUT_MS=240000 node apps/desktop/scripts/smoke-packaged.mjs
```

该脚本允许用户数据根、使用临时回调端口并校验实际渲染结果。记录退出码、原 UID、工作台呈现和数据比较结果；单纯 marker 不能证明聊天迁移，空历史导入不能证明旧会话恢复。新增隔离 smoke 不能替代修复相关的真实原生业务操作。

验证后仅删除本轮独立目录的克隆 session、测试用户数据及 App；必要时恢复只读 Artifact 目录的 owner 写权限，确认进程已退出。保留去密日志、比较报告、下载包和 SHA 文件，不能删除原正式/Debug 数据。

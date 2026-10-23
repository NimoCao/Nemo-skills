# 云端上传、发布、推荐与恢复

按当前 `packages/workbench-contracts/src/administrationDelivery.ts`、`apps/server/src/cloud/sorangeCloudClient.ts`、`docs/features/2026-10-05-desktop-update-policy.md` 核对契约。下列为 2026-10-07 成功链路的入口，不包含固定账号、版本、release ID、摘要或策略值。

`D = /api/sorange/super-control/releases/desktop`；实际云端 origin 从本轮配置/真实账号确定，不推断 staging 与 production 相同。使用已有授权管理员 session；令牌只在内存读取，不打印文件内容，不把它写入示例、命令行或交付目录。

## 查询、创建与上传

| 阶段 | 方法/入口 | 校验 |
| --- | --- | --- |
| 状态快照 | GET D | items、channel、当前各平台推荐/最低支持版本、updateStartVersion、policyRevision |
| 创建草稿 | POST D `{version,channel:'stable',targets,releaseNotes}` | 返回 ID；与本轮 commit/内容/平台一致 |
| 上传 | RemoteSorangeCloudClient.uploadSuperControlDesktopReleaseArtifact | 精确 filePath/target/releaseId/fileName/buildRunId；返回 artifact 与 release |
| 保存实际验收 | PATCH D/{id} `{artifactAcceptance:...}` | 当前 release 支持此能力；最终 SHA 与通过验收的包一致 |
| 公开上架 | POST D/{id}/publish | canPublish=true，响应与重读均为 published |
| 推荐 | POST D/policy | 最新 expectedRevision、正确 target、latestReleaseId、合法最低支持版本 |

创建前查找本轮 version/渠道记录；锁定/公开版本不改写版本或内容。多平台只创建用户要求且能实际构建的 targets；不能用单个 ARM 产物满足三平台记录，也不能把用户的多平台要求缩减成单平台。

Cloud Client 已拥有直传、本地流上传和 multipart 回退及相应时限，优先复用。带构建身份的 buildRunId 应真实可追溯（如本地 release/target/commit/最终 SHA），不能冒充 GitHub verificationRunId。使用 callback 上传时，仅在实际受信任构建流程中使用现有 callback 凭证和精确文件匹配；不要取目录里最近修改的旧包。

Node 直接加载 server/dist 可能遇到 workspace 依赖的 extensionless import；在确认本轮模块尚未执行、没有上传的情况下使用仓库已有 `apps/server/node_modules/.bin/tsx` 或维护的打包入口，不为辅助脚本改生产导出。缺少工具时先发现，不将此失败误判为服务器拒绝。

上传后核对目标、包内版本、sizeBytes、SHA 和返回 downloadUrl。只使用服务返回的合法地址；私有草稿 URL 不代表已经上架。若私有下载需要凭证，只向明确授权的服务 origin 发送，跨域/跳转不能携带原服务令牌。下载整个文件验证最终 SHA；公开后另做匿名可用性检查。下载不可用时先解决下载/权限问题，不能伪称完成下载验收。

## SHA 绑定的验收声明

写入声明、上架和推荐前，还必须通过 [发布业务验收规则](acceptance.md)。以下字段只描述包安装能力，不能替代普通账号、相关渠道和线上权限兼容验收；`canPublish/canRecommend` 是必要条件，不是充分条件。

当前 release 的 `supportsArtifactAcceptance` 为 true 且实际完成全部验收后可保存：

```json
{
  "artifactAcceptance": {
    "target": "mac-arm64",
    "sha256": "<final-installer-sha256>",
    "signatureStatus": "valid",
    "installed": true,
    "firstLaunch": true,
    "login": true,
    "upgrade": true
  }
}
```

target 为本轮目标，valid 只能用于真实验签通过的包；Windows 的 unsigned 不能写成 valid。包存在、脚本退出或构建完成不足以声明所有布尔字段。对每个所选平台验证后再保存对应声明；缺能力或 canPublish=false 时读取 blockingReasons，修复真实缺项，不修改服务端门禁或伪造声明。

## 按平台推荐

published、普通账号生产业务复验通过并且服务端可推荐后，重新 GET D 获取**当前** revision 和生效策略，保存 before 快照。确认后端部署身份仍匹配本轮有效验收；发生变化则按影响重验。单平台需要 `channel.supportsTargetPolicies=true`；缺此能力时不能发送 target 指望旧服务忽略，也不能自动改全平台基线。

```json
{
  "target": "mac-arm64",
  "expectedRevision": "<fresh-policy-revision>",
  "latestReleaseId": 123,
  "minimumSupportedVersion": "<current-legal-platform-minimum-or-null>"
}
```

版本 ID、target、最低支持版本按本轮事实替换；清空最低支持时发送 JSON null，不发送字符串 "null"。推荐使用已有原子策略，不串行拼 set-latest 与 force-latest。单平台保存不传 updateStartVersion；该字段属于全渠道范围。保存后比较其他平台有效策略、全局起始门槛和本轮最低支持值。已有强更阈值合法时保持；推荐新版本不能自行提高它，也不能擅自关闭既有强更。

409 时重读并检查并发变更是否与本轮授权冲突。确认独立且仍符合原意时用新 revision 重试一次；再次冲突或目标/阈值被他人改变则保留现场、解释差异并请求协调，不能强行覆盖。不要在没有 revision 时猜值或回退旧接口。

## 公开验证与 Beta 边界

stable 推荐后匿名请求 `/api/sorange/releases/desktop/latest?platform=<darwin-or-win32>&arch=<arm64-or-x64>&version=<client-version>&channel=stable`：

- 推荐版本以下、最低支持版本以上且满足起始门槛的旧版应返回 weak，并指向新包/新版本。
- 当前推荐版本应返回 none。
- 低于 updateStartVersion 的版本应返回 none；没有此门槛时不套用这一断言。
- 存在原强更阈值时额外验证低于阈值但仍在更新范围内的旧版为 force；不能要求所有旧版均 weak。

版本边界使用现有比较契约，不能把补丁号减一当作合法旧版本选择。核对 artifact target、最终 SHA、下载地址和 forceLatest/最低支持语义；匿名 HEAD 200/Content-Length 可辅助确认，HEAD 不支持时用 Range 或实际下载验证，不能把 HEAD 405 当作整包不可用。

Beta placement 使用 `/api/sorange/beta/manage/releases`：上架传 stable sourceReleaseId，Beta 推荐传 placement ID。Beta 复用 stable 源安装包，包内更新渠道仍为 stable，不新打一个 beta 渠道包冒充现有机制。Beta 推荐只改变内测下载中心；stable App 更新需单独授权并完成正式上架/策略操作。私有 Beta URL 不作为匿名公开下载链接。

## 超时、中断与部分成功

发布写操作有独立预算，大包校验可能比普通查询慢；复用现有 Cloud Client timeout，不任意放宽所有请求或无限等待。任一写操作超时/返回未知结果先重读：

- 创建：查本轮 version/渠道和返回 ID，避免重复草稿。
- 构建：查 buildStatus/buildRunId；活动任务不再次提交。
- 上传：查目标 artifact 的最终 SHA/大小；同包已收妥则续验收，其他 SHA 不覆盖。
- 公证：按 saved submission ID 与上传前 SHA 续查，参见 macOS 参考。
- 上架：published 就续推荐，不再次 publish。
- 推荐：目标已生效就做公开验证；尚未生效时读取新 revision，核对未被别人修改后再提交。

遇到签名拒绝、摘要不匹配、安装/登录/数据保留失败、未授权平台/强更变化、403 或相同未知写入结果反复出现，停止该依赖阶段，保留事实与恢复信息并报告缺项。其他独立且已授权的验证可以继续。公开发布已成功而推荐失败时如实报告两阶段，不重复上传或自动下架。

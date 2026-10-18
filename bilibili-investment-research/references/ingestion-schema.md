# 投资动态入库结构

仅在创建或更新原文、结构化条目、索引或时间线时读取本文件。

## 文件建议

- 文字/图文原文：`knowledge/raw/bilibili/<dynamic_id>/source.txt`
- 视频原文或转写：沿用项目的 `bilibili_<BV>/edit/transcripts/` 结构。
- 动态结构化条目：`knowledge/notes/YYYY-MM-DD_bilibili_dynamic_<dynamic_id>.md`
- 视频条目：`knowledge/videos/YYYY-MM-DD_<BV>.md`
- 核验快照：`knowledge/sources/<topic>_snapshot_YYYY-MM-DD.md`
- 组合策略：`knowledge/notes/investment_advice_YYYY-MM-DD.md`

遵循项目已有命名与目录约定；已有条目不因新观点被删除或覆盖。

## 必需元数据

```text
author:
creator_mid:
source_type: dynamic | video | repost
dynamic_id:
bvid:
source_url:
published_at:
edited_at:
captured_at:
time_precision: exact | inferred | unknown
market_data_as_of:
ingested_at:
valid_until:
access_level: public | member | charging
content_status: complete | partial
content_sha256:
raw_snapshot_path:
assets:
```

`published_at` 是排序主键；`ingested_at` 仅用于审计。多期限预测在 claim 级单独记录 `horizon` 和 `valid_until`，不能只依赖来源级有效期。

## 正文结构

1. 作者明确表达的核心观点。
2. 可核验事实：支持、部分支持、证据相反、无法核验。
3. 作者的因果推断和预测，含时间窗、置信度和原文/转写时间戳证据。
4. 作者的操作建议，以及缺失的工具、仓位、止损、止盈或持有期。
5. 对当前账户的影响；账户规则优先。
6. 触发条件、失效条件和主要风险。
7. 与历史观点的关系。
8. 入库结论与下一次复核日。

## 时间线规则

- 内容、链接、作者和精确发布时间完整后，按 `published_at` 倒序写入时间线。
- 元数据缺失或仅凭用户转述时，创建 `pending` 条目，不进入正式时间线。
- 同一帖子后续补图、补字幕或更正时追加修订记录；不要重写成仿佛首次就完整。
- 每次写入前全库检索 `dynamic_id`/BV 号。内容指纹未变化时只更新本次检查记录；指纹变化时新增 revision 和新的原始快照路径，旧快照保持不可变。
- 同一 `dynamic_id`/BV 号只能有一条正式时间线记录；revision 作为该记录的修订历史，不另建重复时间线条目。
- 新观点与旧观点冲突时同时保留，并用 `新增|延续|强化|修正|反转|失效|待验证` 标记关系，解释另写。

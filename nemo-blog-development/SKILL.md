---
name: nemo-blog-development
description: "安装、授权和使用随 Skill 分发的 nemo CLI，跨电脑开发、更新、发布及核验 Nemo 个人博客 nemocao.com。用于博客内容、布局、图片、交互修改与阿里云 OSS 发布排查；保持单文件 HTML。"
---

# Nemo 博客 CLI

这个 Skill 随附 `scripts/cli/` CLI、`scripts/install.py` 安装器与 `assets/workspace/` 博客源文件种子。每台电脑首次安装并导入自己的发布授权，之后使用同一套 `nemo` 命令。安装、迁移、凭据导入或排障时读 [CLI 使用说明](references/cli.md)。不依赖原电脑的用户目录、外置 SDK 或阿里云 CLI 默认凭据。

## 启动与项目定位

- 第一次使用：在本 Skill 目录执行 `python3 scripts/install.py`；Windows 使用 `python scripts/install.py`。依赖由 Skill 自己的 `.venv` 管理；安装器提示命令入口及 PATH 配置，并在缺少项目时初始化默认工作区。
- 需要自选目录时，用 `nemo init <项目目录>` 初始化，再用 `nemo config set-project <项目目录>` 设为默认。已有项目可在安装时传 `--project <项目目录>`，或用 `nemo --project <项目目录> status` 检查，不重新初始化或覆盖。
- 项目选择优先级：`--project` → 环境变量 `NEMO_PROJECT` → 本机保存的默认项目。工作前检查所选项目的 `AGENTS.md`（若存在）与 `nemo status`，避免编辑另一份工作副本。
- `nemo init <项目目录> --from <源文件导出目录>` 可接续另一台电脑的完整内容。内置种子是随版本分发的公开快照；它不会自动同步后来在线上发布的文章。先核对 `nemo status --live`，需要时从最新工作电脑导出并转移源文件。
- 新电脑发布前执行 `nemo auth login`、`nemo doctor --check-auth`。登录是导入 AccessKey，不是阿里云网页 OAuth。凭据由每台电脑单独保管，不随 Skill 或工作区导出。

## 内容与开发

- 源文件是项目的 `content/` Markdown、JSON 与 `blog_cli/theme/` 模板、样式、脚本和内嵌图片。`nemocao.html`、`output/blog-deploy/index.html` 是生成结果，不直接编辑。
- 保留单文件 HTML、内嵌资源、hash 路由及 `#/` 首页入口。保持安静、留白和少量有意义的文字；未经用户要求不顺带重做设计或增加栏目。泽泽是柴犬，刚子是金毛。
- 编辑前备份涉及的源文件；CLI 自动备份位于项目的 `.nemo-backups/`。HTML 与图片可能占据很长的单行，使用解析器或有界片段检查，避免输出完整内嵌图片及庞大 diff。
- 用 `nemo list` 定位 ID。正文走 CLI 或 Markdown/JSON，布局与交互走 `blog_cli/theme/`。新建默认草稿，`--ready` 或 `nemo ready ID` 表示进入下次发布。
- 用 `nemo build` 验证模板、图片引用及内部路由。脚本修改另检查 JavaScript 语法；布局与交互还需检查有关路由及手机布局。浏览器能力不可用时说明视觉核验的实际限制。

```sh
nemo list
nemo new "文章标题" --slug article-id --file /path/to/article.md --ready
nemo note "想法标题" --text "正文" --ready
nemo image /path/to/photo.jpg --name photo.jpg
nemo preview --drafts
nemo build
nemo publish --dry-run
nemo publish
nemo status --live
```

首页文案用 `nemo set`，作品用 `nemo work`；AI 简报用 `nemo ai --source`，目前为手动整理。`nemo image` 输出 `asset:` Markdown，图片内嵌后仍只有一个 HTML。

## 授权与发布边界

- 用户于 2026-10-12 授权：要求把观点、短想法或文章发布、添加、更新到 Nemo 博客时，完成相应修改后直接 `nemo publish` 并核验，无需再次确认。草稿、本地修改或预览按本次要求处理。持续授权只覆盖本次指定的博客内容；安装、打包、迁移 CLI 本身不构成发布新内容的指令。
- 正式账号为 `c715724832-aliyun` / `1475215374036194`；Bucket `nemocao-web`，区域 `oss-cn-hongkong`。Bucket 私有，仅 `index.html` 公共读；正式域名为 `nemocao.com`、`www.nemocao.com`。
- 发布只替换现有 `index.html`，核对账号、区域、ACL，备份原对象，并以 HTTPS GET 核对两个域名完整 SHA256。不修改 DNS、证书、整桶 ACL 或网站配置，不购买附加服务，不使用其他账号的默认凭据。
- 发布会检查工作区保存的线上基线。远端已被其他电脑更新、基线缺失或账号不符时停止；先取得最新源文件并合并本次修改，不重置指纹或绕过冲突检查强行覆盖。
- 同一时刻只从一台电脑发布。基线检查用于发现旧源码，不是分布式锁，不能保证两台电脑同时上传时的原子互斥。
- 如果生成 HTML 有 CLI 之外的修改，先确认差异，把授权范围内的改动合回内容或模板；保留其他任务的未完成修改。
- 凭据不得出现在聊天、Git、内容、导出目录或日志。使用隐藏输入或受控的标准输入导入；不把密钥作为命令参数。系统凭据库不可用时，可由用户选择本机文件存储，并按说明限制文件访问。
- 不上传整个 `output/`、备份或导出目录。证书及私钥不属于博客内容；CLI 不负责续期、创建定时任务或自动采集。

发布失败时区分上传与线上核验：文件可能已上传，用 `nemo status --live` 核对。域名用 GET，私有 Bucket 的 HEAD 403 不代表网站不可访问。核验使用缓存穿透参数；不要通过切换账号、放宽权限或改 DNS 解决错误。

回滚需要用户指定目标版本并授权。先备份现有源文件，再恢复源文件和模板、构建及发布；只有旧 HTML 时，应先将它恢复为可持续构建的源文件，避免下次构建覆盖回滚结果。

## 交付

简要说明具体改动、当前项目与是否已上线核验，附 [正式博客](https://nemocao.com)。安装或迁移任务说明新电脑下一步、授权方式及源文件版本；不把依赖安装成功等同于具备发布权限，也不把上传成功等同于两个域名核验成功。

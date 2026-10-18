---
name: nemo-blog-development
description: "通过本地 nemo CLI 开发、更新、发布和核验 Nemo 个人博客 nemocao.com。用于博客内容、布局、图片、交互修改及阿里云 OSS 部署排查。保持单文件 HTML；不用于其他网站或 Sites/Pages。"
---

# Nemo 博客开发与部署

## 项目与边界

- 先读 `/Users/gangzi/Desktop/Nemo/AGENTS.md`，以它的当前配置为准。工作目录显式设为 `/Users/gangzi/Desktop/Nemo`。
- 内容源为 `content/` 的 Markdown 与 JSON；布局、样式、脚本及内嵌图片源为 `blog_cli/theme/`。`nemocao.html` 是构建结果，发布副本是 `output/blog-deploy/index.html`。保留单文件 HTML、内嵌资源及 hash 路由，不迁移至 Sites/Pages。
- 保持安静、留白、有意义的少量文字；除非用户要求，不顺带重做设计或增加栏目。两只狗为泽泽（柴犬）与刚子（金毛）。
- HTML 的模板和 base64 图片可能在一个很长的行内。用解析器或有界片段检查，避免输出完整 HTML、图片数据和庞大 diff。
- 正式账号 `c715724832-aliyun` / `1475215374036194`；Bucket `nemocao-web`，香港 `oss-cn-hongkong`。不要使用 CLI 默认账号、旧 `nemocao-blog` 或其他 Bucket。
- Bucket 私有，仅 `index.html` 公共读。例行发布只更新该对象，不修改 DNS、证书、整桶 ACL 或网站配置，不购买附加服务。
- 凭据从 macOS 钥匙串读取：service `codex.nemo.aliyun.accesskey`，account `nemo-blog-deployment`。不得打印或写入项目、日志、网页、Git。

## 更新流程

1. 用户已于 2026-10-12 授权：要求把观点、短想法或文章发布、添加、更新到 Nemo 博客时，完成相应内容修改后直接上线，无需再次确认。明确要求草稿、仅本地修改或预览时按该要求处理；这项授权仅覆盖用户本次指定的博客内容。
2. 用 `nemo list` 找到内容 ID；内容修改走 CLI 或相应的 Markdown/JSON，布局修改走 `blog_cli/theme/`。编辑前保留修改文件的备份；CLI 备份在 `.nemo-backups/`。不要直接改生成的 `nemocao.html` 或发布副本。
3. 按需求核对所有相关路由。保留品牌的 `#/` 首页入口。查看小范围 diff 或修改前后摘要，不输出内嵌图片。
4. 用 `nemo build` 验证模板、内嵌图片及内部路由并生成 HTML；脚本修改另检查 JavaScript 语法。布局或交互改动还需通过可用的浏览器控制能力验证相应页面与手机布局；工具不可用时明确报告未完成视觉核验，不声称通过。
5. 对发布、添加、更新到博客的内容请求，按上述持续授权执行 `nemo publish` 并核验线上结果；草稿或本地预览请求交付本地结果。不要重复询问发布确认。

## 工具命令

CLI 已安装为 `/Users/gangzi/.local/bin/nemo`，可从任意工作目录调用；PATH 缺少命令时用绝对路径。按需读取 [CLI 使用说明](/Users/gangzi/Desktop/Nemo/blog_cli/README.md)。

```bash
nemo list
nemo new "文章标题" --slug article-id --file /path/to/article.md
nemo note "想法标题" --text "正文"
nemo edit article-id
nemo ready article-id
nemo preview --drafts
nemo build
nemo publish --dry-run
nemo publish
nemo status --live
```

新增内容默认草稿，`ready` 标为待发布，`publish` 排除草稿。用户要求把所提供的观点或文章发布、添加、更新到博客时，使用 `--ready` 并直接发布，不额外要求确认。首页文案用 `nemo set`，作品用 `nemo work`，图片用 `nemo image`；AI 简报用 `nemo ai --source`，目前是手动整理。

`nemo publish --dry-run` 构建并检查账号、区域、权限及文件差异，不上传。`nemo publish` 复用项目外的官方 SDK 与钥匙串，备份远端旧 HTML，只上传 `index.html`，核对两个域名 HTTPS GET 的完整 SHA256，成功后更新 `.nemo-state.json`。`nemo status --live` 只核对线上内容，不上传。旧 `scripts/publish.py` 保留作历史工具，日常发布使用 CLI，避免两套源文件维护方式混用。

构建若提示 HTML 有外部修改，先核对生成文件与模板的真实差异，把授权范围内的改动同步回内容源或模板再构建；不要直接重置指纹或覆盖其他任务尚未合入的修改。

- 不上传整个 `output` 目录；其中有备份、部署状态等非公开文件。证书和私钥位于项目外，不属于博客资源。
- 正式域名用 **GET** 验证；私有 Bucket 的 HEAD 可能返回 403，不能据此判定网页不可用。缓存为 300 秒，核验使用 `?v=<hash>`；必要时提示用户刷新。
- 核验失败时检查 GET 状态、目标账号和对象 hash。不要自动切换账号、改 DNS 或放宽权限。明确区分上传成功与线上核验成功。
- 回滚需用户授权：先备份现有内容源与模板，恢复指定的已知正常版本并重新构建发布；仅有旧 HTML 备份时需先将其页面与资源合入模板，确保之后的 CLI 构建不会又覆盖回滚结果。
- HTTPS 续期工具在 `/Users/gangzi/.local/share/nemo-deploy/`，需单独按实际证书状态处理，不在普通页面修改中重装证书或创建定时任务。

## 交付

简要说明具体改动、上线是否核验通过，链接到正式网站。遇到部分失败时说明已完成哪一步以及实际阻碍；不要把上传等同于全站可用。

# 安装、授权与跨电脑使用

本目录随 Skill 分发完整 CLI。博客源文件、电脑的安装配置和发布授权分别保存；复制 Skill 不会复制原电脑的 AccessKey。

## 第一次安装

需要 Python 3 和可创建虚拟环境的 Python 安装。在 `nemo-blog-development` 目录执行：

```sh
python3 scripts/install.py
```

Windows 终端使用：

```powershell
python scripts/install.py
```

安装器在 Skill 的 `.venv` 中安装发布依赖，生成 `nemo` 命令入口，并打印 PATH 配置。首次安装且缺少项目时，会以公开种子初始化默认工作区并保存为默认项目。默认项目位于用户数据目录，具体位置以安装输出为准。`--bin-dir <目录>` 可指定入口位置，`--project <目录>` 可同时选择已有项目。安装后应保持整个 Skill 目录的路径不变；移动后重新运行安装器刷新入口。

`--offline` 跳过网络依赖安装，用于已有依赖或仅编辑、构建的环境。离线安装不代表发布依赖齐全，使用 `nemo doctor` 查看实际状态。不要复制另一台电脑的 `.venv`。

## 初始化博客工作区

安装器已创建默认项目时，先直接执行 `nemo status`。需要另选工作目录才执行：

```sh
nemo init /path/to/my-blog
nemo config set-project /path/to/my-blog
nemo status
nemo status --live
```

Windows 路径可写成 `C:\Users\YourName\Documents\NemoBlog`，路径含空格时加引号。工作区应放在 Skill 目录之外，避免更新 Skill 时覆盖内容。

`init` 从 Skill 的 `assets/workspace/` 公开源文件快照创建项目；不覆盖已有目标。CLI 程序位于 Skill 的 `scripts/cli/`，工作区仅保留内容和模板，无需复制 SDK、安装器或运行代码。快照是打包时的版本，可能落后于线上。`status --live` 比较完整 HTML，不下载或合并线上源文件。若报告线上不同，先接收最新源文件，完成合并后再发布。

项目选择优先级为：

1. `nemo --project /path/to/my-blog <命令>`。
2. 环境变量 `NEMO_PROJECT`。
3. `nemo config set-project` 保存的本机默认目录。

从任意目录操作可使用显式项目选项：

```sh
nemo --project /path/to/my-blog list
nemo --project /path/to/my-blog publish --dry-run
```

## 每台电脑首次授权

先在阿里云控制台准备有权访问正式 Bucket 的 AccessKey。在终端执行：

```sh
nemo auth login
nemo auth status --check
nemo doctor --check-auth
```

`login` 通过隐藏输入接收 AccessKey ID 与 Secret；默认使用操作系统凭据库。它不会打开阿里云网页登录，也不会创建新 Bucket 或修改访问策略。系统凭据库不可用时，可显式选择：

```sh
nemo auth login --storage file
```

文件方式将密钥存入本机 CLI 配置区域，不应放进同步盘、项目或 Git；它不是加密凭据库。macOS/Linux 通过文件权限限制访问；Windows 还应使用当前用户私有目录及系统访问权限。优先使用可用的系统凭据库。

自动化可以通过受控标准输入导入 JSON：

```sh
nemo auth login --stdin
```

标准输入对象包含 `access_key_id`、`access_key_secret`。由秘密管理工具直接提供，不把实际值写入命令行参数、shell 历史、聊天或仓库。不要让 Agent 要求用户把密钥粘贴到聊天中。

```sh
nemo auth status
nemo auth logout
```

`status` 不显示密钥；`--check` 才连接阿里云验证身份与访问。`logout` 删除本机 CLI 保存的授权，不撤销阿里云服务端 AccessKey，其他电脑各自保留自己的授权。

发布目标固定为以下现有资源，不使用阿里云 CLI 的默认账号：

| 项目 | 值 |
| --- | --- |
| 账号名 | `c715724832-aliyun` |
| Owner ID | `1475215374036194` |
| Bucket | `nemocao-web` |
| 区域 | `oss-cn-hongkong` |
| 对象 | `index.html` |
| ACL | Bucket `private`，对象 `public-read` |
| 域名 | `https://nemocao.com`、`https://www.nemocao.com` |

首次授权后先运行 `nemo publish --dry-run`。它构建本地内容并检查远端账号、权限、基线和差异，不上传。不要用测试文章或真实发布来验证安装。

## 从原电脑迁移最新源文件

在持有最新内容的电脑执行：

```sh
nemo --project /path/to/current-blog workspace export /path/to/nemo-source-export
```

导出目标必须不存在。导出包含当前源文件及发布基线，不包含本机凭据；它可能包含当前工作区的草稿和未发布修改，应按私人源文件传输，不要直接上传到公开仓库。

通过自己的文件传输方式送到新电脑，然后执行：

```sh
nemo init /path/to/new-blog --from /path/to/nemo-source-export
nemo config set-project /path/to/new-blog
nemo build
nemo status --live
nemo auth login
nemo publish --dry-run
```

工作区导出不是凭据迁移，也不是多电脑自动同步。开始新一轮编辑前，先取得最新源文件；若两台电脑各有修改，先比较并合并内容、模板和元数据，再发布。CLI 的远端基线检查会拒绝用旧版本覆盖其他电脑的更新，没有强制覆盖参数。

同一时刻只从一台电脑执行发布，等待完成后再换电脑。基线及上传前的复查不是分布式锁；[OSS PutObject 不支持 If-Match 等条件写入](https://help.aliyun.com/en/oss/user-guide/0017-00000245)，此 CLI 不保证同时上传的原子互斥，也不会为此额外修改 Bucket 配置。

不要为解除冲突手工修改 `.nemo-state.json` 的发布指纹。公开线上 HTML 可用于核验和应急恢复，但不包含原始 Markdown、草稿及可直接接续的元数据。

## 日常内容命令

```sh
nemo list
nemo list --kind articles
nemo new "文章标题" --slug my-article --file /path/to/article.md --summary "列表简介" --ready
nemo note "想法标题" --text "正文" --ready
nemo work "我的工具" --slug my-tool --text "用途和使用说明" --url "https://example.com" --ready
nemo ai "资讯标题" --text "摘要和看法" --source "https://example.com/news" --ready
nemo edit my-article
nemo update my-article --title "新标题" --summary "新简介"
nemo draft my-article
nemo ready my-article
nemo set greeting "你好呀，我是Nemo"
nemo edit about
nemo image /path/to/photo.jpg --name photo.jpg
nemo preview --drafts
nemo build
nemo publish --dry-run
nemo publish
nemo status --live
```

新建默认草稿；`--ready` 与 `ready` 表示下次发布会纳入。`edit` 使用 `VISUAL` / `EDITOR`，macOS 未设置时使用文本编辑，其他系统可按命令输出打开正文。`preview` 仅本机可见，不生成正式文件、不上传；Ctrl+C 结束。修改后重新启动预览。

图片先用 `image` 导入，再粘贴其输出的 `![说明](asset:图片名)`。支持 PNG、JPEG、GIF、WebP，单张不超过 15 MB。文章列表使用正文第一张图片；无图时保持纯文字。

`work --download` 需要已有的下载网址，CLI 不上传安装包。AI 简报需来源链接，目前为手动整理；现有 AI 页面在 `#/ai/`，无自动采集或定时任务。

## 源文件与发布核验

| 位置 | 用途 |
| --- | --- |
| `content/` | 正文 Markdown、`site.json` 首页文案、`manifest.json` 元数据 |
| `blog_cli/theme/` | 布局、CSS、JavaScript、内嵌图片 |
| `nemocao.html` | 构建结果，不直接修改 |
| `output/blog-deploy/index.html` | 本次单文件发布副本 |
| `.nemo-state.json` | 本地构建及上次成功发布指纹，不存凭据 |
| `.nemo-backups/` | 编辑、构建及线上旧对象备份，不上传 |

`publish` 在上传前核对目标身份、区域、ACL 和当前远端基线，仅更新 `index.html`；先备份旧对象，再核对 OSS 文件和两个正式域名 HTTPS GET 的 SHA256。完整核验成功后记录发布状态。

遇到以下情况按实际原因处理：

- 找不到项目：显式指定 `--project`，检查 `NEMO_PROJECT` 或重新设置默认目录。
- 找不到 `nemo`：按安装器输出配置 PATH，或使用它打印的完整命令入口。
- 发布依赖缺失：重新运行安装器，检查 Python、网络和 `nemo doctor`。
- 未授权或凭据库失败：在当前电脑重新 `auth login`；只在用户选择后使用文件存储。
- 账号、区域或 ACL 不符：核对正确 AccessKey，不改默认账号、Bucket 或 ACL 来绕过。
- 线上已更新或基线缺失：从最新电脑取得源文件并合并，不强制覆盖。
- 生成 HTML 在 CLI 之外变动：先比较并恢复到源文件，不重置指纹后覆盖。
- HTTPS 验证失败：上传可能已经完成，用 `status --live` 核对。用 GET 检查，HEAD 403 不能证明网站不可访问。

证书续期、DNS 管理和付费服务不属于普通发布；不要为完成安装或发布排障扩大到这些操作。

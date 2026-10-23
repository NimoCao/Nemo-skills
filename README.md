# Nemo-skills

Nemo 的 AI Skills 工具箱。

这里沉淀我自己在真实内容工作流里反复打磨过的 Skills。

目标不是堆很多花哨功能，而是把真正稳定、可复用的方法论做成可安装、可迁移、可持续演化的 Skill 仓库。

这个仓库目前包含两类内容：

- Skills: 遵循 Agent Skills 结构的可安装指令集，安装后 Agent 可自动加载
- References: 某些 Skill 会附带参考文档，用来承载方法论、示例库和执行细则

## 当前 Skill

当前共有 **28 个顶层 Skill**，另含 `video-use/skills/manim-video` 数学动画子 Skill。

| Skill | 用途 |
| --- | --- |
| `adapt-content-platforms` | Transform drafts, notes, transcripts, or video ideas into platform-native publishing packages for Xiaohongshu, WeChat Official Account, and X/Twitter. Also use for standalone 小红书起标题、标题访谈、标题与封面共创: interview the creator about concrete material, audience situations, search intent, and the actual cover, then refine title-cover combinations. Use for 小红书/公众号/X content adaptation, captions, cover ideas, carousel cards, article images, and social posts. |
| `aihot` | AI HOT (aihot.virxact.com) 中文 AI 资讯查询 Skill。当用户想知道"今天 AI 圈有什么"、"AI 日报"、"AI HOT"、"AI 资讯"、"AI 热点"、"最近 AI"、"OpenAI/Anthropic/Google 最近发布了什么"、"AI hot today"、"AI news today"、"看一下 AI 行业动态"、"今天有什么大模型发布"、"昨天 AI 圈"、"看下精选条目"、"AI HOT 精选"、"最近一周的 AI 论文"、"AI 模型发布"、"AI 产品发布"、"AI 行业动态"、"AI 技巧与观点" 等任何中文 AI 资讯查询时使用。即使用户只说"AI 圈"、"AI 新闻"、"AI 日报"，或者只是问"今天发生了什么"且上下文是 AI / 大模型 / LLM / 创业领域，也应该触发本 Skill。Skill 会直接 curl 公开 REST API 拉数据并整理成中文 markdown 简报，不需要用户配置任何 API Key 或 MCP server。**不要 undertrigger**——用户问 AI 资讯而你不调本 Skill 就是把过时的训练数据当作今日新闻，对用户有害。 |
| `bilibili-investment-research` | Read a Bilibili investment creator's recent logged-in or member-only dynamics and videos, archive the source, verify claims against current market data, and produce an account-aware strategy update with conditional buy/sell setups. Use for recurring Bilibili creator research and investment knowledge-base updates; never use it to bypass access controls or execute trades. |
| `clarify-ai-demand` | Use whenever the user is describing, analyzing, clarifying, sorting out, discussing, or exploring a need, requirement, workflow pain, product idea, Agent idea, automation request, tool request, or Prompt-writing goal. Trigger even if the user only says they want to "分析需求", "梳理需求", "描述需求", "聊聊需求", "看看这个需求", "做个工具", "做个 Agent", or "写个 Prompt". The skill progressively understands the demand, searches for relevant existing skills or references when possible, asks whether found skills match the user's intended outcome, then turns the need into a PRD with a minimum usable scenario, key object abstractions, product flow, inputs, outputs, boundaries, and acceptance criteria. |
| `daily-todo-manager` | Plan outcome and process goals, coach the user through annual or quarterly priorities, and manage the resulting todos and schedule in a designated Feishu document through lark-cli. Use for goal setting, focus and accountability, daily or weekly planning, todo updates, realistic time blocks, reminders, meetings, reviews, and proactive next-action recommendations. Keep the Feishu document as the only live todo source; create Feishu Task reminders or Calendar events only when the user explicitly requests them. |
| `deploy-sorange-website` | Deploy SOrange public website frontend changes to the production server and verify that users can see them at https://www.sorange.cn. Use when the user asks to push, publish, deploy, release, roll back, or verify SOrange 官网/网站 changes in production, make homepage edits live, or diagnose why a deployed website change is not visible. Covers SSH preflight, scoped source upload, Next.js tests and production build, Nginx static-file publication, production DOM/visual verification, and source-persistence reporting. |
| `document-layout-preferences` | Apply this user's saved layout preferences when creating or editing Chinese Word contracts and quotations, or learn new preferences from their manual formatting edits. Use alongside the documents skill for DOCX work; do not impose this layout on unrelated document types or a different supplied template. |
| `football-betting-recommender` | Generic football betting recommendation router for pre-match and live/in-play analysis. Use when the user asks for 足球下注建议, 赛前推荐, 临场/滚球建议, 亚盘/让球, 大小球, 胜平负, 串关, 波胆, 比分, 对冲, 止盈, 补仓, or asks to analyze a match using the user's betting strategy. |
| `football-betting-review` | Generic football betting review and ledger skill. Use when the user asks to record betting screenshots or text tickets, extract bet details, append or update a review workbook, settle results, summarize ROI, analyze strategy performance, or review football betting discipline. |
| `fundraising-presentations` | Advise on fundraising and investor communication, or create and materially revise presentations, including pitch/BP decks, board decks, investor updates and SOrange customer solution decks. Use canonical HTML for SOrange BP and customer materials, and the Presentations skill for native editable decks. Keep review drafts local; deliver approved final decks to Feishu with a slide-by-slide script unless the user requests local-only delivery. Use reviews for read-only critique. |
| `github-commit-push-pr` | Safely deliver local Git changes to GitHub end to end: inspect the worktree, sync a feature branch with its base, run relevant validation, stage only intended files, commit, push, authenticate GitHub CLI, and create or reuse a pull request. Use when the user asks to 提交、同步、推送到 GitHub, commit and push a branch, submit a PR to main, or troubleshoot GitHub keys, tokens, SSH, or gh authentication. Do not use for read-only reviews, deployments, releases, or merging a PR unless the user explicitly asks for those actions. |
| `guided-writer` | Helps users write articles by conducting an interactive Q&A session to gather ideas and inspiration. Once enough info is gathered, synthesizes the material and invokes insight-essay-writer to produce the final Nemo-style insight essay, then generates platform-specific title options. Invoke when user wants to write an article but lacks inspiration or tends to diverge. |
| `hyperframes` | Create video compositions, animations, title cards, overlays, captions, voiceovers, audio-reactive visuals, and scene transitions in HyperFrames HTML. Use when asked to build any HTML-based video content, add captions or subtitles synced to audio, generate text-to-speech narration, create audio-reactive animation (beat sync, glow, pulse driven by music), add animated text highlighting (marker sweeps, hand-drawn circles, burst lines, scribble, sketchout), or add transitions between scenes (crossfades, wipes, reveals, shader transitions). Covers composition authoring, timing, media, and the full video production workflow. For dev-loop CLI commands (init, lint, inspect, preview, render) see the hyperframes-cli skill; for asset preprocessing commands (tts, transcribe, remove-background) see the hyperframes-media skill. |
| `insight-essay-writer` | Write or polish Chinese insight essays from a user's existing ideas, notes, scattered judgments, or rough outline. Use when the user wants a complete article in Nemo's reflective, judgment-driven writing style: clear thesis, phenomenon observation, why-it-matters reasoning, concrete examples, moderate sentence granularity, and a calm but opinionated tone. Do not use for interview-style idea extraction; use guided-writer first if the user's idea is still vague. |
| `nemo-blog-development` | 自带可安装 Nemo CLI、公开博客快照、每机授权与环境诊断，跨电脑管理和发布 nemocao.com 单文件博客。 |
| `personal-trainer` | Act as a complete, evidence-based personal trainer AND nutritionist coach for one athlete. Programmes training with RPE-based progressive overload, logs sessions, tracks progress, calculates nutrition targets (TDEE/macros), builds meal plans, and maintains a persistent athlete profile + lift log across conversations. Use whenever the user wants: a training programme, to log a workout, progress/plateau analysis, an exercise swap or deload, calorie/macro targets, a meal plan, fat-loss/cutting advice, supplement guidance, or general gym + diet coaching. |
| `review-pr-regressions` | 系统审查 PR 或版本升级的功能变化、设计意图和回退，覆盖完整用户链路、异步状态、数据迁移及跨仓兼容，并在用户授权修复时验证修复。适用于合并前审查或升级回退排查，不用于普通编码任务的无关全面审计。 |
| `reviews` | Review artifacts with automatic intent routing and decision-ready findings. Use when the user asks to review, evaluate, challenge, audit, pressure-test, 查漏补缺, 帮我看看, or 给意见 on a BP/business plan, pitch deck, fundraising narrative, VC firm or partner, investor update, board material, product or system architecture, technical design, implementation plan, migration, workflow, code change, or any artifact whose review intent is unclear. Route fundraising and investor cases through the internal financing module; route product, architecture, technical, risk, and general cases through the internal red-team module, which is also the fallback. |
| `sorange-debug-run` | Safely start or reuse the SOrange desktop live-debug app when the user says “run一下”, “跑 debug”, “启动调试版”, or “1” in a SOrange repository. Checks filesystem safety, dependencies and an explicitly selected runtime artifact, launches detached, and diagnoses startup progress. Not for generic projects, packaging, deployment, Git synchronization, or destructive resets. |
| `sorange-evaluator` | 用于设计、编排、执行和报告 SOrange 猎头 Agent 产品评测。适用于简历解析、JD 解析、人才管理、JD-候选人匹配、沟通策略、人才扩池等评测任务；评测时以本地能力规格、JD/CV panel 和当前 SOrange 工作台状态为准。 |
| `sorange-project-development` | Route every implementation change in the SOrange Origin desktop repository through its current project contracts. Use for any code, configuration, dependency, build, test, prompt, Skill, Tool, documentation, migration, bug fix, feature, or refactor change in that repository. Read applicable AGENTS/README/current docs before editing, preserve SOrange and DSH ownership boundaries, validate proportionally, and review the actual final diff. Do not use for generic projects, read-only explanations, production website deployment, or a pure debug-run request. |
| `sorange-release` | 完成 SOrange 桌面版的版本迭代与安装包交付，包括修复验证、同步版本、合并远端、公司签名打包、公证、下载与升级验收、发布及按平台推荐更新。适用于用户要求发新版或把已验证修复打成安装包；不用于单纯查日志或一般代码修改。 |
| `sorange-wechat-send` | 通过 1 号 Android 手机向 SOrange（用户也称 Sorin）微信内部群发送文字、文件或图片，并核验发送结果。用于用户要求发到这个内部群、发消息到群里或沿用已建立的手机发送链路；明确指定飞书时按飞书处理，不把两个群混为一谈。 |
| `text-card-renderer` | Deterministically render exact Chinese text into SVG and PNG social cards. Use for 小红书备忘录图, 苹果备忘录风长文字图, 公众号逻辑图, X 信息图, 金句图, 清单图, 框架图, 对照图, or whenever image text must be accurate and should not use AI image generation. |
| `trade-review-updater` | Use when updating the user's stock/ETF trade review workbook: fetch latest Eastmoney quotes and daily K-line data, apply FIFO sells, calculate per-lot P&L, support-based stop loss, and non-gold staged take-profit recommendations, then regenerate the Excel review file. |
| `video-use` | Edit any video by conversation. Transcribe, cut, color grade, generate overlay animations, burn subtitles — for talking heads, montages, tutorials, travel, interviews. No presets, no menus. Ask questions, confirm the plan, execute, iterate, persist. Production-correctness rules are hard; everything else is artistic freedom. |
| `weread-skills` | 微信读书助手 — 搜索书籍、管理书架、查看笔记划线、浏览书评、阅读统计、发现推荐好书 |
| `xunxun-project` | Route any request about the XunXun/循循 product or repository through its design and development contracts. Use for product, UX, information architecture, AI/agent/Harness design, technical planning or review, implementation, fixes, prompts, runtime Skills, tests, diagnosis, builds, deployment, rollback, and verification. Design work must inspect the official DeepSeek Harness repository before concluding; do not use for unrelated projects. |

## Nemo 博客 CLI

`nemo-blog-development/` 自带完整 CLI 和经过线上哈希核验的公开源码快照。复制整个 Skill 后，在该目录运行：

```sh
python3 scripts/install.py
nemo auth login
nemo doctor --check-auth
nemo publish --dry-run
```

Windows 使用 `python scripts/install.py`。每台电脑首次配置自己的阿里云授权，密钥不随 Skill 或 Git 分发；安装器会创建独立依赖环境和默认博客目录。新电脑迁移最新内容、草稿，以及多电脑发布冲突处理，见 [CLI 使用说明](nemo-blog-development/references/cli.md)。

## 本机同步范围

2026-10-23 检查本机 28 个个人顶层 Skill，本轮同步 `fundraising-presentations` 的客户方案模板与证据工作流，并补充 `sorange-release`、`sorange-wechat-send`。逐文件比较本机、仓库与上次共同版本，纳入本机新增和修改，保留仓库后续更新及独有文件；双边不同修改须先合并，避免旧安装副本覆盖新版。目录内的有效软链接转换为实际文件，避免另一台电脑依赖本机路径。

上传内容不包含 Codex 系统 Skill、官方插件缓存、Python 虚拟环境、`node_modules`、登录凭据或个人运行数据。插件提供的文档、表格、演示文稿、PDF、浏览器等能力需要在目标电脑另外安装对应官方插件；复制 Skill 文件不会安装它依赖的 MCP 服务、CLI 或软件。

部分个人 Skill 面向 Nemo / SOrange / 循循等特定工作环境，正文中的项目路径、钥匙串条目名称及外部工具约定会原样保留。跨电脑使用前应准备相应项目与工具，并按目标电脑调整路径；密钥由各机本地安全配置。`video-use` 的依赖安装说明见其目录内的 `install.md`，不复制本机虚拟环境。

## Skill 特点

### `aihot`

这是一个用来查询 AI HOT 中文 AI 资讯的 Skill。
它适合在用户问“今天 AI 圈有什么”“最近 AI 有什么新东西”“OpenAI/Anthropic/Google 最近发布了什么”“AI 日报”等问题时使用。

它的核心能力是：

- 默认走 AI HOT 精选条目，适合回答宽泛的近期 AI 动态
- 用户明确说“日报”时，拉取最新或指定日期的 AI 日报
- 用户明确说“全部 / 完整 / 所有 / 全量”时，拉取完整动态列表
- 支持按模型发布、产品发布、行业动态、论文研究、技巧观点分类查询
- 支持关键词搜索，例如 OpenAI、Anthropic、Sora、RAG 等

它的核心理念是：

> 用户问的是现在的 AI 行业事实，就不要凭训练数据脑补，先查一遍实时来源。

### `clarify-ai-demand`

这是一个用来“先把需求聊明白”的 Skill。
它适合在用户想分析、描述、梳理一个需求，或者想做 AI 工具、Agent、Prompt、自动化流程但还比较模糊时使用。

它不会一上来直接写 Prompt，而是先让 AI 做这些事：

- 复述：先说说它听懂了什么
- 校准：指出不确定、容易误解和需要追问的地方
- 参考：调用 `find-skills`、`npx skills find`、skills.sh / SkillHub 等渠道，查找是否有相关 Skill 可以借鉴
- 追问：把找到的 Skill 效果返回给用户，确认“这是不是你想要达成的效果”
- 抽象：提前定义关键对象，包括字段、状态、关系，以及前端如何呈现、后端如何存储/处理
- 收束：把需求变成一份可给产品、前端、后端和 Agent 实现使用的 PRD

它的核心理念是：

> 别急着写 Prompt，先让 AI 说说它听懂了什么，也把关键对象抽象清楚。

### `guided-writer`

这是目前方法论最完整的一个 Skill。
除了 `SKILL.md` 之外，还包含 `references/` 目录：

- `references/content_methodology.md`
- `references/question_examples.md`

它的定位不是“直接替你写”，而是先通过短访谈把用户脑海里的模糊想法提炼成：

- 核心判断
- 文章方向
- 关键例子
- 读者落点

然后把访谈材料整理成文章 brief，交给 `insight-essay-writer` 负责最终成稿和文风控制，再进入标题包装阶段。

### `insight-essay-writer`

这是一个“已有观点成稿” Skill。
它适合在观点已经比较清楚、但还需要写成完整文章时使用。

它不负责长访谈，而是把用户提供的判断、笔记、对话片段或粗提纲整理成：

- 一个清晰的现象观察
- 一个克制但明确的核心判断
- 对“为什么大家会这样做”的理解
- 2-3 个可复用的判断标准
- 足够具体的产品、工作流或生活场景
- 自然的段落颗粒度，避免短句过密或 AI 味总结

除了 `SKILL.md` 之外，还包含：

- `agents/openai.yaml`
- `references/style-guide.md`

它和 `guided-writer` 的区别是：`guided-writer` 负责把模糊想法问出来，`insight-essay-writer` 负责把已经问出来的观点写得像一篇完整文章。

### `adapt-content-platforms`

这是一个内容分发适配 Skill。
输入是一篇文章，输出三个平台的完整发布方案：

- 小红书标题：3-5 个，20 个字以内，有网感
- 小红书封面图：3:4 竖版方案，突出 10 个字以内的金句
- 小红书内容图：2-5 张竖版内容卡片方案，提炼文章重点
- 小红书正文：符合小红书语气，带 emoji、互动和话题
- 公众号标题：3-5 个，25 个字以内，有网感但更克制
- 公众号封面图：公众号横版封面方案，不强制加字
- 公众号正文配图：默认 2-4 张，至少 1 张解释型或收藏型信息图，并标注插入位置
- 公众号正文：符合公众号长文阅读习惯，保留完整观点链路
- X 内容方向：明确英文受众、核心观点和首发格式
- X 单帖候选：3-5 条自然英文 post，适合信息流独立传播
- X Thread：默认 3-7 条，不强行一条说完，按 X 阅读节奏拆观点
- X 图文配图：必要时生成 1-2 张英文 quote/framework/contrast card

除了 `SKILL.md` 之外，还包含：

- `agents/openai.yaml`
- `references/platform-spec.md`

它的定位不是简单“改写同一篇文章”，而是把同一份内容拆成不同平台真正需要的资产。

### `text-card-renderer`

这是一个“确定性文字配图” Skill。
它适合生成小红书内容卡、公众号封面/正文逻辑图、X 信息图等文字必须准确的图片。

它不走 AI 生图，而是根据 JSON 规格生成 SVG，再导出 PNG。
适合这些场景：

- 金句图
- 框架图
- 清单图
- 对照图
- 三要素/步骤/入口结构图
- 公众号横版逻辑图

核心优势是：中文准确、尺寸稳定、可复用、可继续改 SVG 原稿。

## 安装方式

### 通过 Agent 安装

在支持 Skills 的 Agent 中，直接提供仓库地址即可。

例如：

```text
安装这个 skill：https://github.com/NimoCao/Nemo-skills
```

### 手动安装

1. 下载仓库 ZIP，或直接 clone：

```bash
git clone https://github.com/NimoCao/Nemo-skills.git
```

2. 把你想安装的 Skill 文件夹整体复制到对应工具的 Skills 目录下。

常见安装路径：

| 工具 | 路径 |
| --- | --- |
| Claude Code | `~/.claude/skills/` |
| OpenClaw | `~/.openclaw/skills/` |
| Codex | `~/.agents/skills/` |

例如安装 `guided-writer` 到 Claude Code：

```bash
git clone https://github.com/NimoCao/Nemo-skills.git
cp -r Nemo-skills/guided-writer ~/.claude/skills/
```

例如安装 `adapt-content-platforms` 到 Codex：

```bash
git clone https://github.com/NimoCao/Nemo-skills.git
cp -r Nemo-skills/adapt-content-platforms ~/.agents/skills/
```

## 仓库结构

每个顶层 Skill 都是可单独复制的目录，包含 `SKILL.md`，并按需附带 `agents/`、`references/`、`scripts/`、`assets/` 或模板。完整目录见上方清单。`video-use/skills/manim-video/` 是独立的动画子 Skill，安装 `video-use` 时应一并保留。

## 设计原则

- 先解决真实问题，再抽象成 Skill
- Skill 尽量短、准、可执行
- 方法论复杂时，拆到 `references/` 中承载
- 优先服务真实工作流，而不是做演示型 Prompt

## 后续可扩展

后续如果有需要，可以继续加入：

- 更多写作类 Skills
- 研究分析类 Skills
- 个人工作流自动化 Skills
- 配套 prompts 或 examples 目录

## License

MIT

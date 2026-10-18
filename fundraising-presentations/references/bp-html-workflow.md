# SOrange BP HTML Workflow

把一份完整 HTML 作为 BP 的唯一事实源。HTML 以外的 PNG、PDF、PPTX 都是可重建的派生物，不能反向成为编辑源。

## 不可破坏的约束

1. 在第一次视觉制作或旧版本修改前，先定位或建立唯一的 canonical HTML。
2. 每页必须是同一 HTML 中的一个 `.bp-slide`，带唯一 `data-slide-id`，画布固定为 1600×900。
3. 所有文字、数据、布局、颜色、图表和资源引用都在 HTML/CSS 或其本地资产中维护。
4. 逐页图片只能通过本 Skill 的浏览器渲染脚本从这份 HTML 截取；禁止直接画 PNG、修改导出图，或另走一条 SVG/MJS→PNG 路径。
5. 修改任何页面时先改 HTML，再增量重渲染。未变页面的源指纹和 PNG 哈希应保持不变。
6. PPTX/PDF 只能在 HTML 校验和逐页 PNG 通过后生成；不得在 PPTX/PDF 中继续做视觉修补。
7. 如果旧 BP 没有 HTML，先恢复 canonical HTML，再做版本改动。恢复规则见 [legacy-recovery.md](legacy-recovery.md)。
8. 标准模板和历史迁移是两条不同路径：新 BP 或实质改版不得从 V14 migration HTML、旧整页 SVG、PNG 或 PPTX 页面复制视觉；它们只能作为参考或 legacy evidence。

## SOrange 标准模板

新建或实质改版 SOrange BP 时，唯一标准资源是 [../assets/html-template/bp-deck-template.html](../assets/html-template/bp-deck-template.html)。它把当前 BP 视觉固化为纯 HTML/CSS，并只提供四种页型：

- `hero`：封面、章节页、结尾收束；
- `grid`：指标、商业模式、团队、客户、融资用途；
- `split`：左右比较、判断 + 产品截图、组织 + 成员；
- `canvas`：流程、时间线、架构、表格、竞争格局。

制作前先读 [template-layouts.md](template-layouts.md)，为每页选择一种 `data-layout`，再复制该页型的完整 section。模板本体只允许一张随 Skill 分发的本地官方 Logo：`<img data-role="brand-mark">`；除此之外禁止 `<img>`、`<svg>`、`<canvas>` 和远程资源。所有标题、正文、数字、卡片、线条、流程和装饰都由 HTML/CSS 构成。

脚手架会把官方 Logo 自动复制到新项目的 `assets/sorange-cover-mark.png`。局部产品截图、人物照或其他真实证据资产可以进入生成后页面的 `data-slot="visual"`，并标记 `data-role="evidence"`；它们不得覆盖整页，也不得承载标题、正文、数据和整体版式。不得创建第五种临时母版；内容放不下时换页型、缩短文案或拆页。

## 职责边界

- 新写或重构融资叙事时，先读 [fundraising-narrative.md](fundraising-narrative.md)，确定 earned secret、why now、证据、扩张路径和 ask；已批准的故事只做制作时不要擅自重写。
- 只读评审交给 review 类能力，不启动本制作流程。
- 需要 PPTX 时，使用演示文稿工作流把已验证 PNG 全页装入；视觉源仍然是 HTML。
- 需要飞书交付时，完成本地 PPTX 后再读 [feishu-delivery.md](feishu-delivery.md)。

## 项目文件契约

默认在用户指定目录或当前 BP 目录建立：

```text
bp-version/
|-- deck.html                 canonical source of truth
|-- assets/                   local images, fonts, logos, screenshots
|-- renders/
|   |-- slide-01.png
|   |-- slide-02.png
|   |-- contact-sheet.png
|   `-- render-manifest.json
`-- build/                    optional PPTX/PDF and temporary packaging files
```

保留用户已有命名。不要为方便而移动或覆盖历史版本；新版本放入独立目录。

## 工作流

### 1. 明确叙事与视觉来源

- 推断受众、融资阶段、演示目的和核心结论。
- 用一句话写清 communication job：到结尾，哪类投资人应因为什么证据相信或决定什么。
- 现有 PPTX/HTML/图片被指定为模板时，先逐页检查并记录可复用的版式、字体、设计 token、页码和品牌 chrome。
- 新增事实与外部素材保留来源；不要把未经验证的公司口径写成外部事实。

### 2. 建立 canonical HTML

新建 deck 时，先复制模板：

```bash
"$RUNTIME_NODE" <skill-dir>/scripts/new-bp-deck.mjs \
  --out /absolute/path/deck.html \
  --title "Company Investor BP" \
  --layouts hero,canvas,grid,split
```

`--layouts` 可重复使用同一页型，并决定初始页序。完整 DOM、资源和备注约定见 [html-contract.md](html-contract.md)。

对旧版本恢复时，才可以把已有 SVG 内联进 `.bp-slide` 作为保真桥梁；必须隔离重复 SVG ID。只有无法重建的局部才允许临时 raster bridge，并用 `data-recovery-mode="raster-bridge"` 标记。恢复页不得回流为标准模板资源。

### 3. 只在 HTML 中制作

- 共用 token 放在 `:root`；共用页面 chrome 只定义一次。
- 同一信息只维护一份，不在 HTML 与导出脚本中各写一份。
- 标准制作模式只使用语义 HTML/CSS 搭建页面结构、图表和装饰；禁止导入承载整页文字与版式的 SVG。确需复杂局部视觉时，只能放进 `visual` 槽位且不能成为第二排版源。
- 每页一个叙事任务和一个主结论。标题换行、密度或层级有问题时改文案或布局，不以缩小到不可读字号解决。
- 图片可以是 AI 或实拍资产；文字、数据、图表、数字和版式必须确定性渲染。
- speaker notes 和 `[Sources]` 放在该页的隐藏 `<aside class="speaker-notes">` 中。

### 4. 校验并渲染

先调用 `load_workspace_dependencies`，将返回的绝对路径设置为 `RUNTIME_NODE`、`RUNTIME_NODE_MODULES`、`RUNTIME_BIN_DIR`。然后运行：

```bash
RUNTIME_NODE_MODULES="$RUNTIME_NODE_MODULES" \
"$RUNTIME_NODE" <skill-dir>/scripts/render-html-deck.mjs \
  --input /absolute/path/deck.html \
  --out /absolute/path/renders
```

渲染器会：

- 通过本地 `127.0.0.1` 静态服务器打开 HTML；
- 默认阻止远程网络资源；
- 等待 `window.__BP_READY__`、字体和图片；
- 检查 slide ID、1600×900 画布、缺失资源和语义元素溢出；最低字号由 `qa-gates.md` 的视觉复核门禁检查；
- 按页面源指纹增量渲染；
- 生成逐页 PNG、contact sheet 和带 SHA-256 的 manifest。

任何硬检查失败时，回到 HTML 修复；不要绕过检查或直接改图片。详细门禁见 [qa-gates.md](qa-gates.md)。

### 5. 视觉复核

1. 查看 contact sheet，检查故事节奏、标题层级、页面轮廓变化和整体一致性。
2. 逐页以原尺寸检查每张 PNG，不以 contact sheet 代替逐页检查。
3. 核对文字裁切、意外换行、元素遮挡、图片清晰度、页码、数据和来源。
4. 现有模板改版时，将每页与参考渲染并排比较，记录有意偏差。
5. 改动后只重渲染受影响页面；最后再次运行全量 QA。

### 6. 下游交付

- 交付 canonical `deck.html`、逐页 PNG、contact sheet 和 manifest。
- 用户要求 PPTX/PDF 时再生成，并把它们视为派生物。
- 交付时明确 HTML 是今后唯一编辑入口；列出每页使用的四类标准页型，并说明任何 legacy/raster bridge 页面。

## 停止条件

- 找不到用户指定的源文件或模板，且合理检索后仍无法确定版本。
- 缺失关键品牌资产、数字口径或用户必须决定的叙事取舍。
- 本机没有可用浏览器或 bundled Node 模块，无法完成确定性渲染。
- 无法在不伪造内容的前提下恢复旧页面。

遇到这些情况时报告准确缺口；不要静默换模板、猜数据或交付未经渲染验证的 deck。

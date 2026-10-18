# SOrange BP 标准 HTML 页型

本文件只用于新建或实质改版 SOrange BP。标准资源是：

```text
assets/html-template/bp-deck-template.html
```

它来自当前 SOrange BP 视觉系统，而不是旧暖色销售模板：黑色网格背景、荧光绿主色、蓝/橙/紫语义色、顶部章节标识、底部 `SORANGE.AI` 与页码。模板只包含一张本地官方 Logo：`assets/sorange-cover-mark.png`，以 `<img data-role="brand-mark">` 放进封面视觉槽；除此之外不含图片、SVG、Canvas、data URI 或远程资源，四种可见页型全部由语义 HTML 与 CSS 构成。

## 选择顺序

先写出每页的唯一叙事任务，再把它映射为下列四种页型之一。不要先自由排版，再给页面补一个布局名称。

```text
叙事页序 → hero / grid / split / canvas → 复制对应 section → 填充槽位 → 渲染
```

若内容不适合任何页型，优先拆页、缩短文案或重新定义主结论；不要创建第五种临时母版。

## 共同契约

每页必须保留：

```html
<section
  class="bp-slide bp-layout"
  data-slide-id="slide-01"
  data-layout="hero|grid|split|canvas"
  data-template-id="sorange-bp-standard"
  data-template-version="1"
>
```

可填充区域用 `data-slot` 标记：

- `eyebrow`：章节编号和英文标签；
- `title`：该页可直接说出口的主结论；
- `subtitle`：荧光绿的一句解释或证据口径；
- `body`：主要信息结构；
- `visual`：局部产品截图、人物照或由 HTML/CSS 构成的图表/结构；
- `footer`：`SORANGE.AI` 与页码。

克隆整页 section 后只改内容和必要的布局修饰类，不复制一套新 CSS。

## 1. `hero`

用于：

- 封面；
- 章节开场；
- 最终愿景或融资收束。

结构：一条短眉题、1–2 行大标题、官方 SOrange Logo；必要时可补一句短副标题。保持低密度，不叠加指标卡、流程或表格。

边界：

- 标题最多两行；
- 正文最多一句；
- 右侧品牌视觉可以替换成局部人物或产品图，但不能放整页截图。

## 2. `grid`

用于：

- 三个关键指标；
- 三种商业模式；
- 团队、客户、融资用途；
- 2×2 的问题、能力或场景分组。

默认三栏，允许的修饰类：

```text
bp-grid--3
bp-grid--4
bp-grid--2x2
```

每张卡只保留一个小标签、一个数字或标题和一段解释。卡片数量超过四个，或每张卡出现第二层列表时，换成 `canvas` 或拆页。

卡片组的纵向对齐按内容密度决定：

- 一行 2–4 张、内容较短的指标卡或判断卡，正文容器使用 `.bp-content--center`，让整组在可用舞台内垂直居中；
- 多段说明、2×2 卡片或需要对齐页脚的高密度页面保持默认拉伸，不强制居中；
- “居中”指卡片组在页面正文舞台中的位置，卡片内部文字仍默认左对齐，除非信息语义明确要求数字居中。

## 3. `split`

用于：

- 左右比较；
- 当前状态 / 目标状态；
- 效率付费 / 结果付费；
- 左侧判断、右侧产品截图；
- 团队组织与核心成员。

左、右两区必须有明确关系，不要把两个无关主题硬塞在一页。业务图片只允许进入 `data-slot="visual"` 的局部区域；图片不得覆盖页眉、标题、页脚或整张画布。

## 4. `canvas`

用于：

- 流程、路线图、飞轮；
- 架构、竞争格局；
- 表格、结构化行列表；
- 多阶段计划和层级关系。

`canvas` 不是自由画板。优先复用模板中的：

- `.bp-timeline` / `.bp-stage`：阶段与路线图；
- `.bp-rail`：表格、步骤、能力清单；
- `.bp-grid`：需要明确对齐的节点集合。

连线、框、标签和数据应由 HTML/CSS 构成。复杂结构若需要大段说明，拆成一页结论和一页证据。

## V14 到四页型的映射示例

该映射用于说明选择逻辑，不允许直接复制 V14 的 SVG 或 PNG：

```text
01 hero
02 canvas
03 grid
04 canvas
05 grid
06 canvas
07 canvas
08 split
09 grid
10 canvas
11 canvas
12 split
13 grid
```

## 图像与旧版迁移边界

- 标准模板资源只允许官方封面 Logo 图片，并必须带 `data-role="brand-mark"`；不得含其他图片、SVG 或 Canvas。
- 新 deck 可在 `split` 或 `canvas` 的局部 `visual` 槽位使用真实产品截图、人物照或品牌资产，并标记 `data-role="evidence"`。
- 图片只能提供证据或视觉内容，不能承载该页标题、正文、数据和整体版式。
- 旧版整页 SVG/PNG 只能按 `legacy-recovery.md` 进入迁移归档；不得复制进本标准资源，也不得称为模板页型。

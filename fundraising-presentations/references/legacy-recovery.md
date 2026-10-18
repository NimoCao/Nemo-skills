# Legacy BP Recovery

旧 BP 没有完整 HTML 时，恢复工作的目标不是伪造“可编辑源”，而是建立一个能复现最终版本、明确标注恢复债务、以后只从 HTML 前向迭代的 canonical source。

本流程只用于历史版本取证、迁移和归档。任何带 `data-recovery-mode` 的页面、整页 SVG 或整页图片都不能成为 SOrange 标准模板资源，也不能被新 BP 或实质改版复制。新页面必须回到 `assets/html-template/bp-deck-template.html` 的四种标准页型。

## 原则

1. 先确定最终视觉参考，再建立 HTML；不要根据文件名猜哪个版本最终。
2. 能恢复为语义 HTML 的内容优先恢复为 HTML。
3. 能保真迁移的 SVG 可以作为过渡源；必须隔离 SVG ID。
4. 只有无法可靠重建的局部或整页才使用 raster bridge。
5. 所有桥梁都要显式标记，不能把图片桥梁或整页 SVG 称为“完整可编辑 HTML”或“标准模板”。
6. 一旦 canonical HTML 建立，后续版本禁止继续直接修改旧 SVG、PNG、PPTX 或 PDF；需要实质改版时，先映射回标准四页型并重建为语义 HTML/CSS。

## 1. 盘点与锁定参考版本

只读盘点所有候选源和派生物：

- HTML、MJS/JS 生成器、CSS；
- SVG 与其引用的图片；
- 逐页 PNG；
- PPTX 与其中的 media；
- PDF；
- 修改时间、页数、画布尺寸和文件哈希。

建立一张页级对照表：

```text
slide_id | final_reference | candidate_source | visual_match | recovery_mode | open_issues
```

最终参考优先级不是固定的。用户明确指出的最终文件最高；否则同时比较 PPTX、PDF 和逐页渲染，确认页数、顺序和视觉内容。遇到某一页和其他页面来源不同，要按页记录，不要强行假设整套 deck 同源。

## 2. 恢复模式

每页选择并标记一种模式：

### A. `editable-html`

页面主要由语义 HTML/CSS 和本地资产组成，文字、数字、图表可直接修改。

```html
<section class="bp-slide" data-slide-id="slide-04" data-recovery-mode="editable-html">
```

这是目标状态。

### B. `inline-svg-bridge`

旧版有可用 SVG，且它与最终参考一致或可以确定性修复。将 SVG 内联到该页，并标记：

```html
<section class="bp-slide" data-slide-id="slide-04" data-recovery-mode="inline-svg-bridge">
```

内联前必须：

- 删除 XML 声明与外层不兼容标签；
- 把所有 `id` 加页面前缀，例如 `s04-glow`；
- 同步重写 `url(#...)`、`href="#..."`、`xlink:href="#..."` 和 style 中的 ID 引用；
- 确认 SVG 没有文件或网络外链；
- 检查内嵌字体与图片是否可复现；
- 避免页面级 CSS 使用 `svg text` 等宽泛选择器覆盖原 SVG。

SVG 中仍为位图的区域不是可编辑内容，必须在恢复记录中说明。

### C. `raster-bridge`

只有最终 PNG/PDF/PPTX 视觉可用，或局部内容无法在不猜测的情况下重建时，允许临时整页或局部位图桥梁：

```html
<section class="bp-slide" data-slide-id="slide-13" data-recovery-mode="raster-bridge">
  <div class="bp-canvas" data-export-slide>
    <img src="assets/legacy/slide-13-final.png" alt="第 13 页旧版视觉桥梁">
  </div>
</section>
```

要求：

- 图片必须来自已确认的最终参考；
- 使用本地相对路径或 data URI；
- 不把 OCR 推测文字当成已验证公司口径；
- speaker notes 中写明原始文件、页码、哈希和不可编辑区域；
- 交付说明列出所有 raster bridge 页；
- 后续需要修改该页时，先将它重建为 `editable-html`，不能在图片上覆盖新文字。

## 3. 从不同旧源恢复

### 已有 HTML

1. 打开所有候选 HTML，与最终 PDF/PPTX/PNG 逐页比较。
2. 选最接近最终视觉且结构最完整的版本作为起点。
3. 统一到 `.bp-slide[data-slide-id]` 与唯一 `[data-export-slide]`。
4. 把散落样式收敛为 token 和共用组件。
5. 将远程资源落本地，补齐 notes 和 `[Sources]`。
6. 通过硬 QA 后才声明恢复完成。

### 已有 MJS/JS 或 SVG 生成器

生成器可以作为取证材料，但不能继续成为第二事实源：

1. 用固定输入生成一次 SVG/HTML；
2. 与最终视觉逐页比较；
3. 把可用结果迁入 canonical HTML；
4. 隔离 SVG ID 和资产；
5. 将生成器归档为 legacy evidence，不再从它单独导出 PNG。

禁止保留“HTML 一套、MJS→SVG→PNG 另一套”的双渲染链路。

### 只有 PPTX

1. 先渲染 PPTX 为逐页参考图，记录页尺寸和页数。
2. 检查 PPTX 内是可编辑形状、SVG、局部图片还是整页图片。
3. 可确认的文字和结构恢复为 HTML；SVG 按 bridge 规则迁移。
4. 无法可靠恢复的页面使用已确认的逐页参考图做 raster bridge。
5. 不要直接在 PPTX 内修补后再称它为源。

### 只有 PDF

1. 渲染每页为固定分辨率参考图。
2. 尝试提取文字仅用于辅助核对，不把提取结果视为排版源。
3. 能确定的结构重建为 HTML，不能确定的使用 raster bridge。
4. 每页与 PDF 原页并排比较，记录有意差异。

### 只有 PNG/JPEG

图片只能证明视觉结果，不能证明文字、字体或组件结构。默认先建立像素锁定的 raster bridge；除非有可靠文字稿和设计规则，否则不要凭视觉猜测重建数据与文案。

## 4. Canonical HTML 建立步骤

1. 用 `new-bp-deck.mjs` 建立新 HTML，不覆盖任何历史文件。
2. 锁定全局 token、1600×900 画布和共用 chrome。
3. 按最终页序建立稳定 `data-slide-id`。
4. 逐页迁入内容并标记 recovery mode。
5. 为每页补充 speaker notes、`[Sources]` 和旧源路径。
6. 运行结构、资源、几何和视觉 QA。
7. 从这份 HTML 重新生成全套 PNG，与最终参考并排比较。
8. 记录差异、桥梁页和下一步可编辑化清单。

## 5. 验收标准

恢复完成至少满足：

- 页数、页序、标题和关键数字与最终参考一致；
- 每页有唯一稳定 ID 和一个导出节点；
- 全部页面可离线渲染为 1600×900；
- 所有 bridge 页均有显式 `data-recovery-mode`；
- SVG ID 无跨页冲突；
- raster bridge 使用的是已确认最终参考，不是中间草稿；
- canonical HTML 与逐页 PNG 都通过 `qa-gates.md`；
- 交付说明没有把图片桥梁误称为完全可编辑。

## 6. 后续迭代

- 修改 `editable-html` 页：只改 HTML/CSS/本地资产，再重渲染。
- 修改 `inline-svg-bridge` 页：优先把受影响区域升级为语义 HTML；不得回旧生成器另出一张图。
- 修改 `raster-bridge` 页：先重建为 editable HTML，经过比较和 QA 后再替换桥梁。
- 每减少一个 bridge 页，都在 notes 或迁移记录中更新状态。

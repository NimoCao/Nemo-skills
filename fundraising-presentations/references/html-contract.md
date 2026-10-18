# BP HTML Contract

本契约定义 BP 项目的唯一可编辑源、页面 DOM、资源边界和渲染接口。任何 PNG、PDF、PPTX 都必须从满足本契约的完整 HTML 生成。

## 1. 唯一事实源

- 每个 BP 版本只能有一个 canonical HTML，默认名为 `deck.html`。
- 所有可见文字、数字、图表、图片引用、设计 token、布局和页序都在该 HTML 或它引用的本地 `assets/` 中维护。
- `renders/` 与 `build/` 中的文件是派生物。修改请求必须先落到 HTML，再重新渲染；禁止直接改 PNG、PDF 或 PPTX。
- HTML 应能在没有公网连接的情况下完整打开。远程字体、远程图片、远程脚本和远程样式表不属于可复现源。

推荐项目结构：

```text
bp-version/
|-- deck.html
|-- assets/
|   |-- fonts/
|   |-- images/
|   `-- logos/
|-- renders/
|   |-- slide-01.png
|   |-- contact-sheet.png
|   `-- render-manifest.json
`-- build/
    |-- deck.pptx
    `-- deck.pdf
```

## 2. 固定画布与页面 DOM

页面画布固定为 1600×900 CSS px，比例 16:9。每页必须同时满足：

1. 是 `.bp-slide` 元素；
2. 有非空、唯一、稳定的 `data-slide-id`；
3. 自身或恰好一个后代带 `data-export-slide`；
4. 渲染态下页面和导出节点的 bounding box 都精确为 1600×900；
5. 页面或导出节点不得依赖 `transform: scale(...)` 获得目标尺寸。

新建或实质改版 SOrange BP 还必须满足：

1. `data-template-id="sorange-bp-standard"`；
2. `data-template-version="1"`；
3. `data-layout` 只能是 `hero`、`grid`、`split`、`canvas`；
4. 关键区域使用 `data-slot="eyebrow|title|subtitle|body|visual|footer"`；
5. 不得带 `data-recovery-mode`。该属性只属于历史恢复路径。

推荐结构：

```html
<main class="bp-deck" data-deck-title="Company Investor BP">
  <section
    class="bp-slide bp-layout"
    data-slide-id="slide-01"
    data-layout="grid"
    data-template-id="sorange-bp-standard"
    data-template-version="1"
    aria-label="第 1 页"
  >
    <div class="bp-canvas" data-export-slide>
      <header class="bp-header">...</header>
      <div class="bp-content">...</div>
      <footer class="bp-footer">...</footer>
    </div>

    <aside class="speaker-notes" hidden data-export-ignore>
      <p data-speaker-notes>逐字稿或讲述提示。</p>
      <h2>[Sources]</h2>
      <ul data-sources>
        <li>来源名称、日期、页码或原始文件路径。</li>
      </ul>
    </aside>
  </section>
</main>
```

`data-slide-id` 是增量渲染、文件命名和版本比较的主键。修改页序时不要改 ID；只有页面语义被彻底替换时才分配新 ID。推荐使用 `slide-01`、`slide-02` 这种稳定格式。

## 3. 导出边界

- 截图目标是每页唯一的 `[data-export-slide]`；若该属性放在 `.bp-slide` 自身，则页面不能再有第二个导出节点。
- 导航、调试面板、备注和来源槽位必须带 `data-export-ignore`，并在 `render=1` 时隐藏。
- 所有需要导出的内容都必须位于导出节点内部。不要用 fixed 元素跨页面叠加品牌条、页码或水印。
- `.bp-slide` 和导出节点都使用 `overflow: hidden`；故意越界的装饰也必须在画布内部完成。

## 4. 设计 token 与组件

全局设计值只在 `:root` 维护一份。至少定义：

```css
:root {
  --bp-width: 1600px;
  --bp-height: 900px;
  --bp-bg: #050806;
  --bp-surface: #0a110c;
  --bp-ink: #f3f5ef;
  --bp-muted: #8d948d;
  --bp-accent: #c8ff24;
  --bp-font-sans: "PingFang SC", "Microsoft YaHei", Arial, sans-serif;
  --bp-line: #263127;
  --bp-page-x: 80px;
  --bp-grid: 64px;
}
```

通用页面 chrome 和布局组件只定义一次，优先复用：

- `.bp-canvas`：固定画布与背景；
- `.bp-header`、`.bp-content`、`.bp-footer`：页面三段结构；
- `.bp-eyebrow`、`.bp-title`、`.bp-subtitle`：标题层级；
- `.bp-grid`、`.bp-split`、`.bp-stack`：布局；
- `.bp-card`、`.bp-metric`、`.bp-pill`：信息组件；
- `.bp-chart`、`.bp-flow`：确定性图表与流程；
- `.speaker-notes`：不可见讲稿和来源。

不要在每页重新发明颜色、圆角、阴影或标题字号。页面差异通过修饰类和语义组件表达，而不是复制整套 CSS。

## 5. 文字、图表与资源

- 标题、正文、数字和来源优先使用语义 HTML，保证可搜索、可检查、可修改。
- 标准模板资源只允许一张本地官方 Logo `<img data-role="brand-mark">`；禁止其他 `<img>`、任何 `<svg>`、`<canvas>`、data URI 和远程资源。标题、正文、数字、卡片、线条、流程和装饰必须由 HTML/CSS 构成。
- 生成后的标准 deck 可以在局部 `data-slot="visual"` 中使用真实产品截图、人物照或品牌资产，并标记 `data-role="evidence"`；它们不能覆盖整页，也不能承载标题、正文、数据和整体版式。
- 只有历史恢复模式可以使用整页或大面积 inline SVG bridge。每页内联 SVG 的 `id` 必须加页面前缀，并同步重写 `url(#...)`、`href="#..."` 和 `xlink:href`，防止跨页 ID 冲突。
- 标准 deck 的位图、logo 和字体只使用相对路径指向本地 `assets/`；禁止 data URI/base64。data URI 只允许出现在已明确标记的 legacy recovery 文件中。
- 字体必须是系统可确定获得的字体，或经授权的本地 WOFF2。禁止依赖在线字体服务。
- 不得把含有关键文字或数字的整页截图冒充可编辑 HTML。旧版本的临时图片桥梁必须按 `legacy-recovery.md` 标注。
- 来源链接可以作为文本或 `<a href>` 保留，但不得通过 CSS、JS、`img`、`iframe`、`fetch` 等方式在打开页面时请求公网资源。

## 6. Speaker Notes 与 Sources

每页保留一个隐藏的 `aside.speaker-notes`，其中包含：

- 一个 `[data-speaker-notes]` 槽位：该页的叙事任务、逐字稿或转场；
- 一个标题文字为 `[Sources]` 的来源区；
- 一个 `[data-sources]` 列表：公司口径、外部数据、图片、访谈、计算过程或原始文件路径。

没有外部来源时也保留槽位，并写清“公司内部口径，待确认”或“模板示例，请替换”，不要伪造来源。备注必须 `hidden` 或 `display:none`，同时带 `data-export-ignore`。

## 7. 渲染模式与就绪信号

渲染器会使用下列 URL 打开页面：

```text
http://127.0.0.1:<port>/deck.html?render=1
```

HTML 必须在检测到 `render=1` 后：

1. 给根元素设置渲染态标记，例如 `data-render-mode="true"`；
2. 隐藏所有 `[data-export-ignore]`；
3. 禁止 animation、transition、caret 和平滑滚动；
4. 移除预览阴影、页面间距和响应式缩放；
5. 保持页面与导出节点原生 1600×900，不用 transform 缩放。

页面必须暴露 `window.__BP_READY__`。它可以是 Promise，也可以是返回 Promise 的函数。完成条件至少包括：

- DOM 已建立；
- `document.fonts.ready` 已完成；
- 所有图片已加载并成功 decode；
- 浏览器已经过至少两次 `requestAnimationFrame`。

## 8. 预览导航

预览导航只服务人工浏览，不属于导出画面。推荐支持：

- 上一页、下一页按钮；
- 当前页/总页数；
- URL hash 定位；
- `ArrowLeft`、`ArrowRight`、`PageUp`、`PageDown`、`Home`、`End`；
- 点击按钮后将目标页滚动到视口。

导航必须带 `data-export-ignore`，在 `render=1` 和打印时隐藏。不要通过只显示当前页的方式让其他页面从 DOM 或布局中消失，否则逐页渲染与检查会失效。

## 9. 打印

使用固定 16:9 页面：

```css
@page {
  size: 1600px 900px;
  margin: 0;
}

@media print {
  [data-export-ignore] { display: none !important; }
  .bp-deck { display: block; padding: 0; gap: 0; }
  .bp-slide {
    width: 1600px;
    height: 900px;
    margin: 0;
    break-after: page;
    box-shadow: none;
  }
}
```

打印只是派生路径。正式交付 PDF 仍需经过渲染与视觉 QA；浏览器打印成功不能代替逐页 PNG 检查。

## 10. 修改纪律

- 先改 `deck.html` 或它引用的本地资产，再运行 QA 与渲染。
- 不在渲染脚本中维护第二份标题、数据或布局。
- 不把导出的 PNG 再嵌回同一页作为“修复”。
- 每次交付都包含 canonical HTML；以后版本以该 HTML 为起点。
- 旧版本的桥梁页必须保留恢复模式标记，并在交付说明中列出。

# BP HTML Hard QA Gates

以下门禁是阻断条件，不是建议项。任一硬门禁失败时，必须回到 canonical HTML 修复；不得继续生成或交付 PNG、PDF、PPTX，也不得直接修补派生文件。

## Gate 0：源身份与版本

- 已确认本次唯一 canonical HTML 的绝对路径。
- 用户指定版本、最终参考和输出目录已核对，不凭文件名猜版本。
- HTML 不是从过期 PNG/PPTX 临时拼出的未标注副本。
- legacy 页面已按 `legacy-recovery.md` 标记恢复模式。
- 没有第二条 SVG/MJS/PPTX 视觉生成链路与 HTML 并行维护。

失败示例：同一版本同时从 `deck.html` 和 `render-slides.mjs` 生成不同页面。

## Gate 1：静态 HTML 契约

逐项检查：

- 文件可解析，`<html lang="zh-CN">` 或正确语言已声明；
- 至少有一页 `.bp-slide[data-slide-id]`；
- `data-slide-id` 非空、唯一、稳定；
- 每页自身带 `data-export-slide`，或恰好一个后代带该属性；
- 每页有隐藏的 `.speaker-notes[data-export-ignore]`；
- notes 内有 `[data-speaker-notes]` 与 `[data-sources]` 槽位；
- 设计 token 统一定义，不在各页复制整套颜色和字号；
- 导航、调试 UI 与备注均带 `data-export-ignore`。

任何缺页、重复 ID、多个导出节点或可见备注都阻断渲染。

### 标准模板来源专检

新建或实质改版 SOrange BP 还必须同时满足：

- 根文档来自唯一资源 `assets/html-template/bp-deck-template.html`；
- 每页有 `data-template-id="sorange-bp-standard"` 与 `data-template-version="1"`；
- `data-layout` 只能是 `hero`、`grid`、`split`、`canvas`；
- 不得出现 `data-recovery-mode`；
- 母版资源静态扫描中只有一张 `<img data-role="brand-mark">` 官方 Logo，没有其他图片、`<svg>`、`<canvas>`、`<video>`、data URI 或远程资源；
- 生成后的 deck 不得用单一图片、SVG、Canvas 或视频占据整张 1600×900 导出画布。

缺失模板身份、使用第五种页型或把 legacy bridge 混入标准 deck 都是硬失败。

## Gate 2：资产与离线可复现

- 标准 deck 的 HTML、CSS、JS、字体、图片和视频只使用本地相对路径；data URI/base64 仅限已标记 legacy recovery；
- 本地文件真实存在，可读，大小非零；
- 不加载 `http://`、`https://`、协议相对 URL、在线字体、CDN 脚本、iframe 或远程 CSS；
- 页面打开期间没有 `fetch`/XHR/WebSocket 请求公网；
- 所有图片成功加载且 `decode()` 完成；
- 本地字体加载完成，没有静默回退造成版式变化；
- 内联 SVG ID 已按页命名空间化，无重复 ID 和失效的 `url(#...)`。

来源引用可以保留为不自动加载的文字或普通链接，但不得成为页面运行时依赖。

## Gate 3：渲染态与就绪信号

以 `?render=1` 打开 HTML，确认：

- 根元素进入渲染态；
- `[data-export-ignore]` 全部隐藏；
- animation、transition、caret 和平滑滚动全部禁用；
- `window.__BP_READY__` 存在并成功完成；
- fonts、images 和两次 RAF 已等待；
- 页面不依赖当前 hash、点击或鼠标悬停才显示关键内容；
- 任意一页都能独立被渲染器定位和截图。

就绪 Promise reject、超时或仍在动画均为硬失败。

## Gate 4：画布与几何

渲染态下逐页检查：

- `.bp-slide` bounding box 精确为 1600×900；
- 导出节点 bounding box 精确为 1600×900；
- 页面与导出节点没有 transform 缩放；
- 横纵滚动溢出为 0；
- 语义文字、表格、图片和关键图形没有越出导出节点；
- 没有被 `overflow:hidden` 意外裁掉的标题、脚注、图表标签或卡片；
- fixed/sticky 元素没有串到其他页面；
- 文字没有因 fallback font 产生意外换行。

建议最低可读字号：正文 22px、辅助文字 16px、核心标题 48px。若内容放不下，优先改文案、拆页或调整布局；不得静默缩到不可读字号。

## Gate 5：逐页 PNG

每张正式 PNG 必须：

- 来自 canonical HTML 的目标导出节点；
- 尺寸精确为 1600×900，device scale factor 为 1；
- 文件名与 `data-slide-id`/manifest 一致；
- 文件可解码，非空白、非透明空画布；
- 没有预览导航、滚动条、焦点框、鼠标光标或调试 UI；
- 哈希写入 `render-manifest.json`；
- 未变页面的源指纹与 PNG 哈希保持不变。

若增量渲染误改未变页面，先查字体、时间、随机数、动画、网络资源和非确定性脚本，不得接受“每次略有不同”。

## Gate 6：视觉与内容复核

先看 contact sheet，再以原尺寸逐页复核。两者都必须完成。

### Contact sheet

- 页序和总页数正确；
- 只看标题也能复述完整故事；
- 页面轮廓有节奏，不是 13 页同一宫格；
- 颜色、字体、页码和品牌 chrome 一致；
- 重点页有足够视觉权重。

### 原尺寸逐页

- 标题、正文、注释没有裁切或异常换行；
- 卡片、图表、箭头、logo 没有重叠或模糊；
- 每页只有一个主结论；
- 数字、单位、时间范围、币种和同比/环比口径完整；
- 页面文字与 speaker notes 一致；
- 外部事实和图片在 `[Sources]` 中有可追溯来源；
- 模板中的“示例”“待替换”均已清除，除非交付物本身就是模板。

## Gate 7：Legacy 恢复专检

只要存在恢复页，就额外检查：

- 每页有 `data-recovery-mode="editable-html|inline-svg-bridge|raster-bridge"`；
- inline SVG ID 没有跨页冲突；
- raster bridge 的图片来自已确认最终参考；
- notes 记录旧源路径、页码、哈希和不可编辑区域；
- 新文字没有直接覆盖在旧整页图片上；
- 交付说明准确列出仍不可编辑的页面。
- 恢复 HTML 只作为历史迁移归档，不进入标准模板目录，也不作为新 BP 的克隆源。

## Gate 8：下游包装

只有 Gate 0–7 全部通过后才能生成 PPTX/PDF。

- PPTX 每页只装入对应的已验证全页 PNG；
- 页面尺寸为 16:9，图片铺满且不裁切；
- PPTX/PDF 页数、页序与 manifest 一致；
- 下游文件中不得再做视觉修补；
- 抽查首、中、末页，确认包装没有缩放、白边、颜色变化或页序错误；
- 最终交付包含 `deck.html`、本地资产、逐页 PNG、contact sheet 和 manifest。

## 失败处理

发生硬失败时记录：

```text
gate | slide_id | selector_or_asset | expected | actual | fix_in_html | evidence
```

修复必须发生在 HTML/CSS/本地资产中。修复后重新跑受影响页，再跑一次全量门禁。禁止：

- 跳过失败页；
- 关闭溢出或资源检查后直接交付；
- 用图片编辑器补字、擦边或遮挡；
- 在 PPTX 里覆盖一个新文本框；
- 把低分辨率截图放大到 1600×900；
- 用“肉眼看起来没问题”替代程序检查。

## 完成清单

- [ ] canonical HTML 已锁定；
- [ ] 静态契约通过；
- [ ] 离线资产通过；
- [ ] `render=1` 与 `window.__BP_READY__` 通过；
- [ ] 每页和导出节点均为 1600×900；
- [ ] 无语义溢出和不可读文字；
- [ ] 逐页 PNG 与 manifest 通过；
- [ ] contact sheet 已检查；
- [ ] 每页原尺寸已检查；
- [ ] legacy bridge 已披露；
- [ ] 下游 PPTX/PDF 仅从已验证 PNG 生成。

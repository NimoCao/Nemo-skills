# Customer evidence, capability maps and edition stories

Use with `customer-html-workflow.md` when a SOrange sales deck needs product evidence or several audience editions. The 2026-10-22 work established one visual system with different page compositions, rather than separate templates per product.

## Different buyers need different stories

Keep the common brand and reusable compositions. Choose the claim, demonstration, responsibilities and commercial model around the buyer's work. Do not create a second edition by changing only product names and prices.

| Edition | Buyer and purchase logic | Demonstration and commercial emphasis |
| --- | --- | --- |
| Hunter headhunter | Consultant doing assignments and owner managing a headhunting firm | Understand the brief, source and evaluate people, prepare communication, track projects and accumulate shared talent. Explain annual organization seats, individual prepayment, gifts, consumption and optional phones separately. |
| Hunter enterprise | HR/recruitment lead and hiring department buying recruiting delivery | Align hiring requirements, show recommendation evidence, coordinate interviews, Offer and joining. Distinguish Agent work, SOrange delivery-team work and enterprise decisions. Explain stage outputs, collaboration and result fees alongside model use and optional deployment. |
| Meeseeks | Buyer needing an Agent to execute in a real mobile environment | Show the task, phone/account setup, actual execution and inspectable result. Separate execution infrastructure from the recruiting service layered on it. Confirm the current supported scope and current device/credit/token pricing. |

A roughly ten-page sales deck can cover positioning, buyer problem, capability map, task demonstrations, responsibilities/deliverables, pricing, adoption and next action. Adapt to the requested count and available evidence; this is a story guide, not a mandatory slide sequence. Include training and real-task evaluation where they help adoption, without inventing free trials, fixed service hours or delivery guarantees.

## Real product screenshots

- Prefer an existing suitable capture with known provenance, or directly capture the current product through available app/browser tools. Inspect it before placing it. A recreated HTML mockup, website animation, generated image or pricing poster is not a product screenshot.
- Choose a demo/test context or a view that contains no private candidate details, conversations, credentials or account identifiers. Customer-facing material does not need access to personal candidate records merely to show the interface. Do not copy actual screenshots or business data into the public Skill package.
- Preserve the original image bytes. Crop for composition in HTML/CSS, within a bounded `data-slot="visual"` containing an `img[data-role="evidence"]`; do not erase, replace or invent interface text or business results. Keep displayed resolution within the original image's useful resolution.
- Capture a settled screen, without dialogs, spinners or a pointer over the subject. If the only available screen has pending setup, choose a better screen before treating it as the demonstration.
- Record capture date, product/version, origin and image hash in the working deck's provenance record or hidden `[Sources]`. Clarify that example names/counts demonstrate functionality and are not customer/traction claims. Make material release-status or demo-data distinctions visible to the reader.
- Enterprise and headhunter editions may share the Hunter workbench foundation. Do not imply that a shared screen proves a separately deployed enterprise system or a delivered hiring result. Explain the actual enterprise service and configuration scope.
- Let the screenshot demonstrate a concrete task. Use a suitable crop and a few readable value statements; avoid turning every demonstration into an identical three-card page. One title, one subtitle and body content remain the page hierarchy.

The template's `solution-demo` and `solution-screen` styles support a bounded split composition. Image filenames below are placeholders to replace with captured local assets:

```html
<div class="solution-demo">
  <div class="solution-copy">
    <article><h3>岗位要求集中保存</h3><p>职责和已确认的用人标准，成为后续工作的共同依据。</p></article>
    <article><h3>信息继续服务推进</h3><p>围绕同一份项目资料，准备寻访、评估与沟通。</p></article>
  </div>
  <div class="solution-screen" data-slot="visual">
    <img data-role="evidence" src="assets/product-capture.png"
         alt="当前产品的岗位资料界面">
  </div>
</div>
```

`solution-screen` contains the entire image by default. If a crop helps, add page-specific crop positioning based on the inspected image. Do not stretch the interface to fill a different aspect ratio or reuse fixed coordinates from another capture.

## Business capability architecture

Use semantic HTML/CSS to explain the supported business breadth. Prefer the customer's tasks, the operating roles and the retained business assets over an internal stack diagram. A capability map should make the product easier to understand, not imply unsupported automation.

- Headhunter: Agent/work coordination, connected business capabilities, retained talent/company/project context, and authorized execution environments.
- Enterprise: recruitment stages, responsibilities of Agent/delivery team/enterprise, and the shared project/workbench foundation. Distinguish optional phones/deployment from included delivery.
- Verify modules against current website, product plan and actual product/docs. A visible menu supports the existence of an entry, not completion quality or unattended operation. Do not include planned IM integrations, universal system access or invented modules as available features.
- Keep modules concise and readable. The template's six-column example uses 30px module titles, 26px body, two body lines and explicitly allocated rows. Reduce or split content before shrinking type.

The bundled `solution-map` is a reusable body block for `data-layout="canvas"`; it is not a full-slide picture. Adapt labels and module count to verified scope:

```html
<div class="solution-map" data-slot="visual">
  <div class="solution-agent"><h3>Hunter Agent</h3><p>围绕岗位组织工作与上下文</p></div>
  <div class="solution-modules">
    <article><h3>岗位理解</h3><p>岗位资料<br>需求校准</p></article>
    <article><h3>人才寻访</h3><p>寻访方向<br>初筛标准</p></article>
    <article><h3>人选评估</h3><p>匹配依据<br>信息缺口</p></article>
    <article><h3>沟通推荐</h3><p>沟通准备<br>推荐材料</p></article>
    <article><h3>交付推进</h3><p>面试与 Offer<br>入职跟进</p></article>
    <article><h3>团队协作</h3><p>人才积累<br>项目管理</p></article>
  </div>
  <div class="solution-foundations">
    <article><h3>业务资料</h3><p>人才档案　公司信息</p></article>
    <article><h3>项目上下文</h3><p>职位要求　项目记忆</p></article>
    <article><h3>工作能力</h3><p>工作技能　工具与账号</p></article>
  </div>
  <div class="solution-connections"><strong>执行环境</strong><span>浏览器与授权渠道</span><span>Meeseeks 手机（选配）</span></div>
</div>
```

For an enterprise map, reuse the module row for recruiting stages and replace the foundations with role/responsibility columns. Keep the actual service responsibilities and business configuration explicit; avoid presenting manual coordination as an automated integration.

## Checks learned from the production deck

Alongside the existing renderer gates:

- Check text/child rectangles against their immediate module, row and foundation containers. A page can be exactly 1600×900 while an auto-sized grid child overlaps the next row. Use `min-width:0; min-height:0`, adequate row height and concise copy; do not hide overflow to conceal the text.
- Verify each evidence image loads, stays in its bounded visual and is not enlarged beyond useful native resolution. Preserve raw images alongside their provenance.
- Check the contact sheet and every full-size slide. Exercise next/previous, selection and the page counter at desktop and mobile widths, including hashes after replacing page IDs.
- Package PPTX/PDF only from the validated PNGs, with the same order/count and full-slide aspect ratio. Recheck image hashes in the PPTX, notes/sources and representative PDF pages. Keep canonical HTML editable and describe the exported PPTX's actual editability.
- For multiple editions, provide a shared local review page with separate deck/overview/download links and verify those links. Do not publish review iterations to Feishu merely because their source plan is in Feishu.

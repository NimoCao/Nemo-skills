# SOrange Customer HTML Presentations

Use for SOrange external solutions and customer proposals when HTML is the visual source. Preserve the existing canonical HTML → validated PNG → PPTX/PDF workflow and renderer.

## One customer template

The user selected a single unified template on 2026-10-22. Use `assets/customer-html-template/deck.html`; do not offer or restore the previous four-style selection.

- Cover: a full warm-black canvas, following the previous A cover. Never divide the cover into dark and cream halves.
- Interior: switch whole-page backgrounds with `data-theme="dark|light"` according to content. Dark suits chapters, key claims and demonstrations; light suits comparisons, dense information, pricing and rollout. Do not alternate mechanically or create separate style decks.
- Each page has one main title, one subtitle, and necessary body content. Remove English eyebrows, duplicate category labels, decorative product names, corner captions and repetitive footer text.
- Body may contain meaningful headings, steps, figures or lists. Avoid an extra layer of tiny labels repeating what those elements already say.
- Default sizes on 1600×900: title 60px, subtitle 28px, body 28–30px; cover 94px. Keep supporting price units and conditions readable as normal body content. Put sources and speaking guidance in hidden notes.
- Warm black `#19130f`, cream `#fff0dc`, orange `#f4772d`; local official wordmark; restrained dividers and generous spacing. Brand reference: [website](https://www.sorange.cn/).

The one HTML contains 10 reusable page variants. All belong to the existing four structural layouts:

| Variant | Structural layout | Sample background |
| --- | --- | --- |
| cover | hero | dark |
| comparison | split | light |
| capabilities | grid | dark |
| workflow | canvas | light |
| product | split | dark |
| review | grid | light |
| statement | hero | dark |
| pricing | grid | light |
| rollout | canvas | light |
| closing | hero | dark |

The theme can change per page; the table describes the sample, not a mandatory sequence. Select, clone or remove the appropriate sections to make a real deck. Retain stable unique slide IDs and update preview labels, counts and notes. Replace the product visual placeholder with real local evidence when available; never pretend it is an actual product screenshot.

```bash
"$RUNTIME_NODE" <skill-dir>/scripts/new-customer-deck.mjs \
  --out /absolute/path/proposal/deck.html \
  --title "SOrange 客户解决方案"
```

The script copies the single template and local wordmark, and refuses to overwrite an existing deck. Edit the created HTML in place thereafter.

For real product screenshots, business capability maps, and distinct Hunter headhunter/enterprise stories, read [customer-evidence-and-storylines.md](customer-evidence-and-storylines.md). The template includes reusable `solution-*` evidence and architecture styles; they do not add a fifth structural layout or a separate visual template.

## Production and QA

Read `html-contract.md` and `qa-gates.md`. For customer work the permitted source is the bundled customer template and its website-derived tokens; all structural, offline, geometry, source and visual QA requirements remain. Keep compatibility identifiers `sorange-bp-standard` and version `1`, `body[data-sales-style="unified"]`, and a `data-page-variant` and `data-theme` on each section.

Keep the compatibility `eyebrow` and `footer` slots hidden and empty. Their structural presence satisfies the current renderer; it must not force visible small print back into customer pages. Title, subtitle, body and bounded visual slots hold the actual slide content.

Use `scripts/render-html-deck.mjs` without disabling checks. Pages and export nodes are 1600×900; preview zoom is disabled in `render=1`; local assets, hidden notes/sources and `window.__BP_READY__` remain required. Use HTML/CSS for type, flows, tables and layout. Inspect the contact sheet and each original-size PNG; repair only HTML. Requested PPTX/PDF derive from validated PNGs; do not imply native text editability in the resulting PPTX.

## Customer copy and prices

Start from the client's work and purchase decision: problem, task, demonstration, responsibilities, deliverables, adoption/training, pricing and next action. Do not force a fundraising story into customer materials.

Before making a new quotation, re-read current [Sorange 产品全案2026](https://sorange-ai.feishu.cn/docx/Ele5dj2pLohJJexvtWuc4Q4dnBb) and its pricing assets. Sample figures are dated examples, not permanent terms. Website demo customers, profiles and revenue are examples, not evidence.

- Hunter headhunter: distinguish individual prepayment, organization annual fee, added seats, gift credits, consumption and optional phones.
- Hunter enterprise: distinguish token use, optional deployment and result delivery. State the agreed fee base and trigger; do not assume annual salary.
- Meeseeks: distinguish monthly per-device rent, gift credits, extra execution credits and model token fees. Do not multiply gifts across devices or months without confirmed policy.
- Keep necessary conditions readable in normal body content or a dedicated terms page. Do not remove material commercial qualifications merely to simplify the layout.
- Do not invent cases, outcomes, integrations, service availability or support commitments. Keep internal margins, sales targets and pipeline strategy out of external decks.

## Delivery

During template and content review, deliver locally. The entrypoint's existing Feishu finalization and paired PPT/script delivery rules apply when final delivery is requested. Reading a Feishu source does not authorize uploading draft iteration.

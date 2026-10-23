---
name: fundraising-presentations
description: Advise on fundraising and investor communication, or create and materially revise presentations, including pitch/BP decks, board decks, investor updates and SOrange customer solution decks. Use canonical HTML for SOrange BP and customer materials, and the Presentations skill for native editable decks. Keep review drafts local; deliver approved final decks to Feishu with a slide-by-slide script unless the user requests local-only delivery. Use reviews for read-only critique.
metadata:
  short-description: 融资叙事、BP、PPT 与投资人沟通统一工作流
---

# Fundraising & Presentations

Use this as the single workflow entry point for presentation production, fundraising content, and investor communication. Load only the reference needed for the current mode.

## Route the request

### Fundraising narrative or strategy

For pitch structure, earned secret, why now, market size, traction, moat, team, funding ask, or other fundraising-story work, read [references/fundraising-narrative.md](references/fundraising-narrative.md).

- Advice or rewriting alone does not require creating a deck.
- Keep company claims separate from externally verified facts.
- Do not repeat numeric benchmarks or market statistics from the reference in external material unless they are verified for the current task.

### Investor relations and board communication

For investor updates, board materials, investor emails, bad-news communication, pivots, warm introductions, fundraising cadence, or relationship management, read [references/investor-relations.md](references/investor-relations.md).

- Produce only the requested communication artifact.
- A non-deck email, memo, or relationship plan does not trigger presentation production or Feishu deck delivery.

### SOrange fundraising BP

For a new or materially revised SOrange fundraising BP, including its canonical HTML and deterministic slide images, read [references/bp-html-workflow.md](references/bp-html-workflow.md) completely. Use the customer route below for customer solutions and website-style sales templates.

- Use `deck.html` as the single visual source of truth.
- Generate PNG, PDF, and PPTX only as downstream derivatives after HTML validation.
- Use the narrative reference first only when the story itself must be created or materially changed.
- The bundled renderer is specialized for the SOrange standard template and legacy recovery. Do not present it as a general HTML-deck engine for unrelated companies.

### SOrange customer solutions and website-style templates

For SOrange customer-facing solution decks, product proposals, quotations in slides, or an explicit request to replace the old visual style with the current website style, read [references/customer-html-workflow.md](references/customer-html-workflow.md).

- Preserve the canonical HTML → validated slide PNG → PPTX/PDF production model and existing renderer.
- Use the website-derived sales templates for this route. The fundraising BP's black/lime visual and narrative conventions do not constrain customer materials.
- Use the single unified customer template: full warm-black cover, whole-page dark/light variants, and one title, one subtitle, and body content per page. Do not restart four-style selection.
- Re-read current product and pricing sources before filling customer slides; amounts in template samples are dated examples.
- For product demonstrations, business capability maps or multiple audience editions, read [references/customer-evidence-and-storylines.md](references/customer-evidence-and-storylines.md). Use real product evidence, and give each audience its own purchase logic while sharing the visual template.

### Native editable presentation

For a general presentation, an existing PPTX, a board deck, Google Slides work, or any request whose primary requirement is a natively editable deck, use the available `presentations:Presentations` skill as the production engine and follow its complete instructions.

- Preserve native masters, layouts, slide objects, and editability.
- Do not apply the SOrange HTML template, fixed page types, or full-slide PNG packaging to this route.
- When Google Slides requires an unavailable connector, report the exact dependency instead of silently changing the requested format.

### Read-only review

When the user only asks to review, challenge, audit, or give feedback on a BP, deck, investor update, or board material, use the `reviews` skill. Do not start a production or delivery workflow unless the user also asks for changes.

## Choose one visual source of truth

The HTML-first and native-editable routes are mutually exclusive production models:

- **HTML-first:** canonical `deck.html`; slide images and PPTX are derived and visually non-editable.
- **Native-editable:** the presentation object is canonical; its masters, layouts, and slide elements remain editable.

If the user simultaneously requires pixel-identical canonical HTML and fully editable native PPTX, explain that these cannot both be the same visual source and obtain the material choice before producing the deck.

## Feishu delivery post-condition

Treat Feishu as a final-delivery channel, not an iteration channel. While the user is still reviewing, commenting on, or refining a deck, keep all revisions local and do not upload files, import Slides, or update the Feishu script Doc.

Trigger Feishu delivery only after the user explicitly indicates that the deck is final, confirmed, approved, ready to deliver, or should now be synced to Feishu. If that intent is unclear, finish local QA and report that the local draft is ready for review, then wait.

Once this finalization gate is open, read [references/feishu-delivery.md](references/feishu-delivery.md) and deliver the final PPTX plus its slide-by-slide verbatim speaker-script Doc after local QA.

Do not trigger delivery for read-only review, narrative advice without a deck, or investor communication that is not a presentation. Follow an explicit request for local-only delivery or no transcript; do not infer that exception from silence.

## Included BP resources

- `assets/html-template/bp-deck-template.html`
- `assets/html-template/assets/sorange-cover-mark.png`
- `scripts/new-bp-deck.mjs`
- `scripts/render-html-deck.mjs`
- `references/html-contract.md`
- `references/template-layouts.md`
- `references/qa-gates.md`
- `references/legacy-recovery.md`

Keep these resources together with this skill. Do not edit generated slide images as a substitute for updating the canonical source.

---
name: reviews
description: Review artifacts with automatic intent routing and decision-ready findings. Use when the user asks to review, evaluate, challenge, audit, pressure-test, 查漏补缺, 帮我看看, or 给意见 on a BP/business plan, pitch deck, fundraising narrative, VC firm or partner, investor update, board material, product or system architecture, technical design, implementation plan, migration, workflow, code change, or any artifact whose review intent is unclear. Route fundraising and investor cases through the internal financing module; route product, architecture, technical, risk, and general cases through the internal red-team module, which is also the fallback.
---

# Reviews

## Objective

Provide one review entry point with two internal paths:

1. **Financing review:** BP and pitch quality, VC or partner fit, investor communication, and board materials.
2. **Red-team review:** Product, architecture, technical, operational, risk, and general reviews.

Route by the decision the user needs to make, not by a single keyword. Preserve the selected module's standards instead of mixing every framework into a generic checklist.

For code reviews, use the engineering judgment in [Stop That Shit](https://github.com/lennney/stop-that-shit): trace the current responsibility and callers, prefer existing capabilities, and judge defenses by their actual effect. The red-team module applies these ideas to code and Agent autonomy. This reference does not require installing its hooks or adding a new review process.

## Select and load the review module

### Financing review

Select this path when the review concerns raising capital, an investment case, an investor, or investor-facing communication. Read [references/financing-review.md](references/financing-review.md) completely before reviewing.

This includes:

- BP, business plan, pitch deck, fundraising deck, investment memo, or financing narrative
- Investment thesis, why now, market size, business model, traction, moat, team, financials, or funding ask
- A VC firm, fund, partner, investor shortlist, investor fit, portfolio conflict, or term-related relationship concern
- Investor update, board deck, board meeting, bad-news communication, fundraising follow-up, investor ask, or relationship cadence

### Red-team review

Select this path for product design, system architecture, technical design, code, data models, APIs, security, workflows, migrations, launch plans, operating processes, completed implementations, or general risk reviews. Also select it whenever the user explicitly asks to challenge assumptions, find the most fragile point, run a pre-mortem, or verify that implementation matches design.

Read [references/red-team-review.md](references/red-team-review.md) completely before reviewing. Use this path as the default when no specialist route clearly dominates.

### Mixed review

Choose the primary path from the decision at hand:

- “这份 BP 能不能打动投资人？” → financing review
- “这家 VC 是否适合本轮？” → financing review
- “这份股东月报该怎么调整？” → financing review
- “这个融资产品的系统架构靠谱吗？” → red-team review

Add the second path only when it changes the decision materially. For example, use financing review for a BP and add red-team analysis only when the user asks for due diligence, unsupported-claim checking, or an adversarial pressure test. Never run both paths by default.

If a selected module cannot be read, continue with the fallback protocol below and disclose the missing specialization briefly.

## Shared workflow

1. Identify the artifact, decision, audience, maturity or funding stage, and requested depth.
2. Inspect the source artifact rather than relying on a summary. Use the relevant file-format capability to extract or render a PDF, slide deck, document, spreadsheet, or codebase; keep content review governed by this skill.
3. Load the smallest sufficient module set.
4. Separate facts, artifact claims, inferences, and unknowns. Verify time-sensitive external claims when they affect the verdict.
5. Apply the selected module faithfully, including its priorities and stage-specific standards.
6. Self-challenge the top findings: remove generic or speculative points, check whether the artifact already addresses them, and distinguish necessary guarantees from unnecessary mechanisms. Reuse sufficient evidence; do not add another scan, test run, or reviewer without a remaining question.
7. Lead with the decision-relevant verdict, then findings, evidence gaps, and prioritized actions.

When the user asks only for review or diagnosis, do not rewrite the artifact, implement fixes, contact anyone, or mutate external state. Propose changes; execute them only when requested.

## Fallback protocol

When no module is available or the case falls outside the known routes:

1. Build a fact map: **claimed**, **observed or implemented**, **verified**, and **unknown**.
2. Identify the single weakness most likely to invalidate the desired outcome.
3. Test goal fit, assumptions, incentives, ownership, lifecycle, failure recovery, evidence quality, security or compliance, scale, usability, and validation blind spots as relevant.
4. Classify material findings as verified defects, high-confidence risks, structural gaps, operational risks, or missing decisions.
5. Assign P0–P3 only when severity is useful; include confidence when evidence is incomplete.
6. Return the verdict, prioritized findings with evidence and consequence, what may have been missed, what validation does and does not prove, recommended action order, and material unknowns.

Prefer a few consequential findings over a long generic checklist. Never manufacture criticism to make a review appear rigorous.

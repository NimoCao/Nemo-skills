---
name: trade-review-updater
description: "Use when updating the user's stock/ETF trade review workbook: fetch latest Eastmoney quotes and daily K-line data, apply FIFO sells, calculate per-lot P&L, support-based stop loss, and non-gold staged take-profit recommendations, then regenerate the Excel review file."
---

# Trade Review Updater

## What This Does

Updates the trade review workbook for the investment workspace at `/Users/gangzi/Desktop/Nemo/Invest`.

Use this skill when the user asks to:

- 更新交易复盘表、刷新股价、更新止盈止损。
- 计算每笔买入的当前盈亏、已卖出数量、剩余数量。
- 按 FIFO 先买先卖处理卖出。
- 按支撑位止损、按分批规则止盈。

## Quick Run

Run the bundled script from a directory where `@oai/artifact-tool` is resolvable. The existing project already has `outputs/trade_review/node_modules` linked to the Codex runtime.

```bash
cd /Users/gangzi/Desktop/Nemo/Invest/outputs/trade_review
/Users/gangzi/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node /Users/gangzi/.codex/skills/trade-review-updater/scripts/update_trade_review.mjs
```

Output:

```text
/Users/gangzi/Desktop/Nemo/Invest/outputs/trade_review/交易买入复盘表_2026-05.xlsx
```

If updating another workspace, set:

```bash
TRADE_REVIEW_PROJECT_ROOT=/path/to/Invest node /Users/gangzi/.codex/skills/trade-review-updater/scripts/update_trade_review.mjs
```

## Core Rules

The source of truth is in `references/rules.md`. Read it before changing the logic.

Current rules:

- Latest quote source: Eastmoney `push2.eastmoney.com`.
- Daily K-line source: Eastmoney `push2his.eastmoney.com`.
- Per-buy lot accounting.
- Sell allocation: FIFO, oldest lot first.
- Fully sold lots are marked `已清仓` and no longer calculate current gain/loss percentage.
- Stop loss is support-based:
  - Raw support = recent 20 trading day low.
  - Raw stop loss = support * 0.98.
  - Final stop loss only moves up, never down: from the symbol's first open buy date, calculate the 20-day support stop each day and use the highest stop seen since then.
  - If a new low drags the rolling 20-day support lower, do not lower the stop loss.
  - Current price below stop loss triggers `跌破支撑止损`.
- Gold ETF is excluded from staged take-profit.
- Other symbols use staged take-profit:
  - +10%: sell to 20%-25%; script target is 25%.
  - +15%: sell to 40%.
  - 2R: sell to 50%.
  - Tongling Nonferrous above 7 then weakening while still above the +10% profit line: sell to 50%.
  - +25% or higher: sell to 60%-70%; script target is 65%.
  - Drawdown from the recent 20-day stage high by 7%-8%, or a 5/10-day trend-line break, adds a 10%-20% sell suggestion only while the current price is still above the +10% profit line.
  - If a high-level take-profit signal has already fallen back below the +10% profit line, treat it as missed and do not chase-sell; wait for the next wave to retrigger the rules.
  - Suggested sell quantity is rounded down to 100-share board lots and subtracts already-sold quantity plus executed take-profit trigger records.
  - Each buy lot can trigger each profit threshold only once; executed thresholds are tracked in the workbook sheet `止盈触发记录`.

## Validation

After running, inspect at least:

- `标的汇总!A1:U15`
- `买入复盘!A1:AH20`

Scan for formula errors:

```text
#REF!|#DIV/0!|#VALUE!|#NAME?|#N/A
```

Final response should include:

- Workbook link.
- Any support stop-loss triggers.
- Any staged take-profit suggestions.
- Short summary of key P&L state.

Do not present this as investment advice; it is a mechanical execution of the user's stated rules.

#!/usr/bin/env node
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { SpreadsheetFile, Workbook } from "@oai/artifact-tool";

const delegatedProjectRoot = process.env.TRADE_REVIEW_PROJECT_ROOT ?? "/Users/gangzi/Desktop/Nemo/Invest";
const delegatedBuilder = `${delegatedProjectRoot}/outputs/trade_review/build_trade_review.mjs`;
let hasDelegatedBuilder = false;
try {
  await fs.access(delegatedBuilder);
  hasDelegatedBuilder = true;
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
}
if (hasDelegatedBuilder) {
  await import(pathToFileURL(delegatedBuilder).href);
  process.exit(0);
}

const projectRoot = process.env.TRADE_REVIEW_PROJECT_ROOT ?? "/Users/gangzi/Desktop/Nemo/Invest";
const outputDir = `${projectRoot}/outputs/trade_review`;
const execFileAsync = promisify(execFile);
const quoteTime = new Date().toLocaleString("zh-CN", {
  timeZone: "Asia/Shanghai",
  hour12: false,
});
let quoteSource = `东方财富 push2.eastmoney.com，${quoteTime}`;

const eastmoneyHeaders = {
  Referer: "https://quote.eastmoney.com/",
  "User-Agent": "Mozilla/5.0",
};

const sinaSymbolByCode = {
  "000630": "sz000630",
  "601728": "sh601728",
  "518880": "sh518880",
};

const fallbackQuotes = {
  "000630": { name: "铜陵有色", price: 6.49, dayPct: "" },
  "601728": { name: "中国电信", price: 6.11, dayPct: "" },
  "518880": { name: "黄金ETF", price: 9.252, dayPct: "" },
};

const fallbackSupportLevels = {
  "000630": {
    support: 5.90,
    stopLossPrice: 5.782,
    supportDate: "2026-06-08",
    stageHigh: 7.2,
    stageHighDate: "2026-06-03",
    latestClose: 6.49,
    latestDate: "2026-06-05",
    ma5: "",
    ma10: "",
    lookbackDays: 20,
  },
  "601728": {
    support: 5.91,
    stopLossPrice: 5.7918,
    supportDate: "2026-05-27",
    stageHigh: "",
    stageHighDate: "",
    latestClose: 6.11,
    latestDate: "2026-06-05",
    ma5: "",
    ma10: "",
    lookbackDays: 20,
  },
  "518880": {
    support: 9.108,
    stopLossPrice: 8.92584,
    supportDate: "2026-05-28",
    stageHigh: "",
    stageHighDate: "",
    latestClose: 9.252,
    latestDate: "2026-06-05",
    ma5: "",
    ma10: "",
    lookbackDays: 20,
  },
};

const stopLossLockStartByCode = {
  "000630": "2026-04-29",
  "601728": "2026-05-18",
  "518880": "2026-05-18",
};

// Persist already-observed locked stops so a shorter fallback K-line window
// cannot lower a risk limit that has previously moved up.
const historicalStopFloorByCode = {
  "518880": {
    support: 9.004,
    stopLossPrice: 8.82392,
    supportDate: "历史锁定（截至2026-08-04）",
    stopLossLockDate: "2026-08-04",
  },
};

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchJson(url, label) {
  let lastError;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(url, {
        headers: eastmoneyHeaders,
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`${label} request failed: ${response.status} ${response.statusText}`);
      }
      return await response.json();
    } catch (error) {
      lastError = error;
      await delay(300 * attempt);
    } finally {
      clearTimeout(timeout);
    }
  }

  try {
    const { stdout } = await execFileAsync("curl", [
      "-L",
      "--retry",
      "2",
      "--connect-timeout",
      "8",
      "--max-time",
      "20",
      "-sS",
      "-H",
      "Referer: https://quote.eastmoney.com/",
      "-H",
      "User-Agent: Mozilla/5.0",
      url,
    ], { maxBuffer: 10 * 1024 * 1024 });
    return JSON.parse(stdout);
  } catch (error) {
    throw new Error(`${label} request failed after fetch and curl fallback: ${error.message}; original: ${lastError?.message ?? lastError}`);
  }
}

async function fetchSinaText(url, label) {
  try {
    const { stdout } = await execFileAsync("curl", [
      "-L",
      "--connect-timeout",
      "8",
      "--max-time",
      "15",
      "-sS",
      "-H",
      "Referer: https://finance.sina.com.cn",
      url,
    ], { encoding: "buffer", maxBuffer: 10 * 1024 * 1024 });
    return new TextDecoder("gb18030").decode(stdout);
  } catch (error) {
    throw new Error(`${label} request failed: ${error.message}`);
  }
}

async function fetchSinaQuotes() {
  const symbols = Object.values(sinaSymbolByCode).join(",");
  const url = `https://hq.sinajs.cn/list=${symbols}`;
  const text = await fetchSinaText(url, "Sina quote");
  const quotesByCode = {};
  for (const [code, symbol] of Object.entries(sinaSymbolByCode)) {
    const match = text.match(new RegExp(`hq_str_${symbol}="([^"]*)"`));
    if (!match) continue;
    const parts = match[1].split(",");
    const current = Number(parts[3]);
    const previousClose = Number(parts[2]);
    if (!Number.isFinite(current) || current <= 0) continue;
    quotesByCode[code] = {
      name: fallbackQuotes[code]?.name ?? parts[0],
      price: current,
      dayPct: Number.isFinite(previousClose) && previousClose > 0
        ? (current / previousClose - 1) * 100
        : "",
    };
  }
  if (Object.keys(quotesByCode).length === 0) {
    throw new Error("Sina quote response did not contain usable prices");
  }
  return quotesByCode;
}

async function fetchQuotes() {
  const secids = "0.000630,1.601728,1.518880";
  const fields = "f12,f14,f2,f3,f4,f17,f18,f124";
  const url = `https://push2.eastmoney.com/api/qt/ulist.np/get?fltt=2&secids=${secids}&fields=${fields}`;
  try {
    const payload = await fetchJson(url, "Eastmoney quote");
    const rows = payload?.data?.diff ?? [];
    const quotesByCode = {};
    for (const row of rows) {
      if (typeof row.f2 !== "number") continue;
      quotesByCode[row.f12] = {
        name: row.f14,
        price: row.f2,
        dayPct: row.f3,
      };
    }
    return quotesByCode;
  } catch (error) {
    console.warn(`Eastmoney quote fallback: ${error.message}`);
    try {
      const sinaQuotes = await fetchSinaQuotes();
      quoteSource = `新浪 hq.sinajs.cn，${quoteTime}`;
      return sinaQuotes;
    } catch (sinaError) {
      quoteSource = `行情接口失败，使用上次复盘表缓存值，${quoteTime}`;
      console.warn(`Sina quote fallback failed: ${sinaError.message}`);
      return fallbackQuotes;
    }
  }
}

const quotes = await fetchQuotes();

const secidByCode = {
  "000630": "0.000630",
  "601728": "1.601728",
  "518880": "1.518880",
};

async function fetchSinaSupportLevel(code) {
  const symbol = sinaSymbolByCode[code];
  if (!symbol) throw new Error(`No Sina symbol configured for ${code}`);
  const url = `https://quotes.sina.cn/cn/api/jsonp_v2.php/var%20_${symbol}=/CN_MarketDataService.getKLineData?symbol=${symbol}&scale=240&ma=no&datalen=40`;
  const text = await fetchSinaText(url, `Sina kline ${code}`);
  const match = text.match(/=\((\[.*\])\);?/s);
  if (!match) throw new Error(`Sina kline ${code} response did not contain data`);
  const rows = JSON.parse(match[1]).map((row) => ({
    date: row.day,
    open: Number(row.open),
    close: Number(row.close),
    high: Number(row.high),
    low: Number(row.low),
  })).filter((row) => Number.isFinite(row.low) && Number.isFinite(row.close));
  return buildSupportLevelFromRows(code, rows);
}

function getSupportSnapshot(rows, endIndex, lookbackDays = 20) {
  const window = rows.slice(Math.max(0, endIndex - lookbackDays + 1), endIndex + 1);
  const support = Math.min(...window.map((row) => row.low));
  const supportRow = window.find((row) => row.low === support);
  return {
    support,
    stopLossPrice: support * 0.98,
    supportDate: supportRow?.date ?? "",
    snapshotDate: rows[endIndex]?.date ?? "",
    lookbackDays: window.length,
  };
}

function buildSupportLevelFromRows(code, rows) {
  const cleanRows = rows.filter((row) => (
    row.date
    && Number.isFinite(row.low)
    && Number.isFinite(row.high)
    && Number.isFinite(row.close)
  ));
  if (cleanRows.length === 0) throw new Error(`Kline ${code} had no usable rows`);

  const latest = cleanRows.at(-1) ?? {};
  const recent = cleanRows.slice(-20);
  const currentSupport = getSupportSnapshot(cleanRows, cleanRows.length - 1);
  const lockStartDate = stopLossLockStartByCode[code] ?? "";
  let lockedSupport = currentSupport;

  if (lockStartDate) {
    for (let index = 0; index < cleanRows.length; index += 1) {
      if (cleanRows[index].date < lockStartDate) continue;
      const candidate = getSupportSnapshot(cleanRows, index);
      if (candidate.stopLossPrice > lockedSupport.stopLossPrice) {
        lockedSupport = candidate;
      }
    }
  }

  const useLockedStop = lockedSupport.stopLossPrice > currentSupport.stopLossPrice + 1e-9;
  const finalSupport = useLockedStop ? lockedSupport : currentSupport;
  const stageHigh = Math.max(...recent.map((row) => row.high));
  const stageHighRow = recent.find((row) => row.high === stageHigh);
  const averageClose = (items) => items.reduce((sum, row) => sum + row.close, 0) / items.length;
  return {
    support: finalSupport.support,
    stopLossPrice: finalSupport.stopLossPrice,
    supportDate: finalSupport.supportDate,
    rollingSupport: currentSupport.support,
    rollingStopLossPrice: currentSupport.stopLossPrice,
    rollingSupportDate: currentSupport.supportDate,
    stopLossLockStartDate: lockStartDate,
    stopLossLockDate: finalSupport.snapshotDate,
    stopLossMode: useLockedStop ? "只上移锁定" : "当前滚动",
    stageHigh,
    stageHighDate: stageHighRow?.date ?? "",
    latestClose: latest.close ?? "",
    latestDate: latest.date ?? "",
    ma5: cleanRows.length >= 5 ? averageClose(cleanRows.slice(-5)) : "",
    ma10: cleanRows.length >= 10 ? averageClose(cleanRows.slice(-10)) : "",
    lookbackDays: currentSupport.lookbackDays,
  };
}

async function fetchSupportLevels() {
  const result = {};
  for (const [code, secid] of Object.entries(secidByCode)) {
    try {
      const url = `https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=${secid}&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61&klt=101&fqt=1&beg=20250101&end=20500101`;
      const payload = await fetchJson(url, `Eastmoney kline ${code}`);
      const klines = payload?.data?.klines ?? [];
      const rows = klines.map((line) => {
        const parts = line.split(",");
        return {
          date: parts[0],
          open: Number(parts[1]),
          close: Number(parts[2]),
          high: Number(parts[3]),
          low: Number(parts[4]),
        };
      }).filter((row) => Number.isFinite(row.low));
      result[code] = buildSupportLevelFromRows(code, rows);
    } catch (error) {
      console.warn(`Eastmoney kline fallback ${code}: ${error.message}`);
      try {
        result[code] = await fetchSinaSupportLevel(code);
      } catch (sinaError) {
        console.warn(`Sina kline fallback ${code}: ${sinaError.message}`);
        result[code] = fallbackSupportLevels[code] ?? {
          support: "",
          stopLossPrice: "",
          supportDate: "",
          stageHigh: "",
          stageHighDate: "",
          latestClose: "",
          latestDate: "",
          ma5: "",
          ma10: "",
          lookbackDays: 0,
        };
      }
    }
  }

  for (const [code, floor] of Object.entries(historicalStopFloorByCode)) {
    const current = result[code] ?? {};
    if (!Number.isFinite(current.stopLossPrice) || current.stopLossPrice < floor.stopLossPrice) {
      result[code] = {
        ...current,
        ...floor,
        stopLossMode: "历史只上移锁定",
      };
    }
  }
  return result;
}

const supportLevels = await fetchSupportLevels();

const buyRows = [
  ["B000", "2026-04-29 00:00:00", "铜陵有色", "000630", "证券买入", 6.306, 6.306, 7800, "已成", "持仓截图倒推"],
  ["B001", "2026-04-30 13:00:31", "铜陵有色", "000630", "证券买入", 6.140, 6.130, 1500, "已成", "图2"],
  ["B002", "2026-05-15 10:55:55", "铜陵有色", "000630", "证券买入", 6.400, 6.400, 1500, "已成", "图2"],
  ["B003", "2026-05-18 10:05:01", "中国电信", "601728", "证券买入", 6.440, 6.440, 1500, "已成", "图2"],
  ["B004", "2026-05-18 10:05:25", "铜陵有色", "000630", "证券买入", 6.090, 6.090, 8200, "已成", "图2"],
  ["B005", "2026-05-18 10:06:27", "黄金ETF", "518880", "证券买入", 9.501, 9.501, 5200, "已成", "图2"],
  ["B006", "2026-05-18 10:11:31", "铜陵有色", "000630", "证券买入", 6.070, 6.070, 8300, "已成", "图2"],
  ["B007", "2026-05-18 10:13:23", "黄金ETF", "518880", "证券买入", 9.503, 9.503, 5300, "已成", "图2"],
  ["B008", "2026-05-19 10:45:34", "铜陵有色", "000630", "证券买入", 5.930, 5.930, 5000, "已成", "图1"],
  ["B009", "2026-05-19 10:48:09", "黄金ETF", "518880", "证券买入", 9.525, 9.524, 7900, "已成", "图2"],
  ["B010", "2026-05-19 10:48:48", "中国电信", "601728", "证券买入", 7.010, 7.010, 2900, "已成", "图1"],
  ["B011", "2026-05-19 10:59:29", "黄金ETF", "518880", "证券买入", 9.511, 9.511, 4000, "已成", "图1"],
  ["B012", "2026-05-20 10:35:21", "中国电信", "601728", "证券买入", 6.700, 6.700, 4300, "已成", "图1"],
  ["B013", "2026-05-20 10:38:22", "中国电信", "601728", "证券买入", 6.650, 6.650, 1000, "已成", "图1"],
  ["B014", "2026-05-20 13:03:43", "中国电信", "601728", "证券买入", 6.590, 6.590, 2100, "已成", "图1"],
  ["B015", "2026-05-20 13:10:31", "铜陵有色", "000630", "证券买入", 5.950, 5.950, 1800, "已成", "图1"],
  ["B016", "2026-05-21 10:50:28", "中国电信", "601728", "证券买入", 6.470, 6.470, 1900, "已成", "图1"],
  ["B017", "2026-05-25 10:55:39", "中国电信", "601728", "证券买入", 6.050, 6.050, 3400, "已成", "图3"],
  ["B018", "2026-06-08 14:24:36", "铜陵有色", "000630", "证券买入", 5.970, 5.970, 8800, "已成", "补录-委托截图"],
  ["B019", "2026-06-24 10:32:11", "黄金ETF", "518880", "证券买入", 8.455, 8.452, 8200, "已成", "图12；合同号 1580624650"],
];

const sellRows = [
  ["S001", "2026-05-07 11:01:18", "豆粕ETF", "", "证券卖出", 2.130, 2.130, 4200, "已成", "图2", ""],
  ["S002", "2026-05-14 10:24:17", "白银基金", "", "证券卖出", 2.710, 2.710, 3900, "已成", "图2", ""],
  ["S003", "2026-05-19 14:45:15", "中国电信", "601728", "证券卖出", 7.080, 7.080, 1500, "已成", "图1", "按 FIFO 冲减中国电信最早买入"],
  ["S004", "2026-05-20 10:38:06", "化工ETF", "", "证券卖出", 0.864, 0.864, 6200, "已成", "图1", ""],
  ["S005", "2026-05-27 11:04:06", "铜陵有色", "000630", "证券卖出", 6.610, 6.610, 1300, "已成", "图4", "按 10% 止盈档执行；持仓会计按 FIFO 冲减"],
  ["S006", "2026-05-28 14:07:19", "铜陵有色", "000630", "证券卖出", 6.760, 6.760, 3500, "已成", "图5", "按 10% 止盈档执行；持仓会计按 FIFO 冲减"],
  ["S007", "2026-05-29 14:24:24", "铜陵有色", "000630", "证券卖出", 6.910, 6.910, 700, "已成", "图6", "按 15% 止盈档执行；持仓会计按 FIFO 冲减"],
  ["S008", "2026-06-03 11:25:59", "铜陵有色", "000630", "证券卖出", 7.200, 7.200, 2000, "已成", "图7", "按 10%/15% 止盈档执行；合同号 1580709364；持仓会计按 FIFO 冲减"],
  ["S009", "2026-06-12 11:07:30", "铜陵有色", "000630", "证券卖出", 7.100, 7.100, 9400, "已成", "图8", "按逐笔止盈建议执行；合同号 1580809695；持仓会计按 FIFO 冲减"],
  ["S010", "2026-06-15 10:19:41", "铜陵有色", "000630", "证券卖出", 7.520, 7.540, 2200, "已成", "图9", "按 25% 以上逐笔止盈建议执行；合同号 1580582928；持仓会计按 FIFO 冲减"],
  ["S011", "2026-06-17 11:29:14", "铜陵有色", "000630", "证券卖出", 7.610, 7.610, 1200, "已成", "图10", "按 25% 以上逐笔止盈建议执行；对应 B006；持仓会计按 FIFO 冲减"],
  ["S012", "2026-06-23 11:24:30", "铜陵有色", "000630", "证券卖出", 7.140, 7.140, 4500, "已成", "图11", "按高位回撤防守性止盈执行；合同号 1580826092；持仓会计按 FIFO 冲减"],
  ["S013", "2026-06-24 10:31:59", "中国电信", "601728", "证券卖出", 5.430, 5.430, 15600, "已成", "图13", "止损卖出；合同号 1580623607；持仓会计按 FIFO 冲减"],
];

const takeProfitTriggerRows = [
  ["TP001", "S005", "B008", "铜陵有色", "000630", "2026-05-27 11:04:06", 0.10, 1000, 6.610, "已执行", "10%止盈档位已触发，后续不再重复提示该档"],
  ["TP002", "S005", "B015", "铜陵有色", "000630", "2026-05-27 11:04:06", 0.10, 300, 6.610, "已执行", "10%止盈档位已触发，后续不再重复提示该档"],
  ["TP003", "S006", "B001", "铜陵有色", "000630", "2026-05-28 14:07:19", 0.10, 300, 6.760, "已执行", "10%止盈档位已触发，后续不再重复提示该档"],
  ["TP004", "S006", "B004", "铜陵有色", "000630", "2026-05-28 14:07:19", 0.10, 1600, 6.760, "已执行", "10%止盈档位已触发，后续不再重复提示该档"],
  ["TP005", "S006", "B006", "铜陵有色", "000630", "2026-05-28 14:07:19", 0.10, 1600, 6.760, "已执行", "10%止盈档位已触发，后续不再重复提示该档"],
  ["TP006", "S007", "B008", "铜陵有色", "000630", "2026-05-29 14:24:24", 0.15, 500, 6.910, "已执行", "15%止盈档位已触发，后续不再重复提示该档"],
  ["TP007", "S007", "B015", "铜陵有色", "000630", "2026-05-29 14:24:24", 0.15, 200, 6.910, "已执行", "15%止盈档位已触发，后续不再重复提示该档"],
  ["TP008", "S008", "B001", "铜陵有色", "000630", "2026-06-03 11:25:59", 0.15, 100, 7.200, "已执行", "15%止盈档位已触发，后续不再重复提示该档"],
  ["TP009", "S008", "B002", "铜陵有色", "000630", "2026-06-03 11:25:59", 0.10, 300, 7.200, "已执行", "10%止盈档位已触发，后续不再重复提示该档"],
  ["TP010", "S008", "B004", "铜陵有色", "000630", "2026-06-03 11:25:59", 0.15, 800, 7.200, "已执行", "15%止盈档位已触发，后续不再重复提示该档"],
  ["TP011", "S008", "B006", "铜陵有色", "000630", "2026-06-03 11:25:59", 0.15, 800, 7.200, "已执行", "15%止盈档位已触发，后续不再重复提示该档"],
  ["TP012", "S009", "B001", "铜陵有色", "000630", "2026-06-12 11:07:30", 0.15, 200, 7.100, "已执行", "15%止盈档位补足执行，后续不再重复提示该档"],
  ["TP013", "S009", "B004", "铜陵有色", "000630", "2026-06-12 11:07:30", 0.1655, 1700, 7.100, "已执行", "达到2R卖到50%档位已触发，后续不再重复提示该档"],
  ["TP014", "S009", "B006", "铜陵有色", "000630", "2026-06-12 11:07:30", 0.1595, 1700, 7.100, "已执行", "达到2R卖到50%档位已触发，后续不再重复提示该档"],
  ["TP015", "S009", "B008", "铜陵有色", "000630", "2026-06-12 11:07:30", 0.1160, 1000, 7.100, "已执行", "达到2R卖到50%档位已触发，后续不再重复提示该档"],
  ["TP016", "S009", "B015", "铜陵有色", "000630", "2026-06-12 11:07:30", 0.1224, 400, 7.100, "已执行", "达到2R卖到50%档位已触发，后续不再重复提示该档"],
  ["TP017", "S009", "B018", "铜陵有色", "000630", "2026-06-12 11:07:30", 0.1286, 4400, 7.100, "已执行", "达到2R卖到50%档位已触发，后续不再重复提示该档"],
  ["TP018", "S010", "B008", "铜陵有色", "000630", "2026-06-15 10:19:41", 0.25, 700, 7.540, "已执行", "25%以上止盈档位已触发，后续不再重复提示该档"],
  ["TP019", "S010", "B015", "铜陵有色", "000630", "2026-06-15 10:19:41", 0.25, 200, 7.540, "已执行", "25%以上止盈档位已触发，后续不再重复提示该档"],
  ["TP020", "S010", "B018", "铜陵有色", "000630", "2026-06-15 10:19:41", 0.25, 1300, 7.540, "已执行", "25%以上止盈档位已触发，后续不再重复提示该档"],
  ["TP021", "S011", "B006", "铜陵有色", "000630", "2026-06-17 11:29:14", 0.25, 1200, 7.610, "已执行", "25%以上止盈档位已触发，后续不再重复提示该档"],
  ["TP022", "S012", "B006", "铜陵有色", "000630", "2026-06-23 11:24:30", 0.08, 4500, 7.140, "已执行", "高位回撤防守性止盈已执行，后续不再重复提示该回撤保护动作"],
];

function allocateSellsFIFO(buys, sells) {
  const lots = buys.map((row) => ({
    id: row[0],
    name: row[2],
    code: row[3],
    buyPrice: row[6],
    qty: row[7],
    soldQty: 0,
    realizedPnl: 0,
  }));

  for (const sell of sells) {
    const code = sell[3];
    if (!code) continue;
    let remainingSellQty = sell[7];
    const sellPrice = sell[6];
    for (const lot of lots) {
      if (remainingSellQty <= 0) break;
      if (lot.code !== code) continue;
      const openQty = lot.qty - lot.soldQty;
      if (openQty <= 0) continue;
      const allocQty = Math.min(openQty, remainingSellQty);
      lot.soldQty += allocQty;
      lot.realizedPnl += (sellPrice - lot.buyPrice) * allocQty;
      remainingSellQty -= allocQty;
    }
  }
  return lots;
}

const lots = allocateSellsFIFO(buyRows, sellRows);

function isGoldPosition(code, name) {
  return code === "518880" || name.includes("黄金");
}

function roundDownToBoardLot(qty) {
  return Math.floor(qty / 100) * 100;
}

function finiteNumbers(values) {
  return values.filter((value) => Number.isFinite(value));
}

function getTriggeredTakeProfitQty(buyId) {
  return takeProfitTriggerRows
    .filter((row) => row[2] === buyId && row[9] === "已执行")
    .reduce((sum, row) => sum + row[7], 0);
}

function getTurnWeakAnchorPrice(code, name) {
  return code === "000630" || name.includes("铜陵") ? 7 : "";
}

function getTakeProfitRules({ tradePrice, stopLossPrice }) {
  const rules = [
    { threshold: 0.10, targetSellRatio: 0.25, label: "盈利10%卖到20%-25%" },
    { threshold: 0.15, targetSellRatio: 0.40, label: "盈利15%卖到40%" },
    { threshold: 0.25, targetSellRatio: 0.65, label: "盈利25%以上卖到60%-70%" },
  ];

  const risk = typeof stopLossPrice === "number" && stopLossPrice < tradePrice
    ? tradePrice - stopLossPrice
    : 0;
  if (risk > 0) {
    rules.push({
      threshold: (2 * risk) / tradePrice,
      targetSellRatio: 0.50,
      label: "达到2R卖到50%",
    });
  }

  return rules.sort((a, b) => a.threshold - b.threshold);
}

function getProfitTakingPlan({
  id,
  code,
  name,
  tradePrice,
  qty,
  soldQty,
  remainQty,
  tradePct,
  currentPrice,
  technical,
}) {
  if (remainQty <= 0 || tradePct === "") {
    return {
      nextTakeProfitPrice: "",
      targetSellRatio: "",
      suggestedSellQty: 0,
      signal: "",
    };
  }

  const stopLossPrice = technical?.stopLossPrice ?? "";

  if (isGoldPosition(code, name)) {
    return {
      nextTakeProfitPrice: tradePrice * 1.3,
      targetSellRatio: "",
      suggestedSellQty: 0,
      signal: "",
    };
  }

  let targetSellRatio = 0;
  const signalReasons = [];
  const rules = getTakeProfitRules({ tradePrice, stopLossPrice });
  for (const rule of rules) {
    if (tradePct + 1e-9 >= rule.threshold) {
      targetSellRatio = Math.max(targetSellRatio, rule.targetSellRatio);
      signalReasons.push(rule.label);
    }
  }

  const stageHigh = technical?.stageHigh ?? "";
  const ma5 = technical?.ma5 ?? "";
  const ma10 = technical?.ma10 ?? "";
  const allowTrailingProfitSell = tradePct >= 0.10;
  const stageHighPct = typeof stageHigh === "number" ? stageHigh / tradePrice - 1 : "";
  const stageHighDrawdown = typeof stageHigh === "number" && currentPrice
    ? stageHigh / currentPrice - 1
    : "";
  const brokeTrendLine = typeof ma5 === "number" && typeof ma10 === "number"
    ? currentPrice < ma5 && currentPrice < ma10
    : false;
  const anchorPrice = getTurnWeakAnchorPrice(code, name);
  const stoodAboveAnchorTurnedWeak = typeof anchorPrice === "number"
    && typeof stageHigh === "number"
    && stageHigh >= anchorPrice
    && allowTrailingProfitSell
    && (currentPrice < anchorPrice || stageHighDrawdown >= 0.07 || brokeTrendLine);

  if (stoodAboveAnchorTurnedWeak) {
    targetSellRatio = Math.max(targetSellRatio, 0.50);
    signalReasons.push(`站上${anchorPrice}后转弱卖到50%`);
  }

  if (allowTrailingProfitSell && stageHighPct !== "" && stageHighPct >= 0.10) {
    const soldRatio = qty > 0 ? soldQty / qty : 0;
    if (stageHighDrawdown >= 0.08 || brokeTrendLine) {
      targetSellRatio = Math.max(targetSellRatio, soldRatio + 0.20);
      signalReasons.push("阶段高点回撤/跌破5、10日线追加卖出20%");
    } else if (stageHighDrawdown >= 0.07) {
      targetSellRatio = Math.max(targetSellRatio, soldRatio + 0.10);
      signalReasons.push("阶段高点回撤7%追加卖出10%");
    }
  }
  targetSellRatio = Math.min(1, targetSellRatio);

  const targetSoldQty = roundDownToBoardLot(qty * targetSellRatio);
  const triggeredTakeProfitQty = id ? getTriggeredTakeProfitQty(id) : 0;
  const satisfiedSellQty = Math.max(soldQty, triggeredTakeProfitQty);
  const suggestedSellQty = Math.min(remainQty, Math.max(0, targetSoldQty - satisfiedSellQty));
  const nextRule = rules.find((rule) => tradePct + 1e-9 < rule.threshold);
  const nextTakeProfitPrice = nextRule ? tradePrice * (1 + nextRule.threshold) : "";

  return {
    nextTakeProfitPrice,
    targetSellRatio,
    suggestedSellQty,
    signal: suggestedSellQty > 0
      ? `建议分批止盈：${Array.from(new Set(signalReasons)).join("；")}`
      : "",
  };
}

const buyOutputRows = buyRows.map((row) => {
  const [id, time, name, code, side, orderPrice, tradePrice, qty, status, source] = row;
  const quote = quotes[code] ?? { price: "", dayPct: "" };
  const lot = lots.find((item) => item.id === id);
  const soldQty = lot?.soldQty ?? 0;
  const remainQty = qty - soldQty;
  const realizedPnl = lot?.realizedPnl ?? 0;
  const holdingPnl = remainQty > 0 && quote.price !== "" ? (quote.price - tradePrice) * remainQty : "";
  const totalPnl = (holdingPnl === "" ? 0 : holdingPnl) + realizedPnl;
  const tradePct = remainQty > 0 && quote.price !== "" ? quote.price / tradePrice - 1 : "";
  const positionStatus = remainQty === 0 ? "已清仓" : soldQty > 0 ? "部分卖出" : "持有";
  const support = supportLevels[code] ?? { support: "", stopLossPrice: "", supportDate: "" };
  const supportSpace = remainQty > 0 && quote.price !== "" && support.stopLossPrice !== ""
    ? quote.price / support.stopLossPrice - 1
    : "";
  const profitPlan = getProfitTakingPlan({
    id,
    code,
    name,
    tradePrice,
    qty,
    soldQty,
    remainQty,
    tradePct,
    currentPrice: quote.price,
    technical: support,
  });
  const stopLossSignal = remainQty === 0
    ? ""
    : support.stopLossPrice !== "" && quote.price <= support.stopLossPrice
      ? "跌破支撑止损"
      : "";
  const triggerSignal = [stopLossSignal, profitPlan.signal].filter(Boolean).join("；");
  return [
    id, time, name, code, side, orderPrice, tradePrice, qty, tradePrice * qty,
    quote.price, tradePct, soldQty, remainQty, realizedPnl, holdingPnl, totalPnl,
    support.support, support.stopLossPrice, supportSpace, support.supportDate,
    profitPlan.nextTakeProfitPrice, profitPlan.targetSellRatio, profitPlan.suggestedSellQty,
    triggerSignal, positionStatus, status, source, quoteSource,
    "", "", "", "", "", "",
  ];
});

const summaryByCode = new Map();
for (const row of buyOutputRows) {
  const code = row[3];
  const item = summaryByCode.get(code) ?? {
    name: row[2],
    code,
    buyCount: 0,
    buyQty: 0,
    buyAmount: 0,
    soldQty: 0,
    remainQty: 0,
    realizedPnl: 0,
    holdingPnl: 0,
    totalPnl: 0,
    suggestedSellQty: 0,
  };
  item.buyCount += 1;
  item.buyQty += row[7];
  item.buyAmount += row[8];
  item.soldQty += row[11];
  item.remainQty += row[12];
  item.realizedPnl += row[13];
  item.holdingPnl += row[14] === "" ? 0 : row[14];
  item.totalPnl += row[15];
  item.suggestedSellQty += row[22] || 0;
  summaryByCode.set(code, item);
}

const workbook = Workbook.create();
const buys = workbook.worksheets.add("买入复盘");
const sells = workbook.worksheets.add("卖出记录");
const takeProfitTriggers = workbook.worksheets.add("止盈触发记录");
const summary = workbook.worksheets.add("标的汇总");

const buyHeaders = [
  "交易ID", "名称", "成交时间", "当前价", "当前涨跌幅", "总盈亏", "持仓状态", "触发信号",
  "建议止盈卖出数量", "下一止盈价", "应累计止盈比例", "支撑止损价", "距支撑止损", "支撑位", "支撑日期",
  "成交价", "成交量", "剩余数量", "已卖出数量", "持仓浮盈亏", "已实现盈亏",
  "代码", "方向", "委托价", "成交金额", "成交状态", "来源", "行情来源",
  "买入理由", "当时市场背景", "买后走势", "卖出/持有结果", "复盘结论", "标签"
];
const buyDisplayRows = buyOutputRows.map((row) => [
  row[0], row[2], row[1], row[9], row[10], row[15], row[24], row[23],
  row[22], row[20], row[21], row[17], row[18], row[16], row[19],
  row[6], row[7], row[12], row[11], row[14], row[13],
  row[3], row[4], row[5], row[8], row[25], row[26], row[27],
  row[28], row[29], row[30], row[31], row[32], row[33],
]);
buys.getRange(`A1:AH${buyDisplayRows.length + 1}`).values = [buyHeaders, ...buyDisplayRows];

const sellHeaders = ["交易ID", "成交时间", "名称", "代码", "方向", "委托价", "成交价", "成交量", "成交金额", "状态", "来源", "备注"];
const sellOutputRows = sellRows.map((r) => [...r.slice(0, 8), r[6] * r[7], r[8], r[9], r[10]]);
sells.getRange(`A1:L${sellOutputRows.length + 1}`).values = [sellHeaders, ...sellOutputRows];

const takeProfitTriggerHeaders = ["记录ID", "卖出ID", "买入ID", "名称", "代码", "触发/执行时间", "涨幅档位", "已执行数量", "成交价", "状态", "备注"];
takeProfitTriggers.getRange(`A1:K${takeProfitTriggerRows.length + 1}`).values = [takeProfitTriggerHeaders, ...takeProfitTriggerRows];

const summaryRows = Array.from(summaryByCode.values()).map((item) => {
  const quote = quotes[item.code] ?? { price: "" };
  const avgCost = item.buyAmount / item.buyQty;
  const support = supportLevels[item.code] ?? { support: "", stopLossPrice: "", supportDate: "" };
  const supportSpace = item.remainQty > 0 && quote.price !== "" && support.stopLossPrice !== ""
    ? quote.price / support.stopLossPrice - 1
    : "";
  const avgTradePct = item.remainQty > 0 && quote.price !== "" ? quote.price / avgCost - 1 : "";
  const summaryProfitPlan = getProfitTakingPlan({
    id: "",
    code: item.code,
    name: item.name,
    tradePrice: avgCost,
    qty: item.buyQty,
    soldQty: item.soldQty,
    remainQty: item.remainQty,
    tradePct: avgTradePct,
    currentPrice: quote.price,
    technical: support,
  });
  const openLotSuggestions = buyOutputRows.filter((row) => row[3] === item.code && (row[22] || 0) > 0);
  const suggestedSellQty = openLotSuggestions.reduce((sum, row) => sum + (row[22] || 0), 0);
  const lotNextPrices = finiteNumbers(openLotSuggestions.map((row) => row[20]));
  const lotTargetRatios = finiteNumbers(openLotSuggestions.map((row) => row[21]));
  const nextTakeProfitPrice = openLotSuggestions.length > 0 && lotNextPrices.length > 0
    ? Math.min(...lotNextPrices)
    : summaryProfitPlan.nextTakeProfitPrice;
  const targetSellRatio = openLotSuggestions.length > 0 && lotTargetRatios.length > 0
    ? Math.max(...lotTargetRatios)
    : summaryProfitPlan.targetSellRatio;
  return [
    item.name,
    item.code,
    item.buyCount,
    item.buyQty,
    item.buyAmount,
    avgCost,
    item.soldQty,
    item.remainQty,
    quote.price,
    support.support,
    support.stopLossPrice,
    supportSpace,
    support.supportDate,
    nextTakeProfitPrice,
    targetSellRatio,
    suggestedSellQty,
    item.realizedPnl,
    item.holdingPnl,
    item.totalPnl,
    item.remainQty === 0 ? "已清仓" : item.soldQty > 0 ? "部分卖出" : "持有",
    "",
  ];
});
const summaryHeaders = [
  "名称", "当前价", "总盈亏", "持仓状态", "建议止盈卖出数量", "下一止盈价", "应累计止盈比例",
  "支撑止损价", "距支撑止损", "支撑位", "支撑日期", "剩余数量", "已卖出数量", "平均买入成本",
  "持仓浮盈亏", "已实现盈亏", "代码", "买入笔数", "累计买入数量", "累计买入金额", "复盘重点"
];
const summaryDisplayRows = summaryRows.map((row) => [
  row[0], row[8], row[18], row[19], row[15], row[13], row[14],
  row[10], row[11], row[9], row[12], row[7], row[6], row[5],
  row[17], row[16], row[1], row[2], row[3], row[4], row[20],
]);
summary.getRange(`A1:U${summaryDisplayRows.length + 1}`).values = [summaryHeaders, ...summaryDisplayRows];

summary.getRange("A7:U23").values = [
  ["复盘说明", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["1", "卖出分配规则：默认 FIFO，先买入的先卖出。", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["2", "当前涨跌幅按每笔成交价计算；已清仓交易不再统计当前涨跌幅。", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["3", "总盈亏 = 已实现盈亏 + 持仓浮盈亏，未扣手续费和税费。", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["4", "支撑位止损：支撑位取最近20个交易日低点；支撑止损价 = 支撑位 * 0.98。", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["5", "非黄金分批止盈：盈利10%卖到20%-25%，15%卖到40%，达到2R卖到50%，盈利25%以上卖到60%-70%。", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["6", "铜陵有色若站上7后转弱，且当前仍在10%盈利线以上，按卖到50%处理；跌回10%盈利线以下不追卖，等待下一波重新触发。", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["7", "从阶段高点回撤7%-8%，或跌破5/10日趋势线，且当前仍在10%盈利线以上，追加卖出10%-20%。", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["8", "标的汇总中的建议卖出数量为买入复盘逐笔 lot 建议的合计，避免总仓口径和逐笔触发记录重复提示。", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["9", "黄金ETF不适用上述分批止盈规则，暂保留下一止盈价为成本上方30%。", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["10", "中国电信 2026-05-19 卖出 1500 股已按 FIFO 分配给 B003，状态为已清仓。", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["11", "铜陵有色 2026-05-27 卖出 1300 股已记录；对应 B008/B015 的 10% 止盈档位已标记执行。", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["12", "铜陵有色 2026-05-28 卖出 3500 股已记录；对应 B001/B004/B006 的 10% 止盈档位已标记执行。", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["13", "铜陵有色 2026-05-29 卖出 700 股已记录；对应 B008/B015 的 15% 止盈档位已标记执行。", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["14", "铜陵有色 2026-06-03 卖出 2000 股已记录；对应 B001 的 15%、B002 的 10%、B004/B006 的 15% 止盈档位已标记执行。", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["15", "中国电信 2026-06-24 卖出 15600 股已记录；合同号 1580623607；按 FIFO 清仓剩余中国电信持仓。", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ["16", "黄金ETF 2026-06-24 买入 8200 股已记录；成交均价 8.452，合同号 1580624650。", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
];

function formatSheet(sheet, usedRange, headerRange, widths) {
  sheet.getRange(usedRange).format.font = { name: "Arial", size: 10 };
  sheet.getRange(headerRange).format.font = { name: "Arial", size: 10, bold: true, color: "#FFFFFF" };
  sheet.getRange(headerRange).format.fill = "#1F4E78";
  sheet.getRange(usedRange).format.borders = { preset: "all", style: "thin", color: "#D9E2F3" };
  for (const [col, width] of Object.entries(widths)) {
    sheet.getRange(`${col}:${col}`).format.columnWidth = width;
  }
}

formatSheet(buys, `A1:AH${buyOutputRows.length + 1}`, "A1:AH1", {
  A: 10, B: 12, C: 20, D: 10, E: 12, F: 12, G: 10, H: 14, I: 16, J: 12, K: 12,
  L: 12, M: 12, N: 12, O: 12, P: 10, Q: 10, R: 12, S: 12, T: 12, U: 12,
  V: 10, W: 10, X: 10, Y: 12, Z: 10, AA: 8, AB: 28, AC: 24, AD: 28, AE: 24,
  AF: 18, AG: 28, AH: 14,
});
formatSheet(sells, `A1:L${sellOutputRows.length + 1}`, "A1:L1", {
  A: 10, B: 20, C: 12, D: 10, E: 10, F: 10, G: 10, H: 10, I: 12, J: 8, K: 8, L: 28,
});
formatSheet(takeProfitTriggers, `A1:K${takeProfitTriggerRows.length + 1}`, "A1:K1", {
  A: 10, B: 10, C: 10, D: 12, E: 10, F: 20, G: 10, H: 12, I: 10, J: 10, K: 36,
});
formatSheet(summary, "A1:U23", "A1:U1", {
  A: 12, B: 10, C: 12, D: 10, E: 16, F: 12, G: 12, H: 12, I: 12, J: 12, K: 12,
  L: 12, M: 12, N: 14, O: 12, P: 12, Q: 10, R: 10, S: 14, T: 14, U: 28,
});

for (const sheet of [buys, sells, takeProfitTriggers, summary]) {
  sheet.getRange("A1:AH50").format.wrapText = true;
}

buys.getRange(`D2:D${buyDisplayRows.length + 1}`).format.numberFormat = "0.000";
buys.getRange(`E2:E${buyDisplayRows.length + 1}`).format.numberFormat = "0.00%";
buys.getRange(`F2:F${buyDisplayRows.length + 1}`).format.numberFormat = "#,##0.00";
buys.getRange(`I2:I${buyDisplayRows.length + 1}`).format.numberFormat = "#,##0";
buys.getRange(`J2:J${buyDisplayRows.length + 1}`).format.numberFormat = "0.000";
buys.getRange(`K2:K${buyDisplayRows.length + 1}`).format.numberFormat = "0.00%";
buys.getRange(`L2:N${buyDisplayRows.length + 1}`).format.numberFormat = "0.000";
buys.getRange(`P2:P${buyDisplayRows.length + 1}`).format.numberFormat = "0.000";
buys.getRange(`Q2:U${buyDisplayRows.length + 1}`).format.numberFormat = "#,##0.00";
buys.getRange(`V2:V${buyDisplayRows.length + 1}`).format.numberFormat = "@";
buys.getRange(`X2:X${buyDisplayRows.length + 1}`).format.numberFormat = "0.000";
buys.getRange(`Y2:Y${buyDisplayRows.length + 1}`).format.numberFormat = "#,##0.00";
sells.getRange(`F2:G${sellOutputRows.length + 1}`).format.numberFormat = "0.000";
sells.getRange(`D2:D${sellOutputRows.length + 1}`).format.numberFormat = "@";
sells.getRange(`I2:I${sellOutputRows.length + 1}`).format.numberFormat = "#,##0.00";
takeProfitTriggers.getRange(`E2:E${takeProfitTriggerRows.length + 1}`).format.numberFormat = "@";
takeProfitTriggers.getRange(`G2:G${takeProfitTriggerRows.length + 1}`).format.numberFormat = "0.00%";
takeProfitTriggers.getRange(`H2:H${takeProfitTriggerRows.length + 1}`).format.numberFormat = "#,##0";
takeProfitTriggers.getRange(`I2:I${takeProfitTriggerRows.length + 1}`).format.numberFormat = "0.000";
summary.getRange(`B2:B${summaryDisplayRows.length + 1}`).format.numberFormat = "0.000";
summary.getRange(`C2:C${summaryDisplayRows.length + 1}`).format.numberFormat = "#,##0.00";
summary.getRange(`E2:E${summaryDisplayRows.length + 1}`).format.numberFormat = "#,##0";
summary.getRange(`F2:F${summaryDisplayRows.length + 1}`).format.numberFormat = "0.000";
summary.getRange(`G2:G${summaryDisplayRows.length + 1}`).format.numberFormat = "0.00%";
summary.getRange(`H2:J${summaryDisplayRows.length + 1}`).format.numberFormat = "0.000";
summary.getRange(`I2:I${summaryDisplayRows.length + 1}`).format.numberFormat = "0.00%";
summary.getRange(`L2:P${summaryDisplayRows.length + 1}`).format.numberFormat = "#,##0.00";
summary.getRange(`Q2:Q${summaryDisplayRows.length + 1}`).format.numberFormat = "@";

buys.getRange(`F2:F${buyDisplayRows.length + 1}`).conditionalFormats.addCellIs({
  operator: "lessThan",
  formula: 0,
  format: { fill: "#FCE4D6", font: { color: "#9C0006", bold: true } },
});
buys.getRange(`F2:F${buyDisplayRows.length + 1}`).conditionalFormats.addCellIs({
  operator: "greaterThan",
  formula: 0,
  format: { fill: "#E2F0D9", font: { color: "#375623", bold: true } },
});
summary.getRange(`C2:C${summaryDisplayRows.length + 1}`).conditionalFormats.addCellIs({
  operator: "lessThan",
  formula: 0,
  format: { fill: "#FCE4D6", font: { color: "#9C0006", bold: true } },
});
summary.getRange(`C2:C${summaryDisplayRows.length + 1}`).conditionalFormats.addCellIs({
  operator: "greaterThan",
  formula: 0,
  format: { fill: "#E2F0D9", font: { color: "#375623", bold: true } },
});

const errors = await workbook.inspect({
  kind: "match",
  searchTerm: "#REF!|#DIV/0!|#VALUE!|#NAME\\?|#N/A",
  options: { useRegex: true, maxResults: 100 },
  summary: "formula error scan",
});
console.log(errors.ndjson);

await fs.mkdir(outputDir, { recursive: true });
const output = await SpreadsheetFile.exportXlsx(workbook);
await output.save(`${outputDir}/交易买入复盘表_2026-05.xlsx`);

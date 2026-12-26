/**
 * Fetches real December 2026 15m + 4h candles for all 11 monitored symbols
 * (Binance Vision REST + Bybit V5 Linear REST), caches them to data/candles_dec2026_15m_4h.json,
 * and runs 3 head-to-head 5-Factor Confluence simulations vs live December PnL.
 */

const fs = require('fs');
const path = require('path');
const axios = require('axios');
const { ConfluenceBacktestEngine } = require('./confluenceScoreStrategy');

const CACHE_FILE = path.join(__dirname, '..', '..', 'data', 'candles_dec2026_15m_4h.json');
const PORTFOLIO_FILE = path.join(__dirname, '..', '..', 'data', 'paper_portfolio.json');

const START_FETCH_MS = Date.parse('2026-11-24T00:00:00Z');
const END_FETCH_MS = Date.parse('2026-12-26T14:00:00Z');

const ALL_11 = [
  'BINANCE:BTCUSDT',
  'BINANCE:ETHUSDT',
  'BYBIT:HYPEUSDT',
  'BINANCE:SOLUSDT',
  'BINANCE:NEARUSDT',
  'BINANCE:TAOUSDT',
  'BINANCE:SUIUSDT',
  'BINANCE:ARBUSDT',
  'BINANCE:LINKUSDT',
  'BINANCE:ONDOUSDT',
  'BINANCE:BNBUSDT',
];

const CORE_4 = [
  'BINANCE:BTCUSDT',
  'BINANCE:ETHUSDT',
  'BINANCE:SOLUSDT',
  'BYBIT:HYPEUSDT',
];

async function fetchBinanceRange(symbol, interval, stepMs) {
  const pair = symbol.split(':')[1];
  const map = new Map();
  let cursor = START_FETCH_MS;
  while (cursor < END_FETCH_MS) {
    const url = `https://data-api.binance.vision/api/v3/klines?symbol=${pair}&interval=${interval}&startTime=${cursor}&endTime=${END_FETCH_MS}&limit=1000`;
    const res = await axios.get(url, { timeout: 10000 });
    const rows = res.data;
    if (!Array.isArray(rows) || rows.length === 0) break;
    for (const k of rows) {
      map.set(k[0], {
        time: k[0],
        open: parseFloat(k[1]),
        high: parseFloat(k[2]),
        low: parseFloat(k[3]),
        close: parseFloat(k[4]),
        volume: parseFloat(k[5]),
      });
    }
    const lastTs = rows[rows.length - 1][0];
    if (rows.length < 1000 || lastTs <= cursor) break;
    cursor = lastTs + stepMs;
  }
  return Array.from(map.values()).sort((a, b) => a.time - b.time);
}

async function fetchBybitRange(symbol, interval) {
  const pair = symbol.split(':')[1];
  const map = new Map();
  let endCursor = END_FETCH_MS;
  while (endCursor > START_FETCH_MS) {
    const url = `https://api.bybit.com/v5/market/kline?category=linear&symbol=${pair}&interval=${interval}&start=${START_FETCH_MS}&end=${endCursor}&limit=1000`;
    const res = await axios.get(url, { timeout: 10000 });
    const list = res.data?.result?.list || [];
    if (!Array.isArray(list) || list.length === 0) break;
    for (const k of list) {
      const ts = parseInt(k[0], 10);
      map.set(ts, {
        time: ts,
        open: parseFloat(k[1]),
        high: parseFloat(k[2]),
        low: parseFloat(k[3]),
        close: parseFloat(k[4]),
        volume: parseFloat(k[5]),
      });
    }
    const oldestTs = parseInt(list[list.length - 1][0], 10);
    if (list.length < 1000 || oldestTs >= endCursor) break;
    endCursor = oldestTs - 1;
  }
  return Array.from(map.values()).sort((a, b) => a.time - b.time);
}

async function loadAllCandles() {
  if (fs.existsSync(CACHE_FILE)) {
    const stat = fs.statSync(CACHE_FILE);
    if (Date.now() - stat.mtimeMs < 6 * 3600 * 1000) {
      console.log('Loaded cached December 2026 candles from', CACHE_FILE);
      return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
    }
  }

  const out = {};
  for (const sym of ALL_11) {
    process.stdout.write(`Fetching ${sym} ... `);
    try {
      let c15;
      let c4h;
      if (sym.startsWith('BYBIT:')) {
        c15 = await fetchBybitRange(sym, '15');
        c4h = await fetchBybitRange(sym, '240');
      } else {
        c15 = await fetchBinanceRange(sym, '15m', 15 * 60 * 1000);
        c4h = await fetchBinanceRange(sym, '4h', 4 * 3600 * 1000);
      }
      out[sym] = { candles15m: c15, candles4h: c4h };
      console.log(`15m: ${c15.length}, 4h: ${c4h.length}`);
    } catch (err) {
      console.log(`FAILED (${err.message})`);
      out[sym] = { candles15m: [], candles4h: [] };
    }
  }

  fs.writeFileSync(CACHE_FILE, JSON.stringify(out));
  console.log('Saved candle cache to', CACHE_FILE);
  return out;
}

function summarizeLiveDecember() {
  if (!fs.existsSync(PORTFOLIO_FILE)) return null;
  const p = JSON.parse(fs.readFileSync(PORTFOLIO_FILE, 'utf8'));
  const dec = (p.trades || []).filter(t => (t.exitTime || '').startsWith('2026-12'));
  const v22 = dec.filter(t => (t.strategy || '').includes('V2.2'));
  const netAll = dec.reduce((s, t) => s + t.pnl, 0);
  const byParent = {};
  v22.forEach(t => {
    const pid = String(t.id).replace(/_p1$/, '');
    if (!byParent[pid]) byParent[pid] = 0;
    byParent[pid] += t.pnl;
  });
  const vals = Object.values(byParent);
  const wins = vals.filter(v => v > 0);
  const losses = vals.filter(v => v <= 0);
  const gp = wins.reduce((s, v) => s + v, 0);
  const gl = losses.reduce((s, v) => s + Math.abs(v), 0);
  return {
    decAllNet: +netAll.toFixed(2),
    decAllLegs: dec.length,
    v22Positions: vals.length,
    v22Wins: wins.length,
    v22Losses: losses.length,
    v22Wr: vals.length ? +((wins.length / vals.length) * 100).toFixed(1) : 0,
    v22Net: +vals.reduce((s, v) => s + v, 0).toFixed(2),
    v22Pf: gl > 0 ? +(gp / gl).toFixed(2) : 0,
    v22AvgW: wins.length ? +(gp / wins.length).toFixed(2) : 0,
    v22AvgL: losses.length ? +(-gl / losses.length).toFixed(2) : 0,
  };
}

function printScenario(title, res) {
  console.log(`\n=== ${title} ===`);
  console.log(
    `Positions: ${res.positions} (legs: ${res.legs}) | W/L: ${res.wins}/${res.losses} (WR ${res.winRate}%) | ` +
    `Net PnL: ${res.netPnl >= 0 ? '+' : ''}$${res.netPnl.toFixed(2)} | PF: ${res.profitFactor} | ` +
    `Payoff: ${res.payoff} | AvgW/AvgL: +$${res.avgWin.toFixed(2)} / $${res.avgLoss.toFixed(2)} | ` +
    `MaxDD: -$${res.maxDrawdown.toFixed(2)} (${res.maxDrawdownPct}%)`,
  );
  console.log('Per-symbol:');
  Object.entries(res.symStats)
    .filter(([, s]) => s.positions > 0)
    .sort((a, b) => b[1].pnl - a[1].pnl)
    .forEach(([sym, s]) => {
      const wr = s.positions ? ((s.wins / s.positions) * 100).toFixed(1) : '0.0';
      console.log(`  ${sym.padEnd(18)} pos:${String(s.positions).padStart(2)}  W/L:${s.wins}/${s.losses} (${wr}%)  PnL:${s.pnl >= 0 ? '+' : ''}$${s.pnl.toFixed(2)}`);
    });
}

async function main() {
  const data = await loadAllCandles();
  const live = summarizeLiveDecember();

  console.log('\n================ DECEMBER 2026 LIVE BASELINE ================');
  console.log(JSON.stringify(live, null, 2));

  const scenarios = [
    { name: 'Scenario A: 5-Factor Confluence (minScore=70) — All 11 Symbols', minScore: 70, symbols: ALL_11 },
    { name: 'Scenario B: 5-Factor Confluence (minScore=75) — All 11 Symbols', minScore: 75, symbols: ALL_11 },
    { name: 'Scenario C: 5-Factor Confluence (minScore=75) — Core 4 Symbols (BTC,ETH,SOL,HYPE)', minScore: 75, symbols: CORE_4 },
  ];

  for (const sc of scenarios) {
    const engine = new ConfluenceBacktestEngine({
      minScore: sc.minScore,
      startTimeIso: '2026-12-01T00:00:00Z',
      endTimeIso: '2026-12-26T14:00:00Z',
    });
    const res = engine.run(data, sc.symbols);
    printScenario(sc.name, res);
  }
}

main().catch(err => {
  console.error('SIM_ERROR:', err);
  process.exit(1);
});

const axios = require('axios');
const { ethers } = require('ethers');
const { paperTraderInstance } = require('./paperTrader');
const rustBridge = require('../rustBridge');

const HL_INFO_URL = 'https://api.hyperliquid.xyz/info';
const HL_EXCHANGE_URL = 'https://api.hyperliquid.xyz/exchange';
const ARBITRUM_RPC_URL = 'https://arb1.arbitrum.io/rpc';
const ARB_USDC_CONTRACT = '0xaf88d065e77c8cC2239327C5EDb3A432268e5831';

/**
 * Normalizes symbols into Hyperliquid coin name
 * e.g. BINANCE:BTCUSDT -> BTC
 *      BYBIT:HYPEUSDT -> HYPE
 *      ETHUSDT -> ETH
 */
function normalizeCoin(symbolOrCoin) {
  if (!symbolOrCoin) return 'BTC';
  let s = symbolOrCoin.toUpperCase();
  if (s.includes(':')) {
    s = s.split(':')[1];
  }
  if (s.endsWith('.P')) s = s.slice(0, -2);
  if (s.endsWith('USDT')) s = s.slice(0, -4);
  else if (s.endsWith('USDC')) s = s.slice(0, -4);
  else if (s.endsWith('USD')) s = s.slice(0, -3);
  s = s.replace(/^_|_$/g, '').trim();
  // Special cases if any
  if (s === 'XTVCBTC' || s === 'BITCOIN') return 'BTC';
  if (s === 'XTVCETH' || s === 'ETHEREUM') return 'ETH';
  if (s === 'XTVCSOL') return 'SOL';
  if (s === 'LITL' || s === 'XTVCLITL') return 'LIT';
  return s || 'BTC';
}

const HL_ALIAS_MAP = {
  PEPE: 'kPEPE',
  '1000PEPE': 'kPEPE',
  SHIB: 'kSHIB',
  '1000SHIB': 'kSHIB',
  BONK: 'kBONK',
  '1000BONK': 'kBONK',
  FLOKI: 'kFLOKI',
  '1000FLOKI': 'kFLOKI',
  LUNC: 'kLUNC',
  '1000LUNC': 'kLUNC',
  NEIRO: 'kNEIRO',
  '1000NEIRO': 'kNEIRO',
  DOGS: 'kDOGS',
  XBT: 'BTC',
  LITL: 'LIT',
  XTVCLITL: 'LIT',
};

const HL_BASE_FROM_ALIAS = {
  KPEPE: 'PEPE',
  KSHIB: 'SHIB',
  KBONK: 'BONK',
  KFLOKI: 'FLOKI',
  KLUNC: 'LUNC',
  KNEIRO: 'NEIRO',
  KDOGS: 'DOGS',
  LITL: 'LIT',
  XTVCLITL: 'LIT',
};

const PROVIDER_CACHE_TTL_MS = 10 * 60 * 1000;
const BOOK_FRESH_TTL_MS = 450;
const SCREENER_FRESH_TTL_MS = 1800;
const HIP3_UNIVERSE_TTL_MS = 15 * 60 * 1000;

const STOCK_OR_BENCHMARK_EXCHANGES = new Set([
  'NASDAQ', 'NYSE', 'AMEX', 'ARCA', 'BATS', 'CBOE',
  'INDEX', 'TVC', 'SP', 'OANDA', 'FOREXCOM', 'COMEX',
  'HIP3XYZ', 'BTSE',
]);

const HIP3_ALIAS_MAP = {
  SPX: 'xyz:SP500',
  SP500: 'xyz:SP500',
  'S&P500': 'xyz:SP500',
  XAU: 'xyz:GOLD',
  XAUUSD: 'xyz:GOLD',
  GOLD: 'xyz:GOLD',
  'GC1!': 'xyz:GOLD',
  SPACEX: 'xyz:SPCX',
  SPCX: 'xyz:SPCX',
  ANTHROPIC: 'xyz:ANT',
  ANT: 'xyz:ANT',
  GOOG: 'xyz:GOOGL',
  BRENT: 'xyz:BRENTOIL',
  BRENTOIL: 'xyz:BRENTOIL',
  USOIL: 'xyz:CL',
  OIL: 'xyz:CL',
  WTI: 'xyz:CL',
};

const HIP3_VNTL_BACKUP = {
  SPCX: 'vntl:SPACEX',
  SPACEX: 'vntl:SPACEX',
  ANT: 'vntl:ANTHROPIC',
  ANTHROPIC: 'vntl:ANTHROPIC',
};

const CEX_COMMODITY_ALIAS = {
  GOLD: 'XAU',
  XAUUSD: 'XAU',
  'GC1!': 'XAU',
};

/**
 * Parses exchange, clean base coin, quote currency, and Hyperliquid perp alias
 * from coin and/or full TradingView-style symbol (e.g. BYBIT:PIUSDT, OKX:OKBUSDT, NASDAQ:SPCX).
 */
function parseSymbolMeta(coinOrSymbol, fullSymbol = '') {
  const sourceRef = String(fullSymbol || coinOrSymbol || 'BTC').trim().toUpperCase();
  let exchange = '';
  let pair = sourceRef;
  if (pair.includes(':')) {
    const parts = pair.split(':');
    exchange = parts[0].trim();
    pair = parts[1].trim();
  }

  let isPerp = false;
  if (pair.endsWith('.P')) {
    isPerp = true;
    pair = pair.slice(0, -2);
  }
  if (pair.endsWith('-SWAP')) {
    isPerp = true;
    pair = pair.slice(0, -5);
  } else if (pair.endsWith('-PERP') || pair.endsWith('_PERP')) {
    isPerp = true;
    pair = pair.slice(0, -5);
  }

  let quote = 'USDT';
  let base = pair;
  const quoteSuffixes = ['USDT', 'USDC', 'FDUSD', 'USD'];
  for (const q of quoteSuffixes) {
    if (base.endsWith('-' + q) || base.endsWith('_' + q) || base.endsWith('/' + q)) {
      quote = q;
      base = base.slice(0, -(q.length + 1));
      break;
    }
    if (base.length > q.length && base.endsWith(q)) {
      quote = q;
      base = base.slice(0, -q.length);
      break;
    }
  }

  base = base.replace(/^_|_$/g, '').trim();
  if (!base) base = normalizeCoin(coinOrSymbol || 'BTC');

  // Strip leading 1000 multiplier for CEX spot/standard lookups
  const cexBase = base.startsWith('1000') && base.length > 4
    ? base.slice(4)
    : (HL_BASE_FROM_ALIAS[base] || (base === 'XBT' ? 'BTC' : base));

  const hlCoin = HL_ALIAS_MAP[base] || (base === 'XTVCBTC' || base === 'BITCOIN' ? 'BTC'
    : base === 'XTVCETH' || base === 'ETHEREUM' ? 'ETH'
    : base === 'XTVCSOL' ? 'SOL'
    : base);

  const isStockOrBenchmark = STOCK_OR_BENCHMARK_EXCHANGES.has(exchange) || Boolean(HIP3_ALIAS_MAP[base]) || Boolean(HIP3_ALIAS_MAP[cexBase]);
  const hip3Coin = HIP3_ALIAS_MAP[base] || HIP3_ALIAS_MAP[cexBase] || `xyz:${cexBase}`;
  const cexFallbackBase = CEX_COMMODITY_ALIAS[cexBase] || CEX_COMMODITY_ALIAS[base] || cexBase;

  return {
    exchange,
    base: cexBase,
    rawBase: base,
    cexBase: cexFallbackBase,
    hlCoin,
    hip3Coin,
    isStockOrBenchmark,
    quote: quote === 'USD' ? 'USDT' : quote,
    isPerp,
  };
}

function getProviderOrder(meta, cachedWinner) {
  const exchange = typeof meta === 'string' ? meta : (meta?.exchange || '');
  const isStockOrBenchmark = typeof meta === 'object' && Boolean(meta?.isStockOrBenchmark);
  let order;
  if (isStockOrBenchmark) {
    order = ['hip3', 'binance', 'bybit', 'okx'];
  } else if (exchange === 'BYBIT') {
    order = ['bybit', 'okx', 'mexc', 'gate', 'hyperliquid', 'binance'];
  } else if (exchange === 'OKX') {
    order = ['okx', 'bybit', 'mexc', 'gate', 'hyperliquid', 'binance'];
  } else if (exchange === 'MEXC') {
    order = ['mexc', 'bybit', 'okx', 'gate', 'hyperliquid', 'binance'];
  } else if (exchange === 'GATEIO' || exchange === 'GATE') {
    order = ['gate', 'bybit', 'okx', 'mexc', 'hyperliquid', 'binance'];
  } else if (exchange === 'BINANCE') {
    order = ['hyperliquid', 'binance', 'bybit', 'okx', 'mexc', 'gate'];
  } else {
    order = ['hyperliquid', 'bybit', 'okx', 'binance', 'mexc', 'gate'];
  }
  if (cachedWinner && order.includes(cachedWinner)) {
    return [cachedWinner, ...order.filter(p => p !== cachedWinner)];
  }
  return order;
}

function emptyOrderbook(coinLabel, sourceName = 'NONE') {
  return {
    coin: coinLabel,
    source: sourceName,
    bestBid: 0,
    bestAsk: 0,
    spread: '--',
    spreadBP: '0',
    imbalance: { bidPercent: 50, askPercent: 50 },
    maxDepthTotal: 0,
    bids: [],
    asks: [],
    empty: true,
    timestamp: Date.now(),
  };
}

function emptyScreener(coinLabel, sourceName = 'NONE') {
  const blank = { trades: '--', changePercent: '0.00%', rawChangePercent: 0, volume: '--', rawVolume: 0, volumeDelta: '--', rawVolumeDelta: 0 };
  return {
    coin: coinLabel,
    source: sourceName,
    m5: { ...blank },
    m15: { ...blank },
    timestamp: Date.now(),
  };
}

function fmtCompactUsd(n) {
  if (!Number.isFinite(n)) return '--';
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'm';
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K';
  return n.toFixed(0);
}

function formatOrderbookLevels(coinLabel, rawBids, rawAsks, sourceName) {
  const rustBook = rustBridge.computeOrderbook(rawBids, rawAsks, 10);
  if (rustBook) {
    if (rustBook.empty) return null;
    return {
      coin: coinLabel,
      source: sourceName,
      ...rustBook,
      timestamp: Date.now(),
    };
  }
  const bids = (rawBids || [])
    .map(b => ({ price: parseFloat(b.price), size: parseFloat(b.size), orders: b.orders || 1 }))
    .filter(b => Number.isFinite(b.price) && b.price > 0 && Number.isFinite(b.size) && b.size > 0)
    .sort((a, b) => b.price - a.price)
    .slice(0, 10);

  const asks = (rawAsks || [])
    .map(a => ({ price: parseFloat(a.price), size: parseFloat(a.size), orders: a.orders || 1 }))
    .filter(a => Number.isFinite(a.price) && a.price > 0 && Number.isFinite(a.size) && a.size > 0)
    .sort((a, b) => a.price - b.price)
    .slice(0, 10);

  if (bids.length === 0 && asks.length === 0) return null;

  let cumBid = 0;
  bids.forEach(b => { cumBid += b.size; b.total = cumBid; });
  let cumAsk = 0;
  asks.forEach(a => { cumAsk += a.size; a.total = cumAsk; });

  const maxTotal = Math.max(cumBid, cumAsk, 0.0001);
  bids.forEach(b => { b.depthPercent = Math.min(100, (b.total / maxTotal) * 100); });
  asks.forEach(a => { a.depthPercent = Math.min(100, (a.total / maxTotal) * 100); });

  const bestBid = bids[0]?.price || 0;
  const bestAsk = asks[0]?.price || 0;
  const spread = bestAsk > bestBid && bestBid > 0 ? (bestAsk - bestBid) : 0;
  const spreadBP = bestBid > 0 ? ((spread / bestBid) * 10000).toFixed(2) : '0.00';

  const totalBidVol = bids.reduce((acc, b) => acc + b.size, 0);
  const totalAskVol = asks.reduce((acc, a) => acc + a.size, 0);
  const totalDepthVol = totalBidVol + totalAskVol || 1;
  const bidRatio = Math.round((totalBidVol / totalDepthVol) * 100);

  return {
    coin: coinLabel,
    source: sourceName,
    bestBid,
    bestAsk,
    spread: spread > 0 ? (spread >= 1 ? spread.toFixed(2) : spread.toFixed(4)) : '0.00',
    spreadBP,
    imbalance: { bidPercent: bidRatio, askPercent: 100 - bidRatio },
    maxDepthTotal: Math.max(cumBid, cumAsk).toFixed(5),
    bids,
    asks: asks.reverse(),
    empty: false,
    timestamp: Date.now(),
  };
}

function parseScreenerCandleList(candles, skipTrailingZeroVol = false) {
  if (!Array.isArray(candles) || candles.length === 0) {
    return { trades: '--', changePercent: '0.00%', rawChangePercent: 0, volume: '--', rawVolume: 0, volumeDelta: '--', rawVolumeDelta: 0 };
  }
  let lastIdx = candles.length - 1;
  if (skipTrailingZeroVol) {
    while (lastIdx > 0 && !(parseFloat(candles[lastIdx].volume) > 0) && !(parseFloat(candles[lastIdx].quoteVolume) > 0)) {
      lastIdx--;
    }
  }
  const last = candles[lastIdx];
  const prev = lastIdx > 0 ? candles[lastIdx - 1] : last;

  const open = parseFloat(last.open);
  const close = parseFloat(last.close);
  const chgPct = open > 0 ? ((close - open) / open) * 100 : 0;

  const hasTrades = last.trades !== null && last.trades !== undefined && Number.isFinite(Number(last.trades)) && Number(last.trades) >= 0;
  const tradesVal = hasTrades ? Number(last.trades) : null;

  const lastVolUsd = Number.isFinite(Number(last.quoteVolume)) && Number(last.quoteVolume) > 0
    ? Number(last.quoteVolume)
    : (parseFloat(last.volume) || 0) * (close || 0);
  const prevVolUsd = Number.isFinite(Number(prev.quoteVolume)) && Number(prev.quoteVolume) > 0
    ? Number(prev.quoteVolume)
    : (parseFloat(prev.volume) || 0) * (parseFloat(prev.close) || 0);
  const volDelta = lastVolUsd - prevVolUsd;

  return {
    trades: hasTrades ? fmtCompactUsd(tradesVal) : '--',
    rawTrades: tradesVal,
    changePercent: (chgPct >= 0 ? '+' : '') + chgPct.toFixed(2) + '%',
    rawChangePercent: chgPct,
    volume: '$' + fmtCompactUsd(lastVolUsd),
    rawVolume: lastVolUsd,
    volumeDelta: (volDelta >= 0 ? '+$' : '-$') + fmtCompactUsd(Math.abs(volDelta)),
    rawVolumeDelta: volDelta,
  };
}

function formatScreenerStats(coinLabel, candles5m, candles15m, sourceName) {
  if ((!candles5m || candles5m.length === 0) && (!candles15m || candles15m.length === 0)) {
    return null;
  }
  const skipZero = sourceName === 'YAHOO';
  const rustScr = rustBridge.computeScreener(candles5m, candles15m, skipZero);
  if (rustScr) {
    return {
      coin: coinLabel,
      source: sourceName,
      ...rustScr,
      timestamp: Date.now(),
    };
  }
  return {
    coin: coinLabel,
    source: sourceName,
    m5: parseScreenerCandleList(candles5m, skipZero),
    m15: parseScreenerCandleList(candles15m, skipZero),
    timestamp: Date.now(),
  };
}

class HyperliquidConnector {
  constructor() {
    this.activeWalletAddress = null;
    this.liveTradingEnabled = false;
    this.bookCache = {};
    this.screenerCache = {};
    this.bookProviderCache = new Map();
    this.screenerProviderCache = new Map();
    this.hip3Universe = null;
    this.hip3UniverseTs = 0;
    this.metaCtxCache = null;
    this.metaCtxCacheTs = 0;
  }

  async ensureHip3Universe() {
    if (this.hip3Universe && (Date.now() - this.hip3UniverseTs < HIP3_UNIVERSE_TTL_MS)) {
      return this.hip3Universe;
    }
    try {
      const res = await axios.post(HL_INFO_URL, { type: 'meta', dex: 'xyz' }, { timeout: 4500 });
      const list = Array.isArray(res.data?.universe) ? res.data.universe : [];
      if (list.length > 0) {
        this.hip3Universe = new Set(list.map(u => String(u.name || '').toUpperCase()).filter(Boolean));
        this.hip3UniverseTs = Date.now();
      }
    } catch (_) {}
    return this.hip3Universe;
  }

  getHip3Candidates(meta, universe) {
    const out = [];
    const primary = meta.hip3Coin;
    if (primary && (!universe || universe.has(primary.toUpperCase()))) {
      out.push({ coin: primary, source: 'HL-XYZ' });
    }
    const vntl = HIP3_VNTL_BACKUP[meta.base] || HIP3_VNTL_BACKUP[meta.rawBase];
    if (vntl && !out.some(c => c.coin === vntl)) {
      out.push({ coin: vntl, source: 'HL-VNTL' });
    }
    return out;
  }

  async fetchHip3Book(meta) {
    const universe = await this.ensureHip3Universe();
    const candidates = this.getHip3Candidates(meta, universe);
    for (const cand of candidates) {
      try {
        const res = await axios.post(
          HL_INFO_URL,
          { type: 'l2Book', coin: cand.coin },
          { headers: { 'Content-Type': 'application/json' }, timeout: 4000 }
        );
        const data = res.data;
        if (data && Array.isArray(data.levels) && data.levels.length >= 2) {
          const bids = (data.levels[0] || []).map(b => ({ price: b.px, size: b.sz, orders: b.n || 1 }));
          const asks = (data.levels[1] || []).map(a => ({ price: a.px, size: a.sz, orders: a.n || 1 }));
          const formatted = formatOrderbookLevels(meta.base, bids, asks, cand.source);
          if (formatted) return formatted;
        }
      } catch (_) {}
    }
    return null;
  }

  async fetchHip3Screener(meta) {
    const universe = await this.ensureHip3Universe();
    const candidates = this.getHip3Candidates(meta, universe);
    const nowMs = Date.now();
    for (const cand of candidates) {
      try {
        const [res5m, res15m] = await Promise.all([
          axios.post(HL_INFO_URL, { type: 'candleSnapshot', req: { coin: cand.coin, interval: '5m', startTime: nowMs - 4 * 3600 * 1000 } }, { timeout: 4000 }),
          axios.post(HL_INFO_URL, { type: 'candleSnapshot', req: { coin: cand.coin, interval: '15m', startTime: nowMs - 12 * 3600 * 1000 } }, { timeout: 4000 }),
        ]);
        const c5 = (Array.isArray(res5m.data) ? res5m.data : []).map(k => ({ open: k.o, close: k.c, volume: k.v, trades: parseInt(k.n, 10) || 0 }));
        const c15 = (Array.isArray(res15m.data) ? res15m.data : []).map(k => ({ open: k.o, close: k.c, volume: k.v, trades: parseInt(k.n, 10) || 0 }));
        const formatted = formatScreenerStats(meta.base, c5, c15, cand.source);
        if (formatted) return formatted;
      } catch (_) {}
    }
    return null;
  }

  formatScreenerStats(coinLabel, candles5m, candles15m, sourceName = 'YAHOO') {
    return formatScreenerStats(coinLabel, candles5m, candles15m, sourceName) || emptyScreener(coinLabel, sourceName);
  }

  getCachedWinner(map, key) {
    const entry = map.get(key);
    if (!entry) return null;
    if (Date.now() - entry.ts > PROVIDER_CACHE_TTL_MS) {
      map.delete(key);
      return null;
    }
    return entry.provider;
  }

  setCachedWinner(map, key, provider) {
    map.set(key, { provider, ts: Date.now() });
  }

  // --- Exchange Public REST Orderbook Adapters ---
  async fetchHyperliquidBook(meta) {
    const candidates = [meta.hlCoin];
    if (meta.rawBase && meta.rawBase !== meta.hlCoin) candidates.push(meta.rawBase);
    if (meta.base && !candidates.includes(meta.base)) candidates.push(meta.base);

    for (const c of candidates) {
      try {
        const res = await axios.post(
          HL_INFO_URL,
          { type: 'l2Book', coin: c },
          { headers: { 'Content-Type': 'application/json' }, timeout: 4000 }
        );
        const data = res.data;
        if (data && Array.isArray(data.levels) && data.levels.length >= 2) {
          const bids = (data.levels[0] || []).map(b => ({ price: b.px, size: b.sz, orders: b.n || 1 }));
          const asks = (data.levels[1] || []).map(a => ({ price: a.px, size: a.sz, orders: a.n || 1 }));
          const formatted = formatOrderbookLevels(meta.base, bids, asks, 'HYPERLIQUID');
          if (formatted) return formatted;
        }
      } catch (_) {}
    }
    return null;
  }

  async fetchBybitBook(meta) {
    const symbol = `${meta.base}${meta.quote}`;
    const cats = meta.isPerp ? ['linear', 'spot'] : ['linear', 'spot'];
    for (const category of cats) {
      try {
        const res = await axios.get('https://api.bybit.com/v5/market/orderbook', {
          params: { category, symbol, limit: 15 },
          timeout: 4000,
        });
        const r = res.data && res.data.result;
        if (r && (Array.isArray(r.b) || Array.isArray(r.a))) {
          const bids = (r.b || []).map(([px, sz]) => ({ price: px, size: sz, orders: 1 }));
          const asks = (r.a || []).map(([px, sz]) => ({ price: px, size: sz, orders: 1 }));
          const formatted = formatOrderbookLevels(meta.base, bids, asks, 'BYBIT');
          if (formatted) return formatted;
        }
      } catch (_) {}
    }
    return null;
  }

  async fetchOkxBook(meta) {
    const instIds = meta.isPerp
      ? [`${meta.base}-${meta.quote}-SWAP`, `${meta.base}-${meta.quote}`]
      : [`${meta.base}-${meta.quote}-SWAP`, `${meta.base}-${meta.quote}`];
    for (const instId of instIds) {
      try {
        const res = await axios.get('https://www.okx.com/api/v5/market/books', {
          params: { instId, sz: 15 },
          timeout: 4000,
        });
        const row = res.data && Array.isArray(res.data.data) && res.data.data[0];
        if (row && (Array.isArray(row.bids) || Array.isArray(row.asks))) {
          const bids = (row.bids || []).map(b => ({ price: b[0], size: b[1], orders: parseInt(b[3], 10) || 1 }));
          const asks = (row.asks || []).map(a => ({ price: a[0], size: a[1], orders: parseInt(a[3], 10) || 1 }));
          const formatted = formatOrderbookLevels(meta.base, bids, asks, 'OKX');
          if (formatted) return formatted;
        }
      } catch (_) {}
    }
    return null;
  }

  async fetchMexcBook(meta) {
    try {
      const res = await axios.get('https://api.mexc.com/api/v3/depth', {
        params: { symbol: `${meta.base}${meta.quote}`, limit: 15 },
        timeout: 4000,
      });
      const d = res.data;
      if (d && (Array.isArray(d.bids) || Array.isArray(d.asks))) {
        const bids = (d.bids || []).map(([px, sz]) => ({ price: px, size: sz, orders: 1 }));
        const asks = (d.asks || []).map(([px, sz]) => ({ price: px, size: sz, orders: 1 }));
        return formatOrderbookLevels(meta.base, bids, asks, 'MEXC');
      }
    } catch (_) {}
    return null;
  }

  async fetchGateBook(meta) {
    try {
      const res = await axios.get('https://api.gateio.ws/api/v4/spot/order_book', {
        params: { currency_pair: `${meta.base}_${meta.quote}`, limit: 15 },
        timeout: 4000,
      });
      const d = res.data;
      if (d && (Array.isArray(d.bids) || Array.isArray(d.asks))) {
        const bids = (d.bids || []).map(([px, sz]) => ({ price: px, size: sz, orders: 1 }));
        const asks = (d.asks || []).map(([px, sz]) => ({ price: px, size: sz, orders: 1 }));
        return formatOrderbookLevels(meta.base, bids, asks, 'GATE');
      }
    } catch (_) {}
    return null;
  }

  async fetchBinanceBook(meta) {
    const symbol = `${meta.cexBase || meta.base}${meta.quote}`;
    const urls = (meta.isPerp || meta.isStockOrBenchmark)
      ? ['https://fapi.binance.com/fapi/v1/depth', 'https://api.binance.com/api/v3/depth']
      : ['https://api.binance.com/api/v3/depth', 'https://fapi.binance.com/fapi/v1/depth'];
    for (const url of urls) {
      try {
        const res = await axios.get(url, { params: { symbol, limit: 15 }, timeout: 4000 });
        const d = res.data;
        if (d && (Array.isArray(d.bids) || Array.isArray(d.asks))) {
          const bids = (d.bids || []).map(([px, sz]) => ({ price: px, size: sz, orders: 1 }));
          const asks = (d.asks || []).map(([px, sz]) => ({ price: px, size: sz, orders: 1 }));
          const formatted = formatOrderbookLevels(meta.base, bids, asks, 'BINANCE');
          if (formatted) return formatted;
        }
      } catch (_) {}
    }
    return null;
  }

  // --- Exchange Public REST Screener (5m & 15m) Adapters ---
  async fetchHyperliquidScreener(meta) {
    const candidates = [meta.hlCoin];
    if (meta.rawBase && meta.rawBase !== meta.hlCoin) candidates.push(meta.rawBase);
    if (meta.base && !candidates.includes(meta.base)) candidates.push(meta.base);
    const nowMs = Date.now();

    for (const c of candidates) {
      try {
        const [res5m, res15m] = await Promise.all([
          axios.post(HL_INFO_URL, { type: 'candleSnapshot', req: { coin: c, interval: '5m', startTime: nowMs - 4 * 3600 * 1000 } }, { timeout: 4000 }),
          axios.post(HL_INFO_URL, { type: 'candleSnapshot', req: { coin: c, interval: '15m', startTime: nowMs - 12 * 3600 * 1000 } }, { timeout: 4000 }),
        ]);
        const c5 = (Array.isArray(res5m.data) ? res5m.data : []).map(k => ({ open: k.o, close: k.c, volume: k.v, trades: parseInt(k.n, 10) || 0 }));
        const c15 = (Array.isArray(res15m.data) ? res15m.data : []).map(k => ({ open: k.o, close: k.c, volume: k.v, trades: parseInt(k.n, 10) || 0 }));
        const formatted = formatScreenerStats(meta.base, c5, c15, 'HYPERLIQUID');
        if (formatted) return formatted;
      } catch (_) {}
    }
    return null;
  }

  async fetchBybitScreener(meta) {
    const symbol = `${meta.base}${meta.quote}`;
    for (const category of ['linear', 'spot']) {
      try {
        const [r5, r15] = await Promise.all([
          axios.get('https://api.bybit.com/v5/market/kline', { params: { category, symbol, interval: '5', limit: 5 }, timeout: 4000 }),
          axios.get('https://api.bybit.com/v5/market/kline', { params: { category, symbol, interval: '15', limit: 5 }, timeout: 4000 }),
        ]);
        // Bybit returns newest-first: [startTime, open, high, low, close, volume, turnover]
        const mapBybit = list => (Array.isArray(list) ? list.slice().reverse() : []).map(k => ({
          open: parseFloat(k[1]),
          close: parseFloat(k[4]),
          volume: parseFloat(k[5]),
          quoteVolume: parseFloat(k[6]),
          trades: null,
        }));
        const formatted = formatScreenerStats(meta.base, mapBybit(r5.data?.result?.list), mapBybit(r15.data?.result?.list), 'BYBIT');
        if (formatted) return formatted;
      } catch (_) {}
    }
    return null;
  }

  async fetchOkxScreener(meta) {
    for (const instId of [`${meta.base}-${meta.quote}-SWAP`, `${meta.base}-${meta.quote}`]) {
      try {
        const [r5, r15] = await Promise.all([
          axios.get('https://www.okx.com/api/v5/market/candles', { params: { instId, bar: '5m', limit: 5 }, timeout: 4000 }),
          axios.get('https://www.okx.com/api/v5/market/candles', { params: { instId, bar: '15m', limit: 5 }, timeout: 4000 }),
        ]);
        // OKX returns newest-first: [ts, o, h, l, c, vol, volCcy, volCcyQuote, confirm]
        const mapOkx = list => (Array.isArray(list) ? list.slice().reverse() : []).map(k => ({
          open: parseFloat(k[1]),
          close: parseFloat(k[4]),
          volume: parseFloat(k[5]),
          quoteVolume: parseFloat(k[7]) || 0,
          trades: null,
        }));
        const formatted = formatScreenerStats(meta.base, mapOkx(r5.data?.data), mapOkx(r15.data?.data), 'OKX');
        if (formatted) return formatted;
      } catch (_) {}
    }
    return null;
  }

  async fetchMexcScreener(meta) {
    try {
      const symbol = `${meta.base}${meta.quote}`;
      const [r5, r15] = await Promise.all([
        axios.get('https://api.mexc.com/api/v3/klines', { params: { symbol, interval: '5m', limit: 5 }, timeout: 4000 }),
        axios.get('https://api.mexc.com/api/v3/klines', { params: { symbol, interval: '15m', limit: 5 }, timeout: 4000 }),
      ]);
      // MEXC returns oldest-first: [openTime, o, h, l, c, vol, closeTime, quoteVol]
      const mapMexc = list => (Array.isArray(list) ? list : []).map(k => ({
        open: parseFloat(k[1]),
        close: parseFloat(k[4]),
        volume: parseFloat(k[5]),
        quoteVolume: parseFloat(k[7]) || 0,
        trades: null,
      }));
      return formatScreenerStats(meta.base, mapMexc(r5.data), mapMexc(r15.data), 'MEXC');
    } catch (_) {}
    return null;
  }

  async fetchGateScreener(meta) {
    try {
      const pair = `${meta.base}_${meta.quote}`;
      const [r5, r15] = await Promise.all([
        axios.get('https://api.gateio.ws/api/v4/spot/candlesticks', { params: { currency_pair: pair, interval: '5m', limit: 5 }, timeout: 4000 }),
        axios.get('https://api.gateio.ws/api/v4/spot/candlesticks', { params: { currency_pair: pair, interval: '15m', limit: 5 }, timeout: 4000 }),
      ]);
      // Gate.io oldest-first: [ts, quoteVol, close, high, low, open, baseVol]
      const mapGate = list => (Array.isArray(list) ? list : []).map(k => ({
        open: parseFloat(k[5]),
        close: parseFloat(k[2]),
        volume: parseFloat(k[6]),
        quoteVolume: parseFloat(k[1]) || 0,
        trades: null,
      }));
      return formatScreenerStats(meta.base, mapGate(r5.data), mapGate(r15.data), 'GATE');
    } catch (_) {}
    return null;
  }

  async fetchBinanceScreener(meta) {
    const symbol = `${meta.cexBase || meta.base}${meta.quote}`;
    const urls = (meta.isPerp || meta.isStockOrBenchmark)
      ? ['https://fapi.binance.com/fapi/v1/klines', 'https://api.binance.com/api/v3/klines']
      : ['https://api.binance.com/api/v3/klines', 'https://fapi.binance.com/fapi/v1/klines'];
    for (const url of urls) {
      try {
        const [r5, r15] = await Promise.all([
          axios.get(url, { params: { symbol, interval: '5m', limit: 5 }, timeout: 4000 }),
          axios.get(url, { params: { symbol, interval: '15m', limit: 5 }, timeout: 4000 }),
        ]);
        // Binance oldest-first: [openTime, o, h, l, c, vol, closeTime, quoteVol, numTrades]
        const mapBn = list => (Array.isArray(list) ? list : []).map(k => ({
          open: parseFloat(k[1]),
          close: parseFloat(k[4]),
          volume: parseFloat(k[5]),
          quoteVolume: parseFloat(k[7]) || 0,
          trades: parseInt(k[8], 10) || 0,
        }));
        const formatted = formatScreenerStats(meta.base, mapBn(r5.data), mapBn(r15.data), 'BINANCE');
        if (formatted) return formatted;
      } catch (_) {}
    }
    return null;
  }

  /**
   * Fetch L2 Orderbook from Hyperliquid (incl. HIP-3 xyz/vntl for US stocks/indices/commodities)
   * with smart multi-exchange fallback and short-TTL rate-limit cache
   */
  async getL2Book(coin = 'BTC', fullSymbol = '') {
    const meta = parseSymbolMeta(coin, fullSymbol);
    const cacheKey = (fullSymbol || meta.base).toUpperCase();
    const fresh = this.bookCache[cacheKey];
    if (fresh && (Date.now() - fresh.timestamp < BOOK_FRESH_TTL_MS)) {
      return fresh;
    }

    const cachedWinner = this.getCachedWinner(this.bookProviderCache, cacheKey);
    const providers = getProviderOrder(meta, cachedWinner);

    const adapters = {
      hip3: () => this.fetchHip3Book(meta),
      hyperliquid: () => this.fetchHyperliquidBook(meta),
      bybit: () => this.fetchBybitBook(meta),
      okx: () => this.fetchOkxBook(meta),
      mexc: () => this.fetchMexcBook(meta),
      gate: () => this.fetchGateBook(meta),
      binance: () => this.fetchBinanceBook(meta),
    };

    for (const name of providers) {
      if (!adapters[name]) continue;
      const result = await adapters[name]();
      if (result && !result.empty) {
        this.setCachedWinner(this.bookProviderCache, cacheKey, name);
        this.bookCache[cacheKey] = result;
        return result;
      }
    }

    if (this.bookCache[cacheKey]) return this.bookCache[cacheKey];
    return emptyOrderbook(meta.base, 'NONE');
  }

  /**
   * Fetch 5M & 15M Screener Statistics with smart multi-exchange + HIP-3 fallback
   */
  async getScreener(coin = 'BTC', fullSymbol = '') {
    const meta = parseSymbolMeta(coin, fullSymbol);
    const cacheKey = (fullSymbol || meta.base).toUpperCase();
    const fresh = this.screenerCache[cacheKey];
    if (fresh && (Date.now() - fresh.timestamp < SCREENER_FRESH_TTL_MS)) {
      return fresh;
    }

    const cachedWinner = this.getCachedWinner(this.screenerProviderCache, cacheKey);
    const providers = getProviderOrder(meta, cachedWinner);

    const adapters = {
      hip3: () => this.fetchHip3Screener(meta),
      hyperliquid: () => this.fetchHyperliquidScreener(meta),
      bybit: () => this.fetchBybitScreener(meta),
      okx: () => this.fetchOkxScreener(meta),
      mexc: () => this.fetchMexcScreener(meta),
      gate: () => this.fetchGateScreener(meta),
      binance: () => this.fetchBinanceScreener(meta),
    };

    for (const name of providers) {
      const result = await adapters[name]();
      if (result) {
        this.setCachedWinner(this.screenerProviderCache, cacheKey, name);
        this.screenerCache[cacheKey] = result;
        return result;
      }
    }

    if (this.screenerCache[cacheKey]) return this.screenerCache[cacheKey];
    return emptyScreener(meta.base, 'NONE');
  }

  /**
   * Fetch complete Ticker Bar details matching Hyperliquid header
   */
  async getTickerDetails(coin = 'BTC') {
    const coinName = normalizeCoin(coin);
    try {
      let metaData = null;
      const now = Date.now();
      if (this.metaCtxCache && (now - this.metaCtxCacheTs) < 10000) {
        metaData = this.metaCtxCache;
      } else {
        try {
          const res = await axios.post(
            HL_INFO_URL,
            { type: 'metaAndAssetCtxs' },
            { headers: { 'Content-Type': 'application/json' }, timeout: 4500 }
          );
          if (Array.isArray(res.data) && res.data.length >= 2) {
            metaData = res.data;
            this.metaCtxCache = metaData;
            this.metaCtxCacheTs = now;
          }
        } catch (fetchErr) {
          if (this.metaCtxCache) {
            metaData = this.metaCtxCache;
          } else {
            throw fetchErr;
          }
        }
      }
      const universe = metaData?.[0]?.universe || [];
      const ctxs = metaData?.[1] || [];
      const idx = universe.findIndex(u => u.name === coinName);
      
      let markPx = 0, oraclePx = 0, chgPct = 0, oiUsd = 0, vlmUsd = 0, fundingPct = 0;
      if (idx !== -1 && ctxs[idx]) {
        const ctx = ctxs[idx];
        markPx = parseFloat(ctx.markPx) || 0;
        oraclePx = parseFloat(ctx.oraclePx || ctx.markPx) || markPx;
        const prevDayPx = parseFloat(ctx.prevDayPx) || markPx;
        chgPct = prevDayPx > 0 ? ((markPx - prevDayPx) / prevDayPx) * 100 : 0;
        oiUsd = (parseFloat(ctx.openInterest) || 0) * markPx;
        vlmUsd = parseFloat(ctx.dayNtlVlm) || 0;
        fundingPct = (parseFloat(ctx.funding) || 0) * 100;
      }

      function fmtUsd(v) {
        if (v >= 1e12) return '$' + (v / 1e12).toFixed(2) + 't';
        if (v >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'b';
        if (v >= 1e6) return '$' + (v / 1e6).toFixed(2) + 'm';
        if (v >= 1e3) return '$' + (v / 1e3).toFixed(1) + 'k';
        return '$' + v.toFixed(2);
      }

      const SUPPLIES = {
        BTC: { circ: 19800000, total: 21000000 },
        ETH: { circ: 120500000, total: 120500000 },
        SOL: { circ: 470000000, total: 590000000 },
        HYPE: { circ: 333000000, total: 1000000000 },
        SUI: { circ: 2850000000, total: 10000000000 },
        ARB: { circ: 4100000000, total: 10000000000 },
      };
      const sup = SUPPLIES[coinName] || { circ: 100000000, total: 100000000 };
      const mcap = sup.circ * markPx;
      const fdv = sup.total * markPx;

      const fmtTickerPx = (px) => {
        if (!px || isNaN(px)) return '--';
        if (px >= 1000) return '$' + px.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        if (px >= 1) return '$' + px.toFixed(2);
        return '$' + px.toFixed(4);
      };

      return {
        coin: coinName,
        symbol: `${coinName}-USDC`,
        exchange: 'HYPERLIQUID',
        last: fmtTickerPx(markPx),
        rawLast: markPx,
        index: fmtTickerPx(oraclePx),
        change: (chgPct >= 0 ? '+' : '') + chgPct.toFixed(2) + '%',
        rawChange: chgPct,
        volume: fmtUsd(vlmUsd),
        openInterest: fmtUsd(oiUsd),
        funding: fundingPct.toFixed(4) + '%',
        rawFunding: fundingPct,
        marketcap: fmtUsd(mcap),
        fdv: fmtUsd(fdv),
        timestamp: Date.now(),
      };
    } catch (e) {
      return {
        coin: coinName,
        symbol: `${coinName}-USDC`,
        exchange: 'HYPERLIQUID',
        last: '--',
        rawLast: 0,
        index: '--',
        change: '0.00%',
        rawChange: 0,
        volume: '--',
        openInterest: '--',
        funding: '0.0000%',
        marketcap: '--',
        fdv: '--',
      };
    }
  }

  /**
   * Get Account State: Either Connected Hyperliquid / EVM Wallet (USDC Equity) or Paper Account
   */
  async getAccountState(walletAddress = null) {
    const targetAddress = walletAddress || this.activeWalletAddress;
    if (!targetAddress) {
      // Return Paper Trader state as default available capital
      const status = paperTraderInstance.getStatus();
      return {
        connected: false,
        mode: 'PAPER',
        walletAddress: null,
        available: status.balance || 10000.0,
        equity: status.equity || 10000.0,
        positionsCount: status.openPositions?.length || 0,
        positions: status.openPositions || [],
        dailyPnl: status.dailyPnl || 0.0,
      };
    }

    let hlAccountValue = 0;
    let hlWithdrawable = 0;
    let hlMarginUsed = 0;
    let positions = [];
    let spotUsdc = 0;
    let arbUsdc = 0;

    // 1. Query Hyperliquid Perpetual Clearinghouse State (Account Value in USDC)
    try {
      const res = await axios.post(
        HL_INFO_URL,
        { type: 'clearinghouseState', user: targetAddress },
        { headers: { 'Content-Type': 'application/json' }, timeout: 4000 }
      );

      const d = res.data;
      const margin = d.marginSummary || {};
      hlAccountValue = parseFloat(margin.accountValue || 0);
      hlWithdrawable = parseFloat(d.withdrawable || margin.accountValue || 0);
      hlMarginUsed = parseFloat(margin.totalMarginUsed || 0);
      positions = (d.assetPositions || []).map(p => {
        const pos = p.position || {};
        return {
          coin: pos.coin,
          szi: parseFloat(pos.szi),
          side: parseFloat(pos.szi) > 0 ? 'LONG' : 'SHORT',
          entryPx: parseFloat(pos.entryPx),
          unrealizedPnl: parseFloat(pos.unrealizedPnl),
          leverage: pos.leverage?.value || 1,
          liquidationPx: pos.liquidationPx ? parseFloat(pos.liquidationPx) : null,
        };
      });
    } catch (e) {
      // Non-fatal if address is fresh or network timeout
    }

    // 2. Query Hyperliquid Spot Balances for USDC
    try {
      const res = await axios.post(
        HL_INFO_URL,
        { type: 'spotClearinghouseState', user: targetAddress },
        { headers: { 'Content-Type': 'application/json' }, timeout: 4000 }
      );
      const balances = res.data?.balances || [];
      const usdcItem = balances.find(b => b.coin === 'USDC');
      if (usdcItem) {
        spotUsdc = parseFloat(usdcItem.total || 0);
      }
    } catch (e) {}

    // 3. Query Arbitrum Native ERC-20 USDC balance directly in connected wallet
    try {
      const provider = new ethers.JsonRpcProvider(ARBITRUM_RPC_URL);
      const usdcContract = new ethers.Contract(
        ARB_USDC_CONTRACT,
        ['function balanceOf(address) view returns (uint256)'],
        provider
      );
      const bal = await usdcContract.balanceOf(targetAddress);
      arbUsdc = parseFloat(ethers.formatUnits(bal, 6));
    } catch (e) {}

    const totalUsdcEquity = Math.round((hlAccountValue + spotUsdc + arbUsdc) * 100) / 100;
    const totalAvailable = Math.round((hlWithdrawable + spotUsdc + arbUsdc) * 100) / 100;

    return {
      connected: true,
      mode: 'HYPERLIQUID_LIVE',
      walletAddress: targetAddress,
      available: totalAvailable,
      equity: totalUsdcEquity,
      usdcEquity: totalUsdcEquity,
      usdcBreakdown: {
        hlPerpAccountValue: hlAccountValue,
        hlSpotUsdc: spotUsdc,
        arbitrumWalletUsdc: arbUsdc,
        total: totalUsdcEquity,
      },
      marginUsed: hlMarginUsed,
      positionsCount: positions.length,
      positions,
    };
  }

  /**
   * Execute Order: Route to Paper Trader or Hyperliquid Live DEX
   */
  async executeTrade({ coin = 'BTC', side = 'LONG', orderType = 'MARKET', size = 0, notional = 0, price = 0, mode = 'paper', reduceOnly = false, tp = null, sl = null }) {
    const coinName = normalizeCoin(coin);
    const sym = `BINANCE:${coinName}USDT`; // default symbol representation for paper trader

    if (mode === 'paper' || !this.activeWalletAddress) {
      // Execute in Paper Trader
      const notionalVal = notional > 0 ? notional : (size * (price || 1));
      if (notionalVal <= 0) {
        throw new Error('Please specify a positive size or notional amount');
      }

      // If reduce-only and has position, close it
      if (reduceOnly) {
        const existing = paperTraderInstance.portfolio.positions.find(p => p.symbol.includes(coinName));
        if (existing) {
          const currentPrice = price || existing.entryPrice;
          paperTraderInstance.closePosition(existing.id, currentPrice, 'Manual Reduce-Only Close from Terminal Dock');
          return {
            status: 'SUCCESS',
            mode: 'PAPER',
            action: 'CLOSE',
            positionId: existing.id,
            symbol: existing.symbol,
            price: currentPrice,
          };
        }
      }

      const strategyName = 'Manual Terminal Execution';
      const reason = `Manual ${side} order on ${coinName} via Proliquid Trading Deck. TP: ${tp || 'auto'}, SL: ${sl || 'auto'}`;
      
      const pos = await paperTraderInstance.openPosition(sym, side.toUpperCase(), strategyName, reason);
      if (pos && tp) pos.takeProfit = parseFloat(tp);
      if (pos && sl) pos.stopLoss = parseFloat(sl);
      paperTraderInstance.savePortfolio();

      return {
        status: 'SUCCESS',
        mode: 'PAPER',
        order: {
          id: pos?.id || ('ord_' + Date.now()),
          symbol: sym,
          coin: coinName,
          side: side.toUpperCase(),
          notional: notionalVal,
          price: price || pos?.entryPrice,
          tp: pos?.takeProfit,
          sl: pos?.stopLoss,
        },
      };
    }

    // LIVE HYPERLIQUID EXECUTION
    // Requires user's agent wallet key or EIP-712 signer
    throw new Error('Hyperliquid Live Order Execution requires configured agent API key. Connect wallet in settings.');
  }
}

const hyperliquidInstance = new HyperliquidConnector();

module.exports = {
  HyperliquidConnector,
  hyperliquidInstance,
  normalizeCoin,
  parseSymbolMeta,
  emptyOrderbook,
  emptyScreener,
  formatScreenerStats,
};

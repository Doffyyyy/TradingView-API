/**
 * Standalone Multi-User DEX Auto-Trade Engine
 *
 * Completely decoupled from PaperTradingEngine & paper_portfolio.json.
 * - Disabled by default for every user (manual trading mode).
 * - When a user enables Auto Trade in the "DEX & Positions" tab, scans
 *   15m indicators and evaluates their selected built-in or custom strategy.
 * - Executes live/testnet orders strictly on that user's own Variational API
 *   (or logs Hyperliquid signals when target is 'hyperliquid').
 * - Zero background market requests when no user has Auto Trade enabled.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { fetchCandles, calcEMA, calcRSI, calcMACD, calcSupertrend } = require('./indicators');
const { userProfileManager } = require('./userProfileManager');
const { variationalConnector } = require('./variational');
const rustBridge = require('../rustBridge');

const DATA_DIR = path.join(__dirname, '..', '..', 'data', 'user_dex_autotrade');
const DEFAULT_SYMBOLS = [
  'BINANCE:BTCUSDT',
  'BINANCE:ETHUSDT',
  'BYBIT:HYPEUSDT',
  'BINANCE:SOLUSDT',
  'BINANCE:TAOUSDT',
  'BINANCE:SUIUSDT',
  'BINANCE:NEARUSDT',
  'BINANCE:LINKUSDT',
];

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (_) {}
  }
}

function sanitizeUserId(userId) {
  return String(userId || 'guest').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'guest';
}

function cleanCoin(sym) {
  if (!sym) return '';
  let s = String(sym).toUpperCase().trim();
  if (s.includes(':')) s = s.split(':')[1];
  return s.replace(/\.P$/i, '').replace(/[-_]?(USDT|USDC|USD|FDUSD|PERP)$/i, '').trim();
}

function calcAtr(candles, period = 14) {
  if (!Array.isArray(candles) || candles.length < period + 1) return 0;
  let sum = 0;
  const start = candles.length - period;
  for (let i = start; i < candles.length; i++) {
    const cur = candles[i];
    const prev = candles[i - 1];
    const tr = Math.max(
      cur.high - cur.low,
      Math.abs(cur.high - prev.close),
      Math.abs(cur.low - prev.close)
    );
    sum += tr;
  }
  return sum / period;
}

function roundPrice(p) {
  const n = Number(p);
  if (!isFinite(n) || n <= 0) return 0;
  if (n >= 1000) return Math.round(n * 100) / 100;
  if (n >= 10) return Math.round(n * 1000) / 1000;
  if (n >= 1) return Math.round(n * 10000) / 10000;
  return Math.round(n * 1e6) / 1e6;
}

function buildMarketSnapshot(symbol, candles) {
  if (!Array.isArray(candles) || candles.length < 60) return null;
  const rustSnap = rustBridge.buildMarketSnapshot(candles);
  if (rustSnap) {
    return { symbol, ...rustSnap };
  }
  const closes = candles.map(c => Number(c.close));
  const last = candles[candles.length - 1];
  const price = Number(last.close);
  if (!isFinite(price) || price <= 0) return null;

  const ema10Arr = calcEMA(closes, 10);
  const ema20Arr = calcEMA(closes, 20);
  const ema50Arr = calcEMA(closes, 50);
  const rsiArr = calcRSI(closes, 14);
  const macdObj = calcMACD(closes, 12, 26, 9);
  const stArr = calcSupertrend(candles, 10, 3);
  const atr = calcAtr(candles, 14) || price * 0.012;

  const histSeries = macdObj && macdObj.series && Array.isArray(macdObj.series.hist)
    ? macdObj.series.hist
    : [];
  const lastSt = stArr.length > 0 ? stArr[stArr.length - 1] : null;
  const supertrendDir = lastSt ? (lastSt.trend === 1 || lastSt.direction === 1 ? 1 : -1) : 0;

  return {
    symbol,
    price,
    high: Number(last.high),
    low: Number(last.low),
    volume: Number(last.volume || 0),
    ema10: ema10Arr.length ? ema10Arr[ema10Arr.length - 1] : price,
    ema20: ema20Arr.length ? ema20Arr[ema20Arr.length - 1] : price,
    ema50: ema50Arr.length ? ema50Arr[ema50Arr.length - 1] : price,
    rsi: rsiArr.length ? rsiArr[rsiArr.length - 1] : 50,
    atr,
    supertrend: supertrendDir,
    supertrendDir,
    macd: macdObj ? macdObj.macd : 0,
    macdSignal: macdObj ? macdObj.signal : 0,
    macdHist: macdObj ? macdObj.histogram : 0,
    prevMacdHist: histSeries.length >= 2 ? histSeries[histSeries.length - 2] : 0,
  };
}

class DexAutoTradeEngine {
  constructor() {
    this.configs = new Map();
    this.loopTimer = null;
    this.isTicking = false;
    this.warnTimestamps = new Map();
    ensureDir();
  }

  _defaultConfig(userId) {
    return {
      userId: String(userId || 'guest'),
      enabled: false,
      dexTarget: 'variational',
      notionalUsd: 100,
      maxPositions: 2,
      activeStrategyId: 'builtin_oliver_kell',
      symbols: DEFAULT_SYMBOLS.slice(),
      logs: [],
      cooldowns: {},
      updatedAt: null,
    };
  }

  _loadRaw(userId) {
    const safeId = sanitizeUserId(userId);
    if (this.configs.has(safeId)) {
      return this.configs.get(safeId);
    }
    const filePath = path.join(DATA_DIR, `${safeId}.json`);
    let cfg = this._defaultConfig(userId);
    if (fs.existsSync(filePath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        cfg = Object.assign(cfg, parsed, { userId: parsed.userId || String(userId || 'guest') });
        if (!Array.isArray(cfg.logs)) cfg.logs = [];
        if (!cfg.cooldowns || typeof cfg.cooldowns !== 'object') cfg.cooldowns = {};
        if (!Array.isArray(cfg.symbols) || cfg.symbols.length === 0) cfg.symbols = DEFAULT_SYMBOLS.slice();
      } catch (_) {}
    }
    this.configs.set(safeId, cfg);
    return cfg;
  }

  _saveRaw(userId, cfg) {
    const safeId = sanitizeUserId(userId);
    cfg.updatedAt = new Date().toISOString();
    this.configs.set(safeId, cfg);
    try {
      ensureDir();
      fs.writeFileSync(path.join(DATA_DIR, `${safeId}.json`), JSON.stringify(cfg, null, 2), 'utf8');
    } catch (_) {
      // Cloud Run ephemeral FS fallback: keep config in memory
    }
  }

  _appendLog(cfg, msg) {
    const ts = new Date().toISOString().slice(11, 19);
    cfg.logs.unshift(`[${ts}] ${msg}`);
    if (cfg.logs.length > 40) cfg.logs = cfg.logs.slice(0, 40);
  }

  getUserConfig(userId) {
    const cfg = this._loadRaw(userId);
    let activeStrategy = null;
    try {
      activeStrategy = userProfileManager.getActiveStrategy(userId);
    } catch (_) {}

    let varioReady = false;
    try {
      const vCfg = variationalConnector.getUserConfig(userId);
      varioReady = Boolean(vCfg && vCfg.hasApiKey);
    } catch (_) {}

    let hlReady = false;
    try {
      const hCfg = userProfileManager.getUserHlAgent(userId);
      hlReady = Boolean(hCfg && hCfg.configured);
    } catch (_) {}

    return {
      userId: cfg.userId,
      enabled: Boolean(cfg.enabled),
      dexTarget: cfg.dexTarget === 'hyperliquid' ? 'hyperliquid' : 'variational',
      notionalUsd: Number(cfg.notionalUsd) || 100,
      maxPositions: Number(cfg.maxPositions) || 2,
      activeStrategyId: activeStrategy ? activeStrategy.id : cfg.activeStrategyId,
      activeStrategy,
      symbols: cfg.symbols.slice(),
      logs: cfg.logs.slice(0, 25),
      dexReady: {
        variational: varioReady,
        hyperliquid: hlReady,
      },
      updatedAt: cfg.updatedAt,
    };
  }

  updateUserConfig(userId, patch = {}) {
    const cfg = this._loadRaw(userId);
    const changes = [];

    if (typeof patch.enabled === 'boolean' && patch.enabled !== cfg.enabled) {
      cfg.enabled = patch.enabled;
      changes.push(cfg.enabled ? 'Auto Trade đã BẬT' : 'Auto Trade đã TẮT (chế độ thủ công)');
    }
    if (patch.dexTarget === 'variational' || patch.dexTarget === 'hyperliquid') {
      if (patch.dexTarget !== cfg.dexTarget) {
        cfg.dexTarget = patch.dexTarget;
        changes.push(`Sàn thực thi: ${cfg.dexTarget.toUpperCase()}`);
      }
    }
    if (patch.notionalUsd !== undefined) {
      const n = Number(patch.notionalUsd);
      if (isFinite(n)) {
        cfg.notionalUsd = Math.max(10, Math.min(50000, Math.round(n * 100) / 100));
        changes.push(`Vốn mỗi lệnh: $${cfg.notionalUsd}`);
      }
    }
    if (patch.maxPositions !== undefined) {
      const mp = Math.floor(Number(patch.maxPositions));
      if (isFinite(mp)) {
        cfg.maxPositions = Math.max(1, Math.min(5, mp));
        changes.push(`Tối đa vị thế: ${cfg.maxPositions}`);
      }
    }
    if (patch.activeStrategyId) {
      try {
        const strat = userProfileManager.setActiveStrategy(userId, patch.activeStrategyId);
        cfg.activeStrategyId = strat.id;
        changes.push(`Chiến lược: ${strat.name}`);
      } catch (_) {
        cfg.activeStrategyId = String(patch.activeStrategyId);
      }
    }

    if (changes.length > 0) {
      this._appendLog(cfg, changes.join(' · '));
    }
    this._saveRaw(userId, cfg);
    return this.getUserConfig(userId);
  }

  getEnabledUsers() {
    ensureDir();
    try {
      const files = fs.readdirSync(DATA_DIR).filter(f => f.endsWith('.json'));
      for (const file of files) {
        const safeId = file.replace(/\.json$/, '');
        if (!this.configs.has(safeId)) {
          try {
            const parsed = JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8'));
            this.configs.set(safeId, Object.assign(this._defaultConfig(parsed.userId || safeId), parsed));
          } catch (_) {}
        }
      }
    } catch (_) {}

    const enabled = [];
    for (const cfg of this.configs.values()) {
      if (cfg && cfg.enabled === true) {
        enabled.push(cfg);
      }
    }
    return enabled;
  }

  evaluateBuiltinSignal(strategyId, market) {
    if (!market || !isFinite(market.price) || market.price <= 0) return null;
    const {
      price,
      ema10,
      ema20,
      ema50,
      rsi,
      atr = price * 0.012,
      supertrendDir = 0,
      macdHist = 0,
      prevMacdHist = 0,
    } = market;
    const safeAtr = Math.max(price * 0.004, atr);

    if (strategyId === 'builtin_oliver_kell') {
      const bullTrend = ema10 > ema20 && ema20 > ema50;
      const bearTrend = ema10 < ema20 && ema20 < ema50;
      const nearBullPullback = Math.abs(price - ema10) / price <= 0.012 || Math.abs(price - ema20) / price <= 0.012;
      const nearBearPullback = Math.abs(price - ema10) / price <= 0.012 || Math.abs(price - ema20) / price <= 0.012;
      if (bullTrend && nearBullPullback && rsi >= 38 && rsi <= 62) {
        return {
          action: 'BUY',
          stopLoss: roundPrice(price - safeAtr * 1.5),
          takeProfit: roundPrice(price + safeAtr * 3.3),
          reason: `Oliver Kell EMA Cycle Pullback (RSI ${rsi.toFixed(1)})`,
        };
      }
      if (bearTrend && nearBearPullback && rsi >= 38 && rsi <= 62) {
        return {
          action: 'SELL',
          stopLoss: roundPrice(price + safeAtr * 1.5),
          takeProfit: roundPrice(price - safeAtr * 3.3),
          reason: `Oliver Kell Bear EMA Cycle Pullback (RSI ${rsi.toFixed(1)})`,
        };
      }
      return null;
    }

    if (strategyId === 'builtin_astra_supertrend') {
      if (supertrendDir === 1 && macdHist > 0 && macdHist >= prevMacdHist && rsi < 68) {
        return {
          action: 'BUY',
          stopLoss: roundPrice(price - safeAtr * 1.8),
          takeProfit: roundPrice(price + safeAtr * 3.6),
          reason: `Astra-Supertrend Bull + MACD Momentum (RSI ${rsi.toFixed(1)})`,
        };
      }
      if (supertrendDir === -1 && macdHist < 0 && macdHist <= prevMacdHist && rsi > 32) {
        return {
          action: 'SELL',
          stopLoss: roundPrice(price + safeAtr * 1.8),
          takeProfit: roundPrice(price - safeAtr * 3.6),
          reason: `Astra-Supertrend Bear + MACD Momentum (RSI ${rsi.toFixed(1)})`,
        };
      }
      return null;
    }

    if (strategyId === 'builtin_luxalgo_smc') {
      if (price > ema20 && ema20 > ema50 && rsi >= 48 && rsi <= 66 && macdHist > 0) {
        return {
          action: 'BUY',
          stopLoss: roundPrice(price - safeAtr * 1.4),
          takeProfit: roundPrice(price + safeAtr * 3.0),
          reason: `SMC Structure Bullish Continuation (RSI ${rsi.toFixed(1)})`,
        };
      }
      if (price < ema20 && ema20 < ema50 && rsi >= 34 && rsi <= 52 && macdHist < 0) {
        return {
          action: 'SELL',
          stopLoss: roundPrice(price + safeAtr * 1.4),
          takeProfit: roundPrice(price - safeAtr * 3.0),
          reason: `SMC Structure Bearish Continuation (RSI ${rsi.toFixed(1)})`,
        };
      }
      return null;
    }

    if (strategyId === 'builtin_sniper_momentum') {
      if (rsi <= 30 && price >= ema50 * 0.97) {
        return {
          action: 'BUY',
          stopLoss: roundPrice(price - safeAtr * 1.2),
          takeProfit: roundPrice(price + safeAtr * 2.2),
          reason: `Sniper RSI Oversold Bounce (${rsi.toFixed(1)})`,
        };
      }
      if (rsi >= 70 && price <= ema50 * 1.03) {
        return {
          action: 'SELL',
          stopLoss: roundPrice(price + safeAtr * 1.2),
          takeProfit: roundPrice(price - safeAtr * 2.2),
          reason: `Sniper RSI Overbought Fade (${rsi.toFixed(1)})`,
        };
      }
      return null;
    }

    return null;
  }

  _logThrottled(cfg, key, msg, intervalMs = 15 * 60 * 1000) {
    const now = Date.now();
    const last = this.warnTimestamps.get(key) || 0;
    if (now - last >= intervalMs) {
      this.warnTimestamps.set(key, now);
      this._appendLog(cfg, msg);
      this._saveRaw(cfg.userId, cfg);
    }
  }

  async tick() {
    if (this.isTicking) return;
    const enabledUsers = this.getEnabledUsers();
    if (enabledUsers.length === 0) return;

    this.isTicking = true;
    try {
      // Fetch market snapshots once per symbol for all enabled users
      const symbolSet = new Set();
      for (const cfg of enabledUsers) {
        (cfg.symbols || DEFAULT_SYMBOLS).forEach(s => symbolSet.add(s));
      }

      const markets = new Map();
      for (const sym of symbolSet) {
        try {
          const candles = await fetchCandles(sym, '15', 120);
          const snap = buildMarketSnapshot(sym, candles);
          if (snap) markets.set(sym, snap);
        } catch (_) {}
      }

      const now = Date.now();
      for (const cfg of enabledUsers) {
        const userId = cfg.userId;
        const activeStrat = userProfileManager.getActiveStrategy(userId);
        const target = cfg.dexTarget === 'hyperliquid' ? 'hyperliquid' : 'variational';

        let openCoins = new Set();
        let varioCfg = null;
        if (target === 'variational') {
          varioCfg = variationalConnector.getUserConfig(userId);
          if (!varioCfg || !varioCfg.hasApiKey) {
            this._logThrottled(cfg, `novario:${userId}`, 'Skipped: chưa cấu hình Variational API Key.');
            continue;
          }
          try {
            const snap = await variationalConnector.getLivePositionsSnapshot(userId, {
              ttlMs: 15000,
              allowGuestFallback: false,
            });
            const positions = Array.isArray(snap.positions) ? snap.positions : [];
            if (positions.length >= (Number(cfg.maxPositions) || 2)) {
              continue;
            }
            positions.forEach(p => openCoins.add(cleanCoin(p.symbol || p.coin)));
          } catch (err) {
            this._logThrottled(cfg, `varioerr:${userId}`, `Không đọc được vị thế Variational: ${err.message}`);
            continue;
          }
        }

        const portfolioStub = {
          balance: Number(cfg.notionalUsd) || 100,
          cash: Number(cfg.notionalUsd) || 100,
          equity: Number(cfg.notionalUsd) || 100,
          openPositions: Array.from(openCoins).map(c => ({ symbol: c })),
        };

        for (const sym of (cfg.symbols || DEFAULT_SYMBOLS)) {
          const coin = cleanCoin(sym);
          if (openCoins.has(coin)) continue;
          const cdExp = Number(cfg.cooldowns[sym] || 0);
          if (now < cdExp) continue;

          const market = markets.get(sym);
          if (!market) continue;

          let signal = null;
          if (activeStrat && activeStrat.type === 'custom' && activeStrat.code) {
            const res = userProfileManager.evaluateCustomStrategy(activeStrat.code, market, portfolioStub);
            if (res && (res.action === 'BUY' || res.action === 'SELL')) {
              signal = {
                action: res.action,
                stopLoss: Number(res.sl || res.stopLoss || 0) || undefined,
                takeProfit: Number(res.tp || res.takeProfit || 0) || undefined,
                reason: res.reason || activeStrat.name,
              };
            }
          } else {
            signal = this.evaluateBuiltinSignal(activeStrat ? activeStrat.id : cfg.activeStrategyId, market);
          }

          if (!signal) continue;

          if (target === 'variational') {
            try {
              const baseOrder = {
                symbol: sym,
                side: signal.action === 'BUY' ? 'buy' : 'sell',
                type: 'market',
                notionalUsd: Number(cfg.notionalUsd) || 100,
                max_slippage: String((varioCfg && varioCfg.maxSlippage) || '0.005'),
              };
              let ordRes;
              try {
                ordRes = await variationalConnector.placeOrder(userId, {
                  ...baseOrder,
                  takeProfitPrice: signal.takeProfit,
                  stopLossPrice: signal.stopLoss,
                });
              } catch (openErr) {
                if (
                  openErr?.errorCode === 'invalid_trigger_price' ||
                  openErr?.errorCode === 'invalid_price_increment' ||
                  openErr?.errorCode === 'validation_failed'
                ) {
                  ordRes = await variationalConnector.placeOrder(userId, baseOrder);
                } else {
                  throw openErr;
                }
              }
              cfg.cooldowns[sym] = now + 30 * 60 * 1000;
              const oid = ordRes?.order?.order_id || '--';
              this._appendLog(cfg, `[VARIO] ${signal.action} ${sym} ($${cfg.notionalUsd}) — ${signal.reason} (id: ${oid})`);
              this._saveRaw(userId, cfg);
              break; // max 1 new order per user per tick
            } catch (err) {
              cfg.cooldowns[sym] = now + 10 * 60 * 1000;
              this._appendLog(cfg, `[VARIO ERROR] ${signal.action} ${sym}: ${err.message}`);
              this._saveRaw(userId, cfg);
              break;
            }
          } else {
            cfg.cooldowns[sym] = now + 30 * 60 * 1000;
            this._appendLog(cfg, `[HL Signal] ${signal.action} ${sym} @ $${roundPrice(market.price)} — ${signal.reason}`);
            this._saveRaw(userId, cfg);
            break;
          }
        }
      }
    } finally {
      this.isTicking = false;
    }
  }

  start() {
    if (this.loopTimer) return;
    this.loopTimer = setInterval(() => {
      this.tick().catch(err => console.warn('[DexAutoTrader] Tick error:', err.message));
    }, 60000);
    if (this.loopTimer.unref) this.loopTimer.unref();
    console.log('[DexAutoTrader] Standalone multi-user DEX Auto-Trade scheduler ready (idle until enabled).');
  }

  stop() {
    if (this.loopTimer) {
      clearInterval(this.loopTimer);
      this.loopTimer = null;
    }
  }
}

const dexAutoTrader = new DexAutoTradeEngine();

module.exports = {
  dexAutoTrader,
  DexAutoTradeEngine,
};

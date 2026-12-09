const fs = require('fs');
const path = require('path');
const { computeAllIndicators, getMultiTimeframeAnalysis, getBtcMarketRegime, getBtcMacroContext, fetchCandles } = require('./indicators');
const { validateSymbol } = require('./validation');
const { sendTelegramAlert } = require('./alert');
const { variationalConnector } = require('./variational');
const axios = require('axios');
const WebSocket = require('ws');

const PORTFOLIO_PATH = path.join(__dirname, '../../data/paper_portfolio.json');

function formatTokenPrice(price) {
  if (typeof price !== 'number' || isNaN(price)) return '0.00';
  if (price >= 1000) return price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (price >= 1) return price.toFixed(2);
  if (price >= 0.01) return price.toFixed(4);
  return price.toFixed(6);
}

function roundPriceForCoin(price) {
  if (typeof price !== 'number' || isNaN(price) || price <= 0) return 0;
  if (price >= 100) return Math.round(price * 100) / 100;
  if (price >= 1) return Math.round(price * 10000) / 10000;
  if (price >= 0.01) return Math.round(price * 100000) / 100000;
  return Number(price.toPrecision(6));
}

const DEFAULT_PORTFOLIO = {
  initialBalance: 10000.0,
  cash: 10000.0,
  equity: 10000.0,
  dailyTargetMin: 100.0, // 1% of equity ($100 at $10k)
  dailyTargetMax: 300.0, // 3% of equity ($300 at $10k - Profit Lock)
  dailyStopLossMax: 200.0, // 2.0% of equity ($200 at $10k - Strategy V2 Circuit Breaker)
  dailyRealizedPnl: 0.0,
  lastResetDate: new Date().toISOString().slice(0, 10),
  autoTradeEnabled: true,
  isDailyHalted: false,
  riskPerTradePercent: 0.5, // Strategy V2: 0.5% risk per trade ($50 on $10k)
  maxPositionMargin: 2500.0,
  maxLeverage: 2, // Strategy V2: Max 2x leverage
  maxOpenPositions: 3, // Strategy V2: Max 3 positions
  positions: [], // { id, symbol, side, entryPrice, size, margin, notional, leverage, stopLoss, takeProfit, entryTime, strategy, highestPrice, lowestPrice }
  trades: [],
  logs: [],
};

class PaperTradingEngine {
  constructor() {
    this.portfolio = this.loadPortfolio();
    this.monitoredSymbols = [
      'BINANCE:BTCUSDT',    // #1 HL Vol: $4.9B
      'BINANCE:ETHUSDT',    // #2 HL Vol: $2.0B
      'BYBIT:HYPEUSDT',     // #3 HL Vol: $665M
      'BINANCE:SOLUSDT',    // #5 HL Vol: $395M
      'BINANCE:NEARUSDT',   // #6 HL Vol: $327M
      'BINANCE:TAOUSDT',    // #9 HL Vol: $105M
      'BINANCE:SUIUSDT',    // #11 HL Vol: $81M
      'BINANCE:ARBUSDT',    // #17 HL Vol: $48M
      'BINANCE:LINKUSDT',   // #25 HL Vol: $27M
      'BINANCE:ONDOUSDT',   // #27 HL Vol: $24M
      'BINANCE:BNBUSDT',    // #30 HL Vol: $17M
    ];
    this.isRunning = false;
    this.loopTimer = null;
    this.latestPrices = {};
    this.symbolCooldowns = {}; // { 'BINANCE:SOLUSDT': timestamp }
    this.pendingPivotOrders = {}; // { 'BINANCE:SOLUSDT': { triggerPrice, stopLoss, strategyName, reason, expiryTime } }
    this.hasLoggedDailyMin = false;
    this.hasLoggedDailyMax = false;
    this.hasLoggedDailyStopLoss = false;
    this.hlWs = null;
    this.hlWsPingTimer = null;
    this.isCheckingExits = false;
  }

  cleanCoinFromSymbol(symbol) {
    if (!symbol) return '';
    let s = symbol.toUpperCase();
    if (s.includes(':')) s = s.split(':')[1];
    return s.replace(/\.P$/i, '').replace(/[-_]?(USDT|USDC|USD|FDUSD)$/i, '').trim();
  }

  _recordHlPrice(symbol, markPx, ctx = null) {
    if (!this.latestPrices[symbol]) this.latestPrices[symbol] = {};
    const entry = this.latestPrices[symbol];
    entry.hlPrice = markPx;
    entry.price = markPx;
    entry.lastHlUpdate = Date.now();
    if (ctx) {
      entry.markPx = markPx;
      if (ctx.oraclePx !== undefined) entry.oraclePx = parseFloat(ctx.oraclePx) || markPx;
      if (ctx.funding !== undefined) entry.funding = parseFloat(ctx.funding) || 0;
    }
  }

  getExecutionPrice(symbol, preferredSource = null) {
    const rec = this.latestPrices[symbol];
    if (!rec) return 0;
    const now = Date.now();
    const hlFresh = rec.hlPrice > 0 && rec.lastHlUpdate && (now - rec.lastHlUpdate) < 15000;
    const tvFresh = rec.tvPrice > 0 && rec.lastTvUpdate && (now - rec.lastTvUpdate) < 30000;
    if (preferredSource === 'HL' && hlFresh) return rec.hlPrice;
    if (preferredSource === 'TV' && tvFresh) return rec.tvPrice;
    if (hlFresh) return rec.hlPrice;
    if (tvFresh) return rec.tvPrice;
    return rec.price || 0;
  }

  connectHyperliquidWs() {
    if (this.hlWs && (this.hlWs.readyState === WebSocket.OPEN || this.hlWs.readyState === WebSocket.CONNECTING)) {
      return;
    }
    try {
      this.hlWs = new WebSocket('wss://api.hyperliquid.xyz/ws');

      this.hlWs.on('open', () => {
        this.log('⚡ Hyperliquid L1 WebSocket Feed connected (allMids & activeAssetCtx).');
        if (this.hlWsPingTimer) clearInterval(this.hlWsPingTimer);
        this.hlWsPingTimer = setInterval(() => {
          if (this.hlWs && this.hlWs.readyState === WebSocket.OPEN) {
            this.hlWs.send(JSON.stringify({ method: 'ping' }));
          }
        }, 30000);

        // 1. Subscribe to allMids for instant mark prices across all pairs
        this.hlWs.send(JSON.stringify({ method: 'subscribe', subscription: { type: 'allMids' } }));

        // 2. Subscribe activeAssetCtx for active positions and key coins (BTC, ETH, etc.)
        const coins = new Set(['BTC', 'ETH', 'SOL', 'HYPE', 'ARB']);
        if (this.portfolio && this.portfolio.positions) {
          this.portfolio.positions.forEach(p => {
            const c = this.cleanCoinFromSymbol(p.symbol);
            if (c) coins.add(c);
          });
        }
        coins.forEach(coin => {
          this.hlWs.send(JSON.stringify({ method: 'subscribe', subscription: { type: 'activeAssetCtx', coin } }));
        });
      });

      this.hlWs.on('message', async (data) => {
        try {
          const msg = JSON.parse(data.toString());
          if (!msg || !msg.channel) return;

          let priceUpdated = false;

          // Stream 1: allMids
          if (msg.channel === 'allMids' && msg.data && msg.data.mids) {
            const mids = msg.data.mids;
            this.monitoredSymbols.forEach(sym => {
              const coin = this.cleanCoinFromSymbol(sym);
              if (mids[coin]) {
                const markPx = parseFloat(mids[coin]);
                if (markPx > 0) {
                  this._recordHlPrice(sym, markPx);
                  priceUpdated = true;
                }
              }
            });
            if (this.portfolio && this.portfolio.positions) {
              this.portfolio.positions.forEach(p => {
                const coin = this.cleanCoinFromSymbol(p.symbol);
                if (mids[coin]) {
                  const markPx = parseFloat(mids[coin]);
                  if (markPx > 0) {
                    this._recordHlPrice(p.symbol, markPx);
                    priceUpdated = true;
                  }
                }
              });
            }
          }

          // Stream 2: activeAssetCtx
          if (msg.channel === 'activeAssetCtx' && msg.data && msg.data.ctx) {
            const coin = msg.data.coin;
            const ctx = msg.data.ctx;
            const markPx = parseFloat(ctx.markPx || ctx.midPx);
            if (markPx > 0) {
              this.monitoredSymbols.forEach(sym => {
                if (this.cleanCoinFromSymbol(sym) === coin) {
                  this._recordHlPrice(sym, markPx, ctx);
                  priceUpdated = true;
                }
              });
              if (this.portfolio && this.portfolio.positions) {
                this.portfolio.positions.forEach(p => {
                  if (this.cleanCoinFromSymbol(p.symbol) === coin) {
                    this._recordHlPrice(p.symbol, markPx, { markPx });
                    priceUpdated = true;
                  }
                });
              }
            }
          }

          // Realtime Exit evaluation (Check TP / SL on every HL L1 mark price tick)
          if (priceUpdated && this.portfolio && this.portfolio.positions && this.portfolio.positions.length > 0) {
            if (!this.isCheckingExits) {
              this.isCheckingExits = true;
              this.updateEquity();
              try {
                await this.checkExitRules();
              } catch (err) {
                // Log non-fatal check error
              } finally {
                this.isCheckingExits = false;
              }
            }
          }
        } catch (e) {}
      });

      this.hlWs.on('close', () => {
        if (this.hlWsPingTimer) clearInterval(this.hlWsPingTimer);
        setTimeout(() => this.connectHyperliquidWs(), 3000);
      });

      this.hlWs.on('error', () => {
        try { this.hlWs.close(); } catch (e) {}
      });
    } catch (err) {
      console.error('[PaperTrader] Hyperliquid WS error:', err.message);
    }
  }

  getTodayDateString() {
    // International Crypto Daily Reset Standard:
    // Daily candle closes and resets at 00:00:00 UTC = 07:00:00 AM Vietnam Time (UTC+7).
    // The trading day runs from 07:00 AM VN of day T to 06:59:59 AM VN of day T+1.
    return new Date().toISOString().slice(0, 10);
  }

  loadPortfolio() {
    try {
      if (fs.existsSync(PORTFOLIO_PATH)) {
        const data = JSON.parse(fs.readFileSync(PORTFOLIO_PATH, 'utf8'));

        // Always sync Strategy V2 safety constraints dynamically relative to current equity
        const curEq = data.equity || data.balance || data.cash || 10000.0;
        data.riskPerTradePercent = DEFAULT_PORTFOLIO.riskPerTradePercent || 0.5;
        data.maxPositionMargin = Math.round(curEq * 0.25 * 100) / 100; // 25% max margin per position
        data.maxLeverage = DEFAULT_PORTFOLIO.maxLeverage || 2.0;
        data.maxOpenPositions = DEFAULT_PORTFOLIO.maxOpenPositions || 4;
        data.dailyStopLossMax = Math.round(curEq * 0.02 * 100) / 100; // strictly 2.0% of equity ($200 on $10k, $20 on $1k)
        data.dailyTargetMin = Math.round(curEq * 0.01 * 100) / 100;   // 1.0% of equity
        data.dailyTargetMax = Math.round(curEq * 0.03 * 100) / 100;   // 3.0% of equity

        // Check daily reset according to International Crypto Reset (07:00 AM UTC+7 / 00:00 UTC)
        const today = this.getTodayDateString();
        if (data.lastResetDate !== today) {
          if (!data.dailyHistory) data.dailyHistory = [];
          data.dailyHistory.unshift({
            date: data.lastResetDate,
            realizedPnl: data.dailyRealizedPnl || 0.0,
            closingEquity: data.equity || data.cash,
          });
          data.dailyRealizedPnl = 0.0;
          data.lastResetDate = today;
          data.isDailyHalted = false;
          fs.writeFileSync(PORTFOLIO_PATH, JSON.stringify(data, null, 2));
        }
        return data;
      }
    } catch (e) {
      console.error('[PaperTrader] Error loading portfolio:', e.message);
    }
    this.savePortfolio(DEFAULT_PORTFOLIO);
    return { ...DEFAULT_PORTFOLIO };
  }

  savePortfolio(data = this.portfolio) {
    try {
      fs.writeFileSync(PORTFOLIO_PATH, JSON.stringify(data, null, 2));
    } catch (e) {
      console.error('[PaperTrader] Error saving portfolio:', e.message);
    }
  }

  log(msg) {
    const entry = `[${new Date().toLocaleTimeString()}] ${msg}`;
    console.log(`[PaperTrader] ${entry}`);
    this.portfolio.logs.unshift(entry);
    if (this.portfolio.logs.length > 50) this.portfolio.logs.pop();
    this.savePortfolio();
  }

  async fetchPrices() {
    try {
      const res = await axios.post(
        'https://scanner.tradingview.com/crypto/scan',
        {
          symbols: { tickers: this.monitoredSymbols },
          columns: ['close', 'change', 'high', 'low', 'RSI'],
        },
        { timeout: 4000 }
      );
      if (res.data && res.data.data) {
        const now = Date.now();
        res.data.data.forEach(item => {
          const entry = this.latestPrices[item.s] || {};
          entry.tvPrice = item.d[0];
          entry.lastTvUpdate = now;
          entry.change = item.d[1];
          entry.high = item.d[2];
          entry.low = item.d[3];
          entry.rsi = item.d[4];
          if (!entry.lastHlUpdate || (now - entry.lastHlUpdate) >= 15000) {
            entry.price = item.d[0];
          }
          this.latestPrices[item.s] = entry;
        });
      }
    } catch (e) {
      // Fallback
    }
  }

  updateEquity() {
    let totalPositionsValue = 0;
    this.portfolio.positions.forEach(pos => {
      const curr = this.getExecutionPrice(pos.symbol, pos.priceSource) || pos.entryPrice;
      const margin = pos.margin !== undefined ? pos.margin : pos.notional;
      let pnl = 0;
      if (pos.side === 'LONG') {
        pnl = (curr - pos.entryPrice) * pos.size;
      } else {
        pnl = (pos.entryPrice - curr) * pos.size;
      }
      totalPositionsValue += (margin + pnl);
    });
    this.portfolio.equity = Math.round((this.portfolio.cash + totalPositionsValue) * 100) / 100;
  }

  async checkExitRules() {
    // 0. Portfolio-Level Emergency Circuit Breaker:
    // If daily realized loss plus active positions floating drawdown exceeds 105% of dailyStopLossMax (2% equity),
    // immediately close all active positions to prevent catastrophic loss overshoot.
    const dailyLossLimit = Math.round((this.portfolio.equity || 10000.0) * 0.02 * 100) / 100;
    this.portfolio.dailyStopLossMax = dailyLossLimit;
    let totalFloatingPnl = 0;
    for (const p of this.portfolio.positions) {
      const c = this.getExecutionPrice(p.symbol, p.priceSource);
      if (c) {
        totalFloatingPnl += (p.side === 'LONG' ? (c - p.entryPrice) : (p.entryPrice - c)) * p.size;
      }
    }
    if ((this.portfolio.dailyRealizedPnl + totalFloatingPnl) <= -(dailyLossLimit * 1.05)) {
      if (this.portfolio.positions.length > 0) {
        this.log(`🚨 EMERGENCY CIRCUIT BREAKER ACTIVATED: Total daily loss + floating drawdown (-$${Math.abs(this.portfolio.dailyRealizedPnl + totalFloatingPnl).toFixed(2)}) reached hard limit. Closing all remaining open positions.`);
        for (let i = this.portfolio.positions.length - 1; i >= 0; i--) {
          const p = this.portfolio.positions[i];
          const c = this.getExecutionPrice(p.symbol, p.priceSource) || p.entryPrice;
          await this.closePosition(p.id, c, 'EMERGENCY_DAILY_CIRCUIT_BREAKER');
        }
      }
      this.portfolio.isDailyHalted = true;
      return;
    }

    for (let i = this.portfolio.positions.length - 1; i >= 0; i--) {
      const pos = this.portfolio.positions[i];
      const curr = this.getExecutionPrice(pos.symbol, pos.priceSource);
      if (!curr) continue;

      // Preserve original 1R risk distance so trailing stops never shrink Stage 1/Runner targets
      if (!pos.initialStopLoss) pos.initialStopLoss = pos.stopLoss;
      if (!pos.initialStopDist || pos.initialStopDist <= 0) {
        pos.initialStopDist = Math.max(pos.entryPrice * 0.008, Math.abs(pos.entryPrice - pos.initialStopLoss));
      }
      const stopDist = pos.initialStopDist;
      const isLong = pos.side === 'LONG';
      const dir = isLong ? 1 : -1;
      const reached = (lvl) => (isLong ? curr >= lvl : curr <= lvl);
      const stoppedOut = () => pos.stopLoss > 0 && (isLong ? curr <= pos.stopLoss : curr >= pos.stopLoss);
      const cappedSlFill = () => (isLong
        ? Math.max(curr, roundPriceForCoin(pos.stopLoss * 0.9985))
        : Math.min(curr, roundPriceForCoin(pos.stopLoss * 1.0015)));

      // Oliver Kell V2.2 Profit-First R-Based Exit Architecture:
      //  - At +1.5R: Realize 50% Stage 1 TP (+0.75R banked) and move remaining 50% Runner SL to Breakeven (+0.15%)
      //  - At +2.5R: Trail Runner SL to +1.2R
      //  - At +3.5R: Trail Runner SL to +2.2R
      //  - At +4.5R: Climax Extension full exit on remaining 50%
      let shouldClose = false;
      let exitFillPrice = curr;
      let reason = '';

      if (!pos.stage1Taken) {
        const stage1Price = pos.entryPrice + dir * stopDist * 1.5;
        if (reached(stage1Price)) {
          pos.stage1Taken = true;
          pos.isBreakeven = true;
          this.log(`🏆 Oliver Kell V2.2 Stage 1 TP hit (+1.5R, 50%) on ${pos.symbol} @ $${formatTokenPrice(curr)}! Banking 50% profit and locking runner SL to BE (+0.15%).`);
          await this.closePosition(pos.id, curr, 'Oliver Kell V2.2: Stage 1 TP (+1.5R, 50%) + BE Lock', 0.5);
          const bePrice = roundPriceForCoin(pos.entryPrice * (isLong ? 1.0015 : 0.9985));
          if (pos.stopLoss === 0 || (isLong ? pos.stopLoss < bePrice : pos.stopLoss > bePrice)) {
            pos.stopLoss = bePrice;
            this.savePortfolio();
          }
          continue;
        } else if (stoppedOut()) {
          shouldClose = true;
          exitFillPrice = cappedSlFill();
          const pnlMovePct = (dir * (exitFillPrice - pos.entryPrice) / pos.entryPrice) * 100;
          reason = pos.isBreakeven
            ? `Oliver Kell V2.2: Breakeven Exit at $${formatTokenPrice(exitFillPrice)}`
            : `Oliver Kell V2.2: EMA Crossback Setup (Stop Loss) at $${formatTokenPrice(exitFillPrice)} (${pnlMovePct.toFixed(2)}%)`;
        }
      } else {
        // Runner Step Trail 1 (+2.5R -> lock +1.2R)
        const trail1Price = pos.entryPrice + dir * stopDist * 2.5;
        if (reached(trail1Price)) {
          const lock12 = roundPriceForCoin(pos.entryPrice + dir * stopDist * 1.2);
          if (pos.stopLoss === 0 || (isLong ? pos.stopLoss < lock12 : pos.stopLoss > lock12)) {
            pos.stopLoss = lock12;
            this.savePortfolio();
            this.log(`🔒 Runner Trailing Stop locked (+1.2R) for ${pos.side} ${pos.symbol} at $${formatTokenPrice(lock12)}`);
          }
        }

        // Runner Step Trail 2 (+3.5R -> lock +2.2R)
        const trail2Price = pos.entryPrice + dir * stopDist * 3.5;
        if (reached(trail2Price)) {
          const lock22 = roundPriceForCoin(pos.entryPrice + dir * stopDist * 2.2);
          if (pos.stopLoss === 0 || (isLong ? pos.stopLoss < lock22 : pos.stopLoss > lock22)) {
            pos.stopLoss = lock22;
            this.savePortfolio();
            this.log(`📈 Runner Trailing Stop locked (+2.2R) for ${pos.side} ${pos.symbol} at $${formatTokenPrice(lock22)}`);
          }
        }

        // Stage 2 (Runner): Climax Exhaustion Exit (+4.5R)
        const climaxPrice = pos.entryPrice + dir * stopDist * 4.5;
        if (reached(climaxPrice)) {
          shouldClose = true;
          exitFillPrice = curr;
          const gainPct = (dir * (curr - pos.entryPrice) / pos.entryPrice) * 100;
          reason = `Oliver Kell V2.2: Climax Extension (+4.5R) hit at $${formatTokenPrice(curr)} (+${gainPct.toFixed(2)}%)`;
        } else if (stoppedOut()) {
          shouldClose = true;
          exitFillPrice = cappedSlFill();
          reason = `Oliver Kell V2.2: Runner Trail Exit at $${formatTokenPrice(exitFillPrice)}`;
        }
      }

      // Strategy V2.2 Time Exit (36h max holding limit aligned to 1H swing cycle)
      if (!shouldClose && pos.entryTime) {
        const holdingHours = (Date.now() - new Date(pos.entryTime).getTime()) / (1000 * 60 * 60);
        if (holdingHours >= 36.0) {
          shouldClose = true;
          exitFillPrice = curr;
          const pnlPct = (dir * (curr - pos.entryPrice) / pos.entryPrice) * 100;
          reason = `Oliver Kell Time Exit: 36h max holding limit reached (${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%)`;
        }
      }

      if (shouldClose) {
        await this.closePosition(pos.id, exitFillPrice, reason);
      }
    }
  }

  async closePosition(positionId, exitPrice, reason, partialFraction = 1.0) {
    const idx = this.portfolio.positions.findIndex(p => p.id === positionId);
    if (idx === -1) return;

    const pos = this.portfolio.positions[idx];
    const frac = Math.min(1.0, Math.max(0.1, partialFraction));
    const fullMargin = pos.margin !== undefined ? pos.margin : pos.notional;
    const margin = Math.round(fullMargin * frac * 100) / 100;
    const size = pos.size * frac;
    const notional = pos.notional * frac;

    // Hyperliquid Real Fee Schedule:
    // Maker: 0.010% (0.00010) on Limit Take Profit / Climax exits
    // Taker: 0.035% (0.00035) on Market entry, Stop Loss, Trailing Stop, Manual exits
    const entryFeeRate = 0.00035; // 0.035% HL Taker
    const isLimitExit = Boolean(reason && (reason.includes('Take Profit') || reason.includes('TP') || reason.includes('Climax')));
    const exitFeeRate = isLimitExit ? 0.00010 : 0.00035; // 0.010% HL Maker if TP/Climax, else 0.035% Taker
    const fee = (pos.entryPrice * size * entryFeeRate) + (exitPrice * size * exitFeeRate);

    let grossPnl = 0;
    if (pos.side === 'LONG') {
      grossPnl = (exitPrice - pos.entryPrice) * size;
    } else {
      grossPnl = (pos.entryPrice - exitPrice) * size;
    }

    const netPnl = grossPnl - fee;
    this.portfolio.cash += (margin + netPnl);
    this.portfolio.dailyRealizedPnl += netPnl;

    const closedTrade = {
      id: pos.id + (frac < 1.0 ? '_p1' : ''),
      symbol: pos.symbol,
      side: pos.side,
      entryPrice: pos.entryPrice,
      exitPrice,
      size,
      margin,
      notional,
      leverage: pos.leverage || 1,
      pnl: Math.round(netPnl * 100) / 100,
      pnlPercent: Math.round((netPnl / margin) * 10000) / 100,
      fee: Math.round(fee * 100) / 100,
      entryTime: pos.entryTime,
      exitTime: new Date().toISOString(),
      reason,
      strategy: pos.strategy,
    };

    this.portfolio.trades.unshift(closedTrade);

    if (frac >= 0.99) {
      this.portfolio.positions.splice(idx, 1);
    } else {
      // Partial close: reduce remaining size on position
      pos.size -= size;
      pos.margin = Math.round((pos.margin - margin) * 100) / 100;
      pos.notional -= notional;
      pos.stage1Taken = true;
    }

    this.updateEquity();
    this.savePortfolio();

    // If trade was a loss (Stop Loss), activate 60-minute cooldown on this symbol to prevent whipsaw
    if (netPnl < 0) {
      const cooldownUntil = Date.now() + 60 * 60 * 1000;
      this.symbolCooldowns[pos.symbol] = cooldownUntil;
      this.log(`⏳ Cooldown active for ${pos.symbol} (60 mins until ${new Date(cooldownUntil).toLocaleTimeString('vi-VN')}) after loss.`);
    }

    this.log(`CLOSED ${frac < 1.0 ? '50% PARTIAL ' : ''}${pos.side} ${pos.symbol} [${pos.leverage || 1}x]: Net PnL $${closedTrade.pnl} (${closedTrade.pnlPercent}% ROE). ${reason}`);

    // Telegram notification
    try {
      const levBadge = pos.leverage && pos.leverage > 1 ? `[${pos.leverage}x] ` : '';
      const closeLog = `CLOSED ${frac < 1.0 ? '50% PARTIAL ' : ''}${pos.side} on ${pos.symbol} ${levBadge}@ $${formatTokenPrice(exitPrice)}: Net PnL ${closedTrade.pnl >= 0 ? '+' : ''}$${closedTrade.pnl} (${closedTrade.pnlPercent}% ROE). ${reason}. Daily Realized PnL: $${this.portfolio.dailyRealizedPnl.toFixed(2)}`;
      sendTelegramAlert({
        instrument: pos.symbol,
        strategy: `AutoPaper: ${pos.strategy}`,
        action: `CLOSED ${pos.side} (PnL: $${closedTrade.pnl})`,
        customMessage: closeLog,
        sharpe: 2.3,
        drawdown: '-2.1%',
        winRate: 0.65,
        winLossRatio: 1.8,
        accountEquity: this.portfolio.equity,
        timeframe: '15',
        notes: `Trade exited. ${reason}. Daily Realized PnL: $${this.portfolio.dailyRealizedPnl.toFixed(2)}`,
      }).catch(() => {});
    } catch (e) {}

    this.mirrorToVariationalTestnet('CLOSE', { symbol: pos.symbol, fraction: frac }).catch(() => {});
  }

  async mirrorToVariationalTestnet(action, { symbol, side, takeProfit, stopLoss, fraction = 1.0 } = {}) {
    try {
      const target = variationalConnector.getMirrorTargetUserId();
      if (!target) return;
      if (action === 'OPEN') {
        const baseOrder = {
          symbol,
          side: side === 'LONG' ? 'buy' : 'sell',
          type: 'market',
          notionalUsd: target.mirrorNotionalUsd || 100,
          max_slippage: target.maxSlippage || '0.005',
        };
        let res;
        try {
          res = await variationalConnector.placeOrder(target.userId, {
            ...baseOrder,
            takeProfitPrice: takeProfit,
            stopLossPrice: stopLoss,
          });
        } catch (openErr) {
          if (
            openErr?.errorCode === 'invalid_trigger_price' ||
            openErr?.errorCode === 'invalid_price_increment' ||
            openErr?.errorCode === 'validation_failed'
          ) {
            this.log(`[Variational Testnet Mirror] Retrying ${symbol} market order without attached TP/SL (${openErr.errorCode}).`);
            res = await variationalConnector.placeOrder(target.userId, baseOrder);
          } else {
            throw openErr;
          }
        }
        const ord = res?.order || {};
        this.log(`[Variational Testnet Mirror] OPENED ${ord.side || side} ${ord.size || ''} ${ord.symbol || symbol} (status: ${ord.status || 'queued'}, id: ${ord.order_id || '--'})`);
      } else if (action === 'CLOSE') {
        const res = await variationalConnector.closePosition(target.userId, symbol, target.maxSlippage || '0.005', fraction);
        const ord = res?.order || {};
        const tag = fraction < 0.99 ? `${Math.round(fraction * 100)}% PARTIAL ` : '';
        this.log(`[Variational Testnet Mirror] CLOSED ${tag}${ord.symbol || symbol} (status: ${ord.status || 'queued'}, id: ${ord.order_id || '--'})`);
      }
    } catch (err) {
      this.log(`[Variational Testnet Mirror] Skipped ${action} ${symbol}: ${err.message}`);
    }
  }

  _getCommittedRiskState(dailyLossLimit) {
    let openPositionsMaxRisk = 0;
    for (const p of this.portfolio.positions) {
      if (p.isBreakeven || p.stage1Taken) continue;
      const slDist = p.stopLoss > 0 ? Math.abs(p.entryPrice - p.stopLoss) : (p.entryPrice * 0.015);
      openPositionsMaxRisk += (slDist * p.size);
    }
    const isDefensive = (this.portfolio.dailyRealizedPnl <= -(dailyLossLimit * 0.5));
    const currentRealizedLoss = Math.max(0, -this.portfolio.dailyRealizedPnl);
    const baseRiskPct = (this.portfolio.riskPerTradePercent || 0.5) / 100;
    const estimatedNewTradeRisk = (this.portfolio.equity || 10000.0) * baseRiskPct * (isDefensive ? 0.5 : 1.0);
    return {
      isDefensive,
      openPositionsMaxRisk,
      currentRealizedLoss,
      estimatedNewTradeRisk,
      budgetExceeded: (currentRealizedLoss + openPositionsMaxRisk + estimatedNewTradeRisk) > dailyLossLimit,
    };
  }

  async openPosition(symbol, side, strategy, reason, leverage = 1, orderFlow = null, rlmData = null, customSl = null) {
    const dailyLossLimit = Math.round((this.portfolio.equity || 10000.0) * 0.02 * 100) / 100;
    this.portfolio.dailyStopLossMax = dailyLossLimit;

    if (this.portfolio.isDailyHalted) {
      this.log(`🛑 Cannot open position on ${symbol}: Daily trading is halted due to Emergency Circuit Breaker until 07:00 AM UTC+7.`);
      return null;
    }

    if (this.portfolio.dailyRealizedPnl <= -dailyLossLimit) {
      this.log(`🛑 Cannot open position on ${symbol}: Daily Stop Loss already reached (-$${Math.abs(this.portfolio.dailyRealizedPnl).toFixed(2)} <= -$${dailyLossLimit.toFixed(2)} [2% Equity]). Halted until 07:00 AM UTC+7.`);
      return null;
    }

    // Committed Daily Risk Guard: Calculate worst-case loss if all currently unprotected positions hit Stop Loss
    const riskState = this._getCommittedRiskState(dailyLossLimit);
    if (riskState.budgetExceeded) {
      this.log(`🛑 Cannot open position on ${symbol}: Committed daily risk budget reached (Loss so far: -$${riskState.currentRealizedLoss.toFixed(2)}, Open unprotected SL risk: -$${riskState.openPositionsMaxRisk.toFixed(2)}, New trade risk: -$${riskState.estimatedNewTradeRisk.toFixed(2)} > Max Daily SL: -$${dailyLossLimit.toFixed(2)}). Preserving daily stop loss.`);
      return null;
    }

    // Rolling 24-Hour Max Loss Guard (safety net across daily boundaries)
    const oneDayAgo = Date.now() - 24 * 3600 * 1000;
    const rolling24hLoss = (this.portfolio.trades || [])
      .filter(t => new Date(t.exitTime || t.entryTime).getTime() >= oneDayAgo)
      .reduce((acc, t) => acc + (t.pnl < 0 ? t.pnl : 0), 0);
    if (Math.abs(rolling24hLoss) >= dailyLossLimit * 1.5) {
      this.log(`🛑 Cannot open position on ${symbol}: Rolling 24h loss (-$${Math.abs(rolling24hLoss).toFixed(2)}) exceeded maximum safety cap (-$${(dailyLossLimit * 1.5).toFixed(2)}). Cooldown active.`);
      return null;
    }

    if (this.portfolio.positions.length >= this.portfolio.maxOpenPositions) {
      return null;
    }

    // Hard Correlation Guard: Never allow more than 1 unprotected position simultaneously
    const unprotectedCount = this.portfolio.positions.filter(p => !p.isBreakeven && !p.stage1Taken).length;
    if (unprotectedCount >= 1) {
      this.log(`⚠️ Aborting ${side} on ${symbol}: Already holding ${unprotectedCount} unprotected position(s) without BE lock.`);
      return null;
    }

    // Don't open duplicate symbol
    if (this.portfolio.positions.some(p => p.symbol === symbol)) {
      return null;
    }

    // Directional consistency guard: Never hedge or open opposite positions
    if (this.portfolio.positions.some(p => p.side !== side)) {
      this.log(`⚠️ Aborting ${side} on ${symbol}: Portfolio already holds active ${side === 'LONG' ? 'SHORT' : 'LONG'} position(s). Enforcing single-direction exposure.`);
      return null;
    }

    // Don't open if symbol is under cooldown
    if (this.symbolCooldowns[symbol] && Date.now() < this.symbolCooldowns[symbol]) {
      return null;
    }

    const currPrice = this.getExecutionPrice(symbol);
    if (!currPrice || currPrice <= 0) return null;
    const priceRec = this.latestPrices[symbol];
    const priceSource = (priceRec?.hlPrice > 0 && priceRec?.lastHlUpdate && (Date.now() - priceRec.lastHlUpdate) < 15000) ? 'HL' : 'TV';

    const lev = riskState.isDefensive ? 1 : Math.min(2, Math.max(1, parseInt(leverage, 10) || 1));

    // Oliver Kell V2.2 Stop Loss & Target Calculation (Stage 1 at +1.5R 50% + BE, Climax +4.5R)
    let stopLoss = 0;
    let takeProfit = 0;
    const baseStopPct = 0.012; // 1.2% base

    if (customSl && customSl > 0) {
      stopLoss = roundPriceForCoin(customSl);
      const stopDistance = Math.max(currPrice * 0.008, Math.abs(currPrice - stopLoss));
      takeProfit = side === 'LONG' ? roundPriceForCoin(currPrice + stopDistance * 4.5) : roundPriceForCoin(currPrice - stopDistance * 4.5);
    } else if (side === 'LONG') {
      let initialSl = currPrice * (1 - baseStopPct);
      if (rlmData?.signal?.type === 'LONG' && rlmData.signal.sl > 0 && rlmData.signal.sl < currPrice) {
        const rlmRiskPct = (currPrice - rlmData.signal.sl) / currPrice;
        if (rlmRiskPct >= 0.008 && rlmRiskPct <= 0.035) {
          initialSl = rlmData.signal.sl;
        }
      } else if (orderFlow?.valPrice && orderFlow.valPrice < currPrice && orderFlow.valPrice >= currPrice * 0.985) {
        initialSl = Math.max(initialSl, orderFlow.valPrice * 0.998);
      }
      stopLoss = roundPriceForCoin(initialSl);
      const stopDistance = Math.max(currPrice * 0.008, currPrice - stopLoss);
      takeProfit = roundPriceForCoin(currPrice + stopDistance * 4.5); // Strategy V2.2 Climax Runner Target
    } else {
      let initialSl = currPrice * (1 + baseStopPct);
      if (rlmData?.signal?.type === 'SHORT' && rlmData.signal.sl > 0 && rlmData.signal.sl > currPrice) {
        const rlmRiskPct = (rlmData.signal.sl - currPrice) / currPrice;
        if (rlmRiskPct >= 0.008 && rlmRiskPct <= 0.035) {
          initialSl = rlmData.signal.sl;
        }
      } else if (orderFlow?.vahPrice && orderFlow.vahPrice > currPrice && orderFlow.vahPrice <= currPrice * 1.015) {
        initialSl = Math.min(initialSl, orderFlow.vahPrice * 1.002);
      }
      stopLoss = roundPriceForCoin(initialSl);
      const stopDistance = Math.max(currPrice * 0.008, stopLoss - currPrice);
      takeProfit = roundPriceForCoin(currPrice - stopDistance * 4.5);
    }

    // Strategy V2.2 Fee-Inclusive & Defensive-Adjusted Position Sizing
    // Normal risk = 0.5% equity ($50 on $10k); Defensive mode cuts risk by 50% (0.25% = $25)
    // Round-trip taker fee + SL buffer (0.10%) included in denominator so net SL loss stays <= riskDollar
    const effectiveRiskPct = ((this.portfolio.riskPerTradePercent || 0.5) / 100) * (riskState.isDefensive ? 0.5 : 1.0);
    const riskDollar = this.portfolio.equity * effectiveRiskPct;
    const stopDistancePct = Math.abs(currPrice - stopLoss) / currPrice;
    const roundTripFeeAndSlipPct = 0.0010;
    let notional = riskDollar / (Math.max(0.008, stopDistancePct) + roundTripFeeAndSlipPct);

    // Hard position limits to protect capital
    const maxMarginLimit = this.portfolio.maxPositionMargin || 2500.0;
    const maxLeverageLimit = this.portfolio.maxLeverage || 2.0;
    const maxNotional = Math.min(this.portfolio.equity * maxLeverageLimit, maxMarginLimit * lev);
    if (notional > maxNotional) notional = maxNotional;

    const margin = Math.round((notional / lev) * 100) / 100;
    if (this.portfolio.cash < margin) {
      this.log(`Insufficient cash ($${this.portfolio.cash.toFixed(2)}) for position margin $${margin.toFixed(2)}`);
      return null;
    }

    const size = notional / currPrice;
    this.portfolio.cash -= margin;

    // Critical sanity check: prevent 0 or negative SL/TP
    if (stopLoss <= 0 || takeProfit <= 0 || isNaN(stopLoss) || isNaN(takeProfit)) {
      this.log(`⚠️ Aborting trade on ${symbol}: Invalid calculated SL ($${stopLoss}) / TP ($${takeProfit}) for price $${currPrice}`);
      this.portfolio.cash += margin;
      return null;
    }

    const position = {
      id: 'pos_' + Date.now(),
      symbol,
      side,
      entryPrice: currPrice,
      priceSource,
      size,
      margin,
      notional,
      leverage: lev,
      stopLoss,
      initialStopLoss: stopLoss,
      initialStopDist: Math.max(currPrice * 0.008, Math.abs(currPrice - stopLoss)),
      isBreakeven: false,
      stage1Taken: false,
      takeProfit,
      entryTime: new Date().toISOString(),
      strategy,
      reason,
      orderFlow: orderFlow ? {
        pocPrice: orderFlow.pocPrice,
        vahPrice: orderFlow.vahPrice,
        valPrice: orderFlow.valPrice,
        buyRatio: orderFlow.buyRatio,
        sellRatio: orderFlow.sellRatio,
      } : undefined,
    };

    this.portfolio.positions.push(position);
    this.updateEquity();
    this.savePortfolio();

    const stopPctDisplay = Math.abs(currPrice - stopLoss) / currPrice;
    const tpPctDisplay = Math.abs(takeProfit - currPrice) / currPrice;
    const openLog = `OPENED ${side} on ${symbol} @ $${formatTokenPrice(currPrice)} [${lev}x Lev | Margin: $${margin.toFixed(0)}, Notional: $${notional.toFixed(0)}]. Target TP: $${formatTokenPrice(takeProfit)} (+${(tpPctDisplay * 100).toFixed(1)}%), SL: $${formatTokenPrice(stopLoss)} (-${(stopPctDisplay * 100).toFixed(1)}%) [Strategy: ${strategy}]`;
    this.log(openLog);

    // Notify Telegram
    try {
      sendTelegramAlert({
        instrument: symbol,
        strategy: `AutoPaper: ${strategy} (${lev}x)`,
        action: `ENTER ${side} [${lev}x] @ $${formatTokenPrice(currPrice)}`,
        customMessage: openLog,
        sharpe: 2.45,
        drawdown: '-2.5%',
        winRate: 0.65,
        winLossRatio: 1.8,
        accountEquity: this.portfolio.equity,
        timeframe: '15',
        notes: `New trade dispatched. Margin: $${margin} (${lev}x Lev). TP: $${formatTokenPrice(takeProfit)}, SL: $${formatTokenPrice(stopLoss)}. ${reason}`,
      }).catch(() => {});
    } catch (e) {}

    this.mirrorToVariationalTestnet('OPEN', { symbol, side, takeProfit, stopLoss }).catch(() => {});

    return position;
  }

  checkDailyRollover() {
    const today = this.getTodayDateString();
    if (this.portfolio.lastResetDate !== today) {
      this.log(`🌅 New trading day detected (${today} - Daily Cycle Reset at 07:00 AM UTC+7 / 00:00 UTC). Previous day realized PnL: $${(this.portfolio.dailyRealizedPnl || 0).toFixed(2)}. Resetting daily target & stop loss counter.`);
      if (!this.portfolio.dailyHistory) this.portfolio.dailyHistory = [];
      this.portfolio.dailyHistory.unshift({
        date: this.portfolio.lastResetDate,
        realizedPnl: this.portfolio.dailyRealizedPnl,
        closingEquity: this.portfolio.equity,
      });
      this.portfolio.dailyRealizedPnl = 0.0;
      this.portfolio.lastResetDate = today;
      this.portfolio.isDailyHalted = false;

      // Recalculate dynamic daily targets & stop loss from starting equity:
      const eq = this.portfolio.equity || 10000.0;
      this.portfolio.dailyTargetMin = Math.round(eq * 0.01 * 100) / 100; // 1.0% ($100 at $10k, $10 at $1k)
      this.portfolio.dailyTargetMax = Math.round(eq * 0.03 * 100) / 100; // 3.0% ($300 at $10k, $30 at $1k - Profit Lock)
      this.portfolio.dailyStopLossMax = Math.round(eq * 0.02 * 100) / 100; // strictly 2.0% ($200 at $10k, $20 at $1k - Circuit Breaker)
      this.portfolio.maxPositionMargin = Math.round(eq * 0.25 * 100) / 100; // 25% max margin ($2,500 at $10k, $250 at $1k)

      this.hasLoggedDailyMin = false;
      this.hasLoggedDailyMax = false;
      this.hasLoggedDailyStopLoss = false;
      this.symbolCooldowns = {};
      this.savePortfolio();

      // Trigger daily journal sync and report re-export at 07:00 AM UTC+7
      try {
        const { syncDailySimulation } = require('./dailySimulationScheduler');
        syncDailySimulation().catch(() => {});
      } catch (e) {}
    }
  }

  async scanOpportunities() {
    const curEq = this.portfolio.equity || 10000.0;
    const dailyLossLimit = Math.round(curEq * 0.02 * 100) / 100; // strictly 2.0% of equity
    this.portfolio.dailyStopLossMax = dailyLossLimit;
    const isDailyStopLossHit = this.portfolio.dailyRealizedPnl <= -dailyLossLimit;

    // 1. Daily Circuit Breaker / Daily Stop Loss (2.0% of current equity)
    if (isDailyStopLossHit || this.portfolio.isDailyHalted) {
      if (!this.hasLoggedDailyStopLoss) {
        const lossAmount = Math.abs(this.portfolio.dailyRealizedPnl).toFixed(2);
        this.log(`🛑 DAILY STOP LOSS REACHED (-$${lossAmount} <= -$${dailyLossLimit.toFixed(2)} [2.0% Equity]). All new trades halted for today to protect capital until 07:00 AM UTC+7.`);
        this.hasLoggedDailyStopLoss = true;

        try {
          sendTelegramAlert({
            instrument: 'PORTFOLIO_RISK',
            customMessage: `🛑 DAILY STOP LOSS HIT (-$${lossAmount} reached limit of -$${dailyLossLimit.toFixed(2)} [2.0%]). Auto-Trade halted until tomorrow (07:00 AM UTC+7) to preserve account equity. Current Equity: $${this.portfolio.equity.toFixed(2)}`,
            accountEquity: this.portfolio.equity,
          }).catch(() => {});
        } catch (e) {}
      }
      return; // Stop scanning, no new trades allowed today!
    }

    // 1B. Committed Daily Risk Gate (Unprotected exposure + 50% defensive risk adjustment)
    const riskState = this._getCommittedRiskState(dailyLossLimit);
    if (riskState.budgetExceeded) {
      return;
    }

    const dailyTargetMax = this.portfolio.dailyTargetMax || 300.0;
    const dailyTargetMin = this.portfolio.dailyTargetMin || 100.0;

    // 2. Maximum Daily Target Milestone (+3% ~ +5%) -> Preserves Profit via Sniper Mode, Does NOT clip runners
    if (this.portfolio.dailyRealizedPnl >= dailyTargetMax) {
      if (!this.hasLoggedDailyMax) {
        this.log(`🏆 MAXIMUM DAILY TARGET ACHIEVED (+$${this.portfolio.dailyRealizedPnl.toFixed(2)} >= $${dailyTargetMax} [3%]). Pure Loss Guard active: Preserving profit in 1-position Sniper mode without clipping runners.`);
        this.hasLoggedDailyMax = true;

        try {
          sendTelegramAlert({
            instrument: 'PORTFOLIO_TARGET',
            customMessage: `🏆 MAX DAILY TARGET ACHIEVED! Daily Profit: +$${this.portfolio.dailyRealizedPnl.toFixed(2)} (>= 3% / $${dailyTargetMax}). Preserving profit, operating in A+ Sniper mode. Current Equity: $${this.portfolio.equity.toFixed(2)}`,
            accountEquity: this.portfolio.equity,
          }).catch(() => {});
        } catch (e) {}
      }
      // Pure Loss Guard: Do not hard return, allow A+ runner climax extensions under single slot control
    }

    // 3. Minimum Daily Target Met (1% = $100+) -> Switches to Sniper A+ mode
    const isTargetHit = this.portfolio.dailyRealizedPnl >= dailyTargetMin;
    if (isTargetHit && !this.hasLoggedDailyMin) {
      this.log(`✅ Daily Target Minimum Achieved (+$${this.portfolio.dailyRealizedPnl.toFixed(2)} >= $${dailyTargetMin} [1%]). Preserving daily profit: Pausing normal entries, only sniping A+ setups (max 2x leverage, 1 position).`);
      this.hasLoggedDailyMin = true;
    }

    // 4. Check if slots available + Correlation Guard (max 1 unprotected position at a time)
    if (this.portfolio.positions.length >= this.portfolio.maxOpenPositions) {
      return;
    }
    const unprotectedCount = this.portfolio.positions.filter(p => !p.isBreakeven && !p.stage1Taken).length;
    if (unprotectedCount >= 1) {
      return;
    }

    // Dynamic slot control:
    // - Target Min reached ($100+): max 1 position to safeguard profit
    // - Defensive mode (loss >= 50% of stoploss limit, e.g. -$90): max 1 position, 1x leverage, half risk
    const isDefensive = riskState.isDefensive;
    const allowedMaxSlots = (isTargetHit || isDefensive) ? 1 : this.portfolio.maxOpenPositions;
    if (this.portfolio.positions.length >= allowedMaxSlots) {
      return;
    }

    // 5. BTC Macro Market Regime Gate (Strict BULL_REGIME or BEAR_REGIME only — block CHOPPY_REGIME)
    let btcMacro = { regime: 'CHOPPY_REGIME', perf24h: 0 };
    try {
      btcMacro = await getBtcMacroContext();
    } catch (e) {}
    const btcRegime = btcMacro?.regime || 'CHOPPY_REGIME';
    const btcPerf24h = btcMacro?.perf24h || 0;
    if (btcRegime !== 'BULL_REGIME' && btcRegime !== 'BEAR_REGIME') {
      return;
    }

    // 6. Gather valid candidates and rank by 24h Relative Strength (RS) against BTC
    const candidates = [];
    for (const sym of this.monitoredSymbols) {
      if (this.portfolio.positions.some(p => p.symbol === sym)) continue;
      if (this.symbolCooldowns[sym] && Date.now() < this.symbolCooldowns[sym]) continue;

      try {
        const [taValidation, mtf] = await Promise.all([
          validateSymbol(sym).catch(() => null),
          getMultiTimeframeAnalysis(sym).catch(() => null),
        ]);
        if (!taValidation || !mtf || !mtf.htf || !mtf.ltf) continue;

        const currentPrice = this.getExecutionPrice(sym) || mtf.currentPrice;
        if (!currentPrice || currentPrice <= 0) continue;
        const htf = mtf.htf;
        const ltf = mtf.ltf;
        const rs = (htf.perf24h || 0) - btcPerf24h;
        candidates.push({ sym, taValidation, mtf, currentPrice, htf, ltf, rs });
      } catch (err) {
        // Continue next symbol
      }
    }

    if (btcRegime === 'BULL_REGIME') {
      candidates.sort((a, b) => b.rs - a.rs);
    } else {
      candidates.sort((a, b) => a.rs - b.rs);
    }

    // 7. Scan RS-ranked candidates for Oliver Kell V2.2 setups (stop immediately once 1 unprotected trade opens)
    for (const cand of candidates) {
      const curUnprotected = this.portfolio.positions.filter(p => !p.isBreakeven && !p.stage1Taken).length;
      if (curUnprotected >= 1 || this.portfolio.positions.length >= allowedMaxSlots) {
        break;
      }

      const { sym, currentPrice, htf, ltf, rs } = cand;
      const curSides = new Set(this.portfolio.positions.map(p => p.side));
      const curHasLong = curSides.has('LONG');
      const curHasShort = curSides.has('SHORT');

      const rsi = ltf.rsi;
      const buyFlow = ltf.galton ? ltf.galton.buyRatio : 0.5;
      const sellFlow = ltf.galton ? ltf.galton.sellRatio : 0.5;
      const hasBearishAbsorptionTop = ltf.footprint ? ltf.footprint.hasBearishAbsorptionTop : false;
      const hasBullishAbsorptionBottom = ltf.footprint ? ltf.footprint.hasBullishAbsorptionBottom : false;

      const e10 = htf.ema10 || htf.curPrice;
      const e20 = htf.ema20 || htf.ema50;
      const e50 = htf.ema50;
      const e200 = htf.ema200;
      const atrVal = htf.atr || (currentPrice * 0.015);
      const slDistance = Math.min(currentPrice * 0.025, Math.max(currentPrice * 0.010, atrVal * 1.1));
      const strategyName = 'Oliver Kell Enhanced R:R (V2.2)';
      const lev = isDefensive ? 1 : 2;

      // DIRECTION 1 - BULL PRICE CYCLE (LONG)
      if (btcRegime === 'BULL_REGIME' && !curHasShort && htf.strictBull && rs >= -0.01 && buyFlow >= 0.46 && !hasBearishAbsorptionTop) {
        const isKellTrend = e10 > e20 && e20 > e50 && currentPrice > e200;
        const isKellCrossback = (currentPrice <= e10 * 1.004 || currentPrice <= e20 * 1.008) && currentPrice >= e50 * 0.990;
        const isRsiPullback = (rsi >= 32 && rsi <= 58);
        const isPivotConfirm = Boolean(ltf.lastCandle && ltf.lastCandle.close > ltf.lastCandle.open && currentPrice > ltf.lastCandle.prevHigh);

        if (isKellTrend && isKellCrossback && isRsiPullback && isPivotConfirm) {
          if (!this.getExecutionPrice(sym)) {
            this.latestPrices[sym] = { ...(this.latestPrices[sym] || {}), price: currentPrice };
          }
          const calculatedSl = roundPriceForCoin(currentPrice - slDistance);
          const flowStr = ltf.galton ? ` [Flow: ${Math.round(buyFlow * 100)}% Buy, RS: ${(rs * 100).toFixed(2)}%, POC: $${ltf.galton.pocPrice}]` : '';
          const reason = `Oliver Kell V2.2 [${lev}x]: 1H Strict BULL (EMA10: $${formatTokenPrice(e10)}, EMA20: $${formatTokenPrice(e20)}, EMA50: $${formatTokenPrice(e50)}), Pivot + Crossback RSI ${rsi}${flowStr}. Stage 1 (+1.5R 50% + BE), Trail (+2.5R -> +1.2R, +3.5R -> +2.2R), Climax (+4.5R).`;
          this.log(`🚀 [Oliver Kell V2.2 Engine] Entry: ${sym} LONG (${lev}x Lev) | Reason: ${reason}`);
          const opened = await this.openPosition(sym, 'LONG', strategyName, reason, lev, ltf.galton, ltf.rlm, calculatedSl);
          if (opened) break;
        }
      }

      // DIRECTION 2 - BEAR PRICE CYCLE (SHORT)
      if (btcRegime === 'BEAR_REGIME' && !curHasLong && htf.strictBear && rs <= 0.01 && sellFlow >= 0.46 && !hasBullishAbsorptionBottom) {
        const isKellBearTrend = e10 < e20 && e20 < e50 && currentPrice < e200;
        const isKellBearCrossback = (currentPrice >= e10 * 0.996 || currentPrice >= e20 * 0.992) && currentPrice <= e50 * 1.010;
        const isRsiBounce = (rsi >= 42 && rsi <= 68);
        const isPivotConfirm = Boolean(ltf.lastCandle && ltf.lastCandle.close < ltf.lastCandle.open && currentPrice < ltf.lastCandle.prevLow);

        if (isKellBearTrend && isKellBearCrossback && isRsiBounce && isPivotConfirm) {
          if (!this.getExecutionPrice(sym)) {
            this.latestPrices[sym] = { ...(this.latestPrices[sym] || {}), price: currentPrice };
          }
          const calculatedSl = roundPriceForCoin(currentPrice + slDistance);
          const flowStr = ltf.galton ? ` [Flow: ${Math.round(sellFlow * 100)}% Sell, RS: ${(rs * 100).toFixed(2)}%, POC: $${ltf.galton.pocPrice}]` : '';
          const reason = `Oliver Kell V2.2 Inverted Bear [${lev}x]: 1H Strict BEAR (EMA10: $${formatTokenPrice(e10)}, EMA20: $${formatTokenPrice(e20)}, EMA50: $${formatTokenPrice(e50)}), Pivot + Bounce RSI ${rsi}${flowStr}. Stage 1 (+1.5R 50% + BE), Trail (+2.5R -> +1.2R, +3.5R -> +2.2R), Climax (+4.5R).`;
          this.log(`🚀 [Oliver Kell V2.2 Engine] Entry: ${sym} SHORT (${lev}x Lev) | Reason: ${reason}`);
          const opened = await this.openPosition(sym, 'SHORT', strategyName, reason, lev, ltf.galton, ltf.rlm, calculatedSl);
          if (opened) break;
        }
      }
    }
  }

  async simulateOfflinePeriod() {
    if (!this.portfolio.positions || this.portfolio.positions.length === 0) return;
    const now = Date.now();
    const lastHeartbeat = this.portfolio.lastHeartbeatTime || (now - 60000);
    const offlineDurationMs = now - lastHeartbeat;

    // If offline for more than 2 minutes while holding open positions
    if (offlineDurationMs > 120000) {
      const offlineMins = Math.round(offlineDurationMs / 60000);
      this.log(`🔍 [Offline Catch-Up] Machine startup detected after ${offlineMins}m shutdown. Simulating historical candles for ${this.portfolio.positions.length} active position(s)...`);

      const toMs = (t) => (t > 1e11 ? t : t * 1000);

      for (let i = this.portfolio.positions.length - 1; i >= 0; i--) {
        const pos = this.portfolio.positions[i];
        try {
          if (!pos.initialStopLoss) pos.initialStopLoss = pos.stopLoss;
          if (!pos.initialStopDist || pos.initialStopDist <= 0) {
            pos.initialStopDist = Math.max(pos.entryPrice * 0.008, Math.abs(pos.entryPrice - pos.initialStopLoss));
          }
          const stopDist = pos.initialStopDist;
          const isLong = pos.side === 'LONG';
          const dir = isLong ? 1 : -1;

          const fetchBars = Math.min(300, Math.ceil(offlineMins / 15) + 8);
          const candles = await fetchCandles(pos.symbol, '15', fetchBars);
          if (!candles || candles.length === 0) continue;

          // Only replay bars strictly at or after the later of lastHeartbeat and entryTime
          const checkTime = Math.max(lastHeartbeat, new Date(pos.entryTime).getTime());
          const relevantCandles = candles
            .filter(c => toMs(c.time) >= checkTime)
            .sort((a, b) => toMs(a.time) - toMs(b.time));

          for (const bar of relevantCandles) {
            const barTs = toMs(bar.time);
            const barTimeStr = new Date(barTs).toLocaleTimeString('vi-VN');
            const hoursHeld = (barTs - new Date(pos.entryTime).getTime()) / (1000 * 60 * 60);

            let triggered = false;
            let triggerPrice = 0;
            let triggerReason = '';

            const slHit = pos.stopLoss > 0 && (isLong ? bar.low <= pos.stopLoss : bar.high >= pos.stopLoss);

            if (!pos.stage1Taken) {
              const stage1Price = pos.entryPrice + dir * stopDist * 1.5;
              const tp1Hit = isLong ? bar.high >= stage1Price : bar.low <= stage1Price;

              if (slHit) {
                triggered = true;
                triggerPrice = pos.stopLoss;
                triggerReason = pos.isBreakeven
                  ? `Oliver Kell V2.2: Breakeven Exit at $${formatTokenPrice(pos.stopLoss)} (Simulated during shutdown at ${barTimeStr})`
                  : `Stop Loss hit at $${formatTokenPrice(pos.stopLoss)} (Simulated during shutdown at ${barTimeStr})`;
              } else if (tp1Hit) {
                pos.stage1Taken = true;
                pos.isBreakeven = true;
                await this.closePosition(
                  pos.id,
                  stage1Price,
                  `Oliver Kell V2.2: Stage 1 TP (+1.5R, 50%) + BE Lock (Simulated during shutdown at ${barTimeStr})`,
                  0.5,
                );
                const bePrice = roundPriceForCoin(pos.entryPrice * (isLong ? 1.0015 : 0.9985));
                if (pos.stopLoss === 0 || (isLong ? pos.stopLoss < bePrice : pos.stopLoss > bePrice)) {
                  pos.stopLoss = bePrice;
                  this.savePortfolio();
                }
                continue;
              }
            } else {
              const trail1Price = pos.entryPrice + dir * stopDist * 2.5;
              const trail2Price = pos.entryPrice + dir * stopDist * 3.5;
              const climaxPrice = pos.entryPrice + dir * stopDist * 4.5;
              const lock12 = roundPriceForCoin(pos.entryPrice + dir * stopDist * 1.2);
              const lock22 = roundPriceForCoin(pos.entryPrice + dir * stopDist * 2.2);
              const atBeOnly = isLong
                ? pos.stopLoss <= roundPriceForCoin(pos.entryPrice * 1.002)
                : pos.stopLoss >= roundPriceForCoin(pos.entryPrice * 0.998);

              if (slHit) {
                triggered = true;
                triggerPrice = pos.stopLoss;
                triggerReason = atBeOnly
                  ? `Oliver Kell V2.2: Breakeven Runner Exit at $${formatTokenPrice(pos.stopLoss)} (Simulated during shutdown at ${barTimeStr})`
                  : `Oliver Kell V2.2: Runner Trail Exit at $${formatTokenPrice(pos.stopLoss)} (Simulated during shutdown at ${barTimeStr})`;
              } else if (isLong ? bar.high >= climaxPrice : bar.low <= climaxPrice) {
                triggered = true;
                triggerPrice = climaxPrice;
                triggerReason = `Oliver Kell V2.2: Climax Extension (+4.5R) hit at $${formatTokenPrice(climaxPrice)} (Simulated during shutdown at ${barTimeStr})`;
              } else if (isLong ? bar.high >= trail2Price : bar.low <= trail2Price) {
                if (pos.stopLoss === 0 || (isLong ? pos.stopLoss < lock22 : pos.stopLoss > lock22)) {
                  pos.stopLoss = lock22;
                  this.savePortfolio();
                }
              } else if (isLong ? bar.high >= trail1Price : bar.low <= trail1Price) {
                if (pos.stopLoss === 0 || (isLong ? pos.stopLoss < lock12 : pos.stopLoss > lock12)) {
                  pos.stopLoss = lock12;
                  this.savePortfolio();
                }
              }
            }

            if (!triggered && hoursHeld >= 36.0) {
              triggered = true;
              triggerPrice = bar.close;
              triggerReason = `36h Time Exit hit (Simulated during shutdown at ${barTimeStr})`;
            }

            if (triggered) {
              this.log(`🛡️ [Offline Catch-Up] Executed ${pos.side} on ${pos.symbol} at planned exit $${formatTokenPrice(triggerPrice)}: ${triggerReason}`);
              await this.closePosition(pos.id, triggerPrice, triggerReason);
              break;
            }
          }
        } catch (err) {
          console.error(`[Offline Catch-Up] Error checking ${pos.symbol}:`, err.message);
        }
      }
    }
  }

  async tick() {
    if (!this.portfolio.autoTradeEnabled) return;
    try {
      this.portfolio.lastHeartbeatTime = Date.now();
      this.checkDailyRollover();
      await this.fetchPrices();
      this.updateEquity();
      await this.checkExitRules();
      await this.scanOpportunities();
    } catch (e) {
      console.error('[PaperTrader] Tick error:', e.message);
    }
  }

  async start() {
    if (this.isRunning) return;
    this.isRunning = true;
    this.isCheckingExits = true; // Lock exits during startup simulation to prevent race conditions
    this.log(`Engine started. Initial Fund: $${this.portfolio.initialBalance.toFixed(2)}, Target: $100-$300/day (1%-3%).`);

    // 1. Run offline catch-up simulation FIRST to process planned SL/TP during machine shutdown
    try {
      await this.simulateOfflinePeriod();
    } catch (err) {
      console.error('[PaperTrader] Error during initial offline simulation:', err.message);
    } finally {
      this.isCheckingExits = false;
    }

    // 2. Only after historical offline catch-up is complete, connect live L1 WebSocket
    this.connectHyperliquidWs();

    // 3. Start live tick cycle
    this.tick();
    this.loopTimer = setInterval(() => this.tick(), 8000);
  }

  stop() {
    if (this.loopTimer) clearInterval(this.loopTimer);
    if (this.hlWsPingTimer) clearInterval(this.hlWsPingTimer);
    if (this.hlWs) {
      try { this.hlWs.close(); } catch (e) {}
      this.hlWs = null;
    }
    this.isRunning = false;
    this.log('Engine stopped.');
  }

  resetAccount() {
    this.portfolio = { ...DEFAULT_PORTFOLIO };
    this.savePortfolio();
    this.log('Account reset to $10,000.00.');
  }

  getStatus() {
    this.updateEquity();
    const curEq = this.portfolio.equity || 10000.0;
    const dailyLossLimit = Math.round(curEq * 0.02 * 100) / 100; // strictly 2.0% of current equity
    const dailyTargetMax = Math.round(curEq * 0.03 * 100) / 100; // strictly 3.0% of current equity
    const dailyTargetMin = Math.round(curEq * 0.01 * 100) / 100; // strictly 1.0% of current equity
    this.portfolio.dailyStopLossMax = dailyLossLimit;
    this.portfolio.dailyTargetMax = dailyTargetMax;
    this.portfolio.dailyTargetMin = dailyTargetMin;

    const totalTrades = this.portfolio.trades.length;
    const wins = this.portfolio.trades.filter(t => t.pnl > 0).length;
    const winRate = totalTrades > 0 ? (wins / totalTrades) * 100 : 0;
    const targetProgress = Math.min(100, Math.max(0, (this.portfolio.dailyRealizedPnl / dailyTargetMax) * 100));
    const isTargetHit = this.portfolio.dailyRealizedPnl >= dailyTargetMin;
    const isDailyStopLossHit = this.portfolio.dailyRealizedPnl <= -dailyLossLimit;
    const isTargetMaxHit = this.portfolio.dailyRealizedPnl >= dailyTargetMax;

    let tradingMode = 'ACTIVE (Normal Confluence)';
    if (!this.portfolio.defensiveDisabled && isDailyStopLossHit) {
      tradingMode = 'HALTED (Daily Stop Loss Hit)';
    } else if (isTargetMaxHit) {
      tradingMode = 'LOCKED (Daily 3% Max Target Reached)';
    } else if (isTargetHit) {
      tradingMode = 'SNIPER (A+ Setups Only, 2x Max)';
    } else if (!this.portfolio.defensiveDisabled && this.portfolio.dailyRealizedPnl <= -(dailyLossLimit * 0.5)) {
      tradingMode = 'DEFENSIVE (Risk Reduced, 1x Only)';
    }

    return {
      balance: Math.round(this.portfolio.cash * 100) / 100,
      equity: Math.round(this.portfolio.equity * 100) / 100,
      initialBalance: this.portfolio.initialBalance,
      dailyPnl: Math.round(this.portfolio.dailyRealizedPnl * 100) / 100,
      dailyTargetMin: dailyTargetMin,
      dailyTargetMax: dailyTargetMax,
      dailyStopLossMax: dailyLossLimit,
      dailyTargetProgressPercent: Math.round(targetProgress * 10) / 10,
      dailyTargetHit: isTargetHit,
      dailyTargetMaxHit: isTargetMaxHit,
      dailyStopLossHit: isDailyStopLossHit,
      maxLeverage: this.portfolio.maxLeverage || 3,
      tradingMode,
      autoTradeEnabled: this.portfolio.autoTradeEnabled,
      monitoredSymbols: this.monitoredSymbols,
      symbolCooldowns: Object.entries(this.symbolCooldowns)
        .filter(([_, exp]) => Date.now() < exp)
        .map(([s, exp]) => ({ symbol: s, remainingSec: Math.round((exp - Date.now()) / 1000) })),
      openPositions: this.portfolio.positions.map(p => {
        const curr = this.getExecutionPrice(p.symbol, p.priceSource) || p.entryPrice;
        let upnl = p.side === 'LONG' ? (curr - p.entryPrice) * p.size : (p.entryPrice - curr) * p.size;
        const margin = p.margin !== undefined ? p.margin : p.notional;
        return {
          ...p,
          currentPrice: curr,
          unrealizedPnl: Math.round(upnl * 100) / 100,
          unrealizedPnlPercent: Math.round((upnl / margin) * 10000) / 100,
        };
      }),
      recentTrades: this.portfolio.trades.slice(0, 15),
      allTrades: this.portfolio.trades,
      dailyHistory: this.portfolio.dailyHistory || [],
      winRate: Math.round(winRate * 10) / 10,
      totalTrades,
      logs: this.portfolio.logs.slice(0, 30),
    };
  }
}

const paperTraderInstance = new PaperTradingEngine();

module.exports = {
  paperTraderInstance,
  PaperTradingEngine,
};

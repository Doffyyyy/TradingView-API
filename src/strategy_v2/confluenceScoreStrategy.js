/**
 * Hyperview Strategy Lab — 5-Factor Confluence Scoring Strategy (0–100, Closed 15m Candles + 4H HTF)
 *
 * Scoring breakdown (max 100 per side, zero lookahead bias):
 *   1. Trend (0–25): 15m EMA10/20/50 stack (15/8) + 12-bar BOS swing structure (10)
 *   2. Momentum (0–20): Healthy RSI zone (10) + MACD histogram expansion (10/5)
 *   3. Candle Strength (0–20): Body ratio >= 0.45 directional (10) + breakout past prev bar high/low (10)
 *   4. Volume (0–15): Ratio vs VolSMA20 (>=1.5 -> 15, >=1.15 -> 10, >=0.9 -> 5)
 *   5. 4H HTF Alignment (0–20): Completed prior 4H close vs EMA20/EMA50 (20 aligned, 8 neutral, 0 counter)
 *
 * Anti-Chasing ("Could Fail Because...") Vetoes:
 *   - Distance from 15m EMA20 > 2.2 * ATR14
 *   - 5-bar cumulative move > 3.5 * ATR14
 *   - Counter-trend against strict 4H bias
 */

function calcEMA(values, period) {
  const n = values.length;
  const out = new Float64Array(n);
  if (n === 0) return out;
  const k = 2 / (period + 1);
  let sum = 0;
  const initCount = Math.min(period, n);
  for (let i = 0; i < initCount; i++) sum += values[i];
  out[initCount - 1] = sum / initCount;
  for (let i = initCount; i < n; i++) {
    out[i] = values[i] * k + out[i - 1] * (1 - k);
  }
  return out;
}

function calcSMA(values, period) {
  const n = values.length;
  const out = new Float64Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    out[i] = i >= period - 1 ? sum / period : sum / (i + 1);
  }
  return out;
}

function calcATR(candles, period = 14) {
  const n = candles.length;
  const atr = new Float64Array(n);
  if (n === 0) return atr;
  const tr = new Float64Array(n);
  tr[0] = candles[0].high - candles[0].low;
  for (let i = 1; i < n; i++) {
    tr[i] = Math.max(
      candles[i].high - candles[i].low,
      Math.abs(candles[i].high - candles[i - 1].close),
      Math.abs(candles[i].low - candles[i - 1].close),
    );
  }
  let sum = 0;
  const initCount = Math.min(period, n);
  for (let i = 0; i < initCount; i++) sum += tr[i];
  atr[initCount - 1] = sum / initCount;
  for (let i = initCount; i < n; i++) {
    atr[i] = (atr[i - 1] * (period - 1) + tr[i]) / period;
  }
  return atr;
}

function calcRSI(values, period = 14) {
  const n = values.length;
  const rsi = new Float64Array(n);
  if (n <= period) {
    rsi.fill(50);
    return rsi;
  }
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  rsi[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < n; i++) {
    const diff = values[i] - values[i - 1];
    const g = diff > 0 ? diff : 0;
    const l = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + g) / period;
    avgLoss = (avgLoss * (period - 1) + l) / period;
    rsi[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  for (let i = 0; i < period; i++) rsi[i] = 50;
  return rsi;
}

function calcMACDHist(values, fast = 12, slow = 26, signal = 9) {
  const emaFast = calcEMA(values, fast);
  const emaSlow = calcEMA(values, slow);
  const n = values.length;
  const macd = new Float64Array(n);
  for (let i = 0; i < n; i++) macd[i] = emaFast[i] - emaSlow[i];
  const sig = calcEMA(macd, signal);
  const hist = new Float64Array(n);
  for (let i = 0; i < n; i++) hist[i] = macd[i] - sig[i];
  return hist;
}

function prepareSymbolState(candles15m, candles4h) {
  const closes15 = candles15m.map(c => c.close);
  const vols15 = candles15m.map(c => c.volume || 0);
  const closes4h = candles4h.map(c => c.close);
  const ema20_4h = calcEMA(closes4h, 20);
  const ema50_4h = calcEMA(closes4h, 50);

  // Map each 15m closed bar strictly to the latest COMPLETED 4h bar (zero lookahead bias)
  const FOUR_H_MS = 4 * 3600 * 1000;
  const FIFTEEN_M_MS = 15 * 60 * 1000;
  const htfIndexMap = new Int32Array(candles15m.length);
  htfIndexMap.fill(-1);

  let hPtr = 0;
  for (let i = 0; i < candles15m.length; i++) {
    const close15 = candles15m[i].time + FIFTEEN_M_MS;
    while (hPtr < candles4h.length && (candles4h[hPtr].time + FOUR_H_MS) <= close15) {
      hPtr++;
    }
    htfIndexMap[i] = hPtr - 1;
  }

  return {
    candles: candles15m,
    closes: closes15,
    vols: vols15,
    ema10: calcEMA(closes15, 10),
    ema20: calcEMA(closes15, 20),
    ema50: calcEMA(closes15, 50),
    atr14: calcATR(candles15m, 14),
    rsi14: calcRSI(closes15, 14),
    macdHist: calcMACDHist(closes15, 12, 26, 9),
    volSma20: calcSMA(vols15, 20),
    htf: {
      candles: candles4h,
      closes: closes4h,
      ema20: ema20_4h,
      ema50: ema50_4h,
    },
    htfIndexMap,
  };
}

function scoreClosedCandle(symState, idx, htfState = symState.htf, htfIdx = symState.htfIndexMap[idx]) {
  const zero = {
    longScore: 0,
    shortScore: 0,
    breakdown: {
      long: { trend: 0, momentum: 0, strength: 0, volume: 0, htf: 0 },
      short: { trend: 0, momentum: 0, strength: 0, volume: 0, htf: 0 },
    },
    strict4hBull: false,
    strict4hBear: false,
  };
  if (idx < 55 || idx >= symState.candles.length) return zero;

  const bar = symState.candles[idx];
  const prev = symState.candles[idx - 1];
  const close = bar.close;
  const e10 = symState.ema10[idx];
  const e20 = symState.ema20[idx];
  const e50 = symState.ema50[idx];
  const rsi = symState.rsi14[idx];
  const hist = symState.macdHist[idx];
  const prevHist = symState.macdHist[idx - 1];
  const vol = symState.vols[idx];
  const volAvg = symState.volSma20[idx] || 1;
  const range = Math.max(1e-12, bar.high - bar.low);
  const bodyRatio = Math.abs(bar.close - bar.open) / range;

  // 12-bar BOS swing structure (excluding current bar)
  let swingHigh12 = -Infinity;
  let swingLow12 = Infinity;
  for (let k = Math.max(0, idx - 12); k < idx; k++) {
    if (symState.candles[k].high > swingHigh12) swingHigh12 = symState.candles[k].high;
    if (symState.candles[k].low < swingLow12) swingLow12 = symState.candles[k].low;
  }

  // 1. Trend (0–25)
  let lTrend = 0;
  let sTrend = 0;
  if (e10 > e20 && e20 > e50) lTrend += 15;
  else if (e20 > e50) lTrend += 8;
  if (close > swingHigh12) lTrend += 10;

  if (e10 < e20 && e20 < e50) sTrend += 15;
  else if (e20 < e50) sTrend += 8;
  if (close < swingLow12) sTrend += 10;

  // 2. Momentum (0–20)
  let lMom = 0;
  let sMom = 0;
  if (rsi >= 45 && rsi <= 68) lMom += 10;
  else if (rsi > 68 && rsi <= 75) lMom += 4;
  if (hist > 0 && hist > prevHist) lMom += 10;
  else if (hist > 0 || hist > prevHist) lMom += 5;

  if (rsi >= 32 && rsi <= 55) sMom += 10;
  else if (rsi >= 25 && rsi < 32) sMom += 4;
  if (hist < 0 && hist < prevHist) sMom += 10;
  else if (hist < 0 || hist < prevHist) sMom += 5;

  // 3. Candle Strength (0–20)
  let lStr = 0;
  let sStr = 0;
  if (bar.close > bar.open && bodyRatio >= 0.45) lStr += 10;
  if (bar.close > prev.high) lStr += 10;

  if (bar.close < bar.open && bodyRatio >= 0.45) sStr += 10;
  if (bar.close < prev.low) sStr += 10;

  // 4. Volume (0–15)
  const volRatio = volAvg > 0 ? vol / volAvg : 1;
  const volPts = volRatio >= 1.5 ? 15 : (volRatio >= 1.15 ? 10 : (volRatio >= 0.9 ? 5 : 0));

  // 5. 4H HTF Alignment (0–20)
  let lHtf = 8;
  let sHtf = 8;
  let strict4hBull = false;
  let strict4hBear = false;
  if (htfState && htfIdx >= 50 && htfIdx < htfState.closes.length) {
    const hc = htfState.closes[htfIdx];
    const he20 = htfState.ema20[htfIdx];
    const he50 = htfState.ema50[htfIdx];
    strict4hBull = hc > he20 && he20 > he50;
    strict4hBear = hc < he20 && he20 < he50;
    if (strict4hBull) {
      lHtf = 20;
      sHtf = 0;
    } else if (strict4hBear) {
      sHtf = 20;
      lHtf = 0;
    }
  }

  const longScore = lTrend + lMom + lStr + volPts + lHtf;
  const shortScore = sTrend + sMom + sStr + volPts + sHtf;

  return {
    longScore,
    shortScore,
    breakdown: {
      long: { trend: lTrend, momentum: lMom, strength: lStr, volume: volPts, htf: lHtf },
      short: { trend: sTrend, momentum: sMom, strength: sStr, volume: volPts, htf: sHtf },
    },
    strict4hBull,
    strict4hBear,
  };
}

function evaluateSignal(symState, idx, options = {}) {
  const minScore = options.minScore !== undefined ? options.minScore : 70;
  const maxOpposite = options.maxOpposite !== undefined ? options.maxOpposite : 45;
  const scored = scoreClosedCandle(symState, idx);

  if (idx < 55 || idx >= symState.candles.length) {
    return { decision: 'WAIT', score: 0, longScore: 0, shortScore: 0, breakdown: scored.breakdown, failReasons: ['Insufficient warmup bars'] };
  }

  const bar = symState.candles[idx];
  const close = bar.close;
  const e20 = symState.ema20[idx];
  const atr = symState.atr14[idx] || close * 0.012;
  const distEma20 = Math.abs(close - e20);
  const move5 = idx >= 5 ? Math.abs(close - symState.candles[idx - 5].close) : 0;

  let candidateSide = null;
  let score = 0;
  let oppScore = 0;
  if (scored.longScore >= minScore && scored.shortScore < maxOpposite && scored.longScore >= scored.shortScore) {
    candidateSide = 'LONG';
    score = scored.longScore;
    oppScore = scored.shortScore;
  } else if (scored.shortScore >= minScore && scored.longScore < maxOpposite && scored.shortScore > scored.longScore) {
    candidateSide = 'SHORT';
    score = scored.shortScore;
    oppScore = scored.longScore;
  }

  const failReasons = [];
  if (candidateSide) {
    if (distEma20 > 2.2 * atr) {
      failReasons.push('Giá đã chạy quá xa EMA20');
    }
    if (move5 > 3.5 * atr) {
      failReasons.push('Nhịp tăng/giảm 5 nến đã quá nóng');
    }
    if (candidateSide === 'LONG' && scored.strict4hBear) {
      failReasons.push('Ngược xu hướng chính khung 4H');
    }
    if (candidateSide === 'SHORT' && scored.strict4hBull) {
      failReasons.push('Ngược xu hướng chính khung 4H');
    }
  }

  if (!candidateSide || failReasons.length > 0) {
    return {
      decision: 'WAIT',
      score: Math.max(scored.longScore, scored.shortScore),
      longScore: scored.longScore,
      shortScore: scored.shortScore,
      breakdown: scored.breakdown,
      failReasons,
      stopLoss: 0,
      tp1: 0,
      tp2: 0,
    };
  }

  const dir = candidateSide === 'LONG' ? 1 : -1;
  const slDist = Math.min(close * 0.025, Math.max(close * 0.010, atr * 1.4));
  const stopLoss = close - dir * slDist;
  const tp1 = close + dir * slDist * 1.5;
  const tp2 = close + dir * slDist * 4.5;

  return {
    decision: candidateSide,
    score,
    oppScore,
    longScore: scored.longScore,
    shortScore: scored.shortScore,
    breakdown: scored.breakdown,
    failReasons: [],
    stopLoss,
    stopDist: slDist,
    tp1,
    tp2,
  };
}

class ConfluenceBacktestEngine {
  constructor(config = {}) {
    this.config = {
      initialBalance: config.initialBalance || 10000,
      riskPerTradePct: config.riskPerTradePct || 0.005, // 0.5%
      maxLeverage: config.maxLeverage || 2.0,
      maxMargin: config.maxMargin || 2500,
      maxOpenPositions: config.maxOpenPositions || 3,
      maxUnprotectedPositions: config.maxUnprotectedPositions !== undefined ? config.maxUnprotectedPositions : 1,
      minScore: config.minScore !== undefined ? config.minScore : 70,
      maxOpposite: config.maxOpposite !== undefined ? config.maxOpposite : 45,
      takerFee: config.takerFee !== undefined ? config.takerFee : 0.00035,
      makerFee: config.makerFee !== undefined ? config.makerFee : 0.00010,
      slippageRate: config.slippageRate !== undefined ? config.slippageRate : 0.0003,
      cooldownMs: config.cooldownMs !== undefined ? config.cooldownMs : 60 * 60 * 1000,
      maxHoldMs: config.maxHoldMs !== undefined ? config.maxHoldMs : 36 * 3600 * 1000,
      startTimeIso: config.startTimeIso || '2026-12-01T00:00:00Z',
      endTimeIso: config.endTimeIso || '2026-12-26T14:00:00Z',
    };
  }

  run(dataBySymbol, symbols) {
    const startTs = Date.parse(this.config.startTimeIso);
    const endTs = Date.parse(this.config.endTimeIso);

    const states = {};
    const timeToIdx = {};
    const allTimestamps = new Set();

    for (const sym of symbols) {
      const pack = dataBySymbol[sym];
      if (!pack || !Array.isArray(pack.candles15m) || !Array.isArray(pack.candles4h)) continue;
      if (pack.candles15m.length < 60 || pack.candles4h.length < 55) continue;
      states[sym] = prepareSymbolState(pack.candles15m, pack.candles4h);
      const map = new Map();
      pack.candles15m.forEach((b, idx) => {
        map.set(b.time, idx);
        if (b.time >= startTs && b.time <= endTs) allTimestamps.add(b.time);
      });
      timeToIdx[sym] = map;
    }

    const timeline = Array.from(allTimestamps).sort((a, b) => a - b);
    let balance = this.config.initialBalance;
    const initialBalance = balance;
    let peakBalance = balance;
    let maxDrawdown = 0;
    let maxDrawdownPct = 0;

    let currentDay = '';
    let dailyRealizedPnl = 0;
    let dailyLossLimit = Math.round(balance * 0.02 * 100) / 100;

    const openPositions = [];
    const closedLegs = [];
    const uniquePositions = [];
    const cooldownUntil = {};
    const symStats = {};
    symbols.forEach(s => { symStats[s] = { positions: 0, wins: 0, losses: 0, pnl: 0, gp: 0, gl: 0 }; });

    const closeLeg = (pos, exitPrice, frac, reason, ts, isLimitExit) => {
      const qty = pos.size * frac;
      const notional = pos.notional * frac;
      const dir = pos.side === 'LONG' ? 1 : -1;
      const gross = dir * (exitPrice - pos.entryPrice) * qty;
      const exitFeeRate = isLimitExit ? this.config.makerFee : this.config.takerFee;
      const fee = (pos.entryPrice * qty * this.config.takerFee) + (exitPrice * qty * exitFeeRate);
      const slip = isLimitExit ? 0 : notional * this.config.slippageRate;
      const net = gross - fee - slip;

      balance += net;
      dailyRealizedPnl += net;
      pos.realizedPnl += net;

      if (balance > peakBalance) peakBalance = balance;
      const dd = peakBalance - balance;
      const ddPct = peakBalance > 0 ? (dd / peakBalance) * 100 : 0;
      if (dd > maxDrawdown) maxDrawdown = dd;
      if (ddPct > maxDrawdownPct) maxDrawdownPct = ddPct;

      closedLegs.push({
        id: pos.id + (frac < 1 ? '_p1' : ''),
        symbol: pos.symbol,
        side: pos.side,
        entryPrice: pos.entryPrice,
        exitPrice,
        pnl: net,
        reason,
        exitTime: new Date(ts).toISOString(),
      });

      if (frac >= 0.99) {
        if (pos.realizedPnl < 0) {
          cooldownUntil[pos.symbol] = ts + this.config.cooldownMs;
        }
        uniquePositions.push({
          id: pos.id,
          symbol: pos.symbol,
          side: pos.side,
          entryTime: new Date(pos.entryTs).toISOString(),
          exitTime: new Date(ts).toISOString(),
          pnl: pos.realizedPnl,
          finalReason: reason,
        });
        const st = symStats[pos.symbol];
        if (st) {
          st.positions++;
          st.pnl += pos.realizedPnl;
          if (pos.realizedPnl > 0) {
            st.wins++;
            st.gp += pos.realizedPnl;
          } else {
            st.losses++;
            st.gl += Math.abs(pos.realizedPnl);
          }
        }
      }
    };

    for (const ts of timeline) {
      const dayStr = new Date(ts).toISOString().slice(0, 10);
      if (dayStr !== currentDay) {
        currentDay = dayStr;
        dailyRealizedPnl = 0;
        dailyLossLimit = Math.round(balance * 0.02 * 100) / 100;
      }

      // 1. Manage open positions (V2.2 Profit-First Exit rules)
      for (let i = openPositions.length - 1; i >= 0; i--) {
        const pos = openPositions[i];
        const idx = timeToIdx[pos.symbol]?.get(ts);
        if (idx === undefined) continue;
        const bar = states[pos.symbol].candles[idx];
        const isLong = pos.side === 'LONG';
        const dir = isLong ? 1 : -1;
        const stopDist = pos.initialStopDist;

        const slHit = pos.stopLoss > 0 && (isLong ? bar.low <= pos.stopLoss : bar.high >= pos.stopLoss);

        if (!pos.stage1Taken) {
          const stage1Price = pos.entryPrice + dir * stopDist * 1.5;
          const tp1Hit = isLong ? bar.high >= stage1Price : bar.low <= stage1Price;

          if (slHit) {
            closeLeg(pos, pos.stopLoss, 1.0, pos.isBreakeven ? 'BREAKEVEN_EXIT' : 'STOP_LOSS', ts, false);
            openPositions.splice(i, 1);
            continue;
          } else if (tp1Hit) {
            closeLeg(pos, stage1Price, 0.5, 'STAGE1_TP_1.5R', ts, true);
            pos.stage1Taken = true;
            pos.isBreakeven = true;
            pos.size *= 0.5;
            pos.notional *= 0.5;
            const bePrice = pos.entryPrice * (isLong ? 1.0015 : 0.9985);
            pos.stopLoss = isLong ? Math.max(pos.stopLoss, bePrice) : Math.min(pos.stopLoss, bePrice);
          }
        } else {
          const trail1Price = pos.entryPrice + dir * stopDist * 2.5;
          const trail2Price = pos.entryPrice + dir * stopDist * 3.5;
          const climaxPrice = pos.entryPrice + dir * stopDist * 4.5;
          const lock12 = pos.entryPrice + dir * stopDist * 1.2;
          const lock22 = pos.entryPrice + dir * stopDist * 2.2;

          if (slHit) {
            closeLeg(pos, pos.stopLoss, 1.0, 'RUNNER_TRAIL_EXIT', ts, false);
            openPositions.splice(i, 1);
            continue;
          } else if (isLong ? bar.high >= climaxPrice : bar.low <= climaxPrice) {
            closeLeg(pos, climaxPrice, 1.0, 'CLIMAX_4.5R', ts, true);
            openPositions.splice(i, 1);
            continue;
          } else if (isLong ? bar.high >= trail2Price : bar.low <= trail2Price) {
            pos.stopLoss = isLong ? Math.max(pos.stopLoss, lock22) : Math.min(pos.stopLoss, lock22);
          } else if (isLong ? bar.high >= trail1Price : bar.low <= trail1Price) {
            pos.stopLoss = isLong ? Math.max(pos.stopLoss, lock12) : Math.min(pos.stopLoss, lock12);
          }
        }

        if (ts - pos.entryTs >= this.config.maxHoldMs) {
          closeLeg(pos, bar.close, 1.0, 'TIME_EXIT_36H', ts, false);
          openPositions.splice(i, 1);
        }
      }

      // 2. Portfolio risk & slot gates
      if (dailyRealizedPnl <= -dailyLossLimit) continue;
      const isDefensive = dailyRealizedPnl <= -(dailyLossLimit * 0.5);
      const maxSlots = isDefensive ? 1 : this.config.maxOpenPositions;
      const unprotected = openPositions.filter(p => !p.isBreakeven && !p.stage1Taken).length;
      if (openPositions.length >= maxSlots || unprotected >= this.config.maxUnprotectedPositions) continue;

      let openRisk = 0;
      for (const p of openPositions) {
        if (p.isBreakeven || p.stage1Taken) continue;
        openRisk += Math.abs(p.entryPrice - p.stopLoss) * p.size;
      }
      const realizedLoss = Math.max(0, -dailyRealizedPnl);
      const riskFraction = this.config.riskPerTradePct * (isDefensive ? 0.5 : 1.0);
      const riskDollar = balance * riskFraction;
      if (realizedLoss + openRisk + riskDollar > dailyLossLimit) continue;

      // 3. Evaluate all eligible closed bars at timestamp ts, pick highest confluence score
      const signals = [];
      for (const sym of symbols) {
        if (!states[sym]) continue;
        if (openPositions.some(p => p.symbol === sym)) continue;
        if (cooldownUntil[sym] && ts < cooldownUntil[sym]) continue;
        const idx = timeToIdx[sym]?.get(ts);
        if (idx === undefined || idx < 55) continue;

        const sig = evaluateSignal(states[sym], idx, {
          minScore: this.config.minScore,
          maxOpposite: this.config.maxOpposite,
        });
        if (sig.decision === 'LONG' || sig.decision === 'SHORT') {
          if (openPositions.some(p => p.side !== sig.decision)) continue;
          signals.push({ sym, idx, bar: states[sym].candles[idx], sig });
        }
      }

      if (signals.length === 0) continue;
      signals.sort((a, b) => b.sig.score - a.sig.score);
      const pick = signals[0];
      const entryPrice = pick.bar.close;
      const lev = isDefensive ? 1 : this.config.maxLeverage;
      const stopDistPct = Math.abs(entryPrice - pick.sig.stopLoss) / entryPrice;
      const roundTripCostPct = 0.0010;
      let notional = riskDollar / (Math.max(0.008, stopDistPct) + roundTripCostPct);
      const maxNotional = Math.min(balance * this.config.maxLeverage, this.config.maxMargin * lev);
      if (notional > maxNotional) notional = maxNotional;
      const size = notional / entryPrice;

      openPositions.push({
        id: `CF_${pick.sym}_${ts}`,
        symbol: pick.sym,
        side: pick.sig.decision,
        entryTs: ts,
        entryPrice,
        size,
        notional,
        leverage: lev,
        stopLoss: pick.sig.stopLoss,
        initialStopDist: pick.sig.stopDist,
        isBreakeven: false,
        stage1Taken: false,
        realizedPnl: 0,
      });
    }

    // Close any open position mark-to-market at end of window for clean summary comparison
    for (const pos of openPositions) {
      const candles = states[pos.symbol].candles;
      const lastBar = candles[candles.length - 1];
      closeLeg(pos, lastBar.close, 1.0, 'END_OF_SIM_MTM', lastBar.time, false);
    }

    const nPos = uniquePositions.length;
    const wins = uniquePositions.filter(p => p.pnl > 0);
    const losses = uniquePositions.filter(p => p.pnl <= 0);
    const gp = wins.reduce((s, p) => s + p.pnl, 0);
    const gl = losses.reduce((s, p) => s + Math.abs(p.pnl), 0);
    const netPnl = balance - initialBalance;
    const avgW = wins.length ? gp / wins.length : 0;
    const avgL = losses.length ? -gl / losses.length : 0;

    return {
      initialBalance,
      finalBalance: +balance.toFixed(2),
      netPnl: +netPnl.toFixed(2),
      positions: nPos,
      legs: closedLegs.length,
      wins: wins.length,
      losses: losses.length,
      winRate: nPos ? +((wins.length / nPos) * 100).toFixed(1) : 0,
      avgWin: +avgW.toFixed(2),
      avgLoss: +avgL.toFixed(2),
      payoff: gl > 0 && wins.length && losses.length ? +((avgW / Math.abs(avgL))).toFixed(2) : 0,
      profitFactor: gl > 0 ? +(gp / gl).toFixed(2) : (gp > 0 ? 99 : 0),
      maxDrawdown: +maxDrawdown.toFixed(2),
      maxDrawdownPct: +maxDrawdownPct.toFixed(2),
      symStats,
      uniquePositions,
    };
  }
}

module.exports = {
  prepareSymbolState,
  scoreClosedCandle,
  evaluateSignal,
  ConfluenceBacktestEngine,
};

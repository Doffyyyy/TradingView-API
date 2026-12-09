const assert = require('assert');
const path = require('path');
const fs = require('fs');
const axios = require('axios');

const rootDir = path.resolve(__dirname, '..');
const alertPath = path.join(rootDir, 'src', 'extensions', 'alert.js');
const variationalPath = path.join(rootDir, 'src', 'extensions', 'variational.js');
const indicatorsPath = path.join(rootDir, 'src', 'extensions', 'indicators.js');
const validationPath = path.join(rootDir, 'src', 'extensions', 'validation.js');

// 1. Stub external I/O modules BEFORE requiring paperTrader.js
require.cache[alertPath] = {
  id: alertPath,
  filename: alertPath,
  loaded: true,
  exports: {
    sendTelegramAlert: async () => ({ ok: true }),
  },
};

require.cache[variationalPath] = {
  id: variationalPath,
  filename: variationalPath,
  loaded: true,
  exports: {
    variationalConnector: {
      getMirrorTargetUserId: () => null,
      placeOrder: async () => ({ order: {} }),
      closePosition: async () => ({ order: {} }),
    },
  },
};

// Mock dynamic test hooks for indicators and validation
const mockState = {
  btcMacro: { regime: 'CHOPPY_REGIME', perf24h: 0 },
  mtfBySymbol: {},
  validationBySymbol: {},
  candlesBySymbol: {},
};

const realIndicators = require(indicatorsPath);
require.cache[indicatorsPath] = {
  id: indicatorsPath,
  filename: indicatorsPath,
  loaded: true,
  exports: {
    ...realIndicators,
    getBtcMacroContext: async () => mockState.btcMacro,
    getBtcMarketRegime: async () => mockState.btcMacro.regime,
    getMultiTimeframeAnalysis: async (sym) => mockState.mtfBySymbol[sym] || null,
    fetchCandles: async (sym) => mockState.candlesBySymbol[sym] || [],
  },
};

require.cache[validationPath] = {
  id: validationPath,
  filename: validationPath,
  loaded: true,
  exports: {
    validateSymbol: async (sym) => mockState.validationBySymbol[sym] || { consensus: { buy: 10, sell: 1 } },
  },
};

// Prevent initial require(paperTrader.js) singleton construction from ever writing to data/paper_portfolio.json
const origWriteFileSync = fs.writeFileSync;
fs.writeFileSync = (filePath, ...rest) => {
  if (String(filePath).includes('paper_portfolio.json')) return;
  return origWriteFileSync.call(fs, filePath, ...rest);
};

const { PaperTradingEngine } = require(path.join(rootDir, 'src', 'extensions', 'paperTrader.js'));

function createIsolatedEngine(overrides = {}) {
  const engine = new PaperTradingEngine();
  engine.savePortfolio = () => {};
  engine.log = () => {};
  engine.mirrorToVariationalTestnet = async () => {};
  engine.symbolCooldowns = {};
  engine.latestPrices = {};
  engine.portfolio = {
    initialBalance: 10000.0,
    cash: 10000.0,
    equity: 10000.0,
    dailyTargetMin: 100.0,
    dailyTargetMax: 300.0,
    dailyStopLossMax: 200.0,
    dailyRealizedPnl: 0.0,
    lastResetDate: engine.getTodayDateString(),
    autoTradeEnabled: true,
    isDailyHalted: false,
    riskPerTradePercent: 0.5,
    maxPositionMargin: 2500.0,
    maxLeverage: 2,
    maxOpenPositions: 3,
    positions: [],
    trades: [],
    logs: [],
    ...overrides,
  };
  return engine;
}

function setHlPrice(engine, symbol, price) {
  engine.latestPrices[symbol] = {
    ...(engine.latestPrices[symbol] || {}),
    hlPrice: price,
    price,
    lastHlUpdate: Date.now(),
  };
}

async function runTests() {
  let passed = 0;

  // -------------------------------------------------------------------------
  // Test 1: Fee-inclusive sizing & 50% defensive risk cut
  // -------------------------------------------------------------------------
  {
    const engine = createIsolatedEngine();
    setHlPrice(engine, 'BINANCE:BTCUSDT', 100);
    const pos = await engine.openPosition('BINANCE:BTCUSDT', 'LONG', 'Oliver Kell Enhanced R:R (V2.2)', 'Test1', 2, null, null, 98);
    assert(pos, 'Normal position should open');
    assert(pos.notional < 2500 && Math.abs(pos.notional - (50 / 0.021)) < 1.0, `Expected fee-adjusted notional ~2380.95, got ${pos.notional}`);

    setHlPrice(engine, 'BINANCE:BTCUSDT', 98);
    await engine.checkExitRules();
    assert.strictEqual(engine.portfolio.positions.length, 0, 'Position should close on SL');
    const lossNormal = engine.portfolio.trades[0].pnl;
    assert(lossNormal <= -47 && lossNormal >= -50.5, `Expected normal net SL loss in [-50.5, -47], got ${lossNormal}`);

    // Defensive mode: dailyRealizedPnl = -105 (<= -50% of $200) -> 50% risk ($25) + 1x lev cap
    const defEngine = createIsolatedEngine({ dailyRealizedPnl: -105.0 });
    setHlPrice(defEngine, 'BINANCE:ETHUSDT', 100);
    const defPos = await defEngine.openPosition('BINANCE:ETHUSDT', 'LONG', 'Oliver Kell Enhanced R:R (V2.2)', 'Test1Def', 2, null, null, 98);
    assert(defPos, 'Defensive position should open within remaining budget');
    assert.strictEqual(defPos.leverage, 1, 'Defensive mode must enforce 1x leverage');
    assert(Math.abs(defPos.notional - (25 / 0.021)) < 1.0, `Expected defensive notional ~1190.48, got ${defPos.notional}`);

    setHlPrice(defEngine, 'BINANCE:ETHUSDT', 98);
    await defEngine.checkExitRules();
    const lossDef = defEngine.portfolio.trades[0].pnl;
    assert(lossDef <= -23 && lossDef >= -25.5, `Expected defensive net SL loss in [-25.5, -23], got ${lossDef}`);
    console.log('PASS Test 1: Fee-inclusive sizing & 50% defensive risk cut', { lossNormal, lossDef });
    passed++;
  }

  // -------------------------------------------------------------------------
  // Test 2: Price feed isolation & SL overshoot cap
  // -------------------------------------------------------------------------
  {
    const engine = createIsolatedEngine();
    setHlPrice(engine, 'BINANCE:SOLUSDT', 100.0);

    const origAxiosPost = axios.post;
    axios.post = async () => ({
      data: {
        data: [{ s: 'BINANCE:SOLUSDT', d: [95.0, -3.0, 102, 94, 40] }],
      },
    });
    try {
      await engine.fetchPrices();
    } finally {
      axios.post = origAxiosPost;
    }

    const rec = engine.latestPrices['BINANCE:SOLUSDT'];
    assert.strictEqual(rec.hlPrice, 100.0, 'hlPrice should remain 100.0');
    assert.strictEqual(rec.tvPrice, 95.0, 'tvPrice should record 95.0');
    assert.strictEqual(rec.price, 100.0, 'Fresh HL price must not be overwritten by TV fetchPrices');
    assert.strictEqual(engine.getExecutionPrice('BINANCE:SOLUSDT', 'HL'), 100.0, 'HL-sourced execution price must resolve to 100.0');

    const solPos = await engine.openPosition('BINANCE:SOLUSDT', 'LONG', 'Oliver Kell Enhanced R:R (V2.2)', 'Test2', 2, null, null, 98);
    assert(solPos && solPos.priceSource === 'HL', 'Position should record HL priceSource');

    // Simulate severe -4% HL flash wick ($96 on $98 SL)
    setHlPrice(engine, 'BINANCE:SOLUSDT', 96.0);
    await engine.checkExitRules();
    assert.strictEqual(engine.portfolio.positions.length, 0, 'Position should stop out on -4% tick');
    const closed = engine.portfolio.trades[0];
    assert.strictEqual(closed.exitPrice, 97.853, `SL fill should cap at roundPriceForCoin(98 * 0.9985) = 97.853, got ${closed.exitPrice}`);
    assert(closed.pnl > -55, `Capped SL loss should stay bounded near -$51.x, got ${closed.pnl}`);
    console.log('PASS Test 2: Price feed isolation & SL overshoot cap', { exitPrice: closed.exitPrice, pnl: closed.pnl });
    passed++;
  }

  // -------------------------------------------------------------------------
  // Test 3: Strict Correlation Guard (max 1 unprotected open trade)
  // -------------------------------------------------------------------------
  {
    const engine = createIsolatedEngine();
    setHlPrice(engine, 'BINANCE:BTCUSDT', 100);
    setHlPrice(engine, 'BINANCE:ETHUSDT', 100);

    const p1 = await engine.openPosition('BINANCE:BTCUSDT', 'LONG', 'Oliver Kell Enhanced R:R (V2.2)', 'Test3A', 2, null, null, 98);
    assert(p1, 'First unprotected trade should succeed');

    const p2Blocked = await engine.openPosition('BINANCE:ETHUSDT', 'LONG', 'Oliver Kell Enhanced R:R (V2.2)', 'Test3B', 2, null, null, 98);
    assert.strictEqual(p2Blocked, null, 'Second simultaneous unprotected trade must be blocked');
    assert.strictEqual(engine.portfolio.positions.length, 1);

    // Move BTC to +1.5R ($103) -> Stage 1 TP locks BE & sets stage1Taken=true
    setHlPrice(engine, 'BINANCE:BTCUSDT', 103);
    await engine.checkExitRules();
    assert.strictEqual(engine.portfolio.positions[0].stage1Taken, true);
    assert.strictEqual(engine.portfolio.positions[0].isBreakeven, true);

    const p2Allowed = await engine.openPosition('BINANCE:ETHUSDT', 'LONG', 'Oliver Kell Enhanced R:R (V2.2)', 'Test3C', 2, null, null, 98);
    assert(p2Allowed, 'Second trade should open once first trade is protected after Stage 1 TP');
    assert.strictEqual(engine.portfolio.positions.length, 2);
    console.log('PASS Test 3: Strict Correlation Guard enforced');
    passed++;
  }

  // -------------------------------------------------------------------------
  // Test 4: V2.2 Profit-First Exit (LONG BE outcome + LONG & SHORT Runners)
  // -------------------------------------------------------------------------
  {
    // 4A. LONG hits +1.5R then retraces to BE -> total trade ~$35 (instead of +$2)
    const engA = createIsolatedEngine();
    setHlPrice(engA, 'BINANCE:BTCUSDT', 100);
    await engA.openPosition('BINANCE:BTCUSDT', 'LONG', 'Oliver Kell Enhanced R:R (V2.2)', 'Test4A', 2, null, null, 98);

    setHlPrice(engA, 'BINANCE:BTCUSDT', 103.0);
    await engA.checkExitRules();
    assert.strictEqual(engA.portfolio.trades.length, 1);
    const stage1Pnl = engA.portfolio.trades[0].pnl;
    assert(stage1Pnl >= 33 && stage1Pnl <= 37, `Stage 1 (+1.5R, 50%) should bank ~$35, got ${stage1Pnl}`);
    assert.strictEqual(engA.portfolio.positions[0].stopLoss, 100.15, 'Remaining SL should move to BE 100.15');

    setHlPrice(engA, 'BINANCE:BTCUSDT', 100.15);
    await engA.checkExitRules();
    assert.strictEqual(engA.portfolio.positions.length, 0);
    const combinedBeNet = Math.round((stage1Pnl + engA.portfolio.trades[0].pnl) * 100) / 100;
    assert(combinedBeNet >= 34, `Combined Stage 1 + BE Runner PnL should exceed $34, got ${combinedBeNet}`);

    // 4B. LONG Runner Trail (+2.5R -> +1.2R, +3.5R -> +2.2R, +4.5R Climax Maker fee)
    const engB = createIsolatedEngine();
    setHlPrice(engB, 'BINANCE:BTCUSDT', 100);
    await engB.openPosition('BINANCE:BTCUSDT', 'LONG', 'Oliver Kell Enhanced R:R (V2.2)', 'Test4B', 2, null, null, 98);
    setHlPrice(engB, 'BINANCE:BTCUSDT', 103.0);
    await engB.checkExitRules();
    setHlPrice(engB, 'BINANCE:BTCUSDT', 105.0);
    await engB.checkExitRules();
    assert.strictEqual(engB.portfolio.positions[0].stopLoss, 102.4, 'At +2.5R runner SL should lock +1.2R (102.4)');
    setHlPrice(engB, 'BINANCE:BTCUSDT', 107.0);
    await engB.checkExitRules();
    assert.strictEqual(engB.portfolio.positions[0].stopLoss, 104.4, 'At +3.5R runner SL should lock +2.2R (104.4)');
    setHlPrice(engB, 'BINANCE:BTCUSDT', 109.0);
    await engB.checkExitRules();
    assert.strictEqual(engB.portfolio.positions.length, 0, 'Climax +4.5R should exit remaining runner');
    const climaxTrade = engB.portfolio.trades[0];
    assert(climaxTrade.reason.includes('Climax Extension (+4.5R)'), `Expected Climax reason, got ${climaxTrade.reason}`);
    const expectedClimaxFee = Math.round(((100 * climaxTrade.size * 0.00035) + (109 * climaxTrade.size * 0.00010)) * 100) / 100;
    assert(Math.abs(climaxTrade.fee - expectedClimaxFee) <= 0.02, `Climax exit should charge 0.010% maker fee (${expectedClimaxFee}), got ${climaxTrade.fee}`);

    // 4C. SHORT symmetry (-1.5R, -2.5R, -3.5R, -4.5R)
    const engC = createIsolatedEngine();
    setHlPrice(engC, 'BINANCE:ETHUSDT', 100);
    await engC.openPosition('BINANCE:ETHUSDT', 'SHORT', 'Oliver Kell Enhanced R:R (V2.2)', 'Test4C', 2, null, null, 102);
    setHlPrice(engC, 'BINANCE:ETHUSDT', 97.0);
    await engC.checkExitRules();
    assert.strictEqual(engC.portfolio.positions[0].stopLoss, 99.85, 'SHORT Stage 1 should lock BE 99.85');
    setHlPrice(engC, 'BINANCE:ETHUSDT', 95.0);
    await engC.checkExitRules();
    assert.strictEqual(engC.portfolio.positions[0].stopLoss, 97.6, 'SHORT +2.5R should lock +1.2R (97.6)');
    setHlPrice(engC, 'BINANCE:ETHUSDT', 93.0);
    await engC.checkExitRules();
    assert.strictEqual(engC.portfolio.positions[0].stopLoss, 95.6, 'SHORT +3.5R should lock +2.2R (95.6)');
    setHlPrice(engC, 'BINANCE:ETHUSDT', 91.0);
    await engC.checkExitRules();
    assert.strictEqual(engC.portfolio.positions.length, 0);
    const shortTotal = engC.portfolio.trades.reduce((s, t) => s + t.pnl, 0);
    assert(shortTotal > 135, `Expected full +1.5R/+4.5R SHORT net profit > $135, got ${shortTotal}`);
    console.log('PASS Test 4: V2.2 Profit-First Exits (LONG & SHORT)', { combinedBeNet, shortTotal: +shortTotal.toFixed(2) });
    passed++;
  }

  // -------------------------------------------------------------------------
  // Test 5: Offline Catch-Up Math.max(lastHeartbeat, entryTime)
  // -------------------------------------------------------------------------
  {
    const now = Date.now();
    const heartbeat = now - 30 * 60 * 1000; // 30m offline (> 2m)
    const entryTs = now - 120 * 60 * 1000;  // opened 2h ago

    const posTemplate = {
      id: 'pos_off_1',
      symbol: 'BINANCE:BTCUSDT',
      side: 'LONG',
      entryPrice: 100,
      size: 23.8095,
      margin: 1190.48,
      notional: 2380.95,
      leverage: 2,
      stopLoss: 100.15,
      initialStopLoss: 98,
      initialStopDist: 2,
      isBreakeven: true,
      stage1Taken: false,
      takeProfit: 109,
      entryTime: new Date(entryTs).toISOString(),
      strategy: 'Oliver Kell Enhanced R:R (V2.2)',
    };

    // Subcase A: pre-heartbeat bar dips to 99.5 (touches 100.15 BE), post-heartbeat bars stay above 101.0
    const engA = createIsolatedEngine({
      cash: 8809.52,
      lastHeartbeatTime: heartbeat,
      positions: [{ ...posTemplate }],
    });
    mockState.candlesBySymbol['BINANCE:BTCUSDT'] = [
      { time: now - 90 * 60 * 1000, open: 101, high: 102, low: 99.5, close: 101.5 }, // before heartbeat -> MUST BE IGNORED
      { time: now - 15 * 60 * 1000, open: 101.5, high: 102.2, low: 101.0, close: 102.0 }, // after heartbeat -> safe
    ];
    await engA.simulateOfflinePeriod();
    assert.strictEqual(engA.portfolio.positions.length, 1, 'Pre-heartbeat bar must NOT trigger offline close');

    // Subcase B: post-heartbeat bar reaches +1.5R (103.2) -> Stage 1 executes, then next post-heartbeat bar hits BE -> closes
    const engB = createIsolatedEngine({
      cash: 8809.52,
      lastHeartbeatTime: heartbeat,
      positions: [{ ...posTemplate, stopLoss: 98, isBreakeven: false }],
    });
    mockState.candlesBySymbol['BINANCE:BTCUSDT'] = [
      { time: now - 90 * 60 * 1000, open: 101, high: 101.5, low: 97.5, close: 100 }, // pre-heartbeat -> ignored
      { time: now - 20 * 60 * 1000, open: 101, high: 103.2, low: 100.8, close: 102.5 }, // triggers Stage 1 (+1.5R = 103) -> locks BE 100.15
      { time: now - 5 * 60 * 1000, open: 102, high: 102.1, low: 100.0, close: 100.1 }, // post-heartbeat BE runner hit
    ];
    await engB.simulateOfflinePeriod();
    assert.strictEqual(engB.portfolio.positions.length, 0, 'Post-heartbeat Stage 1 + BE hit should close position');
    assert.strictEqual(engB.portfolio.trades.length, 2, 'Should record both Stage 1 TP and BE runner close');
    console.log('PASS Test 5: Offline catch-up respects Math.max(lastHeartbeat, entryTime)');
    passed++;
  }

  // -------------------------------------------------------------------------
  // Test 6: Macro CHOPPY_REGIME block + RS ranking + 15m Pivot confirmation
  // -------------------------------------------------------------------------
  {
    const makeBullCand = (sym, currentPrice, perf24h, pivotBreak) => ({
      symbol: sym,
      currentPrice,
      htf: {
        curPrice: currentPrice,
        ema10: currentPrice * 1.001,
        ema20: currentPrice * 0.998,
        ema50: currentPrice * 0.992,
        ema200: currentPrice * 0.96,
        atr: currentPrice * 0.015,
        bias: 'BULL',
        strictBull: true,
        strictBear: false,
        perf24h,
      },
      ltf: {
        rsi: 48,
        galton: { buyRatio: 0.62, sellRatio: 0.38, pocPrice: currentPrice * 0.995 },
        footprint: { hasBearishAbsorptionTop: false, hasBullishAbsorptionBottom: false },
        lastCandle: {
          open: currentPrice * 0.996,
          high: currentPrice * 1.002,
          low: currentPrice * 0.994,
          close: currentPrice,
          prevHigh: pivotBreak ? currentPrice * 0.998 : currentPrice * 1.01,
          prevLow: currentPrice * 0.99,
        },
      },
    });

    mockState.mtfBySymbol = {
      'BINANCE:BTCUSDT': makeBullCand('BINANCE:BTCUSDT', 50000, 0.01, true), // RS = 0.00, valid pivot
      'BINANCE:ETHUSDT': makeBullCand('BINANCE:ETHUSDT', 2000, 0.05, true),  // RS = +0.04, valid pivot (expected winner)
      'BINANCE:SOLUSDT': makeBullCand('BINANCE:SOLUSDT', 100, 0.08, false),  // RS = +0.07, NO pivot breakout (must reject)
    };
    mockState.validationBySymbol = {
      'BINANCE:BTCUSDT': { consensus: { buy: 12, sell: 1 } },
      'BINANCE:ETHUSDT': { consensus: { buy: 12, sell: 1 } },
      'BINANCE:SOLUSDT': { consensus: { buy: 12, sell: 1 } },
    };

    // 6A. CHOPPY_REGIME hard gate
    const engChoppy = createIsolatedEngine();
    engChoppy.monitoredSymbols = ['BINANCE:BTCUSDT', 'BINANCE:ETHUSDT', 'BINANCE:SOLUSDT'];
    mockState.btcMacro = { regime: 'CHOPPY_REGIME', perf24h: 0.01 };
    await engChoppy.scanOpportunities();
    assert.strictEqual(engChoppy.portfolio.positions.length, 0, 'CHOPPY_REGIME must hard-block new entries');

    // 6B. BULL_REGIME: SOL fails pivot -> higher-RS ETH wins over BTC -> only 1 unprotected trade opens
    const engBull = createIsolatedEngine();
    engBull.monitoredSymbols = ['BINANCE:BTCUSDT', 'BINANCE:ETHUSDT', 'BINANCE:SOLUSDT'];
    setHlPrice(engBull, 'BINANCE:BTCUSDT', 50000);
    setHlPrice(engBull, 'BINANCE:ETHUSDT', 2000);
    setHlPrice(engBull, 'BINANCE:SOLUSDT', 100);
    mockState.btcMacro = { regime: 'BULL_REGIME', perf24h: 0.01 };
    await engBull.scanOpportunities();

    assert.strictEqual(engBull.portfolio.positions.length, 1, 'Exactly 1 unprotected position should open per scan');
    assert.strictEqual(engBull.portfolio.positions[0].symbol, 'BINANCE:ETHUSDT', 'Strongest RS leader with valid pivot (ETH) must beat BTC and pivotless SOL');
    assert.strictEqual(engBull.portfolio.positions[0].strategy, 'Oliver Kell Enhanced R:R (V2.2)');
    console.log('PASS Test 6: Macro CHOPPY_REGIME block, RS ranking & 15m Pivot confirmation');
    passed++;
  }

  console.log(`\nALL_V22_TESTS_PASSED: ${passed}/6`);
}

runTests()
  .then(() => {
    fs.writeFileSync = origWriteFileSync;
    process.exit(0);
  })
  .catch((err) => {
    fs.writeFileSync = origWriteFileSync;
    console.error('TEST_FAILED:', err);
    process.exit(1);
  });

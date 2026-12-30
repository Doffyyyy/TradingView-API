/**
 * Hyperview High-DPI 60fps Canvas L2 Orderbook & Multi-Exchange Push Engine (v2)
 *
 * OpenMarket.xyz-inspired design:
 *   - Single High-DPI retina <canvas> with ZERO DOM mutations on ticks.
 *   - Dual-layer right-to-left depth: cumulative stepped silhouette + resting wall bars
 *     with snappy lerp interpolation (0.48) and left-edge activity tick pulses.
 *   - Real-time push streams combining L2 depth + live trades:
 *       * Binance Spot / Futures: @depth20@100ms + @aggTrade (combined stream)
 *       * Bybit Linear: orderbook.50 + publicTrade
 *       * OKX: books5 + trades (SWAP with Spot fallback)
 *       * Hyperliquid Main DEX & HIP-3 xyz:* (forwarded from host hlWs)
 *   - 3 interactive modes on the same canvas: Book | Delta | Trades
 *   - Dynamic tick grouping (auto-scaled per coin) + COIN / USD unit toggle
 *   - Dynamic row count expanding smoothly with container height (solo Orderbook tab)
 *   - Hover row replaces left price with % distance from mid; click fills Limit Price
 *   - Honest smoothed inter-frame cadence indicator (~35ms, ~100ms, etc.)
 */
(function (global) {
  'use strict';

  const CENTER_BAND_H = 48;
  const MIN_ROW_H = 18.5;
  const WALL_THRESHOLD = 0.22;
  const ACTIVITY_DECAY = 0.05;
  const LERP_FACTOR = 0.48;
  const DELTA_WINDOW_MS = 15000;
  const MAX_TRADES = 40;
  const FONT_STACK = "'Inter', -apple-system, BlinkMacSystemFont, sans-serif";

  function fmtSize(sz, isUsd) {
    if (!Number.isFinite(sz) || sz <= 0) return isUsd ? '$0' : '0';
    const prefix = isUsd ? '$' : '';
    if (sz >= 1e9) return prefix + (sz / 1e9).toFixed(2) + 'B';
    if (sz >= 1e6) return prefix + (sz / 1e6).toFixed(2) + 'M';
    if (sz >= 1e4) return prefix + (sz / 1e3).toFixed(1) + 'K';
    if (isUsd) {
      if (sz >= 1000) return '$' + (sz / 1e3).toFixed(1) + 'K';
      if (sz >= 10) return '$' + sz.toFixed(0);
      return '$' + sz.toFixed(1);
    }
    if (sz >= 100) return sz.toFixed(1);
    if (sz >= 1) return sz.toFixed(2);
    if (sz >= 0.01) return sz.toFixed(3);
    return sz.toFixed(4);
  }

  function fmtTimeShort(tsMs) {
    const d = new Date(tsMs || Date.now());
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    return hh + ':' + mm + ':' + ss;
  }

  function defaultFmtPrice(px) {
    if (!Number.isFinite(px) || px <= 0) return '--';
    if (px >= 1000) return px.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (px >= 10) return px.toFixed(2);
    if (px >= 1) return px.toFixed(3);
    if (px >= 0.01) return px.toFixed(4);
    return px.toFixed(6);
  }

  function getGroupingOptions(price) {
    if (!Number.isFinite(price) || price <= 0) return [0];
    if (price >= 10000) return [0, 0.5, 1, 5, 10, 25, 50];
    if (price >= 1000) return [0, 0.1, 0.5, 1, 5, 10];
    if (price >= 50) return [0, 0.01, 0.05, 0.1, 0.5, 1];
    if (price >= 1) return [0, 0.001, 0.005, 0.01, 0.05, 0.1];
    return [0];
  }

  function getDefaultGroup(price) {
    // Default to Raw (0) so every WebSocket feed (Binance @depth20, HL 20-level, OKX, Bybit)
    // fills all visible ask & bid rows densely with zero empty gaps.
    // Users can still pick 0.5 / 1 / 5 / 10+ anytime via the grouping selector.
    return 0;
  }

  function roundToDecimals(v, tick) {
    if (!tick || tick <= 0) return v;
    const str = String(tick);
    const dec = str.indexOf('.') >= 0 ? str.split('.')[1].length : 0;
    return Number(v.toFixed(dec));
  }

  function bucketPrice(px, tick, side) {
    if (!tick || tick <= 0) return px;
    const scaled = px / tick;
    const snapped = side === 'ask' ? Math.ceil(scaled - 1e-9) : Math.floor(scaled + 1e-9);
    return roundToDecimals(snapped * tick, tick);
  }

  class HyperviewOrderbook {
    constructor(canvasEl, options) {
      this.canvas = typeof canvasEl === 'string' ? document.getElementById(canvasEl) : canvasEl;
      this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
      this.opts = options || {};
      this.formatPrice = typeof this.opts.formatPrice === 'function' ? this.opts.formatPrice : defaultFmtPrice;
      this.onSelectPrice = typeof this.opts.onSelectPrice === 'function' ? this.opts.onSelectPrice : null;
      this.onMidPrice = typeof this.opts.onMidPrice === 'function' ? this.opts.onMidPrice : null;

      this.width = 0;
      this.height = 0;
      this.dpr = 1;
      this.rowsPerSide = 10;

      this.symbol = '';
      this.coin = 'BTC';
      this.source = 'HYPERLIQUID';
      this.emptyMessage = 'Connecting live orderbook...';
      this.hasData = false;

      // Display modes
      this.mode = 'book'; // 'book' | 'delta' | 'trades'
      this.currencyMode = 'COIN'; // 'COIN' | 'USD'
      this.groupSize = 0;
      this.userGroupOverride = null;
      this.currentGroupOptions = [];

      // Raw ungrouped levels
      this.rawBids = [];
      this.rawAsks = [];

      // Processed grouped levels for rendering
      this.asks = [];
      this.bids = [];
      this.bestAsk = 0;
      this.bestBid = 0;
      this.midPrice = 0;
      this.midDir = 0;
      this.bidImbalance = 50;

      // Trade tape & delta tracker
      this.recentTrades = []; // newest first: { price, size, side, timeMs }
      this.deltaEvents = []; // { bucket, side, added, sub, ts }
      this.prevGroupedSizes = new Map();

      // Smooth animation state
      this.prevSizes = new Map();
      this.activityMap = new Map();
      this.smoothDepthAsk = new Array(24).fill(0);
      this.smoothDepthBid = new Array(24).fill(0);
      this.smoothWallAsk = new Array(24).fill(0);
      this.smoothWallBid = new Array(24).fill(0);
      this.rowHitBoxes = [];
      this.hoverIdx = -1;

      // WebSocket state
      this.ws = null;
      this.wsPingTimer = null;
      this.wsReconnectTimer = null;
      this.wsSessionToken = 0;
      this.directCexActive = false;
      this.streamLabel = 'INIT';
      this.lastLiveFrameTs = 0;
      this.lastCadenceTs = 0;
      this.wsLatencyMs = 0;

      // Bybit local delta book maps
      this.bybitBids = new Map();
      this.bybitAsks = new Map();

      // rAF loop
      this.rafId = null;
      this.needsRender = true;

      this._bindCanvas();
      this._resize();
      this._updateColumnHeaders();
      this._updateBadges();
      this._requestRender();
    }

    _bindCanvas() {
      if (!this.canvas) return;
      const self = this;

      if (global.ResizeObserver) {
        this._ro = new ResizeObserver(function () {
          self._resize();
          if (self.rawBids.length || self.rawAsks.length) {
            self._rebuildGroupedLevels();
          }
          self._requestRender();
        });
        this._ro.observe(this.canvas.parentElement || this.canvas);
      } else {
        global.addEventListener('resize', function () {
          self._resize();
          self._requestRender();
        });
      }

      this.canvas.addEventListener('mousemove', function (e) {
        const rect = self.canvas.getBoundingClientRect();
        const my = e.clientY - rect.top;
        let found = -1;
        for (let i = 0; i < self.rowHitBoxes.length; i++) {
          const hb = self.rowHitBoxes[i];
          if (my >= hb.y0 && my <= hb.y1) {
            found = i;
            break;
          }
        }
        if (found !== self.hoverIdx) {
          self.hoverIdx = found;
          self._requestRender();
        }
      });

      this.canvas.addEventListener('mouseleave', function () {
        if (self.hoverIdx !== -1) {
          self.hoverIdx = -1;
          self._requestRender();
        }
      });

      this.canvas.addEventListener('click', function (e) {
        const rect = self.canvas.getBoundingClientRect();
        const my = e.clientY - rect.top;
        for (let i = 0; i < self.rowHitBoxes.length; i++) {
          const hb = self.rowHitBoxes[i];
          if (my >= hb.y0 && my <= hb.y1 && hb.price > 0) {
            if (self.onSelectPrice) self.onSelectPrice(hb.price, hb.side);
            break;
          }
        }
      });

      document.addEventListener('visibilitychange', function () {
        if (!document.hidden && self.needsRender) {
          self._requestRender();
        }
      });
    }

    _resize() {
      if (!this.canvas || !this.ctx) return;
      const parent = this.canvas.parentElement || this.canvas;
      const w = Math.max(120, Math.floor(parent.clientWidth || 260));
      const h = Math.max(220, Math.floor(parent.clientHeight || 416));
      const dpr = Math.min(2, global.devicePixelRatio || 1);
      if (w === this.width && h === this.height && dpr === this.dpr) return;
      this.width = w;
      this.height = h;
      this.dpr = dpr;
      this.rowsPerSide = Math.max(8, Math.min(20, Math.floor((h - CENTER_BAND_H) / 2 / MIN_ROW_H)));
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = h + 'px';
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.needsRender = true;
    }

    _closeDirectWs() {
      this.wsSessionToken++;
      if (this.wsPingTimer) { clearInterval(this.wsPingTimer); this.wsPingTimer = null; }
      if (this.wsReconnectTimer) { clearTimeout(this.wsReconnectTimer); this.wsReconnectTimer = null; }
      if (this.ws) {
        try {
          this.ws.onopen = null;
          this.ws.onmessage = null;
          this.ws.onclose = null;
          this.ws.onerror = null;
          this.ws.close();
        } catch (_) {}
        this.ws = null;
      }
      this.directCexActive = false;
      this.bybitBids.clear();
      this.bybitAsks.clear();
    }

    setMode(mode) {
      if (mode !== 'book' && mode !== 'delta' && mode !== 'trades') return;
      this.mode = mode;
      this.hoverIdx = -1;
      this._updateColumnHeaders();
      this.needsRender = true;
      this._requestRender();
    }

    setCurrencyMode(unit) {
      this.currencyMode = unit === 'USD' ? 'USD' : 'COIN';
      this._updateColumnHeaders();
      this.needsRender = true;
      this._requestRender();
    }

    toggleCurrencyMode() {
      this.setCurrencyMode(this.currencyMode === 'COIN' ? 'USD' : 'COIN');
      return this.currencyMode;
    }

    setGrouping(tickVal) {
      const n = Number(tickVal);
      this.userGroupOverride = (Number.isFinite(n) && n >= 0) ? n : 0;
      this.groupSize = this.userGroupOverride;
      this.prevGroupedSizes.clear();
      this.deltaEvents = [];
      this._rebuildGroupedLevels();
      this.needsRender = true;
      this._requestRender();
    }

    _syncGroupDropdown(price) {
      if (!Number.isFinite(price) || price <= 0) return;
      const opts = getGroupingOptions(price);
      const changedOpts = opts.join(',') !== this.currentGroupOptions.join(',');
      if (!changedOpts && this.userGroupOverride !== null) return;

      this.currentGroupOptions = opts;
      if (this.userGroupOverride === null || opts.indexOf(this.userGroupOverride) === -1) {
        this.groupSize = getDefaultGroup(price);
      } else {
        this.groupSize = this.userGroupOverride;
      }

      const sel = document.getElementById('ob-group-select');
      if (sel) {
        sel.innerHTML = opts.map(function (v) {
          const lbl = v === 0 ? 'Raw' : String(v);
          return '<option value="' + v + '">' + lbl + '</option>';
        }).join('');
        sel.value = String(this.groupSize);
      }
    }

    _updateColumnHeaders() {
      const c1 = document.getElementById('ob-col-1');
      const c2 = document.getElementById('ob-col-2');
      const c3 = document.getElementById('ob-col-3');
      if (!c1 || !c2 || !c3) return;
      const unitLbl = this.currencyMode === 'USD' ? ' (USD)' : '';
      if (this.mode === 'trades') {
        c1.textContent = 'Price';
        c2.textContent = 'Size' + unitLbl;
        c3.textContent = 'Time';
      } else if (this.mode === 'delta') {
        c1.textContent = 'Price';
        c2.textContent = 'Added' + unitLbl;
        c3.textContent = 'Removed';
      } else {
        c1.textContent = 'Price';
        c2.textContent = 'Amount' + unitLbl;
        c3.textContent = 'Total';
      }
    }

    _recordCadence() {
      const now = Date.now();
      if (this.lastCadenceTs > 0) {
        const dt = now - this.lastCadenceTs;
        if (dt > 5 && dt < 5000) {
          this.wsLatencyMs = this.wsLatencyMs > 0 ? (this.wsLatencyMs * 0.72 + dt * 0.28) : dt;
        }
      }
      this.lastCadenceTs = now;
      this.lastLiveFrameTs = now;
    }

    setSymbol(fullSymbol, coinName) {
      const sym = String(fullSymbol || '').trim().toUpperCase();
      const coin = String(coinName || 'BTC').trim().toUpperCase();
      if (sym === this.symbol && coin === this.coin && this.hasData) return;

      this._closeDirectWs();
      this.symbol = sym;
      this.coin = coin;
      this.hasData = false;
      this.emptyMessage = 'Connecting live orderbook...';
      this.rawBids = [];
      this.rawAsks = [];
      this.asks = [];
      this.bids = [];
      this.bestAsk = 0;
      this.bestBid = 0;
      this.midPrice = 0;
      this.midDir = 0;
      this.userGroupOverride = null;
      this.groupSize = 0;
      this.currentGroupOptions = [];
      this.recentTrades = [];
      this.deltaEvents = [];
      this.prevGroupedSizes.clear();
      this.prevSizes.clear();
      this.activityMap.clear();
      this.smoothDepthAsk.fill(0);
      this.smoothDepthBid.fill(0);
      this.smoothWallAsk.fill(0);
      this.smoothWallBid.fill(0);
      this.hoverIdx = -1;
      this.lastLiveFrameTs = 0;
      this.lastCadenceTs = 0;
      this.wsLatencyMs = 0;

      if (sym.startsWith('BINANCE:')) {
        const isPerp = sym.endsWith('.P');
        const pair = sym.split(':')[1].replace(/\.P$/i, '').toLowerCase();
        if (pair.endsWith('usdt') || pair.endsWith('usdc') || pair.endsWith('fdusd')) {
          this.source = 'BINANCE';
          this.streamLabel = 'WS 100ms';
          this.directCexActive = true;
          this._connectBinanceCombinedWs(pair, isPerp);
        }
      } else if (sym.startsWith('BYBIT:')) {
        let pair = sym.split(':')[1].replace(/\.P$/i, '').toUpperCase();
        if (!pair.endsWith('USDT') && !pair.endsWith('USDC')) pair += 'USDT';
        this.source = 'BYBIT';
        this.streamLabel = 'WS LIVE';
        this.directCexActive = true;
        this._connectBybitWs(pair);
      } else if (sym.startsWith('OKX:')) {
        let pair = sym.split(':')[1].replace(/\.P$/i, '').toUpperCase();
        let base = pair.replace(/(USDT|USDC|USD)$/, '');
        let quote = pair.endsWith('USDC') ? 'USDC' : 'USDT';
        this.source = 'OKX';
        this.streamLabel = 'WS LIVE';
        this.directCexActive = true;
        this._connectOkxWs(base + '-' + quote + '-SWAP', base + '-' + quote);
      } else if (sym.startsWith('NASDAQ:') || sym.startsWith('NYSE:') || sym.startsWith('AMEX:') || sym.startsWith('INDEX:') || sym.startsWith('TVC:') || sym.startsWith('HIP3XYZ:') || sym.startsWith('BTSE:')) {
        this.source = 'HL-XYZ';
        this.streamLabel = 'WS LIVE';
      } else if (sym.startsWith('HYPERLIQUID:')) {
        this.source = 'HYPERLIQUID';
        this.streamLabel = 'WS LIVE';
      } else {
        this.source = 'POLL';
        this.streamLabel = 'POLL';
      }

      this._updateBadges();
      this._requestRender();
    }

    hasDirectCexStream() {
      return this.directCexActive;
    }

    isStreamFresh(maxAgeMs) {
      return this.lastLiveFrameTs > 0 && (Date.now() - this.lastLiveFrameTs) < (maxAgeMs || 1500);
    }

    getSource() {
      return this.source;
    }

    _connectBinanceCombinedWs(pair, isPerp) {
      const token = this.wsSessionToken;
      const self = this;
      const host = isPerp ? 'wss://fstream.binance.com' : 'wss://stream.binance.com:9443';
      const url = host + '/stream?streams=' + pair + '@depth20@100ms/' + pair + '@aggTrade';

      try {
        const ws = new WebSocket(url);
        this.ws = ws;
        ws.onmessage = function (ev) {
          if (token !== self.wsSessionToken) return;
          try {
            const msg = JSON.parse(ev.data);
            const stream = msg.stream || '';
            const d = msg.data || msg;

            if (stream.indexOf('@aggTrade') !== -1 || d.e === 'aggTrade') {
              const px = parseFloat(d.p);
              const sz = parseFloat(d.q);
              const side = d.m ? 'sell' : 'buy'; // m = true => buyer is maker => market sell
              if (px > 0 && sz > 0) {
                self._recordCadence();
                self.ingestTrade(px, sz, side, d.T || Date.now());
              }
              return;
            }

            const rawBids = d.bids || d.b;
            const rawAsks = d.asks || d.a;
            if (!Array.isArray(rawBids) || !Array.isArray(rawAsks)) return;
            self._recordCadence();
            self.streamLabel = 'WS 100ms';
            self._ingestRawLevels(rawBids, rawAsks, 'BINANCE');
          } catch (_) {}
        };
        ws.onclose = function () {
          if (token !== self.wsSessionToken) return;
          self.streamLabel = 'POLL';
          self._updateBadges();
          self.wsReconnectTimer = setTimeout(function () {
            if (token === self.wsSessionToken) self._connectBinanceCombinedWs(pair, isPerp);
          }, 2500);
        };
        ws.onerror = function () {
          try { ws.close(); } catch (_) {}
        };
      } catch (_) {
        this.directCexActive = false;
      }
    }

    _connectBybitWs(pair) {
      const token = this.wsSessionToken;
      const self = this;
      try {
        const ws = new WebSocket('wss://stream.bybit.com/v5/public/linear');
        this.ws = ws;
        ws.onopen = function () {
          if (token !== self.wsSessionToken) return;
          ws.send(JSON.stringify({
            op: 'subscribe',
            args: ['orderbook.50.' + pair, 'publicTrade.' + pair],
          }));
          self.wsPingTimer = setInterval(function () {
            if (ws.readyState === WebSocket.OPEN) {
              try { ws.send(JSON.stringify({ op: 'ping' })); } catch (_) {}
            }
          }, 20000);
        };
        ws.onmessage = function (ev) {
          if (token !== self.wsSessionToken) return;
          try {
            const msg = JSON.parse(ev.data);
            if (!msg || !msg.topic) return;

            if (msg.topic.indexOf('publicTrade.') === 0 && Array.isArray(msg.data)) {
              for (let i = 0; i < msg.data.length; i++) {
                const tr = msg.data[i];
                const px = parseFloat(tr.p);
                const sz = parseFloat(tr.v);
                if (px > 0 && sz > 0) {
                  self._recordCadence();
                  self.ingestTrade(px, sz, tr.S === 'Sell' ? 'sell' : 'buy', Number(tr.T) || Date.now());
                }
              }
              return;
            }

            if (msg.topic.indexOf('orderbook.') === 0 && msg.data) {
              const d = msg.data;
              if (msg.type === 'snapshot') {
                self.bybitBids.clear();
                self.bybitAsks.clear();
              }
              if (Array.isArray(d.b)) {
                for (let i = 0; i < d.b.length; i++) {
                  const px = d.b[i][0];
                  const sz = parseFloat(d.b[i][1]);
                  if (!sz || sz <= 0) self.bybitBids.delete(px);
                  else self.bybitBids.set(px, sz);
                }
              }
              if (Array.isArray(d.a)) {
                for (let i = 0; i < d.a.length; i++) {
                  const px = d.a[i][0];
                  const sz = parseFloat(d.a[i][1]);
                  if (!sz || sz <= 0) self.bybitAsks.delete(px);
                  else self.bybitAsks.set(px, sz);
                }
              }
              if (self.bybitBids.size === 0 && self.bybitAsks.size === 0) return;
              self._recordCadence();
              self.streamLabel = 'WS LIVE';
              self._ingestRawLevels(Array.from(self.bybitBids.entries()), Array.from(self.bybitAsks.entries()), 'BYBIT');
            }
          } catch (_) {}
        };
        ws.onclose = function () {
          if (token !== self.wsSessionToken) return;
          self.streamLabel = 'POLL';
          self._updateBadges();
          self.wsReconnectTimer = setTimeout(function () {
            if (token === self.wsSessionToken) self._connectBybitWs(pair);
          }, 2500);
        };
        ws.onerror = function () {
          try { ws.close(); } catch (_) {}
        };
      } catch (_) {
        this.directCexActive = false;
      }
    }

    _connectOkxWs(swapInst, spotInst) {
      const token = this.wsSessionToken;
      const self = this;
      let activeInst = swapInst;
      let triedSpot = false;
      try {
        const ws = new WebSocket('wss://ws.okx.com:8443/ws/v5/public');
        this.ws = ws;
        ws.onopen = function () {
          if (token !== self.wsSessionToken) return;
          ws.send(JSON.stringify({
            op: 'subscribe',
            args: [
              { channel: 'books5', instId: activeInst },
              { channel: 'trades', instId: activeInst },
            ],
          }));
          self.wsPingTimer = setInterval(function () {
            if (ws.readyState === WebSocket.OPEN) {
              try { ws.send('ping'); } catch (_) {}
            }
          }, 20000);
        };
        ws.onmessage = function (ev) {
          if (token !== self.wsSessionToken) return;
          if (ev.data === 'pong') return;
          try {
            const msg = JSON.parse(ev.data);
            if (msg.event === 'error' && !triedSpot && spotInst) {
              triedSpot = true;
              activeInst = spotInst;
              ws.send(JSON.stringify({
                op: 'subscribe',
                args: [
                  { channel: 'books5', instId: activeInst },
                  { channel: 'trades', instId: activeInst },
                ],
              }));
              return;
            }
            const ch = msg.arg && msg.arg.channel;
            if (ch === 'trades' && Array.isArray(msg.data)) {
              for (let i = 0; i < msg.data.length; i++) {
                const tr = msg.data[i];
                const px = parseFloat(tr.px);
                const sz = parseFloat(tr.sz);
                if (px > 0 && sz > 0) {
                  self._recordCadence();
                  self.ingestTrade(px, sz, tr.side === 'sell' ? 'sell' : 'buy', Number(tr.ts) || Date.now());
                }
              }
              return;
            }
            const row = msg && Array.isArray(msg.data) && msg.data[0];
            if (!row) return;
            self._recordCadence();
            self.streamLabel = 'WS LIVE';
            self._ingestRawLevels(row.bids || [], row.asks || [], 'OKX');
          } catch (_) {}
        };
        ws.onclose = function () {
          if (token !== self.wsSessionToken) return;
          self.streamLabel = 'POLL';
          self._updateBadges();
          self.wsReconnectTimer = setTimeout(function () {
            if (token === self.wsSessionToken) self._connectOkxWs(swapInst, spotInst);
          }, 2500);
        };
        ws.onerror = function () {
          try { ws.close(); } catch (_) {}
        };
      } catch (_) {
        this.directCexActive = false;
      }
    }

    ingestTrade(price, size, side, timeMs) {
      const px = Number(price);
      const sz = Number(size);
      if (!Number.isFinite(px) || px <= 0 || !Number.isFinite(sz) || sz <= 0) return;

      if (this.midPrice > 0 && px !== this.midPrice) {
        this.midDir = px > this.midPrice ? 1 : -1;
      }
      this.midPrice = px;
      if (this.onMidPrice) this.onMidPrice(px);

      // Pulse left-edge tick at touched price bucket
      const bSide = side === 'sell' ? 'B' : 'A';
      const bPx = this.groupSize > 0 ? bucketPrice(px, this.groupSize, side === 'sell' ? 'bid' : 'ask') : px;
      this.activityMap.set(bSide + ':' + bPx, 1.0);

      this.recentTrades.unshift({
        price: px,
        size: sz,
        side: side === 'sell' ? 'sell' : 'buy',
        timeMs: timeMs || Date.now(),
      });
      if (this.recentTrades.length > MAX_TRADES) {
        this.recentTrades.length = MAX_TRADES;
      }

      this._updateBadges();
      this.needsRender = true;
      this._requestRender();
    }

    _ingestRawLevels(rawBids, rawAsks, sourceName) {
      const bids = [];
      for (let i = 0; i < rawBids.length; i++) {
        const px = parseFloat(rawBids[i][0]);
        const sz = parseFloat(rawBids[i][1]);
        if (px > 0 && sz > 0) bids.push({ price: px, size: sz });
      }
      const asks = [];
      for (let i = 0; i < rawAsks.length; i++) {
        const px = parseFloat(rawAsks[i][0]);
        const sz = parseFloat(rawAsks[i][1]);
        if (px > 0 && sz > 0) asks.push({ price: px, size: sz });
      }
      if (bids.length === 0 && asks.length === 0) return;

      this.rawBids = bids;
      this.rawAsks = asks;
      this.source = sourceName || this.source;
      this.hasData = true;

      const topRefPx = asks.length ? asks[0].price : bids[0].price;
      this._syncGroupDropdown(topRefPx);
      this._rebuildGroupedLevels();
      this._updateBadges();
      this.needsRender = true;
      this._requestRender();
    }

    _rebuildGroupedLevels() {
      const tick = this.groupSize;
      const limit = this.rowsPerSide;
      const now = Date.now();

      const aggSide = (raw, side) => {
        if (!tick || tick <= 0) {
          const sorted = raw.slice().sort(side === 'ask'
            ? function (a, b) { return a.price - b.price; }
            : function (a, b) { return b.price - a.price; });
          return sorted.slice(0, limit);
        }
        const map = new Map();
        for (let i = 0; i < raw.length; i++) {
          const b = bucketPrice(raw[i].price, tick, side);
          map.set(b, (map.get(b) || 0) + raw[i].size);
        }
        const arr = [];
        for (const [price, size] of map.entries()) {
          arr.push({ price: price, size: size });
        }
        arr.sort(side === 'ask'
          ? function (a, b) { return a.price - b.price; }
          : function (a, b) { return b.price - a.price; });
        return arr.slice(0, limit);
      };

      const groupedBids = aggSide(this.rawBids, 'bid');
      const groupedAsks = aggSide(this.rawAsks, 'ask');

      // Record delta additions / removals
      const trackDelta = (list, sideTag) => {
        for (let i = 0; i < list.length; i++) {
          const item = list[i];
          const key = sideTag + ':' + item.price;
          const prev = this.prevGroupedSizes.get(key);
          if (prev !== undefined) {
            const diff = item.size - prev;
            if (Math.abs(diff) > Math.max(1e-8, prev * 0.005)) {
              this.activityMap.set(key, 1.0);
              this.deltaEvents.push({
                price: item.price,
                side: sideTag,
                added: diff > 0 ? diff : 0,
                sub: diff < 0 ? -diff : 0,
                ts: now,
              });
            }
          } else {
            this.activityMap.set(key, 0.85);
          }
          this.prevGroupedSizes.set(key, item.size);
        }
      };
      trackDelta(groupedAsks, 'A');
      trackDelta(groupedBids, 'B');

      // Prune expired delta events
      const cutoff = now - DELTA_WINDOW_MS;
      while (this.deltaEvents.length > 0 && this.deltaEvents[0].ts < cutoff) {
        this.deltaEvents.shift();
      }
      if (this.deltaEvents.length > 1500) {
        this.deltaEvents.splice(0, this.deltaEvents.length - 1500);
      }
      if (this.prevGroupedSizes.size > 300) {
        this.prevGroupedSizes.clear();
      }

      // Compute cumulative totals
      let cumB = 0;
      for (let i = 0; i < groupedBids.length; i++) {
        cumB += groupedBids[i].size;
        groupedBids[i].total = cumB;
      }
      let cumA = 0;
      for (let i = 0; i < groupedAsks.length; i++) {
        cumA += groupedAsks[i].size;
        groupedAsks[i].total = cumA;
      }
      const maxTot = Math.max(cumB, cumA, 0.0001);
      for (let i = 0; i < groupedBids.length; i++) groupedBids[i].depthPercent = Math.min(100, (groupedBids[i].total / maxTot) * 100);
      for (let i = 0; i < groupedAsks.length; i++) groupedAsks[i].depthPercent = Math.min(100, (groupedAsks[i].total / maxTot) * 100);

      // Compute true ungrouped best bid/ask for accurate spread
      let trueBestBid = 0;
      for (let i = 0; i < this.rawBids.length; i++) if (this.rawBids[i].price > trueBestBid) trueBestBid = this.rawBids[i].price;
      let trueBestAsk = Infinity;
      for (let i = 0; i < this.rawAsks.length; i++) if (this.rawAsks[i].price < trueBestAsk) trueBestAsk = this.rawAsks[i].price;
      this.bestBid = trueBestBid > 0 ? trueBestBid : (groupedBids[0]?.price || 0);
      this.bestAsk = Number.isFinite(trueBestAsk) ? trueBestAsk : (groupedAsks[0]?.price || 0);

      // Only override midPrice from book if no trade tick arrived in last 1.2s
      const newMid = (this.bestAsk > 0 && this.bestBid > 0) ? (this.bestAsk + this.bestBid) * 0.5 : (this.bestAsk || this.bestBid || 0);
      if (newMid > 0 && this.recentTrades.length === 0) {
        if (this.midPrice > 0 && newMid !== this.midPrice) {
          this.midDir = newMid > this.midPrice ? 1 : -1;
        }
        this.midPrice = newMid;
        if (this.onMidPrice) this.onMidPrice(this.bestAsk || this.bestBid || newMid);
      }

      const totAll = cumB + cumA;
      if (totAll > 0) this.bidImbalance = (cumB / totAll) * 100;

      groupedAsks.reverse(); // highest ask at top
      this.asks = groupedAsks;
      this.bids = groupedBids;
    }

    update(payload) {
      if (!payload) return;
      const bids = Array.isArray(payload.bids) ? payload.bids : [];
      const asks = Array.isArray(payload.asks) ? payload.asks : [];
      if (bids.length === 0 && asks.length === 0) return;

      const rawB = bids.map(function (b) { return [b.price, b.size]; });
      const rawA = asks.map(function (a) { return [a.price, a.size]; });
      if (payload.fromWs) {
        this._recordCadence();
        this.streamLabel = 'WS LIVE';
      } else if (!this.isStreamFresh(1500)) {
        this.streamLabel = (payload.source === 'HYPERLIQUID' || payload.source === 'HL-XYZ') ? 'WS LIVE' : 'POLL';
      }
      this._ingestRawLevels(rawB, rawA, payload.source || this.source);
    }

    setEmpty(message) {
      this.hasData = false;
      this.rawBids = [];
      this.rawAsks = [];
      this.asks = [];
      this.bids = [];
      this.emptyMessage = message || 'No L2 orderbook available';
      this.streamLabel = '--';
      this._updateBadges();
      this.needsRender = true;
      this._requestRender();
    }

    _updateBadges() {
      const obBadge = document.getElementById('ob-coin-badge');
      if (obBadge) {
        obBadge.textContent = (this.source && this.source !== 'HYPERLIQUID' && this.source !== 'POLL' && this.source !== 'NONE')
          ? (this.coin + ' · ' + this.source)
          : this.coin;
      }
      const rateBadge = document.getElementById('ob-live-rate');
      if (rateBadge) {
        const isWs = this.streamLabel && this.streamLabel.indexOf('WS') === 0;
        let label = this.streamLabel === '--' ? 'OFFLINE' : this.streamLabel;
        if (isWs && this.wsLatencyMs > 0) {
          label = Math.round(this.wsLatencyMs) + 'ms';
        }
        rateBadge.textContent = this.streamLabel === '--' ? 'OFFLINE' : ('● ' + label);
        rateBadge.style.color = isWs ? '#34d399' : '#94a3b8';
        rateBadge.style.borderColor = isWs ? 'rgba(52, 211, 153, 0.28)' : 'rgba(148, 163, 184, 0.22)';
        rateBadge.style.background = isWs ? 'rgba(16, 185, 129, 0.11)' : 'rgba(148, 163, 184, 0.08)';
      }
      const mktEl = document.getElementById('dock-market-price');
      if (mktEl && this.midPrice > 0) {
        mktEl.textContent = '$' + this.formatPrice(this.midPrice);
      }
    }

    _requestRender() {
      if (this.rafId !== null || document.hidden) return;
      const self = this;
      this.rafId = requestAnimationFrame(function () {
        self.rafId = null;
        self._renderFrame();
      });
    }

    _renderTradesMode(ctx, w, h) {
      const trades = this.recentTrades;
      if (trades.length === 0) {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.8)';
        ctx.font = '500 11px ' + FONT_STACK;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Waiting for live trade ticks...', w / 2, h / 2);
        return;
      }

      const rowH = 20;
      const maxRows = Math.min(trades.length, Math.floor(h / rowH));
      let maxSz = 0.0001;
      for (let i = 0; i < maxRows; i++) {
        if (trades[i].size > maxSz) maxSz = trades[i].size;
      }
      const isUsd = this.currencyMode === 'USD';
      const colMidX = w * 0.65;
      const colRightX = w - 6;
      ctx.textBaseline = 'middle';

      for (let i = 0; i < maxRows; i++) {
        const tr = trades[i];
        const y0 = i * rowH;
        const yc = y0 + rowH * 0.5;
        const ratio = Math.min(1, tr.size / maxSz);
        const barW = ratio * w;
        const isBuy = tr.side === 'buy';

        ctx.fillStyle = isBuy ? 'rgba(16, 185, 129, 0.14)' : 'rgba(239, 68, 68, 0.14)';
        ctx.fillRect(w - barW, y0 + 1, barW, rowH - 2);
        ctx.fillStyle = isBuy ? 'rgba(52, 211, 153, 0.78)' : 'rgba(248, 113, 113, 0.78)';
        ctx.fillRect(0, yc - 5, 2.5, 10);

        ctx.textAlign = 'left';
        ctx.font = '600 11px ' + FONT_STACK;
        ctx.fillStyle = isBuy ? '#34d399' : '#f87171';
        ctx.fillText(this.formatPrice(tr.price), 8, yc);

        ctx.textAlign = 'right';
        ctx.font = '500 11px ' + FONT_STACK;
        ctx.fillStyle = '#e4e4e7';
        ctx.fillText(fmtSize(isUsd ? tr.size * tr.price : tr.size, isUsd), colMidX, yc);

        ctx.fillStyle = '#9ca3af';
        ctx.font = '500 10.5px ' + FONT_STACK;
        ctx.fillText(fmtTimeShort(tr.timeMs), colRightX, yc);

        this.rowHitBoxes.push({ y0: y0, y1: y0 + rowH, price: tr.price, side: tr.side });
      }
    }

    _renderDeltaMode(ctx, w, h) {
      const now = Date.now();
      const cutoff = now - DELTA_WINDOW_MS;
      const agg = new Map();
      for (let i = 0; i < this.deltaEvents.length; i++) {
        const ev = this.deltaEvents[i];
        if (ev.ts < cutoff) continue;
        const cur = agg.get(ev.price) || { price: ev.price, added: 0, sub: 0 };
        cur.added += ev.added;
        cur.sub += ev.sub;
        agg.set(ev.price, cur);
      }
      const rows = Array.from(agg.values()).sort(function (a, b) { return b.price - a.price; });
      if (rows.length === 0) {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.8)';
        ctx.font = '500 11px ' + FONT_STACK;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Accumulating 15s liquidity delta...', w / 2, h / 2);
        return;
      }

      const rowH = 20;
      const maxRows = Math.min(rows.length, Math.floor(h / rowH));
      let maxVal = 0.0001;
      for (let i = 0; i < maxRows; i++) {
        const m = Math.max(rows[i].added, rows[i].sub);
        if (m > maxVal) maxVal = m;
      }
      const isUsd = this.currencyMode === 'USD';
      const colMidX = w * 0.65;
      const colRightX = w - 6;
      ctx.textBaseline = 'middle';

      for (let i = 0; i < maxRows; i++) {
        const r = rows[i];
        const y0 = i * rowH;
        const yc = y0 + rowH * 0.5;
        const netAdd = r.added >= r.sub;
        const barW = Math.min(1, Math.max(r.added, r.sub) / maxVal) * (w * 0.55);

        ctx.fillStyle = netAdd ? 'rgba(16, 185, 129, 0.14)' : 'rgba(239, 68, 68, 0.14)';
        ctx.fillRect(w - barW, y0 + 1, barW, rowH - 2);

        ctx.textAlign = 'left';
        ctx.font = '600 11px ' + FONT_STACK;
        ctx.fillStyle = '#e4e4e7';
        ctx.fillText(this.formatPrice(r.price), 8, yc);

        ctx.textAlign = 'right';
        ctx.font = '500 11px ' + FONT_STACK;
        ctx.fillStyle = r.added > 0 ? '#34d399' : '#64748b';
        ctx.fillText(r.added > 0 ? '+' + fmtSize(isUsd ? r.added * r.price : r.added, isUsd) : '-', colMidX, yc);

        ctx.fillStyle = r.sub > 0 ? '#f87171' : '#64748b';
        ctx.fillText(r.sub > 0 ? '-' + fmtSize(isUsd ? r.sub * r.price : r.sub, isUsd) : '-', colRightX, yc);

        this.rowHitBoxes.push({ y0: y0, y1: y0 + rowH, price: r.price, side: 'delta' });
      }
    }

    _renderFrame() {
      const ctx = this.ctx;
      if (!ctx || this.width <= 0 || this.height <= 0) return;

      const w = this.width;
      const h = this.height;
      ctx.clearRect(0, 0, w, h);
      this.rowHitBoxes.length = 0;

      if (this.mode === 'trades') {
        this._renderTradesMode(ctx, w, h);
        this.needsRender = false;
        return;
      }
      if (this.mode === 'delta') {
        this._renderDeltaMode(ctx, w, h);
        this.needsRender = false;
        return;
      }

      if (!this.hasData) {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
        ctx.font = '500 11px ' + FONT_STACK;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(this.emptyMessage, w / 2, h / 2);
        return;
      }

      const limit = this.rowsPerSide;
      const sideH = (h - CENTER_BAND_H) * 0.5;
      const rowH = sideH / limit;
      const askStartY = 0;
      const centerY = sideH;
      const bidStartY = sideH + CENTER_BAND_H;

      const asks = this.asks;
      const bids = this.bids;
      const isUsd = this.currencyMode === 'USD';

      let maxLevelSize = 0.0001;
      for (let i = 0; i < asks.length; i++) if (asks[i].size > maxLevelSize) maxLevelSize = asks[i].size;
      for (let i = 0; i < bids.length; i++) if (bids[i].size > maxLevelSize) maxLevelSize = bids[i].size;

      let stillAnimating = false;

      // Decay left-edge activity ticks
      for (const [k, v] of this.activityMap.entries()) {
        const next = Math.max(0.14, v - ACTIVITY_DECAY);
        if (next > 0.141) stillAnimating = true;
        this.activityMap.set(k, next);
      }

      // Compute smooth cumulative depth & wall ratios for asks
      const askOffset = limit - asks.length;
      const askDepthPts = [];
      for (let r = 0; r < limit; r++) {
        const idx = r - askOffset;
        const targetDepth = (idx >= 0 && idx < asks.length) ? Math.min(1, (asks[idx].depthPercent || 0) / 100) : 0;
        const targetWall = (idx >= 0 && idx < asks.length && (asks[idx].size / maxLevelSize) >= WALL_THRESHOLD)
          ? Math.min(1, asks[idx].size / maxLevelSize)
          : 0;
        this.smoothDepthAsk[r] += (targetDepth - this.smoothDepthAsk[r]) * LERP_FACTOR;
        this.smoothWallAsk[r] += (targetWall - this.smoothWallAsk[r]) * LERP_FACTOR;
        if (Math.abs(targetDepth - this.smoothDepthAsk[r]) > 0.004 || Math.abs(targetWall - this.smoothWallAsk[r]) > 0.004) {
          stillAnimating = true;
        }
        if (idx >= 0) {
          askDepthPts.push({ y0: askStartY + r * rowH, y1: askStartY + (r + 1) * rowH, w: this.smoothDepthAsk[r] * w });
        }
      }

      // Layer 1: Ask cumulative silhouette
      if (askDepthPts.length > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(w, askDepthPts[0].y0);
        for (let i = 0; i < askDepthPts.length; i++) {
          const p = askDepthPts[i];
          ctx.lineTo(w - p.w, p.y0);
          ctx.lineTo(w - p.w, p.y1);
        }
        ctx.lineTo(w, askDepthPts[askDepthPts.length - 1].y1);
        ctx.closePath();
        ctx.fillStyle = 'rgba(239, 68, 68, 0.11)';
        ctx.fill();

        ctx.beginPath();
        for (let i = 0; i < askDepthPts.length; i++) {
          const p = askDepthPts[i];
          if (i === 0) ctx.moveTo(w - p.w, p.y0);
          else ctx.lineTo(w - p.w, p.y0);
          ctx.lineTo(w - p.w, p.y1);
        }
        ctx.strokeStyle = 'rgba(248, 113, 113, 0.36)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }

      // Compute smooth cumulative depth & wall ratios for bids
      const bidDepthPts = [];
      for (let r = 0; r < limit; r++) {
        const targetDepth = (r < bids.length) ? Math.min(1, (bids[r].depthPercent || 0) / 100) : 0;
        const targetWall = (r < bids.length && (bids[r].size / maxLevelSize) >= WALL_THRESHOLD)
          ? Math.min(1, bids[r].size / maxLevelSize)
          : 0;
        this.smoothDepthBid[r] += (targetDepth - this.smoothDepthBid[r]) * LERP_FACTOR;
        this.smoothWallBid[r] += (targetWall - this.smoothWallBid[r]) * LERP_FACTOR;
        if (Math.abs(targetDepth - this.smoothDepthBid[r]) > 0.004 || Math.abs(targetWall - this.smoothWallBid[r]) > 0.004) {
          stillAnimating = true;
        }
        if (r < bids.length) {
          bidDepthPts.push({ y0: bidStartY + r * rowH, y1: bidStartY + (r + 1) * rowH, w: this.smoothDepthBid[r] * w });
        }
      }

      // Layer 1: Bid cumulative silhouette
      if (bidDepthPts.length > 0) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(w, bidDepthPts[0].y0);
        for (let i = 0; i < bidDepthPts.length; i++) {
          const p = bidDepthPts[i];
          ctx.lineTo(w - p.w, p.y0);
          ctx.lineTo(w - p.w, p.y1);
        }
        ctx.lineTo(w, bidDepthPts[bidDepthPts.length - 1].y1);
        ctx.closePath();
        ctx.fillStyle = 'rgba(16, 185, 129, 0.11)';
        ctx.fill();

        ctx.beginPath();
        for (let i = 0; i < bidDepthPts.length; i++) {
          const p = bidDepthPts[i];
          if (i === 0) ctx.moveTo(w - p.w, p.y0);
          else ctx.lineTo(w - p.w, p.y0);
          ctx.lineTo(w - p.w, p.y1);
        }
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.36)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }

      const colMidX = w * 0.65;
      const colRightX = w - 6;
      ctx.textBaseline = 'middle';

      // Draw Ask rows
      for (let r = 0; r < limit; r++) {
        const idx = r - askOffset;
        if (idx < 0 || idx >= asks.length) continue;
        const a = asks[idx];
        const y0 = askStartY + r * rowH;
        const yc = y0 + rowH * 0.5;
        const hitIdx = this.rowHitBoxes.length;
        this.rowHitBoxes.push({ y0: y0, y1: y0 + rowH, price: a.price, side: 'ask' });

        const wallW = this.smoothWallAsk[r] * (w * 0.72);
        if (wallW > 1) {
          ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
          ctx.fillRect(w - wallW, y0 + 1, wallW, rowH - 2);
        }

        const isHover = (this.hoverIdx === hitIdx);
        if (isHover) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
          ctx.fillRect(0, y0, w, rowH);
        }

        const act = this.activityMap.get('A:' + a.price) || 0.14;
        ctx.fillStyle = 'rgba(248, 113, 113, ' + act.toFixed(2) + ')';
        ctx.fillRect(0, yc - 5, 2.5, 10);

        ctx.textAlign = 'left';
        ctx.font = '600 11px ' + FONT_STACK;
        if (isHover && this.midPrice > 0) {
          const pct = ((a.price - this.midPrice) / this.midPrice) * 100;
          ctx.fillStyle = '#fecaca';
          ctx.fillText((pct >= 0 ? '+' : '') + pct.toFixed(2) + '%', 7, yc);
        } else {
          ctx.fillStyle = '#f87171';
          ctx.fillText(this.formatPrice(a.price), 7, yc);
        }

        ctx.textAlign = 'right';
        ctx.font = '500 11px ' + FONT_STACK;
        ctx.fillStyle = '#e4e4e7';
        ctx.fillText(fmtSize(isUsd ? a.size * a.price : a.size, isUsd), colMidX, yc);
        ctx.fillStyle = '#9ca3af';
        ctx.fillText(fmtSize(isUsd ? a.total * a.price : a.total, isUsd), colRightX, yc);
      }

      // Draw Center Mid-Price, Spread & Imbalance Band
      ctx.fillStyle = 'rgba(8, 11, 18, 0.88)';
      ctx.fillRect(0, centerY, w, CENTER_BAND_H);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.09)';
      ctx.fillRect(0, centerY, w, 1);
      ctx.fillRect(0, centerY + CENTER_BAND_H - 1, w, 1);

      const midColor = this.midDir > 0 ? '#34d399' : (this.midDir < 0 ? '#f87171' : '#f4f4f5');
      const arrow = this.midDir > 0 ? ' ▲' : (this.midDir < 0 ? ' ▼' : '');
      const midStr = this.midPrice > 0 ? this.formatPrice(this.midPrice) : '--';

      ctx.textAlign = 'left';
      ctx.font = '700 16px ' + FONT_STACK;
      ctx.fillStyle = midColor;
      ctx.fillText(midStr + arrow, 7, centerY + 17);

      const spread = (this.bestAsk > this.bestBid && this.bestBid > 0) ? (this.bestAsk - this.bestBid) : 0;
      const spreadBp = this.bestBid > 0 ? ((spread / this.bestBid) * 10000).toFixed(1) : '0.0';
      const spreadTxt = spread > 0
        ? ('Spr ' + (spread >= 1 ? spread.toFixed(2) : spread.toFixed(4)) + ' (' + spreadBp + 'bp)')
        : 'Spr --';
      ctx.textAlign = 'right';
      ctx.font = '500 10.5px ' + FONT_STACK;
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(spreadTxt, colRightX, centerY + 17);

      const bidPct = Math.max(0, Math.min(100, this.bidImbalance));
      const askPct = 100 - bidPct;
      ctx.textAlign = 'left';
      ctx.font = '500 10px ' + FONT_STACK;
      ctx.fillStyle = '#9ca3af';
      ctx.fillText('Imbalance ' + bidPct.toFixed(1) + '% bid · ' + askPct.toFixed(1) + '% ask', 7, centerY + 35);

      const barY = centerY + CENTER_BAND_H - 3;
      const bidBarW = Math.round((bidPct / 100) * w);
      ctx.fillStyle = 'rgba(16, 185, 129, 0.90)';
      ctx.fillRect(0, barY, bidBarW, 2);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.90)';
      ctx.fillRect(bidBarW, barY, w - bidBarW, 2);

      // Draw Bid rows
      for (let r = 0; r < bids.length; r++) {
        const b = bids[r];
        const y0 = bidStartY + r * rowH;
        const yc = y0 + rowH * 0.5;
        const hitIdx = this.rowHitBoxes.length;
        this.rowHitBoxes.push({ y0: y0, y1: y0 + rowH, price: b.price, side: 'bid' });

        const wallW = this.smoothWallBid[r] * (w * 0.72);
        if (wallW > 1) {
          ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
          ctx.fillRect(w - wallW, y0 + 1, wallW, rowH - 2);
        }

        const isHover = (this.hoverIdx === hitIdx);
        if (isHover) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
          ctx.fillRect(0, y0, w, rowH);
        }

        const act = this.activityMap.get('B:' + b.price) || 0.14;
        ctx.fillStyle = 'rgba(52, 211, 153, ' + act.toFixed(2) + ')';
        ctx.fillRect(0, yc - 5, 2.5, 10);

        ctx.textAlign = 'left';
        ctx.font = '600 11px ' + FONT_STACK;
        if (isHover && this.midPrice > 0) {
          const pct = ((b.price - this.midPrice) / this.midPrice) * 100;
          ctx.fillStyle = '#a7f3d0';
          ctx.fillText((pct >= 0 ? '+' : '') + pct.toFixed(2) + '%', 7, yc);
        } else {
          ctx.fillStyle = '#34d399';
          ctx.fillText(this.formatPrice(b.price), 7, yc);
        }

        ctx.textAlign = 'right';
        ctx.font = '500 11px ' + FONT_STACK;
        ctx.fillStyle = '#e4e4e7';
        ctx.fillText(fmtSize(isUsd ? b.size * b.price : b.size, isUsd), colMidX, yc);
        ctx.fillStyle = '#9ca3af';
        ctx.fillText(fmtSize(isUsd ? b.total * b.price : b.total, isUsd), colRightX, yc);
      }

      if (stillAnimating) {
        this.needsRender = true;
        this._requestRender();
      } else {
        this.needsRender = false;
      }
    }
  }

  global.HyperviewOrderbook = HyperviewOrderbook;
})(window);

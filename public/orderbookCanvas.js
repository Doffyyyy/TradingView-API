/**
 * Hyperview High-DPI 60fps Canvas L2 Orderbook & Multi-Exchange WebSocket Manager
 *
 * Inspired by OpenMarket.xyz's single-canvas Orderbook:
 *   - Zero DOM mutation on ticks: renders asks, bids, dual-layer depth silhouette,
 *     sensitivity-thresholded wall bars, left-edge activity ticks, center mid-price,
 *     spread & imbalance band on one retina <canvas>.
 *   - Direct browser push WebSockets:
 *       * Binance Spot / Futures: @depth20@100ms (10 updates/sec)
 *       * Bybit Linear: orderbook.50 (snapshot + delta with strict '0' deletion)
 *       * OKX: books5 (SWAP with Spot fallback)
 *       * Hyperliquid Main DEX & HIP-3 xyz:* (forwarded from host hlWs)
 *   - Hover replaces row price with % distance from mid-price; click sets Limit Price.
 *   - Auto-idles rAF when animations settle and pauses when document.hidden.
 */
(function (global) {
  'use strict';

  const ROWS_PER_SIDE = 8;
  const CENTER_BAND_H = 44;
  const WALL_THRESHOLD = 0.22; // 22% of max visible level size
  const ACTIVITY_DECAY = 0.045;
  const LERP_FACTOR = 0.34;
  const FONT_STACK = "'Inter', -apple-system, BlinkMacSystemFont, sans-serif";

  function fmtSize(sz) {
    if (!Number.isFinite(sz) || sz <= 0) return '0';
    if (sz >= 1e6) return (sz / 1e6).toFixed(2) + 'M';
    if (sz >= 1e4) return (sz / 1e3).toFixed(1) + 'K';
    if (sz >= 100) return sz.toFixed(1);
    if (sz >= 1) return sz.toFixed(2);
    if (sz >= 0.01) return sz.toFixed(3);
    return sz.toFixed(4);
  }

  function defaultFmtPrice(px) {
    if (!Number.isFinite(px) || px <= 0) return '--';
    if (px >= 1000) return px.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (px >= 10) return px.toFixed(2);
    if (px >= 1) return px.toFixed(3);
    if (px >= 0.01) return px.toFixed(4);
    return px.toFixed(6);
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

      this.symbol = '';
      this.coin = 'BTC';
      this.source = 'HYPERLIQUID';
      this.emptyMessage = 'Connecting live orderbook...';
      this.hasData = false;

      this.asks = []; // ascending? UI stores asks descending (highest on top)
      this.bids = []; // descending (highest bid closest to spread)
      this.bestAsk = 0;
      this.bestBid = 0;
      this.midPrice = 0;
      this.prevMidPrice = 0;
      this.midDir = 0; // 1 up, -1 down, 0 flat
      this.bidImbalance = 50;

      // Smooth animation state keyed by price string
      this.prevSizes = new Map();
      this.activityMap = new Map();
      this.smoothDepthAsk = new Array(ROWS_PER_SIDE).fill(0);
      this.smoothDepthBid = new Array(ROWS_PER_SIDE).fill(0);
      this.smoothWallAsk = new Array(ROWS_PER_SIDE).fill(0);
      this.smoothWallBid = new Array(ROWS_PER_SIDE).fill(0);
      this.rowHitBoxes = []; // { y0, y1, price, side }
      this.hoverIdx = -1;

      // WebSocket state
      this.ws = null;
      this.wsPingTimer = null;
      this.wsReconnectTimer = null;
      this.wsSessionToken = 0;
      this.directCexActive = false;
      this.streamLabel = 'INIT';
      this.lastLiveFrameTs = 0;

      // Bybit local delta book maps
      this.bybitBids = new Map();
      this.bybitAsks = new Map();

      // rAF loop
      this.rafId = null;
      this.needsRender = true;
      this.animating = false;

      this._bindCanvas();
      this._resize();
      this._updateBadges();
      this._requestRender();
    }

    _bindCanvas() {
      if (!this.canvas) return;
      const self = this;

      if (global.ResizeObserver) {
        this._ro = new ResizeObserver(function () {
          self._resize();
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
      const h = Math.max(180, Math.floor(parent.clientHeight || 316));
      const dpr = Math.min(2, global.devicePixelRatio || 1);
      if (w === this.width && h === this.height && dpr === this.dpr) return;
      this.width = w;
      this.height = h;
      this.dpr = dpr;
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

    setSymbol(fullSymbol, coinName) {
      const sym = String(fullSymbol || '').trim().toUpperCase();
      const coin = String(coinName || 'BTC').trim().toUpperCase();
      if (sym === this.symbol && coin === this.coin && this.hasData) return;

      this._closeDirectWs();
      this.symbol = sym;
      this.coin = coin;
      this.hasData = false;
      this.emptyMessage = 'Connecting live orderbook...';
      this.asks = [];
      this.bids = [];
      this.bestAsk = 0;
      this.bestBid = 0;
      this.midPrice = 0;
      this.prevMidPrice = 0;
      this.midDir = 0;
      this.prevSizes.clear();
      this.activityMap.clear();
      this.smoothDepthAsk.fill(0);
      this.smoothDepthBid.fill(0);
      this.smoothWallAsk.fill(0);
      this.smoothWallBid.fill(0);
      this.hoverIdx = -1;
      this.lastLiveFrameTs = 0;

      // Decide direct browser CEX WebSocket
      if (sym.startsWith('BINANCE:')) {
        const isPerp = sym.endsWith('.P');
        const pair = sym.split(':')[1].replace(/\.P$/i, '').toLowerCase();
        if (pair.endsWith('usdt') || pair.endsWith('usdc') || pair.endsWith('fdusd')) {
          this.source = 'BINANCE';
          this.streamLabel = 'WS 100ms';
          this.directCexActive = true;
          this._connectBinanceWs(pair, isPerp);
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

    _connectBinanceWs(pair, isPerp) {
      const token = this.wsSessionToken;
      const self = this;
      const url = isPerp
        ? ('wss://fstream.binance.com/ws/' + pair + '@depth20@100ms')
        : ('wss://stream.binance.com:9443/ws/' + pair + '@depth20@100ms');

      try {
        const ws = new WebSocket(url);
        this.ws = ws;
        ws.onmessage = function (ev) {
          if (token !== self.wsSessionToken) return;
          try {
            const d = JSON.parse(ev.data);
            const rawBids = d.bids || d.b;
            const rawAsks = d.asks || d.a;
            if (!Array.isArray(rawBids) || !Array.isArray(rawAsks)) return;
            self.lastLiveFrameTs = Date.now();
            self.streamLabel = 'WS 100ms';
            self._ingestRawLevels(rawBids, rawAsks, 'BINANCE');
          } catch (_) {}
        };
        ws.onclose = function () {
          if (token !== self.wsSessionToken) return;
          self.streamLabel = 'POLL';
          self._updateBadges();
          self.wsReconnectTimer = setTimeout(function () {
            if (token === self.wsSessionToken) self._connectBinanceWs(pair, isPerp);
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
          ws.send(JSON.stringify({ op: 'subscribe', args: ['orderbook.50.' + pair] }));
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
            if (!msg || !msg.data || (msg.topic && msg.topic.indexOf('orderbook.') !== 0)) return;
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
            const rawBids = Array.from(self.bybitBids.entries());
            const rawAsks = Array.from(self.bybitAsks.entries());
            self.lastLiveFrameTs = Date.now();
            self.streamLabel = 'WS LIVE';
            self._ingestRawLevels(rawBids, rawAsks, 'BYBIT');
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
          ws.send(JSON.stringify({ op: 'subscribe', args: [{ channel: 'books5', instId: activeInst }] }));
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
              ws.send(JSON.stringify({ op: 'subscribe', args: [{ channel: 'books5', instId: activeInst }] }));
              return;
            }
            const row = msg && Array.isArray(msg.data) && msg.data[0];
            if (!row) return;
            self.lastLiveFrameTs = Date.now();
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
      bids.sort(function (a, b) { return b.price - a.price; });
      asks.sort(function (a, b) { return a.price - b.price; });
      const topBids = bids.slice(0, ROWS_PER_SIDE);
      const topAsks = asks.slice(0, ROWS_PER_SIDE);

      let cumB = 0;
      for (let i = 0; i < topBids.length; i++) {
        cumB += topBids[i].size;
        topBids[i].total = cumB;
      }
      let cumA = 0;
      for (let i = 0; i < topAsks.length; i++) {
        cumA += topAsks[i].size;
        topAsks[i].total = cumA;
      }
      const maxTot = Math.max(cumB, cumA, 0.0001);
      for (let i = 0; i < topBids.length; i++) topBids[i].depthPercent = Math.min(100, (topBids[i].total / maxTot) * 100);
      for (let i = 0; i < topAsks.length; i++) topAsks[i].depthPercent = Math.min(100, (topAsks[i].total / maxTot) * 100);

      const bestBid = topBids.length ? topBids[0].price : 0;
      const bestAsk = topAsks.length ? topAsks[0].price : 0;
      topAsks.reverse(); // highest ask on top

      this.update({
        bids: topBids,
        asks: topAsks,
        bestAsk: bestAsk,
        bestBid: bestBid,
        source: sourceName,
        fromWs: true,
      });
    }

    update(payload) {
      if (!payload) return;
      const bids = Array.isArray(payload.bids) ? payload.bids.slice(0, ROWS_PER_SIDE) : [];
      const rawAsks = Array.isArray(payload.asks) ? payload.asks : [];
      const asks = rawAsks.slice(-ROWS_PER_SIDE); // payload asks are descending (highest top, lowest bottom near spread)

      if (bids.length === 0 && asks.length === 0) return;

      // Track activity intensity per price level (left-edge tick pulse)
      const seenKeys = new Set();
      const markList = (list, sideTag) => {
        for (let i = 0; i < list.length; i++) {
          const item = list[i];
          const key = sideTag + ':' + item.price;
          seenKeys.add(key);
          const prev = this.prevSizes.get(key);
          if (prev === undefined || Math.abs(item.size - prev) > Math.max(1e-8, prev * 0.01)) {
            this.activityMap.set(key, 1.0);
          }
          this.prevSizes.set(key, item.size);
        }
      };
      markList(asks, 'A');
      markList(bids, 'B');
      // Bound map growth
      if (this.prevSizes.size > 200) {
        for (const k of this.prevSizes.keys()) {
          if (!seenKeys.has(k)) {
            this.prevSizes.delete(k);
            this.activityMap.delete(k);
          }
        }
      }

      this.asks = asks;
      this.bids = bids;
      this.bestAsk = Number(payload.bestAsk) || (asks.length ? asks[asks.length - 1].price : 0);
      this.bestBid = Number(payload.bestBid) || (bids.length ? bids[0].price : 0);

      const newMid = (this.bestAsk > 0 && this.bestBid > 0)
        ? (this.bestAsk + this.bestBid) * 0.5
        : (this.bestAsk || this.bestBid || 0);
      if (newMid > 0) {
        if (this.midPrice > 0 && newMid !== this.midPrice) {
          this.midDir = newMid > this.midPrice ? 1 : -1;
        }
        this.prevMidPrice = this.midPrice;
        this.midPrice = newMid;
        if (this.onMidPrice) this.onMidPrice(this.bestAsk || this.bestBid || newMid);
      }

      let totB = 0;
      for (let i = 0; i < bids.length; i++) totB += Number(bids[i].size) || 0;
      let totA = 0;
      for (let i = 0; i < asks.length; i++) totA += Number(asks[i].size) || 0;
      const totAll = totB + totA;
      if (totAll > 0) {
        this.bidImbalance = (totB / totAll) * 100;
      }

      if (payload.source) this.source = payload.source;
      if (payload.fromWs) {
        this.lastLiveFrameTs = Date.now();
      } else if (!this.isStreamFresh(1500)) {
        this.streamLabel = (this.source === 'HYPERLIQUID' || this.source === 'HL-XYZ') ? 'WS LIVE' : 'POLL';
      }

      this.hasData = true;
      this._updateBadges();
      this.needsRender = true;
      this._requestRender();
    }

    setEmpty(message) {
      this.hasData = false;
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
        rateBadge.textContent = this.streamLabel === '--' ? 'OFFLINE' : ('● ' + this.streamLabel);
        rateBadge.style.color = isWs ? '#34d399' : '#94a3b8';
        rateBadge.style.borderColor = isWs ? 'rgba(52, 211, 153, 0.30)' : 'rgba(148, 163, 184, 0.25)';
        rateBadge.style.background = isWs ? 'rgba(16, 185, 129, 0.12)' : 'rgba(148, 163, 184, 0.08)';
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

    _renderFrame() {
      const ctx = this.ctx;
      if (!ctx || this.width <= 0 || this.height <= 0) return;

      const w = this.width;
      const h = this.height;
      ctx.clearRect(0, 0, w, h);

      if (!this.hasData) {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.85)';
        ctx.font = '500 11px ' + FONT_STACK;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(this.emptyMessage, w / 2, h / 2);
        return;
      }

      const sideH = (h - CENTER_BAND_H) * 0.5;
      const rowH = sideH / ROWS_PER_SIDE;
      const askStartY = 0;
      const centerY = sideH;
      const bidStartY = sideH + CENTER_BAND_H;

      const asks = this.asks; // highest top -> lowest bottom
      const bids = this.bids; // highest top -> lowest bottom

      let maxLevelSize = 0.0001;
      for (let i = 0; i < asks.length; i++) if (asks[i].size > maxLevelSize) maxLevelSize = asks[i].size;
      for (let i = 0; i < bids.length; i++) if (bids[i].size > maxLevelSize) maxLevelSize = bids[i].size;

      let stillAnimating = false;
      this.rowHitBoxes.length = 0;

      // Decay activity map
      for (const [k, v] of this.activityMap.entries()) {
        const next = Math.max(0.14, v - ACTIVITY_DECAY);
        if (next > 0.141) stillAnimating = true;
        this.activityMap.set(k, next);
      }

      // Compute smooth target depth & wall ratios for asks (aligned bottom-up near spread)
      const askOffset = ROWS_PER_SIDE - asks.length;
      const askDepthPts = [];
      for (let r = 0; r < ROWS_PER_SIDE; r++) {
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

      // Layer 1 (Cumulative Ask Silhouette)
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
        ctx.fillStyle = 'rgba(239, 68, 68, 0.10)';
        ctx.fill();

        // Crisp 1px boundary stroke
        ctx.beginPath();
        for (let i = 0; i < askDepthPts.length; i++) {
          const p = askDepthPts[i];
          if (i === 0) ctx.moveTo(w - p.w, p.y0);
          else ctx.lineTo(w - p.w, p.y0);
          ctx.lineTo(w - p.w, p.y1);
        }
        ctx.strokeStyle = 'rgba(248, 113, 113, 0.34)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }

      // Compute smooth target depth & wall ratios for bids (top-down from spread)
      const bidDepthPts = [];
      for (let r = 0; r < ROWS_PER_SIDE; r++) {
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

      // Layer 1 (Cumulative Bid Silhouette)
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
        ctx.fillStyle = 'rgba(16, 185, 129, 0.10)';
        ctx.fill();

        ctx.beginPath();
        for (let i = 0; i < bidDepthPts.length; i++) {
          const p = bidDepthPts[i];
          if (i === 0) ctx.moveTo(w - p.w, p.y0);
          else ctx.lineTo(w - p.w, p.y0);
          ctx.lineTo(w - p.w, p.y1);
        }
        ctx.strokeStyle = 'rgba(52, 211, 153, 0.34)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
      }

      // Draw Ask Rows
      const colMidX = w * 0.63;
      const colRightX = w - 6;
      ctx.textBaseline = 'middle';

      for (let r = 0; r < ROWS_PER_SIDE; r++) {
        const idx = r - askOffset;
        if (idx < 0 || idx >= asks.length) continue;
        const a = asks[idx];
        const y0 = askStartY + r * rowH;
        const yc = y0 + rowH * 0.5;
        const hitIdx = this.rowHitBoxes.length;
        this.rowHitBoxes.push({ y0: y0, y1: y0 + rowH, price: a.price, side: 'ask' });

        // Layer 2: Resting liquidity wall bar
        const wallW = this.smoothWallAsk[r] * (w * 0.72);
        if (wallW > 1) {
          ctx.fillStyle = 'rgba(239, 68, 68, 0.20)';
          ctx.fillRect(w - wallW, y0 + 1, wallW, rowH - 2);
        }

        // Hover highlight
        const isHover = (this.hoverIdx === hitIdx);
        if (isHover) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
          ctx.fillRect(0, y0, w, rowH);
        }

        // Left-edge activity tick bar (3px x 11px)
        const act = this.activityMap.get('A:' + a.price) || 0.14;
        ctx.fillStyle = 'rgba(248, 113, 113, ' + act.toFixed(2) + ')';
        ctx.fillRect(0, yc - 5, 2.5, 10);

        // Price (or % distance on hover)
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

        // Amount & Total
        ctx.textAlign = 'right';
        ctx.font = '500 11px ' + FONT_STACK;
        ctx.fillStyle = '#e4e4e7';
        ctx.fillText(fmtSize(a.size), colMidX, yc);
        ctx.fillStyle = '#9ca3af';
        ctx.fillText(fmtSize(a.total), colRightX, yc);
      }

      // Draw Center Mid-Price, Spread & Imbalance Band
      ctx.fillStyle = 'rgba(10, 12, 18, 0.85)';
      ctx.fillRect(0, centerY, w, CENTER_BAND_H);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(0, centerY, w, 1);
      ctx.fillRect(0, centerY + CENTER_BAND_H - 1, w, 1);

      const midColor = this.midDir > 0 ? '#34d399' : (this.midDir < 0 ? '#f87171' : '#f4f4f5');
      const arrow = this.midDir > 0 ? ' ▲' : (this.midDir < 0 ? ' ▼' : '');
      const midStr = this.midPrice > 0 ? this.formatPrice(this.midPrice) : '--';

      ctx.textAlign = 'left';
      ctx.font = '700 14.5px ' + FONT_STACK;
      ctx.fillStyle = midColor;
      ctx.fillText(midStr + arrow, 7, centerY + 15);

      const spread = (this.bestAsk > this.bestBid && this.bestBid > 0) ? (this.bestAsk - this.bestBid) : 0;
      const spreadBp = this.bestBid > 0 ? ((spread / this.bestBid) * 10000).toFixed(1) : '0.0';
      const spreadTxt = spread > 0
        ? ('Spr ' + (spread >= 1 ? spread.toFixed(2) : spread.toFixed(4)) + ' (' + spreadBp + 'bp)')
        : 'Spr --';
      ctx.textAlign = 'right';
      ctx.font = '500 10.5px ' + FONT_STACK;
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(spreadTxt, colRightX, centerY + 15);

      const bidPct = Math.max(0, Math.min(100, this.bidImbalance));
      const askPct = 100 - bidPct;
      ctx.textAlign = 'left';
      ctx.font = '500 10px ' + FONT_STACK;
      ctx.fillStyle = '#9ca3af';
      ctx.fillText('Imbalance ' + bidPct.toFixed(1) + '% bid · ' + askPct.toFixed(1) + '% ask', 7, centerY + 32);

      // Hairline 2px bid/ask ratio bar along bottom edge of center band
      const barY = centerY + CENTER_BAND_H - 3;
      const bidBarW = Math.round((bidPct / 100) * w);
      ctx.fillStyle = 'rgba(16, 185, 129, 0.85)';
      ctx.fillRect(0, barY, bidBarW, 2);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.85)';
      ctx.fillRect(bidBarW, barY, w - bidBarW, 2);

      // Draw Bid Rows
      for (let r = 0; r < bids.length; r++) {
        const b = bids[r];
        const y0 = bidStartY + r * rowH;
        const yc = y0 + rowH * 0.5;
        const hitIdx = this.rowHitBoxes.length;
        this.rowHitBoxes.push({ y0: y0, y1: y0 + rowH, price: b.price, side: 'bid' });

        // Layer 2: Resting liquidity wall bar
        const wallW = this.smoothWallBid[r] * (w * 0.72);
        if (wallW > 1) {
          ctx.fillStyle = 'rgba(16, 185, 129, 0.20)';
          ctx.fillRect(w - wallW, y0 + 1, wallW, rowH - 2);
        }

        const isHover = (this.hoverIdx === hitIdx);
        if (isHover) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
          ctx.fillRect(0, y0, w, rowH);
        }

        // Left-edge activity tick bar
        const act = this.activityMap.get('B:' + b.price) || 0.14;
        ctx.fillStyle = 'rgba(52, 211, 153, ' + act.toFixed(2) + ')';
        ctx.fillRect(0, yc - 5, 2.5, 10);

        // Price (or % distance on hover)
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

        // Amount & Total
        ctx.textAlign = 'right';
        ctx.font = '500 11px ' + FONT_STACK;
        ctx.fillStyle = '#e4e4e7';
        ctx.fillText(fmtSize(b.size), colMidX, yc);
        ctx.fillStyle = '#9ca3af';
        ctx.fillText(fmtSize(b.total), colRightX, yc);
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

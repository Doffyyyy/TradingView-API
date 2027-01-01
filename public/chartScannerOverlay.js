/**
 * Hyperview Chart Radar Scanner Sweep & Active Trade Callout Overlay
 * Renders directly over Lightweight Charts main canvas with pointer-events: none.
 */
(function (window) {
  'use strict';

  function cleanCoin(symbol) {
    if (!symbol) return '';
    let s = String(symbol).toUpperCase().trim();
    if (s.includes(':')) s = s.split(':')[1];
    return s.replace(/\.P$/i, '').replace(/[-_]?(USDT|USDC|USD|FDUSD|PERP)$/i, '').trim();
  }

  function formatPrice(px) {
    const n = Number(px);
    if (!isFinite(n) || n <= 0) return '--';
    if (n >= 1000) return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (n >= 10) return n.toFixed(2);
    if (n >= 1) return n.toFixed(3);
    if (n >= 0.01) return n.toFixed(4);
    return n.toFixed(6);
  }

  function roundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function toEpochSeconds(ts) {
    if (!ts) return 0;
    if (typeof ts === 'number') return ts > 1e11 ? Math.floor(ts / 1000) : Math.floor(ts);
    const parsed = Date.parse(ts);
    return isNaN(parsed) ? 0 : Math.floor(parsed / 1000);
  }

  function injectScannerStyles() {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById('hv-scanner-styles')) return;
    const style = document.createElement('style');
    style.id = 'hv-scanner-styles';
    style.textContent = `
      @keyframes hvRadarSweep {
        0% {
          transform: translate3d(-110px, 0, 0);
          opacity: 0;
        }
        7% {
          opacity: 1;
        }
        84% {
          opacity: 1;
        }
        94% {
          transform: translate3d(var(--hv-sweep-end, 900px), 0, 0);
          opacity: 0;
        }
        100% {
          transform: translate3d(var(--hv-sweep-end, 900px), 0, 0);
          opacity: 0;
        }
      }
      @keyframes hvBeaconPulse {
        0% {
          transform: translate3d(var(--hv-bx, 0px), var(--hv-by, 0px), 0) scale(1);
          opacity: 0.65;
        }
        100% {
          transform: translate3d(var(--hv-bx, 0px), var(--hv-by, 0px), 0) scale(2.35);
          opacity: 0;
        }
      }
      .hv-scanner-beam-clip {
        position: absolute;
        top: 6px;
        bottom: 28px;
        left: 0;
        right: 74px;
        overflow: hidden;
        pointer-events: none;
        z-index: 4;
        contain: layout style paint;
      }
      .hv-scanner-beam {
        position: absolute;
        top: 0;
        bottom: 0;
        left: 0;
        width: 96px;
        background: linear-gradient(90deg, rgba(56,189,248,0) 0%, rgba(34,211,238,0.065) 58%, rgba(56,189,248,0.19) 100%);
        border-right: 1px solid rgba(103,232,249,0.72);
        will-change: transform, opacity;
        transform: translate3d(-110px, 0, 0);
        animation: hvRadarSweep 5.4s cubic-bezier(0.22, 0.08, 0.25, 1) infinite;
      }
      .hv-scanner-beam::before,
      .hv-scanner-beam::after {
        content: '';
        position: absolute;
        right: -1px;
        width: 9px;
        height: 9px;
        border-right: 1.5px solid rgba(125,211,252,0.88);
      }
      .hv-scanner-beam::before {
        top: 2px;
        border-top: 1.5px solid rgba(125,211,252,0.88);
      }
      .hv-scanner-beam::after {
        bottom: 2px;
        border-bottom: 1.5px solid rgba(125,211,252,0.88);
      }
      .hv-beacon-pulse {
        position: absolute;
        top: 0;
        left: 0;
        width: 12px;
        height: 12px;
        margin: -6px 0 0 -6px;
        border-radius: 50%;
        pointer-events: none;
        z-index: 5;
        will-change: transform, opacity;
        border: 1.5px solid rgba(16,185,129,0.85);
        background: rgba(16,185,129,0.22);
        animation: hvBeaconPulse 2.2s ease-out infinite;
        display: none;
      }
      @media (prefers-reduced-motion: reduce) {
        .hv-scanner-beam-clip,
        .hv-beacon-pulse {
          display: none !important;
        }
      }
    `;
    document.head.appendChild(style);
  }

  class ChartScannerOverlay {
    constructor() {
      this.chart = null;
      this.candleSeries = null;
      this.container = null;
      this.canvas = null;
      this.ctx = null;
      this.beamClip = null;
      this.beamEl = null;
      this.pulseEl = null;
      this.hudObserver = null;
      this.cachedWidth = 0;
      this.cachedHeight = 0;
      this.cachedHudRect = null;
      this.currentSymbol = '';
      this.candles = [];
      this.positions = [];
      this.positionBuckets = { paper: [], live: [], vario: [] };
      this.pollTimer = null;
      this.scannerEnabled = true;
      this._drawPending = false;
      this.dpr = window.devicePixelRatio || 1;
      this.reducedMotion = false;
      this._boundRangeChange = () => this.scheduleDraw();
    }

    init(chartInstance, seriesInstance, containerEl, initialSymbol = 'BINANCE:BTCUSDT') {
      if (!chartInstance || !seriesInstance || !containerEl) return;
      this.chart = chartInstance;
      this.candleSeries = seriesInstance;
      this.container = containerEl;
      this.currentSymbol = initialSymbol || '';
      this.reducedMotion = Boolean(
        window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      );

      injectScannerStyles();

      // GPU-composited Radar Beam layer
      let beamClip = document.getElementById('hv-scanner-beam-clip');
      if (!beamClip) {
        beamClip = document.createElement('div');
        beamClip.id = 'hv-scanner-beam-clip';
        beamClip.className = 'hv-scanner-beam-clip';
        const beam = document.createElement('div');
        beam.className = 'hv-scanner-beam';
        beamClip.appendChild(beam);
        this.container.appendChild(beamClip);
      }
      this.beamClip = beamClip;
      this.beamEl = beamClip.querySelector ? beamClip.querySelector('.hv-scanner-beam') : null;
      this.updateBeamVisibility();

      // GPU-composited Live Candle Pulse ring
      let pulseEl = document.getElementById('hv-beacon-pulse');
      if (!pulseEl) {
        pulseEl = document.createElement('div');
        pulseEl.id = 'hv-beacon-pulse';
        pulseEl.className = 'hv-beacon-pulse';
        this.container.appendChild(pulseEl);
      }
      this.pulseEl = pulseEl;

      let c = document.getElementById('chart-scanner-canvas');
      if (!c) {
        c = document.createElement('canvas');
        c.id = 'chart-scanner-canvas';
        c.style.position = 'absolute';
        c.style.top = '0';
        c.style.left = '0';
        c.style.width = '100%';
        c.style.height = '100%';
        c.style.zIndex = '5';
        c.style.pointerEvents = 'none';
        this.container.appendChild(c);
      }
      this.canvas = c;
      this.ctx = c.getContext('2d');

      this.observeHudStack();
      this.resizeCanvas();

      try {
        this.chart.timeScale().subscribeVisibleLogicalRangeChange(this._boundRangeChange);
      } catch (e) {}

      // Fetch active positions immediately and keep synced (lightweight interval for Cloud Run)
      this.fetchPositions();
      if (this.pollTimer !== null) clearInterval(this.pollTimer);
      this.pollTimer = setInterval(() => {
        if (!document.hidden) this.fetchPositions();
      }, 15000);
    }

    observeHudStack() {
      try {
        if (typeof ResizeObserver === 'undefined') return;
        const hudEl = document.getElementById('indicators-hud-stack');
        if (!hudEl) return;
        if (this.hudObserver) this.hudObserver.disconnect();
        this.hudObserver = new ResizeObserver(() => {
          this.refreshHudRect();
          this.scheduleDraw();
        });
        this.hudObserver.observe(hudEl);
      } catch (e) {}
    }

    refreshHudRect() {
      try {
        const hudEl = document.getElementById('indicators-hud-stack');
        if (!hudEl || !this.container || !hudEl.getBoundingClientRect || !this.container.getBoundingClientRect) {
          this.cachedHudRect = null;
          return;
        }
        const hudRect = hudEl.getBoundingClientRect();
        if (hudRect.width > 0 && hudRect.height > 0) {
          const contRect = this.container.getBoundingClientRect();
          this.cachedHudRect = {
            left: hudRect.left - contRect.left,
            right: hudRect.right - contRect.left,
            bottom: hudRect.bottom - contRect.top,
          };
        } else {
          this.cachedHudRect = null;
        }
      } catch (e) {
        this.cachedHudRect = null;
      }
    }

    updateBeamVisibility() {
      if (!this.beamClip) return;
      this.beamClip.style.display = (this.scannerEnabled && !this.reducedMotion) ? 'block' : 'none';
    }

    rebuildPositions() {
      const merged = [];
      const seenCoins = new Set();

      const normalize = (p) => {
        if (!p) return null;
        const coin = cleanCoin(p.symbol || p.coin);
        if (!coin) return null;
        const entryPrice = Number(p.entryPrice ?? p.entry_price ?? p.entryPx ?? p.entry_px ?? p.avgEntryPrice);
        if (!isFinite(entryPrice) || entryPrice <= 0) return null;
        const rawSize = Number(p.size ?? p.szi ?? 0);
        const side = p.side || (rawSize >= 0 ? 'LONG' : 'SHORT');
        const stopLoss = Number(p.stopLoss ?? p.stop_loss ?? p.sl ?? 0);
        const takeProfit = Number(p.takeProfit ?? p.take_profit ?? p.tp ?? 0);
        const hasUpnl = p.unrealizedPnl !== undefined || p.unrealized_pnl !== undefined;
        const rawUpnl = hasUpnl ? Number(p.unrealizedPnl ?? p.unrealized_pnl) : NaN;
        const currentPriceNum = Number(p.currentPrice ?? p.markPrice ?? p.mark_price ?? 0);
        return {
          ...p,
          entryPrice,
          side,
          stopLoss: isFinite(stopLoss) ? stopLoss : 0,
          takeProfit: isFinite(takeProfit) ? takeProfit : 0,
          unrealizedPnl: (hasUpnl && isFinite(rawUpnl)) ? rawUpnl : undefined,
          entryTime: p.entryTime ?? p.opened_at ?? p.created_at ?? null,
          currentPrice: (isFinite(currentPriceNum) && currentPriceNum > 0) ? currentPriceNum : undefined,
        };
      };

      const order = ['paper', 'live', 'vario'];
      for (const bucketKey of order) {
        const list = this.positionBuckets[bucketKey];
        if (!Array.isArray(list)) continue;
        for (const raw of list) {
          const norm = normalize(raw);
          if (!norm) continue;
          const coin = cleanCoin(norm.symbol || norm.coin);
          if (seenCoins.has(coin)) continue;
          seenCoins.add(coin);
          merged.push(norm);
        }
      }

      this.positions = merged;
    }

    fetchPositions() {
      return fetch('/api/paper/status?includeVario=1', { cache: 'no-store' })
        .then(r => (r.ok ? r.json() : null))
        .then(data => {
          if (!data) return;
          const paperList = Array.isArray(data.openPositions) ? data.openPositions : [];
          const botList = Array.isArray(data.botOpenPositions) ? data.botOpenPositions : [];
          const mergedPaper = paperList.slice();
          for (const bp of botList) {
            const coin = cleanCoin(bp && (bp.symbol || bp.coin));
            if (coin && !mergedPaper.some(pp => cleanCoin(pp && (pp.symbol || pp.coin)) === coin)) {
              mergedPaper.push(bp);
            }
          }
          this.positionBuckets.paper = mergedPaper;
          if (data.vario && Array.isArray(data.vario.positions)) {
            this.positionBuckets.vario = data.vario.positions;
          }
          this.rebuildPositions();
          this.drawNow();
        })
        .catch(() => {});
    }

    resizeCanvas() {
      if (!this.canvas || !this.container) return;
      const w = this.container.clientWidth;
      const h = this.container.clientHeight;
      if (w <= 0 || h <= 0) return;
      this.cachedWidth = w;
      this.cachedHeight = h;
      this.dpr = window.devicePixelRatio || 1;
      this.canvas.width = Math.floor(w * this.dpr);
      this.canvas.height = Math.floor(h * this.dpr);
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = h + 'px';
      if (this.ctx) {
        this.ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.ctx.scale(this.dpr, this.dpr);
      }
      const plotRight = Math.max(80, w - 74);
      if (this.beamEl && this.beamEl.style && this.beamEl.style.setProperty) {
        this.beamEl.style.setProperty('--hv-sweep-end', `${plotRight + 24}px`);
      }
      this.refreshHudRect();
      this.scheduleDraw();
    }

    setSymbol(sym) {
      if (!sym) return;
      this.currentSymbol = sym;
      this.scheduleDraw();
    }

    setCandles(candles) {
      if (Array.isArray(candles)) {
        this.candles = candles;
        this.scheduleDraw();
      }
    }

    setPositions(positions, sym, source = 'paper') {
      const bucket = (source === 'live' || source === 'vario') ? source : 'paper';
      if (Array.isArray(positions)) {
        this.positionBuckets[bucket] = positions;
        this.rebuildPositions();
      }
      if (sym) {
        this.currentSymbol = sym;
      }
      this.scheduleDraw();
    }

    toggleScanner() {
      this.scannerEnabled = !this.scannerEnabled;
      this.updateBeamVisibility();
      this.scheduleDraw();
      return this.scannerEnabled;
    }

    scheduleDraw() {
      if (this._drawPending) return;
      this._drawPending = true;
      requestAnimationFrame(() => {
        this._drawPending = false;
        this.draw();
      });
    }

    drawNow() {
      this.draw();
    }

    draw() {
      if (!this.ctx || !this.canvas || !this.chart || !this.candleSeries) return;
      const width = this.cachedWidth || (this.container ? this.container.clientWidth : 0);
      const height = this.cachedHeight || (this.container ? this.container.clientHeight : 0);
      if (width <= 80 || height <= 60) return;

      const ctx = this.ctx;
      ctx.clearRect(0, 0, width, height);

      const plotTop = 6;
      const plotBottom = Math.max(plotTop + 40, height - 28);
      const plotRight = Math.max(80, width - 74);

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, plotTop, plotRight, plotBottom - plotTop);
      ctx.clip();

      // Layer A: Radar Scanner Sweep Beam is rendered on the GPU compositor thread (.hv-scanner-beam)

      // Layer B: Live Candle Vertical Beacon (static canvas glow + GPU-composited pulse ring)
      this.drawLiveCandleBeacon(ctx, plotTop, plotBottom, plotRight);

      // Layer C: Active Position R:R Zones, Entry Anchor & Stacked Callout Cards
      this.drawActivePositionMarkers(ctx, plotTop, plotBottom, plotRight);

      ctx.restore();
    }

    drawLiveCandleBeacon(ctx, plotTop, plotBottom, plotRight) {
      if (!this.candles || this.candles.length === 0) {
        if (this.pulseEl) this.pulseEl.style.display = 'none';
        return;
      }
      const last = this.candles[this.candles.length - 1];
      if (!last || !last.time || !isFinite(last.close)) {
        if (this.pulseEl) this.pulseEl.style.display = 'none';
        return;
      }

      let x = null;
      let y = null;
      try {
        x = this.chart.timeScale().timeToCoordinate(last.time);
        y = this.candleSeries.priceToCoordinate(last.close);
      } catch (e) {
        if (this.pulseEl) this.pulseEl.style.display = 'none';
        return;
      }
      if (x === null || y === null || !isFinite(x) || !isFinite(y) || x < 0 || x > plotRight) {
        if (this.pulseEl) this.pulseEl.style.display = 'none';
        return;
      }

      const isBull = Number(last.close) >= Number(last.open);
      const rgb = isBull ? '16, 185, 129' : '239, 68, 68';

      // Vertical soft glow column
      const glowW = 16;
      const hGrad = ctx.createLinearGradient(x - glowW, 0, x + glowW, 0);
      hGrad.addColorStop(0, `rgba(${rgb}, 0)`);
      hGrad.addColorStop(0.5, `rgba(${rgb}, 0.16)`);
      hGrad.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = hGrad;
      ctx.fillRect(x - glowW, plotTop, glowW * 2, plotBottom - plotTop);

      // Subtle dashed vertical centerline
      ctx.save();
      ctx.setLineDash([2, 4]);
      ctx.strokeStyle = `rgba(${rgb}, 0.42)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, plotTop + 4);
      ctx.lineTo(x, plotBottom - 4);
      ctx.stroke();
      ctx.restore();

      // Top & bottom small triangle carets
      ctx.fillStyle = `rgba(${rgb}, 0.78)`;
      ctx.beginPath();
      ctx.moveTo(x - 4, plotTop + 1);
      ctx.lineTo(x + 4, plotTop + 1);
      ctx.lineTo(x, plotTop + 6);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(x - 4, plotBottom - 1);
      ctx.lineTo(x + 4, plotBottom - 1);
      ctx.lineTo(x, plotBottom - 6);
      ctx.closePath();
      ctx.fill();

      // Crisp static core dot + GPU-composited pulse ring
      if (y >= plotTop && y <= plotBottom) {
        ctx.fillStyle = `rgba(${rgb}, 0.95)`;
        ctx.beginPath();
        ctx.arc(x, y, 4.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(x, y, 2.0, 0, Math.PI * 2);
        ctx.fill();

        if (this.pulseEl && !this.reducedMotion) {
          this.pulseEl.style.display = 'block';
          this.pulseEl.style.borderColor = `rgba(${rgb}, 0.85)`;
          this.pulseEl.style.background = `rgba(${rgb}, 0.22)`;
          if (this.pulseEl.style.setProperty) {
            this.pulseEl.style.setProperty('--hv-bx', `${x.toFixed(1)}px`);
            this.pulseEl.style.setProperty('--hv-by', `${y.toFixed(1)}px`);
          }
        }
      } else if (this.pulseEl) {
        this.pulseEl.style.display = 'none';
      }
    }

    findEntryX(entryTime, plotRight, cardLeft) {
      const maxEntryX = Math.max(24, (cardLeft || (plotRight - 196)) - 26);
      const fallbackX = Math.max(24, maxEntryX - 24);
      if (!entryTime || !this.candles || this.candles.length === 0) return fallbackX;

      const targetSec = toEpochSeconds(entryTime);
      if (!targetSec) return fallbackX;

      let closest = this.candles[0];
      let minDiff = Math.abs(toEpochSeconds(closest.time) - targetSec);
      for (let i = 1; i < this.candles.length; i++) {
        const c = this.candles[i];
        const diff = Math.abs(toEpochSeconds(c.time) - targetSec);
        if (diff < minDiff) {
          minDiff = diff;
          closest = c;
        }
      }

      try {
        const coord = this.chart.timeScale().timeToCoordinate(closest.time);
        if (coord !== null && isFinite(coord)) {
          return Math.max(16, Math.min(maxEntryX, coord));
        }
      } catch (e) {}

      return fallbackX;
    }

    drawActivePositionMarkers(ctx, plotTop, plotBottom, plotRight) {
      if (!this.positions || this.positions.length === 0) return;
      const curCoin = cleanCoin(this.currentSymbol);
      if (!curCoin) return;

      const pos = this.positions.find(p => cleanCoin(p.symbol || p.coin) === curCoin);
      if (!pos) return;

      const isLong = String(pos.side || '').toUpperCase() === 'LONG' || String(pos.side || '').toUpperCase() === 'BUY';
      const dir = isLong ? 1 : -1;
      const entry = Number(pos.entryPrice);
      const sl = Number(pos.stopLoss) || 0;
      if (!isFinite(entry) || entry <= 0) return;

      const explicitTp = Number(pos.takeProfit) || 0;
      const isMultiStage = Number(pos.initialStopDist) > 0 || pos.stage1Taken !== undefined || pos.isBreakeven !== undefined;
      let tp1 = 0;
      let tp2 = 0;
      let singleTp = 0;
      if (isMultiStage) {
        const stopDist = Number(pos.initialStopDist) || (sl > 0 ? Math.abs(entry - sl) : entry * 0.008);
        tp1 = entry + dir * stopDist * 1.5;
        tp2 = explicitTp > 0 ? explicitTp : (entry + dir * stopDist * 4.5);
      } else if (explicitTp > 0) {
        singleTp = explicitTp;
      }

      const priceToY = (p) => {
        if (!isFinite(p) || p <= 0) return null;
        try {
          const y = this.candleSeries.priceToCoordinate(p);
          return (y !== null && isFinite(y)) ? y : null;
        } catch (e) {
          return null;
        }
      };

      const entryY = priceToY(entry);
      const slY = sl > 0 ? priceToY(sl) : null;
      const tp1Y = tp1 > 0 ? priceToY(tp1) : null;
      const tp2Y = tp2 > 0 ? priceToY(tp2) : null;
      const singleTpY = singleTp > 0 ? priceToY(singleTp) : null;
      if (entryY === null) return;

      const cardW = 166;
      const cardH = 36;
      const cardGap = 6;
      const rightReserve = Math.min(118, Math.max(18, Math.floor(plotRight * 0.14)));
      const cardLeft = Math.max(96, plotRight - cardW - rightReserve);
      const entryX = this.findEntryX(pos.entryTime, plotRight, cardLeft);

      // Subtle shaded R:R zones between entryX and cardLeft
      const zoneW = Math.max(0, cardLeft - entryX);
      const topTargetY = tp2Y !== null ? tp2Y : (singleTpY !== null ? singleTpY : tp1Y);
      if (zoneW > 4) {
        if (topTargetY !== null) {
          const topP = Math.min(entryY, topTargetY);
          const hP = Math.abs(entryY - topTargetY);
          ctx.fillStyle = 'rgba(16, 185, 129, 0.06)';
          ctx.fillRect(entryX, topP, zoneW, hP);
        }
        if (slY !== null && !pos.isBreakeven && !pos.stage1Taken) {
          const topR = Math.min(entryY, slY);
          const hR = Math.abs(entryY - slY);
          ctx.fillStyle = 'rgba(239, 68, 68, 0.06)';
          ctx.fillRect(entryX, topR, zoneW, hR);
        }
      }

      // Build live uPnL label
      const upnl = Number(pos.unrealizedPnl);
      const upnlText = isFinite(upnl)
        ? ` (${upnl >= 0 ? '+' : '-'}$${Math.abs(upnl).toFixed(2)})`
        : '';

      const slIsProtected = Boolean(pos.isBreakeven || pos.stage1Taken);
      const slLabel = pos.stage1Taken
        ? 'Trailing SL'
        : (pos.isBreakeven ? 'Hòa vốn (BE)' : 'Cắt lỗ sau khi vào');

      const tp1Label = pos.stage1Taken ? '✓ Đã chốt 50% (+1.5R)' : 'Chốt lời 1 (+1.5R)';

      const rawCards = [];
      if (isMultiStage) {
        if (tp2Y !== null) {
          rawCards.push({
            key: 'tp2',
            label: 'Chốt lời 2 (+4.5R)',
            price: tp2,
            priceY: tp2Y,
            border: '#10b981',
            bg: 'rgba(6, 38, 30, 0.86)',
            labelColor: '#6ee7b7',
            lineColor: 'rgba(16, 185, 129, 0.72)',
            priceColor: '#ecfdf5',
          });
        }
        if (tp1Y !== null) {
          rawCards.push({
            key: 'tp1',
            label: tp1Label,
            price: tp1,
            priceY: tp1Y,
            border: '#34d399',
            bg: 'rgba(6, 44, 36, 0.86)',
            labelColor: '#a7f3d0',
            lineColor: 'rgba(52, 211, 153, 0.70)',
            priceColor: '#ecfdf5',
          });
        }
      } else if (singleTpY !== null) {
        rawCards.push({
          key: 'tp',
          label: 'Chốt lời (TP)',
          price: singleTp,
          priceY: singleTpY,
          border: '#10b981',
          bg: 'rgba(6, 38, 30, 0.86)',
          labelColor: '#6ee7b7',
          lineColor: 'rgba(16, 185, 129, 0.72)',
          priceColor: '#ecfdf5',
        });
      }
      rawCards.push({
        key: 'entry',
        label: `Vào lệnh ${isLong ? 'LONG' : 'SHORT'}${upnlText}`,
        price: entry,
        priceY: entryY,
        border: isLong ? '#38bdf8' : '#fb7185',
        bg: 'rgba(15, 23, 42, 0.90)',
        labelColor: isLong ? '#7dd3fc' : '#fda4af',
        lineColor: isLong ? 'rgba(56, 189, 248, 0.78)' : 'rgba(251, 113, 133, 0.78)',
        priceColor: '#ffffff',
      });
      if (slY !== null) {
        rawCards.push({
          key: 'sl',
          label: isMultiStage ? slLabel : 'Cắt lỗ (SL)',
          price: sl,
          priceY: slY,
          border: slIsProtected ? '#fbbf24' : '#f87171',
          bg: slIsProtected ? 'rgba(46, 34, 8, 0.88)' : 'rgba(45, 16, 22, 0.88)',
          labelColor: slIsProtected ? '#fde68a' : '#fca5a5',
          lineColor: slIsProtected ? 'rgba(251, 191, 36, 0.76)' : 'rgba(248, 113, 113, 0.76)',
          priceColor: '#fff5f5',
        });
      }
      if (!isMultiStage && singleTpY === null && slY === null) {
        rawCards.push({
          key: 'noTpSl',
          isNote: true,
          noLine: true,
          label: 'Chưa đặt TP / SL',
          subtext: 'Chưa có lệnh trên sàn',
          priceY: entryY + cardH,
          border: '#64748b',
          bg: 'rgba(15, 23, 42, 0.82)',
          labelColor: '#cbd5e1',
          priceColor: '#94a3b8',
        });
      }

      // Sort top-to-bottom by exact price coordinate
      rawCards.sort((a, b) => a.priceY - b.priceY);

      // 2-pass collision-avoidance solver so stacked callouts never overlap
      let minY = plotTop + 4;
      const maxBottomY = plotBottom - 4;
      const totalCardsHeight = rawCards.length * cardH + Math.max(0, rawCards.length - 1) * cardGap;
      if (this.cachedHudRect) {
        const { left: hudLeft, right: hudRight, bottom: hudBottom } = this.cachedHudRect;
        if (hudLeft < cardLeft + cardW && hudRight > cardLeft && (hudBottom + 10 + totalCardsHeight <= maxBottomY)) {
          minY = Math.max(minY, hudBottom + 10);
        }
      }
      rawCards.forEach(card => {
        card.top = card.priceY - cardH / 2;
      });
      // Pass 1: push overlapping cards downward
      for (let i = 0; i < rawCards.length; i++) {
        if (i === 0) {
          if (rawCards[i].top < minY) rawCards[i].top = minY;
        } else {
          const prevBottom = rawCards[i - 1].top + cardH + cardGap;
          if (rawCards[i].top < prevBottom) rawCards[i].top = prevBottom;
        }
      }
      // Pass 2: clamp bottom & push overlapping cards upward if needed
      for (let i = rawCards.length - 1; i >= 0; i--) {
        if (i === rawCards.length - 1) {
          if (rawCards[i].top + cardH > maxBottomY) rawCards[i].top = maxBottomY - cardH;
        } else {
          const nextMaxTop = rawCards[i + 1].top - cardH - cardGap;
          if (rawCards[i].top > nextMaxTop) rawCards[i].top = nextMaxTop;
        }
        if (rawCards[i].top < minY) rawCards[i].top = minY;
      }

      // Draw dashed horizontal price levels & elbow connectors to each card
      rawCards.forEach(card => {
        if (card.noLine) return;
        const clampedLineY = Math.max(plotTop + 2, Math.min(plotBottom - 2, card.priceY));
        const cardMidY = card.top + cardH / 2;
        const elbowX = Math.max(entryX + 8, cardLeft - 14);

        ctx.save();
        ctx.strokeStyle = card.lineColor;
        ctx.lineWidth = 1.1;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(entryX, clampedLineY);
        ctx.lineTo(elbowX, clampedLineY);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(elbowX, clampedLineY);
        ctx.lineTo(cardLeft - 5, cardMidY);
        ctx.lineTo(cardLeft, cardMidY);
        ctx.stroke();

        // Small node dot on card entry edge
        ctx.fillStyle = card.border;
        ctx.beginPath();
        ctx.arc(cardLeft, cardMidY, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      // Draw entry anchor beacon & pill at (entryX, entryY)
      const clampedEntryY = Math.max(plotTop + 12, Math.min(plotBottom - 12, entryY));
      ctx.save();
      ctx.fillStyle = isLong ? 'rgba(16, 185, 129, 0.25)' : 'rgba(244, 63, 94, 0.25)';
      ctx.beginPath();
      ctx.arc(entryX, clampedEntryY, 8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = isLong ? '#10b981' : '#f43f5e';
      ctx.beginPath();
      ctx.arc(entryX, clampedEntryY, 3.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(entryX, clampedEntryY, 1.5, 0, Math.PI * 2);
      ctx.fill();

      const levText = pos.leverage ? ` ${pos.leverage}x` : '';
      const pillText = `${isLong ? '▲ LONG' : '▼ SHORT'}${levText}`;
      ctx.font = '600 10px Inter, -apple-system, sans-serif';
      const pillW = Math.ceil(ctx.measureText(pillText).width) + 12;
      const pillH = 18;
      const pillX = Math.max(4, Math.min(plotRight - pillW - 4, entryX - pillW / 2));
      const pillY = isLong ? clampedEntryY + 11 : clampedEntryY - 11 - pillH;

      roundRect(ctx, pillX, pillY, pillW, pillH, 4);
      ctx.fillStyle = isLong ? 'rgba(6, 78, 59, 0.94)' : 'rgba(136, 19, 55, 0.94)';
      ctx.fill();
      ctx.strokeStyle = isLong ? '#34d399' : '#fb7185';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.fillText(pillText, pillX + pillW / 2, pillY + pillH / 2 + 0.5);
      ctx.restore();

      // Render stacked glass callout cards on the right side
      rawCards.forEach(card => {
        ctx.save();
        roundRect(ctx, cardLeft, card.top, cardW, cardH, 6);
        ctx.fillStyle = card.bg;
        ctx.fill();
        ctx.strokeStyle = card.border;
        ctx.lineWidth = 1;
        ctx.stroke();

        // Top subtle inner highlight
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.beginPath();
        ctx.moveTo(cardLeft + 6, card.top + 1);
        ctx.lineTo(cardLeft + cardW - 6, card.top + 1);
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.font = '600 9.5px Inter, -apple-system, sans-serif';
        ctx.fillStyle = card.labelColor;
        ctx.fillText(card.label, cardLeft + 9, card.top + 6, cardW - 16);

        if (card.isNote) {
          ctx.font = '600 10.5px Inter, -apple-system, sans-serif';
          ctx.fillStyle = card.priceColor;
          ctx.fillText(card.subtext || '', cardLeft + 9, card.top + 19, cardW - 16);
        } else {
          ctx.font = '700 11.5px Inter, -apple-system, monospace';
          ctx.fillStyle = card.priceColor;
          ctx.fillText('$' + formatPrice(card.price), cardLeft + 9, card.top + 19, cardW - 16);
        }
        ctx.restore();
      });
    }
  }

  window.chartScannerOverlay = new ChartScannerOverlay();
})(window);

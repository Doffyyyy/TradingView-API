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

  class ChartScannerOverlay {
    constructor() {
      this.chart = null;
      this.candleSeries = null;
      this.container = null;
      this.canvas = null;
      this.ctx = null;
      this.currentSymbol = '';
      this.candles = [];
      this.positions = [];
      this.positionBuckets = { paper: [], live: [], vario: [] };
      this.pollTimer = null;
      this.scannerEnabled = true;
      this.rafId = null;
      this.startTime = performance.now();
      this.dpr = window.devicePixelRatio || 1;
      this.reducedMotion = false;
      this._boundRangeChange = () => this.drawNow();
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

      this.startLoop();
    }

    rebuildPositions() {
      const merged = [];
      const seenCoins = new Set();

      const normalize = (p) => {
        if (!p) return null;
        const coin = cleanCoin(p.symbol || p.coin);
        if (!coin) return null;
        const entryPrice = Number(p.entryPrice ?? p.entry_price ?? p.avgEntryPrice);
        if (!isFinite(entryPrice) || entryPrice <= 0) return null;
        const rawSize = Number(p.size ?? p.szi ?? 0);
        const side = p.side || (rawSize >= 0 ? 'LONG' : 'SHORT');
        const stopLoss = Number(p.stopLoss ?? p.sl ?? 0);
        const takeProfit = Number(p.takeProfit ?? p.tp ?? 0);
        return {
          ...p,
          entryPrice,
          side,
          stopLoss: isFinite(stopLoss) ? stopLoss : 0,
          takeProfit: isFinite(takeProfit) ? takeProfit : 0,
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
      this.dpr = window.devicePixelRatio || 1;
      this.canvas.width = Math.floor(w * this.dpr);
      this.canvas.height = Math.floor(h * this.dpr);
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = h + 'px';
      if (this.ctx) {
        this.ctx.setTransform(1, 0, 0, 1, 0, 0);
        this.ctx.scale(this.dpr, this.dpr);
      }
      this.drawNow();
    }

    setSymbol(sym) {
      if (!sym) return;
      this.currentSymbol = sym;
      this.drawNow();
    }

    setCandles(candles) {
      if (Array.isArray(candles)) {
        this.candles = candles;
        this.drawNow();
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
      this.drawNow();
    }

    toggleScanner() {
      this.scannerEnabled = !this.scannerEnabled;
      this.drawNow();
      return this.scannerEnabled;
    }

    startLoop() {
      if (this.rafId !== null) cancelAnimationFrame(this.rafId);
      const step = (now) => {
        if (!document.hidden && this.scannerEnabled && !this.reducedMotion) {
          this.draw(now);
        }
        this.rafId = requestAnimationFrame(step);
      };
      this.rafId = requestAnimationFrame(step);
      this.drawNow();
    }

    drawNow() {
      this.draw(performance.now());
    }

    draw(now) {
      if (!this.ctx || !this.canvas || !this.container || !this.chart || !this.candleSeries) return;
      const width = this.container.clientWidth;
      const height = this.container.clientHeight;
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

      // Layer A: Radar Scanner Sweep Beam
      if (this.scannerEnabled && !this.reducedMotion) {
        this.drawScannerSweep(ctx, plotTop, plotBottom, plotRight, now);
      }

      // Layer B: Live Candle Vertical Beacon
      this.drawLiveCandleBeacon(ctx, plotTop, plotBottom, plotRight, now);

      // Layer C: Active Position R:R Zones, Entry Anchor & Stacked Callout Cards
      this.drawActivePositionMarkers(ctx, plotTop, plotBottom, plotRight);

      ctx.restore();
    }

    drawScannerSweep(ctx, plotTop, plotBottom, plotRight, now) {
      const cycleMs = 5500;
      const sweepMs = 4700;
      const elapsed = (now - this.startTime) % cycleMs;
      const progress = Math.min(1, elapsed / sweepMs);
      const alphaScale = elapsed > sweepMs
        ? Math.max(0, 1 - (elapsed - sweepMs) / (cycleMs - sweepMs))
        : 1;

      const beamWidth = 76;
      const headX = progress * (plotRight - 10);
      const tailX = headX - beamWidth;

      const grad = ctx.createLinearGradient(tailX, 0, headX, 0);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      grad.addColorStop(0.55, `rgba(34, 211, 238, ${(0.07 * alphaScale).toFixed(3)})`);
      grad.addColorStop(1, `rgba(56, 189, 248, ${(0.20 * alphaScale).toFixed(3)})`);

      ctx.fillStyle = grad;
      ctx.fillRect(Math.max(0, tailX), plotTop, Math.min(beamWidth, headX), plotBottom - plotTop);

      // Crisp 1px leading edge hairline
      ctx.strokeStyle = `rgba(103, 232, 249, ${(0.68 * alphaScale).toFixed(3)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(headX, plotTop + 2);
      ctx.lineTo(headX, plotBottom - 2);
      ctx.stroke();

      // Precision top & bottom corner brackets
      const arm = 8;
      ctx.strokeStyle = `rgba(125, 211, 252, ${(0.85 * alphaScale).toFixed(3)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(headX - arm, plotTop + 2);
      ctx.lineTo(headX, plotTop + 2);
      ctx.lineTo(headX, plotTop + 2 + arm);
      ctx.moveTo(headX - arm, plotBottom - 2);
      ctx.lineTo(headX, plotBottom - 2);
      ctx.lineTo(headX, plotBottom - 2 - arm);
      ctx.stroke();
    }

    drawLiveCandleBeacon(ctx, plotTop, plotBottom, plotRight, now) {
      if (!this.candles || this.candles.length === 0) return;
      const last = this.candles[this.candles.length - 1];
      if (!last || !last.time || !isFinite(last.close)) return;

      let x = null;
      let y = null;
      try {
        x = this.chart.timeScale().timeToCoordinate(last.time);
        y = this.candleSeries.priceToCoordinate(last.close);
      } catch (e) {
        return;
      }
      if (x === null || y === null || !isFinite(x) || !isFinite(y)) return;
      if (x < 0 || x > plotRight) return;

      const isBull = Number(last.close) >= Number(last.open);
      const rgb = isBull ? '16, 185, 129' : '239, 68, 68';
      const pulse = this.reducedMotion ? 0.5 : (0.5 + 0.5 * Math.sin(now * 0.0045));

      // Vertical soft glow column
      const glowW = 16;
      const hGrad = ctx.createLinearGradient(x - glowW, 0, x + glowW, 0);
      hGrad.addColorStop(0, `rgba(${rgb}, 0)`);
      hGrad.addColorStop(0.5, `rgba(${rgb}, 0.18)`);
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

      // Breathing pulse halo & crisp white-core dot
      if (y >= plotTop && y <= plotBottom) {
        const haloR = 7 + pulse * 6;
        const rad = ctx.createRadialGradient(x, y, 1, x, y, haloR);
        rad.addColorStop(0, `rgba(${rgb}, 0.55)`);
        rad.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = rad;
        ctx.beginPath();
        ctx.arc(x, y, haloR, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(${rgb}, 0.95)`;
        ctx.beginPath();
        ctx.arc(x, y, 4.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(x, y, 2.2, 0, Math.PI * 2);
        ctx.fill();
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

      const hasExplicitLevels = sl > 0 || Number(pos.takeProfit) > 0 || Number(pos.initialStopDist) > 0;
      const stopDist = hasExplicitLevels
        ? (Number(pos.initialStopDist) || Math.max(entry * 0.008, Math.abs(entry - sl)))
        : 0;
      const tp1 = hasExplicitLevels ? (entry + dir * stopDist * 1.5) : 0;
      const tp2 = hasExplicitLevels ? (Number(pos.takeProfit) || (entry + dir * stopDist * 4.5)) : 0;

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
      if (entryY === null) return;

      const cardW = 166;
      const cardH = 36;
      const cardGap = 6;
      const rightReserve = Math.min(118, Math.max(18, Math.floor(plotRight * 0.14)));
      const cardLeft = Math.max(96, plotRight - cardW - rightReserve);
      const entryX = this.findEntryX(pos.entryTime, plotRight, cardLeft);

      // Subtle shaded R:R zones between entryX and cardLeft
      const zoneW = Math.max(0, cardLeft - entryX);
      if (zoneW > 4) {
        if (tp2Y !== null) {
          const topP = Math.min(entryY, tp2Y);
          const hP = Math.abs(entryY - tp2Y);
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
          label: slLabel,
          price: sl,
          priceY: slY,
          border: slIsProtected ? '#fbbf24' : '#f87171',
          bg: slIsProtected ? 'rgba(46, 34, 8, 0.88)' : 'rgba(45, 16, 22, 0.88)',
          labelColor: slIsProtected ? '#fde68a' : '#fca5a5',
          lineColor: slIsProtected ? 'rgba(251, 191, 36, 0.76)' : 'rgba(248, 113, 113, 0.76)',
          priceColor: '#fff5f5',
        });
      }

      // Sort top-to-bottom by exact price coordinate
      rawCards.sort((a, b) => a.priceY - b.priceY);

      // 2-pass collision-avoidance solver so stacked callouts never overlap
      let minY = plotTop + 4;
      const maxBottomY = plotBottom - 4;
      const totalCardsHeight = rawCards.length * cardH + Math.max(0, rawCards.length - 1) * cardGap;
      try {
        const hudEl = document.getElementById('indicators-hud-stack');
        if (hudEl && this.container) {
          const hudRect = hudEl.getBoundingClientRect();
          if (hudRect.width > 0 && hudRect.height > 0) {
            const contRect = this.container.getBoundingClientRect();
            const hudLeft = hudRect.left - contRect.left;
            const hudRight = hudRect.right - contRect.left;
            const hudBottom = hudRect.bottom - contRect.top;
            if (hudLeft < cardLeft + cardW && hudRight > cardLeft && (hudBottom + 10 + totalCardsHeight <= maxBottomY)) {
              minY = Math.max(minY, hudBottom + 10);
            }
          }
        }
      } catch (e) {}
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

        ctx.font = '700 11.5px Inter, -apple-system, monospace';
        ctx.fillStyle = card.priceColor;
        ctx.fillText('$' + formatPrice(card.price), cardLeft + 9, card.top + 19, cardW - 16);
        ctx.restore();
      });
    }
  }

  window.chartScannerOverlay = new ChartScannerOverlay();
})(window);

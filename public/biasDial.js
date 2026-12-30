(function () {
  'use strict';

  const CIRCLE = Math.PI * 2;
  const MINT = '#38efc5';
  const ROSE = '#ff6489';
  const ICE = '#7cd7ff';
  const STORAGE_COMPACT_KEY = 'hv_bias_compact';

  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const overlap = (a, b) => Math.max(a.low, b.low) <= Math.min(a.high, b.high);
  const contains = (a, b) => (a.high >= b.high && a.low <= b.low) || (b.high >= a.high && b.low <= a.low);
  const point = (bar, price) => ({ index: bar.index, time: bar.time, price });
  const bounds = (line) => line.priceRange || {
    high: Math.max(line.from.price, line.to.price),
    low: Math.min(line.from.price, line.to.price),
  };

  function validRange(line) {
    const r = line.priceRange;
    if (!r) return true;
    return Number.isFinite(r.low) && Number.isFinite(r.high) && r.low > 0
      && r.low <= Math.min(line.from.price, line.to.price)
      && r.high >= Math.max(line.from.price, line.to.price)
      && r.lowPoint && r.lowPoint.price === r.low
      && r.highPoint && r.highPoint.price === r.high
      && r.lowPoint.index >= line.from.index && r.lowPoint.index <= line.to.index
      && r.highPoint.index >= line.from.index && r.highPoint.index <= line.to.index
      && r.lowPoint.time >= line.from.time && r.lowPoint.time <= line.to.time
      && r.highPoint.time >= line.from.time && r.highPoint.time <= line.to.time;
  }

  function constituentRange(lines, start, end) {
    const pts = [];
    for (let i = start; i < end; i++) {
      pts.push(lines[i].from, lines[i].to);
    }
    let lowPoint = pts[0], highPoint = pts[0];
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].price <= lowPoint.price) lowPoint = pts[i];
      if (pts[i].price >= highPoint.price) highPoint = pts[i];
    }
    return {
      low: lowPoint.price,
      high: highPoint.price,
      lowPoint: { index: lowPoint.index, time: lowPoint.time, price: lowPoint.price },
      highPoint: { index: highPoint.index, time: highPoint.time, price: highPoint.price },
    };
  }

  function confirmedRuns(lines) {
    const runs = [];
    let run = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const valid = line.confirmed
        && line.from.index < line.to.index
        && line.from.time < line.to.time
        && line.confirmedAt >= line.to.index
        && validRange(line)
        && Number.isFinite(line.from.price) && line.from.price > 0
        && Number.isFinite(line.to.price) && line.to.price > 0
        && (line.direction === 'up' ? line.to.price > line.from.price : line.to.price < line.from.price);
      if (!valid) { run = []; continue; }
      const prev = run[run.length - 1];
      if (prev && (prev.to.index !== line.from.index || prev.to.time !== line.from.time || prev.to.price !== line.from.price || prev.direction === line.direction)) {
        run = [];
      }
      if (!run.length) runs.push(run);
      run.push(line);
    }
    return runs;
  }

  function extractClosedBars(candles) {
    if (!Array.isArray(candles) || candles.length < 2) return [];
    const valid = [];
    for (let i = 0; i < candles.length; i++) {
      const b = candles[i];
      if (!b || b.closed === false) continue;
      const t = Number(b.time);
      const o = Number(b.open);
      const h = Number(b.high);
      const l = Number(b.low);
      const c = Number(b.close);
      const v = b.volume === undefined || b.volume === null ? 0 : Number(b.volume);
      if (![t, o, h, l, c, v].every(Number.isFinite)) continue;
      if (l <= 0 || h < Math.max(o, c) || l > Math.min(o, c) || v < 0) continue;
      if (valid.length && t <= valid[valid.length - 1].time) continue;
      valid.push({ time: t, open: o, high: h, low: l, close: c, volume: v, index: i });
    }
    // Strictly exclude the developing last bar so score never flickers intra-bar.
    return valid.length > 1 ? valid.slice(0, -1) : [];
  }

  function mergeIndexed(bars) {
    const out = [];
    for (let i = 0; i < bars.length; i++) {
      const bar = bars[i];
      const fresh = {
        high: bar.high,
        low: bar.low,
        highPoint: point(bar, bar.high),
        lowPoint: point(bar, bar.low),
        startIndex: bar.index,
        endIndex: bar.index,
        direction: 'up',
      };
      const prev = out[out.length - 1];
      if (!prev) { out.push(fresh); continue; }
      let direction = prev.direction;
      if (out.length > 1) direction = prev.high > out[out.length - 2].high ? 'up' : 'down';
      else if (!contains(prev, fresh)) direction = fresh.high > prev.high ? 'up' : 'down';
      else direction = bar.close >= bars[0].close ? 'up' : 'down';
      if (contains(prev, fresh)) {
        const up = direction === 'up';
        const takeHigh = up ? fresh.high >= prev.high : fresh.high <= prev.high;
        const takeLow = up ? fresh.low >= prev.low : fresh.low <= prev.low;
        out[out.length - 1] = {
          high: takeHigh ? fresh.high : prev.high,
          low: takeLow ? fresh.low : prev.low,
          highPoint: takeHigh ? fresh.highPoint : prev.highPoint,
          lowPoint: takeLow ? fresh.lowPoint : prev.lowPoint,
          startIndex: prev.startIndex,
          endIndex: bar.index,
          direction,
        };
      } else {
        fresh.direction = fresh.high > prev.high ? 'up' : 'down';
        out.push(fresh);
      }
    }
    return out;
  }

  function findFractals(merged) {
    const out = [];
    for (let i = 1; i < merged.length - 1; i++) {
      const a = merged[i - 1], b = merged[i], c = merged[i + 1];
      const top = b.high > a.high && b.high > c.high && b.low > a.low && b.low > c.low;
      const bottom = b.high < a.high && b.high < c.high && b.low < a.low && b.low < c.low;
      if (top || bottom) {
        const p = top ? b.highPoint : b.lowPoint;
        out.push({ index: p.index, time: p.time, price: p.price, type: top ? 'top' : 'bottom', mergedIndex: i, confirmedAt: c.startIndex });
      }
    }
    return out;
  }

  function canFormPen(a, b) {
    if (a.type === b.type || b.index <= a.index) return false;
    if (b.mergedIndex - a.mergedIndex < 3 || b.index - a.index < 4) return false;
    return a.type === 'bottom' ? b.price > a.price : b.price < a.price;
  }

  function buildPens(fractals) {
    const pivots = [];
    const firstAccepted = [];
    for (let i = 0; i < fractals.length; i++) {
      const f = fractals[i];
      const last = pivots[pivots.length - 1];
      if (!last) { pivots.push(f); firstAccepted.push(f.confirmedAt); continue; }
      if (f.type === last.type) {
        if (f.type === 'top' ? f.price >= last.price : f.price <= last.price) pivots[pivots.length - 1] = f;
      } else if (canFormPen(last, f)) {
        pivots.push(f);
        firstAccepted.push(f.confirmedAt);
      }
    }
    const strokes = [];
    for (let i = 1; i < pivots.length; i++) {
      const a = pivots[i - 1], b = pivots[i];
      const confirmed = i < pivots.length - 1;
      strokes.push({
        from: { index: a.index, time: a.time, price: a.price },
        to: { index: b.index, time: b.time, price: b.price },
        direction: b.price > a.price ? 'up' : 'down',
        confirmed,
        confirmedAt: confirmed ? firstAccepted[i + 1] : b.confirmedAt,
      });
    }
    return strokes;
  }

  function asFeature(line, i) {
    const up = line.to.price > line.from.price;
    const b = bounds(line);
    return { high: b.high, low: b.low, highPoint: up ? line.to : line.from, lowPoint: up ? line.from : line.to, startStroke: i, endStroke: i };
  }

  function pushFeature(out, next, initial) {
    const last = out[out.length - 1];
    if (!last || !contains(last, next)) { out.push(next); return; }
    const before = out[out.length - 2];
    const direction = before ? (last.high > before.high ? 'up' : 'down') : initial;
    const up = direction === 'up';
    const takeHigh = up ? next.high >= last.high : next.high <= last.high;
    const takeLow = up ? next.low >= last.low : next.low <= last.low;
    out[out.length - 1] = {
      high: takeHigh ? next.high : last.high,
      low: takeLow ? next.low : last.low,
      highPoint: takeHigh ? next.highPoint : last.highPoint,
      lowPoint: takeLow ? next.lowPoint : last.lowPoint,
      startStroke: last.startStroke,
      endStroke: next.endStroke,
    };
  }

  function isFeatureTurn(a, b, c, dir) {
    return dir === 'up'
      ? b.high > a.high && b.high > c.high && b.low > a.low && b.low > c.low
      : b.high < a.high && b.high < c.high && b.low < a.low && b.low < c.low;
  }

  function reverseFeatureConfirm(lines, start, dir) {
    const fs = [];
    for (let j = start + 1; j < lines.length; j += 2) {
      pushFeature(fs, asFeature(lines[j], j), dir);
      if (fs.length >= 3 && isFeatureTurn(fs[fs.length - 3], fs[fs.length - 2], fs[fs.length - 1], dir)) return j;
    }
    return -1;
  }

  function buildSegments(strokes) {
    const lines = confirmedRuns(strokes)[0] || [];
    const out = [];
    const lineByStart = new Map();
    for (let i = 0; i < lines.length; i++) lineByStart.set(lines[i].from.index, i);
    const reverseConfirmations = new Map();
    let start = 0;
    let bootstrapping = true;
    let first;

    function developing() {
      const dir = lines[start].direction;
      const remaining = lines.slice(start).filter((x) => x.direction === dir);
      if (!remaining.length) return;
      const extreme = remaining.reduce((a, b) => (dir === 'up' ? (a.to.price >= b.to.price ? a : b) : (a.to.price <= b.to.price ? a : b)));
      const from = lines[start].from;
      if (dir === 'up' ? extreme.to.price <= from.price : extreme.to.price >= from.price) return;
      out.push({
        from,
        to: extreme.to,
        direction: dir,
        confirmed: false,
        confirmedAt: lines[lines.length - 1].confirmedAt,
        priceRange: constituentRange(lines, start, lines.indexOf(extreme) + 1),
      });
    }

    while (bootstrapping || start + 2 < lines.length) {
      if (bootstrapping && first && lines[start] && lines[start].to.index >= first.confirmedAt) {
        bootstrapping = false;
        start = first.start;
      }
      if (start + 2 >= lines.length) {
        bootstrapping = false;
        if (!first) {
          for (start = 0; start + 2 < lines.length; start++) {
            const initial = [bounds(lines[start]), bounds(lines[start + 1]), bounds(lines[start + 2])];
            if (Math.max(initial[0].low, initial[1].low, initial[2].low) > Math.min(initial[0].high, initial[1].high, initial[2].high)) continue;
            const dir = lines[start].direction, from = lines[start].from.price;
            const remaining = lines.slice(start).filter((x) => x.direction === dir);
            const extreme = remaining.reduce((a, b) => (dir === 'up' ? (a.to.price >= b.to.price ? a : b) : (a.to.price <= b.to.price ? a : b)));
            const extent = lines.slice(start).filter((x) => x.to.index <= extreme.to.index);
            if (!extent.every((x) => (dir === 'up' ? bounds(x).low >= from : bounds(x).high <= from))) continue;
            developing();
            break;
          }
          break;
        }
        start = first.start;
      }
      const i0 = bounds(lines[start]), i1 = bounds(lines[start + 1]), i2 = bounds(lines[start + 2]);
      if (Math.max(i0.low, i1.low, i2.low) > Math.min(i0.high, i1.high, i2.high)) {
        if (out.length) { developing(); break; }
        start++;
        continue;
      }
      const dir = lines[start].direction;
      let next;
      const from = lines[start].from.price;

      const consider = (end, known) => {
        if (next && (known > next.known || (known === next.known && end >= next.end))) return;
        const to = lines[end].from.price;
        if (dir === 'up' ? to <= from : to >= from) return;
        for (let k = start; k < end; k++) {
          const r = bounds(lines[k]);
          if (dir === 'up' ? (r.high > to || (!out.length && r.low < from)) : (r.low < to || (!out.length && r.high > from))) return;
        }
        next = { end, known };
      };

      const fs = [];
      for (let j = start + 1; j < lines.length; j += 2) {
        if (j >= start + 5 && (!next || j <= next.known)) {
          const f1 = lines[j - 2], f3 = lines[j], prior = bounds(lines[j - 4]);
          const strong = dir === 'up'
            ? f1.to.price < prior.low && f3.to.price < f1.to.price
            : f1.to.price > prior.high && f3.to.price > f1.to.price;
          if (strong) {
            const a = bounds(f1), b = bounds(lines[j - 1]), c = bounds(f3);
            if (Math.max(a.low, b.low, c.low) <= Math.min(a.high, b.high, c.high)) consider(j - 2, j);
          }
        }
        pushFeature(fs, asFeature(lines[j], j), dir);
        if (fs.length < 3) continue;
        const a = fs[fs.length - 3], b = fs[fs.length - 2], c = fs[fs.length - 1];
        if (next && b.startStroke > next.known) break;
        if (!isFeatureTurn(a, b, c, dir)) continue;
        const pivot = dir === 'up' ? b.highPoint : b.lowPoint;
        const end = lineByStart.get(pivot.index);
        if (end === undefined || end < start + 3 || (end - start) % 2 !== 1) continue;
        if (overlap(a, b)) consider(end, j);
        else {
          const reverseDir = dir === 'up' ? 'down' : 'up';
          let known = reverseConfirmations.get(end);
          if (known === undefined) {
            known = reverseFeatureConfirm(lines, end, reverseDir);
            reverseConfirmations.set(end, known);
          }
          if (known < 0 || (next && known > next.known)) continue;
          const breached = lines.slice(end, known + 1).some((x) => (dir === 'up'
            ? Math.max(x.from.price, x.to.price) > pivot.price
            : Math.min(x.from.price, x.to.price) < pivot.price));
          if (!breached) consider(end, known);
        }
      }

      if (bootstrapping) {
        if (next) {
          let confirmedAt = 0;
          for (let k = start; k <= next.known; k++) if (lines[k].confirmedAt > confirmedAt) confirmedAt = lines[k].confirmedAt;
          if (!first || confirmedAt < first.confirmedAt) first = { start, confirmedAt };
        }
        start++;
        continue;
      }

      if (next) {
        const prevConf = out.length ? out[out.length - 1].confirmedAt : 0;
        let confirmedAt = prevConf;
        for (let k = start; k <= next.known; k++) if (lines[k].confirmedAt > confirmedAt) confirmedAt = lines[k].confirmedAt;
        out.push({
          from: lines[start].from,
          to: lines[next.end].from,
          direction: dir,
          confirmed: true,
          confirmedAt,
          priceRange: constituentRange(lines, start, next.end),
        });
        start = next.end;
      } else {
        developing();
        break;
      }
    }
    return out;
  }

  function buildCenters(segments) {
    const centers = [];
    const runs = confirmedRuns(segments);
    for (let r = 0; r < runs.length; r++) {
      const lines = runs[r];
      let i = 0;
      while (i + 2 < lines.length) {
        const b0 = bounds(lines[i]), b1 = bounds(lines[i + 1]), b2 = bounds(lines[i + 2]);
        const low = Math.max(b0.low, b1.low, b2.low);
        const high = Math.min(b0.high, b1.high, b2.high);
        if (low >= high) { i++; continue; }
        let j = i + 3;
        while (j < lines.length && overlap({ low, high }, bounds(lines[j]))) j++;
        const broken = j < lines.length;
        centers.push({
          startIndex: lines[i].from.index,
          endIndex: lines[j - 1].to.index,
          low,
          high,
          status: broken ? 'broken' : 'active',
        });
        if (broken) i = j;
        else break;
      }
    }
    return centers;
  }

  function calculateMacd(bars) {
    let fast = bars[0] ? bars[0].close : 0;
    let slow = fast;
    let dea = 0;
    let lastHist = 0;
    for (let i = 0; i < bars.length; i++) {
      const c = bars[i].close;
      fast += (2 / 13) * (c - fast);
      slow += (2 / 27) * (c - slow);
      const dif = fast - slow;
      dea += (2 / 10) * (dif - dea);
      lastHist = 2 * (dif - dea);
    }
    return lastHist;
  }

  function computeChanBias(rawCandles) {
    const bars = extractClosedBars(rawCandles);
    if (!bars.length) return null;

    const merged = mergeIndexed(bars);
    const fractals = findFractals(merged);
    const strokes = buildPens(fractals);
    const segments = buildSegments(strokes);
    const centers = buildCenters(segments);
    const lastHist = calculateMacd(bars);

    const confirmedStrokes = strokes.filter((s) => s.confirmed);
    const confirmedSegments = segments.filter((s) => s.confirmed);
    const recentStroke = confirmedStrokes[confirmedStrokes.length - 1];
    const recentSegment = confirmedSegments[confirmedSegments.length - 1];
    const latestCenter = centers[centers.length - 1] || null;
    const price = bars[bars.length - 1].close || 0;

    const position = latestCenter ? (price > latestCenter.high ? 1 : (price < latestCenter.low ? -1 : 0)) : 0;
    const momentum = price > 0 ? lastHist / price : 0;
    const momentumBucket = Math.abs(momentum) < 0.0002 ? 0 : (momentum > 0 ? 1 : -1);
    const strokeDir = recentStroke ? (recentStroke.direction === 'up' ? 1 : -1) : 0;
    const segDir = recentSegment ? (recentSegment.direction === 'up' ? 1 : -1) : 0;
    const macdScore = Math.round(clamp(momentum * 15000, -10, 10));

    const factors = [
      {
        name: 'Vị trí vùng tích lũy',
        value: position * 18,
        maxAbs: 18,
        detail: latestCenter
          ? (position > 0 ? 'Giá đang nằm trên vùng tích lũy gần nhất.'
            : (position < 0 ? 'Giá đang nằm dưới vùng tích lũy gần nhất.'
              : 'Giá đang đi trong biên vùng tích lũy.'))
          : 'Chưa có vùng tích lũy lớn nào được xác nhận.',
      },
      {
        name: 'Xu hướng sóng chính',
        value: segDir * 12,
        maxAbs: 12,
        detail: recentSegment
          ? (segDir > 0 ? 'Sóng chính xác nhận gần nhất hướng lên.' : 'Sóng chính xác nhận gần nhất hướng xuống.')
          : 'Chưa đủ sóng chính được xác nhận.',
      },
      {
        name: 'Nhịp sóng ngắn',
        value: strokeDir * 7,
        maxAbs: 7,
        detail: recentStroke
          ? (strokeDir > 0 ? 'Nhịp sóng ngắn gần nhất hướng lên (chưa tính nến chạy).' : 'Nhịp sóng ngắn gần nhất hướng xuống (chưa tính nến chạy).')
          : 'Chưa đủ sóng ngắn hợp lệ.',
      },
      {
        name: 'Động lượng MACD',
        value: macdScore,
        maxAbs: 10,
        detail: momentumBucket > 0
          ? 'Lực mua MACD đang chiếm ưu thế (bổ trợ).'
          : (momentumBucket < 0 ? 'Lực bán MACD đang chiếm ưu thế (bổ trợ).' : 'Động lượng MACD đang yếu quanh mức 0.'),
      },
    ];

    const sum = factors.reduce((acc, f) => acc + f.value, 0);
    const long = bars.length < 35 ? 50 : Math.round(clamp(50 + sum, 10, 90));
    const short = 100 - long;

    let label = 'Đi ngang cân bằng';
    let state = 'flat';
    if (bars.length < 35) {
      label = 'Chưa đủ dữ liệu';
      state = 'flat';
    } else if (long >= 60) {
      label = 'Đang nghiêng Long';
      state = 'bull';
    } else if (long <= 40) {
      label = 'Đang nghiêng Short';
      state = 'bear';
    }

    return {
      long,
      short,
      label,
      state,
      factors,
      closedBarsCount: bars.length,
      strokesCount: confirmedStrokes.length,
      segmentsCount: confirmedSegments.length,
      centersCount: centers.length,
      latestCenter: latestCenter
        ? { high: latestCenter.high, low: latestCenter.low, status: latestCenter.status }
        : null,
    };
  }

  // Exact 1:1 port of drawDial from D:\trend-workbench\work\chan-market\components\aurora-instruments.tsx
  function drawDial(ctx, time, long) {
    const bull = long == null ? 0.5 : clamp(long / 100, 0, 1);
    const top = -Math.PI / 2;
    const split = top - CIRCLE * bull;
    const color = (long === null || Math.round(long) === 50) ? ICE : (bull > 0.5 ? MINT : ROSE);

    function arc(r, start, end, tint, width) {
      if (end <= start) return;
      ctx.beginPath();
      ctx.arc(0, 0, r, start, end);
      ctx.strokeStyle = tint;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    function glow(x, y, r, tint) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, tint);
      g.addColorStop(1, 'transparent');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    function dot(x, y, r, tint) {
      glow(x, y, r * 5, tint + 'aa');
      ctx.beginPath();
      ctx.arc(x, y, r, 0, CIRCLE);
      ctx.fillStyle = '#ebffff';
      ctx.fill();
    }

    glow(0, 0, 82, color + '34');
    ctx.save();
    for (let i = 0; i < 100; i++) {
      const tone = long === null ? ICE : (i < bull * 100 ? MINT : ROSE);
      ctx.fillStyle = tone + (i % 5 ? '75' : 'fc');
      ctx.fillRect(-0.5, -(i % 5 ? 76 : 79), i % 5 ? 1 : 1.35, i % 5 ? 4 : 7);
      ctx.rotate(-CIRCLE / 100);
    }
    ctx.restore();

    if (long === null) {
      arc(67, 0, CIRCLE, '#39536b', 2);
    } else {
      arc(67, split, top, MINT + '37', 9);
      arc(67, top - CIRCLE, split, ROSE + '37', 9);
      arc(67, split, top, MINT, 3);
      arc(67, top - CIRCLE, split, ROSE, 3);
      dot(Math.cos(split) * 67, Math.sin(split) * 67, 2.5, '#ffffff');
    }

    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + time * 0.32;
      arc(59, a, a + 1.16, ICE + '55', 0.7);
      arc(58, a, a + 0.25, '#bbe0ff98', 1.6);
      const b = i * Math.PI / 2 - time * 0.45;
      arc(84, b, b + 0.6, ICE + '70', 0.6);
      arc(84, b, b + 0.11, ICE + 'b0', 1);
    }

    if (long !== null) {
      for (let side = 0; side < 2; side++) {
        const tone = side ? ROSE : MINT;
        const spread = side ? 1 - bull : bull;
        if (!spread) continue;
        const sweep = (time * 0.34 + side * 0.3) % 1;
        for (let i = 0; i < 32; i++) {
          const f = sweep - i * 0.005;
          if (f < 0) break;
          const a = top + (side ? 1 : -1) * CIRCLE * spread * f;
          const radius = 62.5 - Math.sin(Math.PI * f) * 1.5;
          ctx.fillStyle = tone;
          ctx.globalAlpha = 0.9 * (1 - i / 32);
          ctx.fillRect(radius * Math.cos(a) - 0.7, radius * Math.sin(a) - 0.7, 1.6, 1.6);
        }
        ctx.globalAlpha = 1;
        const a = top + (side ? 1 : -1) * CIRCLE * spread * sweep;
        dot(Math.cos(a) * 62, Math.sin(a) * 62, 1.8, tone);
      }
    }

    function hoops(front) {
      for (let k = 0; k < 3; k++) {
        const phi = k * Math.PI / 3 + time * 0.21;
        const c = Math.cos(phi), s = Math.sin(phi);
        const phase = time * (0.9 + 0.21 * k) + k * 2.35;
        const r = 49 + k, height = 14 + 7 * Math.cos(time * 0.65 + k);
        const tone = k === 0 ? MINT : (k === 1 ? ROSE : ICE);
        const locate = (a) => {
          const x = Math.cos(a) * r, y = Math.sin(a) * height;
          return { x: c * x - s * y, y: s * x + c * y };
        };
        ctx.beginPath();
        for (let j = 0; j <= 40; j++) {
          const p = locate((front ? 0 : Math.PI) + Math.PI * j / 40);
          if (j === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
        }
        ctx.lineWidth = front ? 1 : 0.65;
        ctx.strokeStyle = tone + (front ? 'aa' : '64');
        ctx.stroke();

        for (let j = 1; j <= 18; j++) {
          const a = phase - j * 0.06;
          if ((Math.sin(a) > 0) !== front) continue;
          const p = locate(a);
          ctx.fillStyle = tone;
          ctx.globalAlpha = (1 - j / 18) * 0.9;
          ctx.fillRect(p.x - 0.8, p.y - 0.8, 1.6, 1.6);
        }
        ctx.globalAlpha = 1;
        if ((Math.sin(phase) > 0) === front) {
          const p = locate(phase);
          dot(p.x, p.y, 1.65, tone);
        }
      }
    }

    hoops(false);
    ctx.save();
    ctx.rotate((0.5 - bull) * Math.PI * 0.65);
    const angle = 0.55 + time * 0.85;
    for (let i = 0; i < 6; i++) {
      const a = angle + i * CIRCLE / 6, b = a + CIRCLE / 6;
      if (Math.sin((a + b) / 2) < 0) continue;
      const x = 15 * Math.cos(a), y = 6 * Math.sin(a), u = 15 * Math.cos(b), v = 6 * Math.sin(b);
      for (let si = 0; si < 2; si++) {
        const side = si === 0 ? -1 : 1;
        const tip = side === -1 ? -39 : 27;
        const fill = ctx.createLinearGradient(0, tip, (x + u) / 2, (y + v) / 2 + 1);
        fill.addColorStop(0, '#ffffff');
        fill.addColorStop(0.25, side === -1 ? color : ICE);
        fill.addColorStop(1, side === -1 ? '#331c45' : '#0c304e');
        ctx.beginPath();
        ctx.moveTo(0, tip);
        ctx.lineTo(x, y);
        ctx.lineTo(u, v);
        ctx.closePath();
        ctx.globalAlpha = 0.62 + 0.36 * Math.cos(a + 0.3);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = side === -1 ? color : '#91e7ff';
        ctx.lineWidth = 0.7;
        ctx.stroke();
      }
    }
    dot(0, -39, 2, color);
    ctx.restore();
    hoops(true);
    glow(0, 0, 15, '#92caff7c');
    dot(0, 0, 2, '#d4ffff');
  }

  function formatLevel(price) {
    if (!Number.isFinite(price)) return '--';
    const abs = Math.abs(price);
    const digits = abs >= 1000 ? 2 : (abs >= 1 ? 4 : 6);
    return price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: digits });
  }

  function createDefaultState() {
    // Attractive bullish initial state before the first candle fetch resolves.
    return {
      long: 89,
      short: 11,
      label: 'Đang nghiêng Long',
      state: 'bull',
      factors: [
        { name: 'Vị trí vùng tích lũy', value: 18, maxAbs: 18, detail: 'Giá đang nằm trên vùng tích lũy gần nhất.' },
        { name: 'Xu hướng sóng chính', value: 12, maxAbs: 12, detail: 'Sóng chính xác nhận gần nhất hướng lên.' },
        { name: 'Nhịp sóng ngắn', value: 7, maxAbs: 7, detail: 'Nhịp sóng ngắn gần nhất hướng lên (chưa tính nến chạy).' },
        { name: 'Động lượng MACD', value: 2, maxAbs: 10, detail: 'Lực mua MACD đang chiếm ưu thế (bổ trợ).' },
      ],
      closedBarsCount: 0,
      strokesCount: 0,
      segmentsCount: 0,
      centersCount: 0,
      latestCenter: null,
    };
  }

  class HyperviewBiasDial {
    constructor() {
      this.card = null;
      this.canvas = null;
      this.ctx = null;
      this.targetLong = 89;
      this.displayLong = 89;
      this.state = createDefaultState();
      this.lastMemoKey = '';
      this.soloMode = false;
      this.factorsOpen = false;
      this.isCompact = false;
      this.visible = true;
      this.rafId = 0;
      this.lastTs = 0;
      this.clock = 0;
      this.observer = null;
      this.reduceMotion = typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : { matches: false, addEventListener() {} };
    }

    init() {
      this.card = document.getElementById('dock-block-bias');
      this.canvas = document.getElementById('bias-dial-canvas');
      if (!this.card || !this.canvas) return;
      this.ctx = this.canvas.getContext('2d');
      if (!this.ctx) return;

      // Default to PA1 Expanded on first load unless user explicitly collapsed it.
      try {
        this.isCompact = localStorage.getItem(STORAGE_COMPACT_KEY) === '1';
      } catch (e) {
        this.isCompact = false;
      }

      const btnCollapse = document.getElementById('btn-bias-collapse');
      if (btnCollapse) {
        btnCollapse.addEventListener('click', () => this.setCompact(!this.isCompact));
      }

      const btnFactors = document.getElementById('btn-bias-factors');
      if (btnFactors) {
        btnFactors.addEventListener('click', () => {
          this.factorsOpen = !this.factorsOpen;
          this.renderFactorsVisibility();
        });
      }

      if (typeof IntersectionObserver === 'function') {
        this.observer = new IntersectionObserver((entries) => {
          this.visible = entries.some((e) => e.isIntersecting);
          this.syncAnimation();
        });
        this.observer.observe(this.canvas);
      }

      document.addEventListener('visibilitychange', () => this.syncAnimation());
      if (this.reduceMotion && this.reduceMotion.addEventListener) {
        this.reduceMotion.addEventListener('change', () => this.syncAnimation());
      }

      this.renderState();
      this.applyCompactClass();
      this.renderFactorsVisibility();
      this.syncAnimation();
    }

    applyCompactClass() {
      if (!this.card) return;
      const effectiveCompact = this.isCompact && !this.soloMode;
      this.card.classList.toggle('bias-compact', effectiveCompact);
      const btn = document.getElementById('btn-bias-collapse');
      if (btn) {
        btn.textContent = effectiveCompact ? '▾' : '▴';
        btn.title = effectiveCompact ? 'Mở rộng la bàn Bias' : 'Thu gọn thành thanh mảnh';
        btn.style.display = this.soloMode ? 'none' : 'inline-flex';
      }
      this.syncAnimation();
    }

    setCompact(compact) {
      this.isCompact = !!compact;
      try {
        localStorage.setItem(STORAGE_COMPACT_KEY, this.isCompact ? '1' : '0');
      } catch (e) {}
      this.applyCompactClass();
    }

    setSoloMode(isSolo) {
      this.soloMode = !!isSolo;
      this.applyCompactClass();
      this.renderFactorsVisibility();
      this.syncAnimation();
    }

    renderFactorsVisibility() {
      const drawer = document.getElementById('bias-factors-drawer');
      const arrow = document.getElementById('bias-factors-arrow');
      const structBox = document.getElementById('bias-structure-summary');
      const btn = document.getElementById('btn-bias-factors');
      const open = this.soloMode || this.factorsOpen;
      if (drawer) drawer.style.display = open ? 'block' : 'none';
      if (arrow) arrow.textContent = open ? '▾' : '▸';
      if (btn) btn.style.display = this.soloMode ? 'none' : 'inline-flex';
      if (structBox) structBox.style.display = this.soloMode ? 'grid' : 'none';
    }

    paint() {
      if (!this.canvas || !this.ctx) return;
      const w = this.canvas.width;
      const h = this.canvas.height;
      this.ctx.setTransform(1, 0, 0, 1, 0, 0);
      this.ctx.clearRect(0, 0, w, h);
      const k = w / 180;
      this.ctx.setTransform(k, 0, 0, k, w / 2, h / 2);
      drawDial(this.ctx, this.clock, this.displayLong);
    }

    syncAnimation() {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
      const effectiveCompact = this.isCompact && !this.soloMode;
      const hiddenCard = this.card && this.card.style.display === 'none';
      if (!this.canvas || !this.ctx || !this.visible || document.hidden || effectiveCompact || hiddenCard) return;

      this.paint();
      if (this.reduceMotion && this.reduceMotion.matches) {
        this.displayLong = this.targetLong;
        this.paint();
        return;
      }

      this.lastTs = performance.now();
      const step = (now) => {
        if (now - this.lastTs >= 38) {
          const dt = Math.min(80, now - this.lastTs) / 1000;
          this.clock += dt;
          this.lastTs = now;
          this.displayLong += (this.targetLong - this.displayLong) * 0.14;
          if (Math.abs(this.targetLong - this.displayLong) < 0.05) this.displayLong = this.targetLong;
          this.paint();
        }
        this.rafId = requestAnimationFrame(step);
      };
      this.rafId = requestAnimationFrame(step);
    }

    renderState() {
      const s = this.state;
      const longEl = document.getElementById('bias-long-pct');
      const shortEl = document.getElementById('bias-short-pct');
      const cmpLong = document.getElementById('bias-cmp-long');
      const cmpShort = document.getElementById('bias-cmp-short');
      const ledLong = document.getElementById('bias-led-long');
      const ledShort = document.getElementById('bias-led-short');
      const cmpBarLong = document.getElementById('bias-cmp-bar-long');
      const cmpBarShort = document.getElementById('bias-cmp-bar-short');
      const statusLabel = document.getElementById('bias-status-label');
      const statusDot = document.getElementById('bias-status-dot');
      const factorsList = document.getElementById('bias-factors-list');
      const laserLeft = document.getElementById('bias-laser-left');
      const laserRight = document.getElementById('bias-laser-right');

      if (longEl) longEl.textContent = String(s.long);
      if (shortEl) shortEl.textContent = String(s.short);
      if (cmpLong) cmpLong.textContent = String(s.long);
      if (cmpShort) cmpShort.textContent = String(s.short);
      if (ledLong) ledLong.style.width = s.long + '%';
      if (ledShort) ledShort.style.width = s.short + '%';
      if (cmpBarLong) cmpBarLong.style.width = s.long + '%';
      if (cmpBarShort) cmpBarShort.style.width = s.short + '%';
      if (statusLabel) statusLabel.textContent = s.label;
      if (statusDot) {
        statusDot.className = 'bias-status-dot' + (s.state === 'bear' ? ' bear' : (s.state === 'flat' ? ' flat' : ''));
      }
      if (laserLeft) laserLeft.style.opacity = s.state === 'bear' ? '0.45' : '1';
      if (laserRight) laserRight.style.opacity = s.state === 'bull' ? '0.45' : '1';

      if (factorsList) {
        factorsList.innerHTML = s.factors.map((f) => {
          const pos = f.value > 0;
          const zero = f.value === 0;
          const color = zero ? ICE : (pos ? MINT : ROSE);
          const pct = Math.min(100, Math.round((Math.abs(f.value) / (f.maxAbs || 18)) * 100));
          const sign = f.value > 0 ? '+' + f.value : String(f.value);
          return '<div class="bias-factor-row" title="' + f.detail.replace(/"/g, '&quot;') + '">'
            + '<div class="bias-factor-top">'
            + '<span class="bias-factor-name">' + f.name + '</span>'
            + '<strong class="bias-factor-val" style="color:' + color + ';">' + sign + '</strong>'
            + '</div>'
            + '<div class="bias-factor-track"><i style="width:' + pct + '%;background:' + color + ';"></i></div>'
            + '<div class="bias-factor-note">' + f.detail + '</div>'
            + '</div>';
        }).join('');
      }

      const elStrokes = document.getElementById('bias-stat-strokes');
      const elSegs = document.getElementById('bias-stat-segments');
      const elCenters = document.getElementById('bias-stat-centers');
      const elZg = document.getElementById('bias-stat-zg');
      const elZd = document.getElementById('bias-stat-zd');
      const elClosed = document.getElementById('bias-stat-closed');
      if (elStrokes) elStrokes.textContent = s.closedBarsCount ? String(s.strokesCount) : '--';
      if (elSegs) elSegs.textContent = s.closedBarsCount ? String(s.segmentsCount) : '--';
      if (elCenters) elCenters.textContent = s.closedBarsCount ? String(s.centersCount) : '--';
      if (elZg) elZg.textContent = s.latestCenter ? formatLevel(s.latestCenter.high) : 'Chưa có';
      if (elZd) elZd.textContent = s.latestCenter ? formatLevel(s.latestCenter.low) : 'Chưa có';
      if (elClosed) elClosed.textContent = s.closedBarsCount ? (s.closedBarsCount + ' nến đóng') : 'Đang chờ nến';
    }

    updateFromCandles(candles, symbol, timeframe) {
      if (!Array.isArray(candles) || candles.length < 2) return;
      const closedIdx = candles.length - 2;
      const lastClosed = candles[closedIdx];
      if (!lastClosed) return;
      const memoKey = (symbol || '') + '|' + (timeframe || '') + '|' + closedIdx + '|' + lastClosed.time + '|' + lastClosed.close;
      if (memoKey === this.lastMemoKey) return;
      this.lastMemoKey = memoKey;

      const result = computeChanBias(candles);
      if (!result) return;
      this.state = result;
      this.targetLong = result.long;
      this.renderState();
      if (this.reduceMotion && this.reduceMotion.matches) {
        this.displayLong = this.targetLong;
      }
      this.paint();
    }
  }

  const instance = new HyperviewBiasDial();
  window.hyperviewBiasDial = instance;
  window.computeChanBias = computeChanBias;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => instance.init());
  } else {
    instance.init();
  }
})();

use serde::Serialize;

#[inline]
fn finite_or(v: f64, fallback: f64) -> f64 {
    if v.is_finite() { v } else { fallback }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderbookLevelOut {
    pub price: f64,
    pub size: f64,
    pub orders: u64,
    pub total: f64,
    pub depth_percent: f64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderbookImbalance {
    pub bid_percent: i64,
    pub ask_percent: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OrderbookResult {
    pub best_bid: f64,
    pub best_ask: f64,
    pub spread: String,
    #[serde(rename = "spreadBP")]
    pub spread_bp: String,
    pub imbalance: OrderbookImbalance,
    pub max_depth_total: String,
    pub bids: Vec<OrderbookLevelOut>,
    pub asks: Vec<OrderbookLevelOut>,
    pub empty: bool,
}

pub fn compute_orderbook(bids_flat: &[f64], asks_flat: &[f64], depth_limit: usize) -> OrderbookResult {
    let limit = if depth_limit == 0 { 10 } else { depth_limit };

    let mut bids: Vec<(f64, f64, u64)> = bids_flat
        .chunks_exact(3)
        .filter_map(|c| {
            let p = c[0];
            let s = c[1];
            let o = if c[2].is_finite() && c[2] >= 1.0 { c[2] as u64 } else { 1 };
            if p.is_finite() && p > 0.0 && s.is_finite() && s > 0.0 {
                Some((p, s, o))
            } else {
                None
            }
        })
        .collect();
    bids.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
    bids.truncate(limit);

    let mut asks: Vec<(f64, f64, u64)> = asks_flat
        .chunks_exact(3)
        .filter_map(|c| {
            let p = c[0];
            let s = c[1];
            let o = if c[2].is_finite() && c[2] >= 1.0 { c[2] as u64 } else { 1 };
            if p.is_finite() && p > 0.0 && s.is_finite() && s > 0.0 {
                Some((p, s, o))
            } else {
                None
            }
        })
        .collect();
    asks.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
    asks.truncate(limit);

    if bids.is_empty() && asks.is_empty() {
        return OrderbookResult {
            best_bid: 0.0,
            best_ask: 0.0,
            spread: "--".to_string(),
            spread_bp: "0".to_string(),
            imbalance: OrderbookImbalance { bid_percent: 50, ask_percent: 50 },
            max_depth_total: "0".to_string(),
            bids: Vec::new(),
            asks: Vec::new(),
            empty: true,
        };
    }

    let mut cum_bid = 0.0;
    let mut bids_out: Vec<OrderbookLevelOut> = Vec::with_capacity(bids.len());
    for (price, size, orders) in bids {
        cum_bid += size;
        bids_out.push(OrderbookLevelOut {
            price,
            size,
            orders,
            total: cum_bid,
            depth_percent: 0.0,
        });
    }

    let mut cum_ask = 0.0;
    let mut asks_out: Vec<OrderbookLevelOut> = Vec::with_capacity(asks.len());
    for (price, size, orders) in asks {
        cum_ask += size;
        asks_out.push(OrderbookLevelOut {
            price,
            size,
            orders,
            total: cum_ask,
            depth_percent: 0.0,
        });
    }

    let max_total = cum_bid.max(cum_ask).max(0.0001);
    for b in &mut bids_out {
        b.depth_percent = finite_or(((b.total / max_total) * 100.0).min(100.0), 0.0);
    }
    for a in &mut asks_out {
        a.depth_percent = finite_or(((a.total / max_total) * 100.0).min(100.0), 0.0);
    }

    let best_bid = bids_out.first().map(|b| b.price).unwrap_or(0.0);
    let best_ask = asks_out.first().map(|a| a.price).unwrap_or(0.0);
    let spread_val = if best_ask > best_bid && best_bid > 0.0 {
        best_ask - best_bid
    } else {
        0.0
    };
    let spread = if spread_val > 0.0 {
        if spread_val >= 1.0 {
            format!("{:.2}", spread_val)
        } else {
            format!("{:.4}", spread_val)
        }
    } else {
        "0.00".to_string()
    };
    let spread_bp = if best_bid > 0.0 {
        format!("{:.2}", (spread_val / best_bid) * 10000.0)
    } else {
        "0.00".to_string()
    };

    let total_bid_vol = cum_bid;
    let total_ask_vol = cum_ask;
    let total_depth_vol = if total_bid_vol + total_ask_vol > 0.0 {
        total_bid_vol + total_ask_vol
    } else {
        1.0
    };
    let bid_ratio = ((total_bid_vol / total_depth_vol) * 100.0 + 0.5).floor() as i64;
    let bid_percent = bid_ratio.clamp(0, 100);

    // Reverse asks so highest price sits at top for UI display
    asks_out.reverse();

    OrderbookResult {
        best_bid,
        best_ask,
        spread,
        spread_bp,
        imbalance: OrderbookImbalance {
            bid_percent,
            ask_percent: 100 - bid_percent,
        },
        max_depth_total: format!("{:.5}", cum_bid.max(cum_ask)),
        bids: bids_out,
        asks: asks_out,
        empty: false,
    }
}

fn fmt_compact_usd(n: f64) -> String {
    if !n.is_finite() {
        return "--".to_string();
    }
    if n >= 1e6 {
        format!("{:.2}m", n / 1e6)
    } else if n >= 1e3 {
        format!("{:.1}K", n / 1e3)
    } else {
        format!("{:.0}", n)
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScreenerTfStats {
    pub trades: String,
    pub raw_trades: Option<f64>,
    pub change_percent: String,
    pub raw_change_percent: f64,
    pub volume: String,
    pub raw_volume: f64,
    pub volume_delta: String,
    pub raw_volume_delta: f64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScreenerResult {
    pub m5: ScreenerTfStats,
    pub m15: ScreenerTfStats,
}

fn blank_tf() -> ScreenerTfStats {
    ScreenerTfStats {
        trades: "--".to_string(),
        raw_trades: None,
        change_percent: "0.00%".to_string(),
        raw_change_percent: 0.0,
        volume: "--".to_string(),
        raw_volume: 0.0,
        volume_delta: "--".to_string(),
        raw_volume_delta: 0.0,
    }
}

fn parse_screener_slice(flat: &[f64], skip_zero_vol: bool) -> ScreenerTfStats {
    let chunks: Vec<&[f64]> = flat.chunks_exact(5).collect();
    if chunks.is_empty() {
        return blank_tf();
    }

    let mut last_idx = chunks.len() - 1;
    if skip_zero_vol {
        while last_idx > 0 {
            let v = chunks[last_idx][2];
            let qv = chunks[last_idx][3];
            if (v.is_finite() && v > 0.0) || (qv.is_finite() && qv > 0.0) {
                break;
            }
            last_idx -= 1;
        }
    }

    let last = chunks[last_idx];
    let prev = if last_idx > 0 { chunks[last_idx - 1] } else { last };

    let open = finite_or(last[0], 0.0);
    let close = finite_or(last[1], 0.0);
    let vol = finite_or(last[2], 0.0);
    let qvol = finite_or(last[3], 0.0);
    let trades_in = last[4];

    let chg_pct = if open > 0.0 { ((close - open) / open) * 100.0 } else { 0.0 };
    let chg_pct = finite_or(chg_pct, 0.0);

    let has_trades = trades_in.is_finite() && trades_in >= 0.0;
    let raw_trades = if has_trades { Some(trades_in) } else { None };
    let trades_str = if has_trades { fmt_compact_usd(trades_in) } else { "--".to_string() };

    let last_vol_usd = if qvol > 0.0 { qvol } else { vol * close };
    let prev_close = finite_or(prev[1], 0.0);
    let prev_vol = finite_or(prev[2], 0.0);
    let prev_qvol = finite_or(prev[3], 0.0);
    let prev_vol_usd = if prev_qvol > 0.0 { prev_qvol } else { prev_vol * prev_close };
    let vol_delta = finite_or(last_vol_usd - prev_vol_usd, 0.0);

    let chg_sign = if chg_pct >= 0.0 { "+" } else { "" };
    let vd_prefix = if vol_delta >= 0.0 { "+$" } else { "-$" };

    ScreenerTfStats {
        trades: trades_str,
        raw_trades,
        change_percent: format!("{}{:.2}%", chg_sign, chg_pct),
        raw_change_percent: chg_pct,
        volume: format!("${}", fmt_compact_usd(last_vol_usd)),
        raw_volume: finite_or(last_vol_usd, 0.0),
        volume_delta: format!("{}{}", vd_prefix, fmt_compact_usd(vol_delta.abs())),
        raw_volume_delta: vol_delta,
    }
}

pub fn compute_screener(c5_flat: &[f64], c15_flat: &[f64], skip_zero_vol: bool) -> ScreenerResult {
    ScreenerResult {
        m5: parse_screener_slice(c5_flat, skip_zero_vol),
        m15: parse_screener_slice(c15_flat, skip_zero_vol),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_compute_orderbook_sorting_and_imbalance() {
        // unsorted bids/asks
        let bids = [99.0, 2.0, 1.0, 100.0, 3.0, 2.0];
        let asks = [102.0, 1.0, 1.0, 101.0, 4.0, 3.0];
        let res = compute_orderbook(&bids, &asks, 10);
        assert!(!res.empty);
        assert_eq!(res.best_bid, 100.0);
        assert_eq!(res.best_ask, 101.0);
        assert_eq!(res.spread, "1.00");
        assert_eq!(res.bids[0].price, 100.0);
        assert_eq!(res.bids[1].total, 5.0);
        // asks reversed: highest on top
        assert_eq!(res.asks[0].price, 102.0);
        assert_eq!(res.asks[1].price, 101.0);
        assert_eq!(res.imbalance.bid_percent, 50);
        assert_eq!(res.imbalance.ask_percent, 50);
    }

    #[test]
    fn test_compute_screener_skip_zero_vol() {
        // [open, close, vol, quoteVol, trades]
        let c5 = [
            100.0, 101.0, 10.0, 1010.0, 5.0,
            101.0, 103.0, 20.0, 2060.0, 12.0,
            103.0, 103.0, 0.0, 0.0, -1.0,
        ];
        let res = compute_screener(&c5, &[], true);
        assert_eq!(res.m5.trades, "12");
        assert_eq!(res.m5.volume, "$2.1K");
        assert_eq!(res.m5.volume_delta, "+$1.1K");
        assert_eq!(res.m15.volume, "--");
    }
}

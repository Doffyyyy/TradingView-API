use serde::Serialize;

#[inline]
fn finite_or(v: f64, fallback: f64) -> f64 {
    if v.is_finite() { v } else { fallback }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PnlMetricsResult {
    pub total_trades: usize,
    pub wins: usize,
    pub losses: usize,
    pub breakeven: usize,
    pub win_rate: f64,
    pub gross_profit: f64,
    pub gross_loss: f64,
    pub profit_factor: f64,
    pub net_pnl: f64,
    pub avg_win: f64,
    pub avg_loss: f64,
    pub expectancy: f64,
    pub max_drawdown: f64,
    pub max_drawdown_pct: f64,
    pub final_equity: f64,
}

pub fn compute_pnl_metrics(pnls: &[f64], initial_equity: f64) -> PnlMetricsResult {
    let start_eq = if initial_equity.is_finite() && initial_equity > 0.0 {
        initial_equity
    } else {
        10000.0
    };

    let mut total_trades = 0usize;
    let mut wins = 0usize;
    let mut losses = 0usize;
    let mut breakeven = 0usize;
    let mut gross_profit = 0.0;
    let mut gross_loss = 0.0;
    let mut equity = start_eq;
    let mut peak = start_eq;
    let mut max_dd = 0.0;
    let mut max_dd_pct = 0.0;

    for &raw in pnls {
        if !raw.is_finite() {
            continue;
        }
        total_trades += 1;
        if raw > 0.0 {
            wins += 1;
            gross_profit += raw;
        } else if raw < 0.0 {
            losses += 1;
            gross_loss += -raw;
        } else {
            breakeven += 1;
        }

        equity += raw;
        if equity > peak {
            peak = equity;
        }
        let dd = peak - equity;
        if dd > max_dd {
            max_dd = dd;
        }
        if peak > 0.0 {
            let dd_pct = (dd / peak) * 100.0;
            if dd_pct > max_dd_pct {
                max_dd_pct = dd_pct;
            }
        }
    }

    let net_pnl = gross_profit - gross_loss;
    let win_rate = if total_trades > 0 {
        (wins as f64 / total_trades as f64) * 100.0
    } else {
        0.0
    };
    let profit_factor = if gross_loss > 0.0 {
        gross_profit / gross_loss
    } else if gross_profit > 0.0 {
        999.0
    } else {
        0.0
    };
    let avg_win = if wins > 0 { gross_profit / wins as f64 } else { 0.0 };
    let avg_loss = if losses > 0 { gross_loss / losses as f64 } else { 0.0 };
    let expectancy = if total_trades > 0 { net_pnl / total_trades as f64 } else { 0.0 };

    let r2 = |v: f64| (finite_or(v, 0.0) * 100.0).round() / 100.0;

    PnlMetricsResult {
        total_trades,
        wins,
        losses,
        breakeven,
        win_rate: r2(win_rate),
        gross_profit: r2(gross_profit),
        gross_loss: r2(gross_loss),
        profit_factor: r2(profit_factor),
        net_pnl: r2(net_pnl),
        avg_win: r2(avg_win),
        avg_loss: r2(avg_loss),
        expectancy: r2(expectancy),
        max_drawdown: r2(max_dd),
        max_drawdown_pct: r2(max_dd_pct),
        final_equity: r2(equity),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_compute_pnl_metrics() {
        let pnls = [100.0, -50.0, 200.0, -25.0];
        let m = compute_pnl_metrics(&pnls, 1000.0);
        assert_eq!(m.total_trades, 4);
        assert_eq!(m.wins, 2);
        assert_eq!(m.losses, 2);
        assert_eq!(m.win_rate, 50.0);
        assert_eq!(m.gross_profit, 300.0);
        assert_eq!(m.gross_loss, 75.0);
        assert_eq!(m.profit_factor, 4.0);
        assert_eq!(m.net_pnl, 225.0);
        assert_eq!(m.max_drawdown, 50.0);
        assert_eq!(m.final_equity, 1225.0);
    }
}

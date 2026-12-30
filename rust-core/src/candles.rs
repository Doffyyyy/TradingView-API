use serde::Serialize;
use std::collections::BTreeMap;
use crate::util::CandleSlice;

#[derive(Serialize, Clone)]
pub struct CandleOut {
    pub time: i64,
    pub open: f64,
    pub high: f64,
    pub low: f64,
    pub close: f64,
    pub volume: f64,
}

#[inline]
fn finite_or(v: f64, fallback: f64) -> f64 {
    if v.is_finite() { v } else { fallback }
}

/// Deduplicates and optionally aggregates OHLCV candles by `bucket_sec`.
/// When `bucket_sec <= 0.0`, candles are deduplicated by exact integer timestamp (latest wins)
/// and returned sorted strictly ascending by `time`.
pub fn aggregate_candles(c: &CandleSlice<'_>, bucket_sec: f64) -> Vec<CandleOut> {
    if c.n == 0 {
        return Vec::new();
    }

    let bucket = if bucket_sec.is_finite() && bucket_sec > 0.0 {
        bucket_sec
    } else {
        0.0
    };

    let mut map: BTreeMap<i64, CandleOut> = BTreeMap::new();
    for i in 0..c.n {
        let raw_t = c.times[i];
        let open = c.opens[i];
        let high = c.highs[i];
        let low = c.lows[i];
        let close = c.closes[i];
        let vol = finite_or(c.volumes[i], 0.0).max(0.0);

        if !raw_t.is_finite() || raw_t <= 0.0 || !open.is_finite() || !high.is_finite() || !low.is_finite() || !close.is_finite() {
            continue;
        }

        let key = if bucket > 0.0 {
            ((raw_t / bucket).floor() * bucket) as i64
        } else {
            raw_t.floor() as i64
        };

        if bucket > 0.0 {
            map.entry(key)
                .and_modify(|cur| {
                    if high > cur.high { cur.high = high; }
                    if low < cur.low { cur.low = low; }
                    cur.close = close;
                    cur.volume += vol;
                })
                .or_insert(CandleOut {
                    time: key,
                    open,
                    high,
                    low,
                    close,
                    volume: vol,
                });
        } else {
            map.insert(
                key,
                CandleOut {
                    time: key,
                    open,
                    high,
                    low,
                    close,
                    volume: vol,
                },
            );
        }
    }

    map.into_values().collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_aggregate_candles_bucket() {
        let raw = [
            // times
            3600.0, 3660.0, 7200.0,
            // opens
            100.0, 102.0, 105.0,
            // highs
            104.0, 108.0, 106.0,
            // lows
            99.0, 101.0, 103.0,
            // closes
            102.0, 105.0, 104.0,
            // vols
            10.0, 15.0, 8.0,
        ];
        let slice = unsafe { CandleSlice::from_raw(raw.as_ptr(), 3) };
        let agg = aggregate_candles(&slice, 3600.0);
        assert_eq!(agg.len(), 2);
        assert_eq!(agg[0].time, 3600);
        assert_eq!(agg[0].open, 100.0);
        assert_eq!(agg[0].high, 108.0);
        assert_eq!(agg[0].low, 99.0);
        assert_eq!(agg[0].close, 105.0);
        assert_eq!(agg[0].volume, 25.0);
        assert_eq!(agg[1].time, 7200);
    }

    #[test]
    fn test_dedupe_sorted() {
        let raw = [
            // times (out of order with duplicate)
            200.0, 100.0, 200.0,
            // opens
            1.0, 2.0, 3.0,
            // highs
            1.0, 2.0, 4.0,
            // lows
            1.0, 2.0, 2.0,
            // closes
            1.0, 2.0, 3.5,
            // vols
            5.0, 6.0, 7.0,
        ];
        let slice = unsafe { CandleSlice::from_raw(raw.as_ptr(), 3) };
        let out = aggregate_candles(&slice, 0.0);
        assert_eq!(out.len(), 2);
        assert_eq!(out[0].time, 100);
        assert_eq!(out[1].time, 200);
        assert_eq!(out[1].close, 3.5);
    }
}

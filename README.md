# Hyperview Terminal

**Real-time quantitative trading terminal for crypto perpetuals, equities, and commodities — powered by a Rust WebAssembly core, 60 FPS L2 orderbook, self-custodial DEX routing, and multi-strategy automation.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933.svg)](https://nodejs.org/)
[![Rust WASM](https://img.shields.io/badge/Core-Rust%20WebAssembly-orange.svg)](rust-core/)
[![Web3 SIWE](https://img.shields.io/badge/Auth-EIP--4361%20%7C%20Google%20%7C%20OTP-10b981.svg)](https://eips.ethereum.org/EIPS/eip-4361)
[![DEX](https://img.shields.io/badge/DEX-Hyperliquid%20%7C%20Variational-8b5cf6.svg)](https://hyperliquid.xyz)

![Hyperview Live Trading Terminal](docs/screenshots/terminal-live-chart.png)

---

## Core Capabilities

- **Multi-Asset Live Charting**: Streams real-time candlestick and trade data across Binance Vision, Hyperliquid L1 perpetuals, and HIP-3 US equities/indices/commodities (`NVDA`, `SPX`, `GOLD`). Supports multi-chart layouts, drawing tools, Replay Studio, and institutional overlays:
  - *EMA30 Band Breakout* with volume-spike filtering
  - *LuxAlgo Smart Trail & Reversal Zones*
  - *Galton Volume Profile & Footprint Imbalance*
  - *FiboRadar* dynamic retracement and extension zones
  - *Live Chart Scanner* with radar sweep and plotted Entry / TP / Trailing SL markers
- **Rust WebAssembly Engine (`rust-core/`)**: Offloads L2 orderbook aggregation, candle math, and indicator calculations to a compiled WASM core driving a 60 FPS High-DPI `<canvas>` orderbook and live trade tape directly in the browser.
- **3D Orbital Long/Short Bias Compass**: Evaluates closed-candle Chan structural bias (`Center ZG/ZD`, `Segment`, `Stroke`, and `MACD`) memoized per closed bar so intra-bar ticks incur zero recalculation overhead.
- **Standalone Multi-Strategy Auto-Trade**: Toggleable per-account automation routing directly to **Hyperliquid L1** or **Variational Omni** with built-in playbooks (*Oliver Kell Price Cycle*, *Astra-Supertrend*, *LuxAlgo SMC/FVG*, *Sniper Momentum*) plus a sandboxed custom JavaScript Strategy Studio.
- **Per-Account Daily PnL Journal**: Isolated personal performance dashboard tracking win rate, profit factor, drawdown, cumulative PnL, monthly calendars, and one-click CSV/Excel exports.
- **Live Macro Economic Calendar**: Tracks upcoming high-impact catalysts (FOMC, CPI, NFP, PMI) with countdown timers and currency/impact filters.

---

## Inside the Terminal

| Live Chart, 3D Bias Compass & 60 FPS Orderbook | DEX Execution & Multi-Strategy Auto-Trade |
| :---: | :---: |
| ![Live Chart, Bias Compass and L2 Orderbook](docs/screenshots/terminal-live-chart.png) | ![DEX & Positions and Auto Trade Bot](docs/screenshots/terminal-dex-positions.png) |

| Daily PnL Journal | Macro Economic Calendar |
| :---: | :---: |
| ![Daily PnL Journal](docs/screenshots/terminal-pnl-journal.png) | ![Macro Economic Calendar](docs/screenshots/terminal-macro-calendar.png) |

---

## Security & Non-Custodial Architecture

1. **Trade-Only Delegated Signers (Zero Withdrawal Power)**
   - Your master private key and seed phrase never leave MetaMask, Rabby, Phantom, or your hardware wallet.
   - Hyperliquid API Agent Wallets are restricted on-chain to placing and canceling orders only — withdrawals and transfers are blocked at the protocol level and can be revoked in one click on Hyperliquid.
2. **Hardened Multi-Method Authentication**
   - **Web3 Wallet (EIP-4361 SIWE)**: Zero-gas `personal_sign` challenge with single-use 5-minute nonces to block replay attacks.
   - **Google Identity Services (OAuth)**: Verifies `aud`, `iss`, `exp`, and `email_verified` claims server-side (`GOOGLE_CLIENT_ID` required).
   - **6-Digit Email OTP**: Single-use codes stored solely as salted SHA-256 hashes (5-minute TTL, 60s resend cooldown, 5-attempt lockout, per-IP rate limiting). Supports Resend HTTPS API and direct Gmail SMTP TLS with automatic fallback.
   - Unverified direct email login (`/api/auth/direct-login`) is disabled by default (`403`).
3. **Equity-Correlated Risk Engine & VM Sandbox**
   - Hard **2.0% Daily Circuit Breaker** pauses new entries when daily drawdown touches the limit.
   - **25% Max Position Margin** cap per trade and automated Trailing Stop Loss after TP1.
   - Custom Strategy Studio JavaScript executes inside an isolated Node.js `vm` context capped at **250ms** with no filesystem, network, or module access.

---

## Project Structure

```text
TradingView-API/
├── server.js                  # HTTP/SSE server, API routes, and Terminal UI
├── main.js                    # TradingView API library entrypoint
├── cli.js                     # Command-line utility
├── package.json               # Dependencies and npm scripts
├── .env.sample                # Environment variable template
├── docs/
│   ├── DOCS.md                # API reference notes
│   └── screenshots/           # Terminal UI screenshots
├── public/                    # Frontend runtime assets only
│   ├── biasDial.js            # 3D orbital Bias compass & Chan scoring engine
│   ├── chartScannerOverlay.js # Live chart radar & trade markers
│   ├── drawingTools.js        # Chart drawing & measurement tools
│   ├── favicon.svg            # Brand icon
│   ├── lightweight-charts.js  # Charting library
│   ├── multiChart.js          # Multi-layout chart manager
│   ├── orderbookCanvas.js     # 60 FPS High-DPI canvas L2 orderbook
│   └── replayStudio.js        # Historical bar replay engine
├── rust-core/                 # Rust WebAssembly core (orderbook, candles, indicators)
├── scripts/
│   └── keepAlive.js           # Optional keep-alive ping script
├── src/
│   ├── extensions/            # Auth, Email OTP, DEX routing, Auto-Trade, Indicators
│   ├── strategy_v2/           # Strategy scoring, risk, and execution engines
│   ├── views/loginPage.js     # Landing page & authentication gateway
│   ├── chart/                 # Chart session & study parser
│   ├── classes/               # Pine & Built-in indicators
│   └── rustBridge.js          # Node.js WASM loader
├── examples/                  # TradingView-API usage examples
└── tests/                     # Test suite and Rust parity benchmark
```

---

## Quick Start

### Prerequisites
- **Node.js** `>= 18.0.0`
- **Rust + `wasm32-unknown-unknown` target** *(optional — only needed to recompile `rust-core/tradingview_rust_core.wasm`)*

### 1. Install
```bash
git clone https://github.com/Doffyyyy/TradingView-API.git
cd TradingView-API
npm install
```

### 2. Configure Environment
Copy `.env.sample` to `.env` (never commit `.env` — it is gitignored):

```env
PORT=8095
APP_DOMAIN=hyperview.ai.id
COOKIE_SECRET=<random-64-hex-string>

# Google Sign-In (OAuth 2.0 Web Client ID)
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com

# Email OTP — Option A: Resend HTTPS API (recommended for Cloud Run)
RESEND_API_KEY=re_xxxxxxxxxxxx
EMAIL_FROM=Hyperview <no-reply@yourdomain.com>

# Email OTP — Option B: Gmail SMTP (16-char App Password)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=yourgmail@gmail.com
SMTP_PASS=xxxxxxxxxxxxxxxx

# Optional Admin Access Control (comma-separated)
ADMIN_EMAILS=
ADMIN_WALLETS=
ADMIN_MASTER_KEY=
```

> **Note:** On `http://localhost:8095`, if neither `RESEND_API_KEY` nor `SMTP_USER`/`SMTP_PASS` is set, OTP codes are printed strictly to the server console (never returned in HTTP responses). In production/Cloud Run, an unconfigured email provider fails closed with `503`.

### 3. Run
```bash
npm start
```
- Landing & Sign-In Gateway: **`http://localhost:8095/login`**
- Trading Terminal: **`http://localhost:8095/terminal`**

### Rebuild Rust WASM Core *(optional)*
```bash
npm run build:rust
```

---

## Hyperliquid API Agent Wallet Setup

1. Open [app.hyperliquid.xyz/trade](https://app.hyperliquid.xyz/trade) and connect your wallet.
2. Go to **Settings -> API -> API Wallets / Agent Keys**.
3. Name your key (e.g., `Hyperview_Bot`), click **Create API Key / Approve Agent**, and sign the authorization in your wallet.
4. Copy the **Agent Private Key (`0x...`)** — shown once — and save it inside **DEX & Positions -> Hyperliquid API Settings** in the terminal (or as `HL_USER_ADDRESS` / `HL_AGENT_PRIVATE_KEY` in your environment).
5. To disable access at any time, click **Revoke / Delete** on Hyperliquid.

---

## Custom Strategy Studio (`onTick`)

Open **DEX & Positions -> Strategy Studio** (or **Indicators -> Add Strategy**) to write custom strategies executed inside the isolated VM sandbox:

```javascript
/**
 * @param {Object} market    - { symbol, price, high, low, volume, rsi, ema10, ema20, ema50, supertrend, macd }
 * @param {Object} portfolio - { balance, cash, equity, openPositions }
 * @returns {Object|null}    - { action: 'BUY'|'SELL'|'CLOSE', symbol, sizePct, tp, sl, reason } or null
 */
function onTick(market, portfolio) {
  const { symbol, price, rsi, ema10, ema20 } = market;
  const hasPos = (portfolio.openPositions || []).some(p => p.symbol === symbol);

  if (!hasPos && rsi < 32 && ema10 >= ema20) {
    return {
      action: 'BUY',
      symbol,
      sizePct: 20,
      tp: Math.round(price * 1.03 * 100) / 100,
      sl: Math.round(price * 0.985 * 100) / 100,
      reason: 'RSI oversold with EMA10 crossover'
    };
  }

  if (hasPos && rsi > 70) {
    return { action: 'CLOSE', symbol, reason: 'RSI overbought take profit' };
  }

  return null;
}
```

---

## License & Disclaimer

- Released under the [MIT License](LICENSE).
- **Risk Disclaimer:** Trading cryptocurrency perpetuals, equities, and leveraged derivatives carries substantial risk of loss. Charts, indicators, bias scores, and automation tools are provided for informational and execution purposes only and do not constitute financial advice.

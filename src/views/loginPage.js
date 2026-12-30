/**
 * Hyperview Trading Terminal: Quantum Glass Landing & Live Market Portal
 *
 * Design direction:
 *   - Multi-layered animated background (<canvas id="hv-quantum-canvas">):
 *       1) Volumetric drifting cosmic nebula plasma clouds (lighter blending)
 *       2) Receding 3D perspective cyber-grid floor + horizon glow + vertical light pillars
 *       3) Interactive 3D neural constellation with sliding energy packets, cursor filaments,
 *          and expanding click shockwave rings + micro-sparks
 *       4) Twinkling parallax starfield & drifting plasma dust
 *   - Floating frosted-glass navbar (.hv-nav-glass) + frosted-glass panels/cards throughout
 *   - Live Market Summary & Crypto Derivatives (Hyperliquid ticker API + watchlist fallback)
 *   - Live Economic Calendar (/api/macro/events)
 *   - Live Running Bitcoin Candlestick Chart (LightweightCharts + Binance kline WebSocket)
 *   - Live 12-Coin Crypto Heatmap (/api/watchlist/prices + Hyperliquid HYPE)
 *   - Extended Platform Introduction + How It Works + EIP-4361 Security + Glass Footer
 *
 * Preserves 100% of auth flows:
 *   - Web3 Wallet Sign-In (EIP-4361 SIWE)
 *   - Google Sign-In (/api/auth/google/verify) & 6-digit Email OTP (/api/auth/email/request-otp, /verify-otp)
 *   - Stealth Admin Vault (Ctrl+Shift+A, triple-click status dot, ?mode=vault)
 *   - Legal & Security Audit Modals
 */

function getLoginPageHtml(config = {}) {
  const domain = config.domain || 'hyperview.ai.id';
  const googleClientId = String(config.googleClientId || '').trim();
  const emailOtpConfigured = Boolean(config.emailOtpConfigured);

  return `<!DOCTYPE html>
<html lang="en" data-theme="cosmic">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Hyperview: Precision Charts and DEX Execution</title>
  <link rel="icon" type="image/svg+xml" href="/public/favicon.svg?v=3">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
  <script src="https://accounts.google.com/gsi/client" async defer></script>
  <script src="/public/lightweight-charts.js"></script>

  <style>
    :root,
    :root[data-theme="cosmic"] {
      --bg: #040710;
      --bg-deep: #091224;
      --surface: #0b1324;
      --glass-bg: rgba(9, 15, 28, 0.56);
      --glass-card-bg: rgba(12, 20, 38, 0.48);
      --glass-hover: rgba(18, 30, 56, 0.62);
      --line: rgba(186, 224, 255, 0.13);
      --line-strong: rgba(186, 224, 255, 0.26);
      --glass-rim: rgba(255, 255, 255, 0.14);
      --ink: #f3f7ff;
      --ink-muted: #93a7c4;
      --accent: #38bdf8;
      --accent-2: #a78bfa;
      --accent-3: #3ff2c5;
      --accent-ink: #040710;
      --accent-glow: rgba(56, 189, 248, 0.34);
      --up: #34d399;
      --up-bg: rgba(52, 211, 153, 0.14);
      --down: #f87171;
      --down-bg: rgba(248, 113, 113, 0.14);
      --warn: #fbbf24;
      --warn-bg: rgba(251, 191, 36, 0.14);
    }

    :root[data-theme="amber"] {
      --bg: #090a0e;
      --bg-deep: #18130d;
      --surface: #141210;
      --glass-bg: rgba(18, 15, 13, 0.60);
      --glass-card-bg: rgba(24, 19, 15, 0.50);
      --glass-hover: rgba(34, 26, 20, 0.66);
      --line: rgba(246, 200, 95, 0.15);
      --line-strong: rgba(246, 200, 95, 0.30);
      --glass-rim: rgba(255, 232, 180, 0.16);
      --ink: #fff8eb;
      --ink-muted: #b7a892;
      --accent: #f6c85f;
      --accent-2: #ff7a5c;
      --accent-3: #fde68a;
      --accent-ink: #090a0e;
      --accent-glow: rgba(246, 200, 95, 0.34);
    }

    :root[data-theme="emerald"] {
      --bg: #040d0a;
      --bg-deep: #092119;
      --surface: #091a14;
      --glass-bg: rgba(8, 22, 17, 0.58);
      --glass-card-bg: rgba(10, 30, 23, 0.48);
      --glass-hover: rgba(16, 44, 34, 0.64);
      --line: rgba(63, 242, 197, 0.14);
      --line-strong: rgba(182, 255, 0, 0.28);
      --glass-rim: rgba(210, 255, 236, 0.14);
      --ink: #effdf7;
      --ink-muted: #8fb8a8;
      --accent: #3ff2c5;
      --accent-2: #b6ff00;
      --accent-3: #5eead4;
      --accent-ink: #040d0a;
      --accent-glow: rgba(63, 242, 197, 0.32);
    }

    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }

    html {
      scroll-behavior: smooth;
      background: var(--bg);
    }

    body {
      background: var(--bg);
      color: var(--ink);
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
      font-size: 15px;
      line-height: 1.55;
      -webkit-font-smoothing: antialiased;
      overflow-x: hidden;
      min-height: 100dvh;
      font-variant-numeric: tabular-nums;
    }

    #hv-quantum-canvas {
      position: fixed;
      inset: 0;
      width: 100%;
      height: 100%;
      z-index: 0;
      pointer-events: none;
    }

    .canvas-scrim {
      position: fixed;
      inset: 0;
      z-index: 1;
      pointer-events: none;
      background:
        radial-gradient(ellipse 80% 55% at 50% 0%, rgba(4, 7, 16, 0.10) 0%, rgba(4, 7, 16, 0.42) 65%, rgba(4, 7, 16, 0.72) 100%),
        linear-gradient(180deg, rgba(4, 7, 16, 0.18) 0%, transparent 25%, rgba(4, 7, 16, 0.25) 75%, rgba(4, 7, 16, 0.65) 100%);
    }

    /* Glass System */
    .glass-panel {
      background: var(--glass-bg);
      border: 1px solid var(--line);
      border-radius: 24px;
      backdrop-filter: blur(22px) saturate(175%);
      -webkit-backdrop-filter: blur(22px) saturate(175%);
      box-shadow:
        inset 0 1px 0 var(--glass-rim),
        inset 0 -1px 0 rgba(255, 255, 255, 0.03),
        0 24px 64px rgba(0, 0, 0, 0.45);
      position: relative;
      overflow: hidden;
    }

    .glass-panel::before {
      content: '';
      position: absolute;
      inset: 0;
      pointer-events: none;
      background: linear-gradient(135deg, rgba(255, 255, 255, 0.06) 0%, transparent 38%, rgba(255, 255, 255, 0.02) 100%);
      border-radius: inherit;
    }

    .glass-panel > * {
      position: relative;
      z-index: 1;
    }

    .glass-card {
      background: var(--glass-card-bg);
      border: 1px solid var(--line);
      border-radius: 16px;
      backdrop-filter: blur(18px) saturate(160%);
      -webkit-backdrop-filter: blur(18px) saturate(160%);
      box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.11),
        0 10px 30px rgba(0, 0, 0, 0.3);
      transition: transform 200ms cubic-bezier(0.22, 1, 0.36, 1), border-color 200ms ease, background 200ms ease, box-shadow 200ms ease;
    }

    .glass-card:hover {
      border-color: var(--line-strong);
      background: var(--glass-hover);
      transform: translateY(-2px);
      box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.16),
        0 16px 38px rgba(0, 0, 0, 0.42);
    }

    /* Floating Frosted-Glass Navbar */
    .hv-nav-wrap {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      z-index: 50;
      padding: 14px 20px 0;
      pointer-events: none;
    }

    header.hv-nav-glass {
      pointer-events: auto;
      max-width: 1180px;
      margin: 0 auto;
      height: 58px;
      padding: 0 14px 0 18px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      border-radius: 18px;
      background: rgba(9, 15, 28, 0.56);
      border: 1px solid rgba(255, 255, 255, 0.13);
      backdrop-filter: blur(22px) saturate(185%);
      -webkit-backdrop-filter: blur(22px) saturate(185%);
      box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.16),
        0 12px 36px rgba(0, 0, 0, 0.42);
      transition: background 220ms ease, border-color 220ms ease, box-shadow 220ms ease;
    }

    header.hv-nav-glass.scrolled {
      background: rgba(7, 12, 23, 0.78);
      border-color: var(--line-strong);
      box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.18),
        0 18px 46px rgba(0, 0, 0, 0.62);
    }

    .nav-left {
      display: flex;
      align-items: center;
      gap: 24px;
      min-width: 0;
    }

    .brand-group {
      display: flex;
      align-items: center;
      gap: 9px;
      text-decoration: none;
      color: var(--ink);
      flex-shrink: 0;
    }

    .brand-logo {
      width: 26px;
      height: 26px;
      border-radius: 7px;
      box-shadow: 0 0 16px var(--accent-glow);
    }

    .brand-title {
      font-size: 16.5px;
      font-weight: 700;
      letter-spacing: -0.025em;
    }

    .brand-status-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--up);
      box-shadow: 0 0 10px rgba(52, 211, 153, 0.85);
      cursor: pointer;
      flex-shrink: 0;
      animation: hvPulseDot 2.4s ease-in-out infinite;
    }

    @keyframes hvPulseDot {
      0%, 100% { transform: scale(1); opacity: 1; }
      50% { transform: scale(1.22); opacity: 0.75; }
    }

    .nav-links {
      display: flex;
      align-items: center;
      gap: 4px;
      list-style: none;
    }

    .nav-link {
      font-size: 13.5px;
      font-weight: 500;
      color: var(--ink-muted);
      text-decoration: none;
      padding: 6px 11px;
      border-radius: 999px;
      white-space: nowrap;
      transition: color 160ms ease, background 160ms ease;
    }

    .nav-link:hover {
      color: var(--ink);
      background: rgba(255, 255, 255, 0.08);
    }

    .nav-right {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-shrink: 0;
    }

    .nav-icon-link {
      width: 34px;
      height: 34px;
      border-radius: 10px;
      border: 1px solid var(--line);
      background: rgba(255, 255, 255, 0.04);
      color: var(--ink-muted);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      text-decoration: none;
      transition: color 160ms ease, border-color 160ms ease, background 160ms ease;
    }

    .nav-icon-link:hover {
      color: var(--ink);
      border-color: var(--line-strong);
      background: rgba(255, 255, 255, 0.09);
    }

    .btn-nav-primary {
      height: 36px;
      padding: 0 16px;
      border-radius: 999px;
      background: linear-gradient(135deg, #ffffff 0%, #dbeafe 100%);
      color: #050811;
      font-size: 13.5px;
      font-weight: 600;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      white-space: nowrap;
      box-shadow: 0 6px 20px rgba(255, 255, 255, 0.14);
      transition: transform 160ms ease, box-shadow 160ms ease;
    }

    .btn-nav-primary:hover {
      transform: translateY(-1px);
      box-shadow: 0 10px 26px rgba(255, 255, 255, 0.24);
    }

    /* Main Flow */
    main.landing-main {
      position: relative;
      z-index: 2;
      max-width: 1180px;
      margin: 0 auto;
      padding: 0 20px 44px;
    }

    /* Hero Stage */
    .hero-stage {
      position: relative;
      min-height: 100dvh;
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      text-align: center;
      padding: 108px 0 84px;
    }

    .hero-eyebrow {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 6px 14px;
      border-radius: 999px;
      background: rgba(12, 20, 38, 0.56);
      border: 1px solid var(--line-strong);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      font-size: 13px;
      font-weight: 500;
      color: var(--ink);
      margin-bottom: 22px;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.15);
    }

    .hero-eyebrow-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--accent);
      box-shadow: 0 0 10px var(--accent);
    }

    .hero-headline {
      font-size: clamp(38px, 6.2vw, 68px);
      font-weight: 800;
      letter-spacing: -0.04em;
      line-height: 1.05;
      max-width: 16ch;
      margin: 0 auto 18px;
      background: linear-gradient(180deg, #ffffff 10%, rgba(226, 238, 255, 0.86) 65%, var(--accent) 115%);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
      text-shadow: 0 0 40px rgba(56, 189, 248, 0.14);
    }

    .hero-subhead {
      font-size: clamp(15.5px, 1.8vw, 18px);
      color: var(--ink-muted);
      max-width: 58ch;
      margin: 0 auto 30px;
      line-height: 1.6;
    }

    /* Frosted Glass Auth Gateway */
    .auth-dock {
      width: 100%;
      max-width: 560px;
      padding: 20px 22px 22px;
      border-radius: 22px;
      background: var(--glass-bg);
      border: 1px solid var(--line-strong);
      backdrop-filter: blur(24px) saturate(185%);
      -webkit-backdrop-filter: blur(24px) saturate(185%);
      box-shadow:
        inset 0 1px 0 rgba(255, 255, 255, 0.18),
        0 26px 70px rgba(0, 0, 0, 0.56);
    }

    .auth-selector-tabs {
      display: inline-flex;
      padding: 4px;
      border-radius: 999px;
      background: rgba(4, 8, 16, 0.55);
      border: 1px solid var(--line);
      margin-bottom: 18px;
      gap: 4px;
    }

    .tab-trigger {
      border: none;
      background: transparent;
      color: var(--ink-muted);
      font-family: inherit;
      font-size: 13.5px;
      font-weight: 500;
      padding: 7px 18px;
      border-radius: 999px;
      cursor: pointer;
      transition: background 180ms ease, color 180ms ease, box-shadow 180ms ease;
    }

    .tab-trigger.active {
      background: rgba(255, 255, 255, 0.14);
      color: var(--ink);
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.22);
    }

    .auth-pane { display: none; }
    .auth-pane.active { display: block; }

    .cta-row {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 10px;
    }

    .btn-primary-glow {
      height: 44px;
      padding: 0 22px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.22);
      background: linear-gradient(135deg, var(--accent) 0%, var(--accent-2) 100%);
      color: var(--accent-ink);
      font-family: inherit;
      font-size: 14px;
      font-weight: 700;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      text-decoration: none;
      box-shadow: 0 10px 28px var(--accent-glow);
      transition: transform 160ms ease, box-shadow 160ms ease, filter 160ms ease;
    }

    .btn-primary-glow:hover {
      transform: translateY(-1px);
      filter: brightness(1.06);
      box-shadow: 0 14px 36px var(--accent-glow);
    }

    .btn-ghost-pill {
      height: 44px;
      padding: 0 20px;
      border-radius: 999px;
      border: 1px solid var(--line-strong);
      background: rgba(255, 255, 255, 0.05);
      color: var(--ink);
      font-family: inherit;
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      text-decoration: none;
      transition: background 160ms ease, border-color 160ms ease;
    }

    .btn-ghost-pill:hover {
      background: rgba(255, 255, 255, 0.11);
      border-color: rgba(255, 255, 255, 0.32);
    }

    .email-inline-form {
      display: flex;
      gap: 10px;
      flex-wrap: wrap;
      justify-content: center;
    }

    .input-auth-field {
      flex: 1;
      min-width: 240px;
      height: 44px;
      padding: 0 16px;
      border-radius: 999px;
      border: 1px solid var(--line-strong);
      background: rgba(4, 8, 16, 0.62);
      color: var(--ink);
      font-family: inherit;
      font-size: 14px;
      outline: none;
      transition: border-color 160ms ease, box-shadow 160ms ease;
    }

    .input-auth-field:focus {
      border-color: var(--accent);
      box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.18);
    }

    .auth-status-note {
      margin-top: 10px;
      font-size: 13px;
      color: var(--accent);
      min-height: 18px;
    }

    .google-btn-slot {
      display: flex;
      justify-content: center;
      align-items: center;
      min-height: 44px;
    }

    .btn-google-pill {
      height: 42px;
      width: 100%;
      max-width: 320px;
      padding: 0 18px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.24);
      background: #ffffff;
      color: #111827;
      font-family: inherit;
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
      transition: transform 160ms ease, background-color 160ms ease, box-shadow 160ms ease;
    }

    .btn-google-pill:hover {
      background: #f3f4f6;
      transform: translateY(-1px);
      box-shadow: 0 12px 28px rgba(0, 0, 0, 0.4);
    }

    .auth-divider-row {
      display: flex;
      align-items: center;
      gap: 12px;
      margin: 14px 0 12px;
    }

    .auth-divider-row::before,
    .auth-divider-row::after {
      content: '';
      flex: 1;
      height: 1px;
      background: var(--line);
    }

    .auth-divider-row span {
      font-size: 11px;
      font-weight: 500;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--ink-muted);
      white-space: nowrap;
    }

    .otp-step-panel {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .otp-target-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 8px 14px;
      border-radius: 12px;
      background: rgba(56, 189, 248, 0.08);
      border: 1px solid rgba(56, 189, 248, 0.24);
      font-size: 12.5px;
      color: var(--ink);
    }

    .otp-target-email {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 600;
    }

    .btn-otp-link {
      background: transparent;
      border: none;
      padding: 0;
      color: var(--accent);
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: color 150ms ease, opacity 150ms ease;
    }

    .btn-otp-link:hover:not(:disabled) {
      color: #bae6fd;
    }

    .btn-otp-link:disabled {
      color: var(--ink-muted);
      cursor: not-allowed;
      opacity: 0.72;
    }

    .input-otp-field {
      flex: 1;
      min-width: 190px;
      height: 44px;
      padding: 0 16px;
      border-radius: 999px;
      border: 1px solid var(--line-strong);
      background: rgba(4, 8, 16, 0.72);
      color: var(--ink);
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 18px;
      font-weight: 700;
      letter-spacing: 0.42em;
      text-align: center;
      outline: none;
      transition: border-color 160ms ease, box-shadow 160ms ease;
    }

    .input-otp-field:focus {
      border-color: var(--accent);
      box-shadow: 0 0 0 3px rgba(56, 189, 248, 0.2);
    }

    .otp-meta-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 12px;
      color: var(--ink-muted);
      padding: 0 4px;
    }

    .auth-guest-inline {
      display: inline-block;
      margin-top: 12px;
      font-size: 13px;
      color: var(--ink-muted);
      text-decoration: none;
      transition: color 150ms ease;
    }

    .auth-guest-inline:hover { color: var(--ink); }

    /* Live Hero Mini-Ticker Strip */
    .hero-ticker-strip {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 10px;
      margin-top: 22px;
      width: 100%;
      max-width: 760px;
    }

    .hero-ticker-pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 8px 14px;
      border-radius: 999px;
      background: rgba(9, 15, 28, 0.56);
      border: 1px solid var(--line);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      font-size: 13px;
      color: var(--ink);
      text-decoration: none;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.10);
      transition: border-color 160ms ease, transform 160ms ease;
    }

    .hero-ticker-pill:hover {
      border-color: var(--line-strong);
      transform: translateY(-1px);
    }

    .ht-coin { font-weight: 700; color: var(--ink); }
    .ht-px { color: var(--ink-muted); }
    .ht-chg { font-weight: 600; font-size: 12.5px; }
    .is-up { color: var(--up); }
    .is-down { color: var(--down); }

    /* Hero Bottom Bar */
    .hero-bottom-bar {
      position: absolute;
      bottom: 24px;
      left: 0;
      right: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 4px;
    }

    .hero-scroll-hint {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 7px 14px;
      border-radius: 999px;
      background: rgba(9, 15, 28, 0.50);
      border: 1px solid var(--line);
      backdrop-filter: blur(14px);
      font-size: 13px;
      font-weight: 500;
      color: var(--ink-muted);
      text-decoration: none;
      transition: color 160ms ease, border-color 160ms ease;
    }

    .hero-scroll-hint:hover {
      color: var(--ink);
      border-color: var(--line-strong);
    }

    .hv-palette-switcher {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 7px 12px;
      border-radius: 999px;
      background: rgba(9, 15, 28, 0.50);
      border: 1px solid var(--line);
      backdrop-filter: blur(14px);
    }

    .hv-swatch-btn {
      width: 15px;
      height: 15px;
      border-radius: 50%;
      border: 2px solid transparent;
      cursor: pointer;
      transition: transform 150ms ease, border-color 150ms ease, box-shadow 150ms ease;
    }

    .hv-swatch-btn.active {
      transform: scale(1.18);
      border-color: #ffffff;
      box-shadow: 0 0 10px rgba(255, 255, 255, 0.45);
    }

    /* Below-the-Fold Sections */
    section.hv-section {
      margin-top: 28px;
      scroll-margin-top: 90px;
    }

    .section-shell {
      padding: 28px 30px;
    }

    .section-head {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 22px;
    }

    .section-title-group h2 {
      font-size: clamp(22px, 2.5vw, 28px);
      font-weight: 700;
      letter-spacing: -0.025em;
      color: var(--ink);
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .section-title-group p {
      font-size: 14px;
      color: var(--ink-muted);
      margin-top: 4px;
      max-width: 62ch;
    }

    .live-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 10px;
      border-radius: 999px;
      background: var(--up-bg);
      border: 1px solid rgba(52, 211, 153, 0.3);
      color: var(--up);
      font-size: 11.5px;
      font-weight: 600;
      letter-spacing: 0.02em;
    }

    .live-pill-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--up);
      animation: hvPulseDot 1.8s ease-in-out infinite;
    }

    .filter-pills {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 6px;
      padding: 4px;
      border-radius: 999px;
      background: rgba(4, 8, 16, 0.48);
      border: 1px solid var(--line);
    }

    .filter-pill {
      border: none;
      background: transparent;
      color: var(--ink-muted);
      font-family: inherit;
      font-size: 12.5px;
      font-weight: 500;
      padding: 6px 13px;
      border-radius: 999px;
      cursor: pointer;
      transition: background 150ms ease, color 150ms ease;
    }

    .filter-pill.active {
      background: rgba(255, 255, 255, 0.14);
      color: var(--ink);
    }

    /* Section 1: Market Summary & Crypto Derivatives */
    .market-cards-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 14px;
      margin-bottom: 20px;
    }

    .market-metric-card {
      padding: 16px 18px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      text-decoration: none;
      color: inherit;
    }

    .mmc-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .mmc-symbol {
      font-size: 14px;
      font-weight: 700;
      color: var(--ink);
    }

    .mmc-badge {
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
    }

    .mmc-badge.up { background: var(--up-bg); color: var(--up); }
    .mmc-badge.down { background: var(--down-bg); color: var(--down); }

    .mmc-price {
      font-size: 21px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--ink);
    }

    .mmc-meta {
      display: flex;
      justify-content: space-between;
      font-size: 12px;
      color: var(--ink-muted);
      border-top: 1px solid rgba(255, 255, 255, 0.06);
      padding-top: 8px;
    }

    .table-scroll-wrap {
      width: 100%;
      overflow-x: auto;
      border-radius: 14px;
      border: 1px solid var(--line);
      background: rgba(6, 11, 22, 0.42);
    }

    table.hv-table {
      width: 100%;
      border-collapse: collapse;
      min-width: 680px;
      font-size: 13.5px;
    }

    table.hv-table th {
      text-align: left;
      font-size: 12px;
      font-weight: 600;
      color: var(--ink-muted);
      padding: 12px 16px;
      border-bottom: 1px solid var(--line);
      background: rgba(255, 255, 255, 0.02);
      white-space: nowrap;
    }

    table.hv-table th.num,
    table.hv-table td.num {
      text-align: right;
    }

    table.hv-table td {
      padding: 12px 16px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.05);
      color: var(--ink);
      vertical-align: middle;
    }

    table.hv-table tbody tr:last-child td { border-bottom: none; }

    table.hv-table tbody tr {
      transition: background 140ms ease;
    }

    table.hv-table tbody tr:hover {
      background: rgba(255, 255, 255, 0.045);
    }

    .pair-cell {
      display: flex;
      align-items: center;
      gap: 10px;
      font-weight: 600;
    }

    .pair-badge {
      width: 28px;
      height: 28px;
      border-radius: 9px;
      background: linear-gradient(135deg, rgba(56, 189, 248, 0.22), rgba(167, 139, 250, 0.22));
      border: 1px solid var(--line-strong);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 11px;
      font-weight: 700;
      color: var(--ink);
      flex-shrink: 0;
    }

    .pair-sub {
      font-size: 11.5px;
      font-weight: 400;
      color: var(--ink-muted);
      display: block;
    }

    .btn-table-trade {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 5px 12px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.07);
      border: 1px solid var(--line);
      color: var(--ink);
      font-size: 12.5px;
      font-weight: 500;
      text-decoration: none;
      transition: background 140ms ease, border-color 140ms ease, color 140ms ease;
    }

    .btn-table-trade:hover {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-ink);
    }

    /* Section 2: Economic Calendar */
    .cal-spotlight {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      padding: 14px 18px;
      margin-bottom: 16px;
      border-radius: 14px;
      background: linear-gradient(135deg, rgba(248, 113, 113, 0.12), rgba(251, 191, 36, 0.08));
      border: 1px solid rgba(251, 191, 36, 0.26);
    }

    .cal-spotlight-left {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .cal-spotlight-tag {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--warn);
    }

    .cal-spotlight-title {
      font-size: 15px;
      font-weight: 600;
      color: var(--ink);
    }

    .cal-spotlight-cd {
      font-size: 13px;
      font-weight: 600;
      color: var(--ink);
      padding: 6px 14px;
      border-radius: 999px;
      background: rgba(4, 8, 16, 0.5);
      border: 1px solid var(--line-strong);
      white-space: nowrap;
    }

    .impact-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 600;
    }

    .impact-high { background: var(--down-bg); color: var(--down); border: 1px solid rgba(248, 113, 113, 0.28); }
    .impact-medium { background: var(--warn-bg); color: var(--warn); border: 1px solid rgba(251, 191, 36, 0.28); }
    .impact-low { background: rgba(148, 163, 184, 0.14); color: var(--ink-muted); border: 1px solid rgba(148, 163, 184, 0.24); }

    .ev-ccy {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid var(--line);
      font-size: 12px;
      font-weight: 600;
    }

    .ev-cat {
      display: block;
      font-size: 11.5px;
      color: var(--ink-muted);
      margin-top: 2px;
    }

    /* Section 3: Live BTC Chart & Crypto Heatmap */
    .live-market-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.45fr) minmax(0, 1fr);
      gap: 20px;
      align-items: stretch;
    }

    .chart-card-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 16px;
    }

    .btc-header-meta {
      display: flex;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 10px;
    }

    .btc-live-px {
      font-size: 24px;
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--ink);
    }

    #hv-btc-chart {
      width: 100%;
      height: 380px;
      border-radius: 14px;
      border: 1px solid var(--line);
      background: rgba(4, 8, 16, 0.36);
      overflow: hidden;
    }

    .chart-foot-note {
      margin-top: 10px;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
      color: var(--ink-muted);
    }

    /* Crypto Heatmap */
    .heatmap-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      grid-auto-rows: 86px;
      gap: 10px;
    }

    .hm-tile {
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      text-align: center;
      padding: 10px 8px;
      border-radius: 14px;
      border: 1px solid rgba(255, 255, 255, 0.14);
      backdrop-filter: blur(12px);
      text-decoration: none;
      color: #ffffff;
      box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.16);
      transition: transform 180ms ease, border-color 180ms ease, filter 180ms ease;
    }

    .hm-tile:hover {
      transform: scale(1.03);
      border-color: rgba(255, 255, 255, 0.42);
      filter: brightness(1.12);
      z-index: 2;
    }

    .hm-tile.hm-btc { grid-column: span 2; grid-row: span 2; }
    .hm-tile.hm-eth { grid-column: span 2; grid-row: span 1; }
    .hm-tile.hm-sol { grid-column: span 2; grid-row: span 1; }

    .hm-sym { font-weight: 700; font-size: 14px; letter-spacing: -0.01em; }
    .hm-tile.hm-btc .hm-sym { font-size: 22px; }
    .hm-chg { font-size: 12.5px; font-weight: 600; margin-top: 2px; }
    .hm-tile.hm-btc .hm-chg { font-size: 15px; }
    .hm-px { font-size: 11px; opacity: 0.85; margin-top: 2px; }

    /* Section 4: Extended Intro */
    .features-grid-2x2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
      margin-bottom: 20px;
    }

    .feature-glass-card {
      padding: 22px 24px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .feature-icon-box {
      width: 40px;
      height: 40px;
      border-radius: 12px;
      background: linear-gradient(135deg, rgba(56, 189, 248, 0.2), rgba(167, 139, 250, 0.16));
      border: 1px solid var(--line-strong);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--accent);
    }

    .feature-glass-card h3 {
      font-size: 17px;
      font-weight: 650;
      letter-spacing: -0.015em;
      color: var(--ink);
    }

    .feature-glass-card p {
      font-size: 14px;
      color: var(--ink-muted);
      line-height: 1.62;
    }

    .how-steps-bar {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 16px;
      padding: 22px 24px;
      border-radius: 18px;
      background: rgba(6, 11, 22, 0.45);
      border: 1px solid var(--line);
    }

    .how-step-num {
      font-size: 12px;
      font-weight: 700;
      color: var(--accent);
      margin-bottom: 6px;
    }

    .how-step h4 {
      font-size: 15px;
      font-weight: 600;
      color: var(--ink);
      margin-bottom: 4px;
    }

    .how-step p {
      font-size: 13.5px;
      color: var(--ink-muted);
      line-height: 1.55;
    }

    .how-cta-row {
      margin-top: 20px;
      display: flex;
      justify-content: center;
    }

    /* Section 5: Security */
    .security-row {
      display: grid;
      grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr);
      gap: 28px;
      align-items: center;
    }

    .security-list {
      list-style: none;
      margin: 16px 0 20px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .security-list li {
      position: relative;
      padding-left: 18px;
      font-size: 14px;
      color: var(--ink-muted);
    }

    .security-list li::before {
      content: '';
      position: absolute;
      left: 0;
      top: 9px;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--accent-3);
      box-shadow: 0 0 8px var(--accent-3);
    }

    .btn-text-action {
      border: 1px solid var(--line-strong);
      background: rgba(255, 255, 255, 0.06);
      color: var(--ink);
      font-family: inherit;
      font-size: 13.5px;
      font-weight: 500;
      padding: 9px 16px;
      border-radius: 999px;
      cursor: pointer;
      transition: background 150ms ease, border-color 150ms ease;
    }

    .btn-text-action:hover {
      background: rgba(255, 255, 255, 0.12);
      border-color: var(--accent);
    }

    .siwe-code-box {
      padding: 20px 22px;
      border-radius: 16px;
      background: rgba(4, 8, 16, 0.62);
      border: 1px solid var(--line);
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12.8px;
      line-height: 1.7;
      color: var(--ink-muted);
      overflow-x: auto;
    }

    /* Footer */
    footer.hv-footer {
      margin-top: 28px;
      padding: 20px 26px;
      border-radius: 18px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      font-size: 13px;
      color: var(--ink-muted);
    }

    .footer-links {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
    }

    .footer-links a {
      color: var(--ink-muted);
      text-decoration: none;
      cursor: pointer;
      transition: color 150ms ease;
    }

    .footer-links a:hover { color: var(--ink); }

    /* Modals */
    .modal-backdrop-layer {
      position: fixed;
      inset: 0;
      background: rgba(2, 5, 12, 0.76);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      z-index: 9999;
      display: none;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }

    .modal-dialog-box {
      width: 100%;
      max-width: 680px;
      max-height: 86dvh;
      background: rgba(11, 19, 36, 0.88);
      border: 1px solid var(--line-strong);
      border-radius: 20px;
      backdrop-filter: blur(24px);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      box-shadow: 0 32px 80px rgba(0, 0, 0, 0.78);
    }

    .modal-header-strip {
      padding: 18px 24px;
      border-bottom: 1px solid var(--line);
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-shrink: 0;
    }

    .modal-headline-text {
      font-size: 16px;
      font-weight: 600;
      color: var(--ink);
    }

    .modal-close-btn {
      width: 30px;
      height: 30px;
      border-radius: 999px;
      border: 1px solid var(--line);
      background: transparent;
      color: var(--ink-muted);
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .modal-close-btn:hover { color: var(--ink); border-color: var(--line-strong); }

    .modal-scrollable-body {
      padding: 22px 24px;
      overflow-y: auto;
      font-size: 14.5px;
      line-height: 1.65;
      color: var(--ink-muted);
      flex: 1;
      min-height: 0;
    }

    .modal-scrollable-body h3 {
      font-size: 15px;
      font-weight: 600;
      color: var(--ink);
      margin: 18px 0 6px;
    }

    .modal-scrollable-body h3:first-child { margin-top: 0; }
    .modal-scrollable-body p { margin-bottom: 12px; }
    .modal-scrollable-body code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 13px;
      color: var(--accent);
    }

    .modal-footer-strip {
      padding: 14px 24px;
      border-top: 1px solid var(--line);
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-shrink: 0;
    }

    .btn-modal-accept {
      height: 36px;
      padding: 0 18px;
      border-radius: 999px;
      border: none;
      background: var(--accent);
      color: var(--accent-ink);
      font-family: inherit;
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
    }

    .contact-channel-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 14px 0;
      border-bottom: 1px solid var(--line);
      color: var(--ink);
      text-decoration: none;
    }

    .contact-channel-row:last-child { border-bottom: none; }
    .contact-channel-row:hover { color: var(--accent); }

    .admin-vault-dialog {
      max-width: 440px;
      border-color: rgba(248, 113, 113, 0.35);
    }

    .landing-toast-pill {
      position: fixed;
      bottom: 24px;
      right: 24px;
      padding: 12px 18px;
      border-radius: 14px;
      background: rgba(11, 19, 36, 0.92);
      border: 1px solid var(--accent-2);
      backdrop-filter: blur(18px);
      color: var(--ink);
      font-size: 13.5px;
      font-weight: 500;
      z-index: 10000;
      display: none;
      align-items: center;
      gap: 8px;
      box-shadow: 0 18px 40px rgba(0, 0, 0, 0.65);
    }

    /* Responsive */
    @media (max-width: 1060px) {
      .nav-links { display: none; }
      .market-cards-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .live-market-grid { grid-template-columns: 1fr; }
      .security-row { grid-template-columns: 1fr; }
    }

    @media (max-width: 720px) {
      .hv-nav-wrap { padding: 10px 12px 0; }
      header.hv-nav-glass { height: 54px; padding: 0 10px 0 14px; border-radius: 15px; }
      main.landing-main { padding: 0 12px 32px; }
      .hero-stage { padding: 96px 0 80px; }
      .auth-dock { padding: 16px; border-radius: 18px; }
      .section-shell { padding: 20px 16px; border-radius: 18px; }
      .market-cards-grid { grid-template-columns: 1fr 1fr; gap: 10px; }
      .features-grid-2x2 { grid-template-columns: 1fr; }
      .how-steps-bar { grid-template-columns: 1fr; }
      #hv-btc-chart { height: 300px; }
      .heatmap-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: 78px; }
      .hm-tile.hm-btc { grid-column: span 2; grid-row: span 1; }
      .email-inline-form .input-auth-field { min-width: 100%; }
      .email-inline-form .btn-primary-glow,
      .cta-row .btn-primary-glow,
      .cta-row .btn-ghost-pill { width: 100%; }
      footer.hv-footer { flex-direction: column; align-items: flex-start; padding: 18px; }
    }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.001ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.001ms !important;
        scroll-behavior: auto !important;
      }
    }
  </style>
</head>
<body>
  <canvas id="hv-quantum-canvas" aria-hidden="true"></canvas>
  <div class="canvas-scrim" aria-hidden="true"></div>

  <!-- Floating Frosted-Glass Navbar -->
  <div class="hv-nav-wrap">
    <header class="hv-nav-glass" id="hv-top-nav">
      <div class="nav-left">
        <a href="/" class="brand-group">
          <img src="/public/favicon.svg?v=3" alt="Hyperview" class="brand-logo">
          <span class="brand-title">Hyperview</span>
          <span class="brand-status-dot" title="Core operational"></span>
        </a>
        <ul class="nav-links">
          <li><a href="#markets" class="nav-link">Markets</a></li>
          <li><a href="#calendar" class="nav-link">Calendar</a></li>
          <li><a href="#live-market" class="nav-link">BTC Chart</a></li>
          <li><a href="#overview" class="nav-link">Overview</a></li>
          <li><a href="#security" class="nav-link">Security</a></li>
        </ul>
      </div>
      <div class="nav-right">
        <a href="https://github.com/Doffyyyy/TradingView-API" target="_blank" rel="noopener noreferrer" class="nav-icon-link" aria-label="GitHub repository" title="GitHub">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z"/></svg>
        </a>
        <a href="/terminal" class="btn-nav-primary">Open terminal</a>
      </div>
    </header>
  </div>

  <main class="landing-main">
    <!-- Hero Stage -->
    <section class="hero-stage">
      <div class="hero-eyebrow">
        <span class="hero-eyebrow-dot"></span>
        <span>Non-custodial crypto terminal &middot; Live derivatives &amp; macro feeds</span>
      </div>
      <h1 class="hero-headline">Precision charts and DEX execution.</h1>
      <p class="hero-subhead">Track live perpetual derivatives, macro catalysts, and real-time Bitcoin price action before routing orders directly to Hyperliquid or Variational Omni.</p>

      <div class="auth-dock" id="gateway-console">
        <div class="auth-selector-tabs" role="tablist" aria-label="Sign-in method">
          <button type="button" class="tab-trigger active" data-tab-target="pane-wallet" role="tab" aria-selected="true">Web3 wallet</button>
          <button type="button" class="tab-trigger" data-tab-target="pane-google" role="tab" aria-selected="false">Google / Email</button>
        </div>

        <div class="auth-pane active" id="pane-wallet" role="tabpanel">
          <div class="cta-row">
            <button type="button" class="btn-primary-glow" id="btn-login-wallet">
              <span id="btn-login-wallet-label">Connect EVM Wallet &amp; Sign In</span>
              <span aria-hidden="true">&rsaquo;</span>
            </button>
            <a href="/terminal" class="btn-ghost-pill">Explore guest mode</a>
          </div>
          <div id="wallet-auth-status-text" class="auth-status-note"></div>
        </div>

        <div class="auth-pane" id="pane-google" role="tabpanel">
          <div class="google-btn-slot" id="google-signin-slot">
            <button type="button" class="btn-google-pill" id="btn-google-fallback">
              <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" fill="#EA4335"/></svg>
              <span>Continue with Google</span>
            </button>
          </div>

          <div class="auth-divider-row"><span>or verify with 6-digit Email OTP</span></div>

          <div id="login-email-step1">
            <div class="email-inline-form">
              <input type="email" class="input-auth-field" id="login-email-input" placeholder="Enter your email address" autocomplete="email">
              <button type="button" class="btn-primary-glow" id="btn-login-email">
                <span id="btn-login-email-label">Send OTP</span>
                <span aria-hidden="true">&rsaquo;</span>
              </button>
            </div>
          </div>

          <div id="login-email-step2" class="otp-step-panel" style="display:none;">
            <div class="otp-target-bar">
              <span class="otp-target-email" id="login-otp-target-email"></span>
              <button type="button" class="btn-otp-link" id="btn-login-change-email">Change</button>
            </div>
            <div class="email-inline-form">
              <input type="text" class="input-otp-field" id="login-otp-input" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="000000" aria-label="6-digit OTP code">
              <button type="button" class="btn-primary-glow" id="btn-login-verify-otp">
                <span id="btn-login-verify-otp-label">Verify</span>
                <span aria-hidden="true">&rsaquo;</span>
              </button>
            </div>
            <div class="otp-meta-row">
              <span>Valid for 5 minutes</span>
              <button type="button" class="btn-otp-link" id="btn-login-resend-otp" disabled>Resend in 60s</button>
            </div>
          </div>

          <div id="email-auth-status-text" class="auth-status-note"></div>
          <a href="/terminal" class="auth-guest-inline">Or explore guest terminal &rsaquo;</a>
        </div>
      </div>

      <div class="hero-ticker-strip" id="hv-hero-tickers">
        <a href="/terminal" class="hero-ticker-pill" data-hero-coin="BTC"><span class="ht-coin">BTC</span><span class="ht-px">--</span><span class="ht-chg">--</span></a>
        <a href="/terminal" class="hero-ticker-pill" data-hero-coin="ETH"><span class="ht-coin">ETH</span><span class="ht-px">--</span><span class="ht-chg">--</span></a>
        <a href="/terminal" class="hero-ticker-pill" data-hero-coin="SOL"><span class="ht-coin">SOL</span><span class="ht-px">--</span><span class="ht-chg">--</span></a>
        <a href="/terminal" class="hero-ticker-pill" data-hero-coin="HYPE"><span class="ht-coin">HYPE</span><span class="ht-px">--</span><span class="ht-chg">--</span></a>
      </div>

      <div class="hero-bottom-bar">
        <a href="#markets" class="hero-scroll-hint">Live markets &rsaquo;</a>
        <div class="hv-palette-switcher" role="group" aria-label="Color theme">
          <button type="button" class="hv-swatch-btn active" data-set-theme="cosmic" aria-label="Cosmic Cyber theme" title="Cosmic Nebula" style="background: linear-gradient(135deg, #38bdf8, #a78bfa);"></button>
          <button type="button" class="hv-swatch-btn" data-set-theme="amber" aria-label="Obsidian and Amber theme" title="Obsidian &amp; Amber" style="background: linear-gradient(135deg, #f6c85f, #ff7a5c);"></button>
          <button type="button" class="hv-swatch-btn" data-set-theme="emerald" aria-label="Pine and Lime theme" title="Pine &amp; Emerald" style="background: linear-gradient(135deg, #3ff2c5, #b6ff00);"></button>
        </div>
      </div>
    </section>

    <!-- Section 1: Market Summary & Crypto Derivatives -->
    <section class="hv-section" id="markets">
      <div class="glass-panel section-shell">
        <div class="section-head">
          <div class="section-title-group">
            <h2>Market Summary &amp; Crypto Derivatives <span class="live-pill"><span class="live-pill-dot"></span>Live</span></h2>
            <p>Real-time Hyperliquid perpetual mark prices, 24h momentum, hourly funding rates, open interest, and notional volume.</p>
          </div>
          <div class="filter-pills" id="hv-deriv-filters">
            <button type="button" class="filter-pill active" data-deriv-filter="all">All</button>
            <button type="button" class="filter-pill" data-deriv-filter="majors">Majors</button>
            <button type="button" class="filter-pill" data-deriv-filter="alts">Alts</button>
          </div>
        </div>

        <div class="market-cards-grid" id="hv-market-cards">
          <a href="/terminal" class="glass-card market-metric-card" data-card-coin="BTC">
            <div class="mmc-top"><span class="mmc-symbol">BTC-PERP</span><span class="mmc-badge up">--</span></div>
            <div class="mmc-price">--</div>
            <div class="mmc-meta"><span>Funding --</span><span>OI --</span></div>
          </a>
          <a href="/terminal" class="glass-card market-metric-card" data-card-coin="ETH">
            <div class="mmc-top"><span class="mmc-symbol">ETH-PERP</span><span class="mmc-badge up">--</span></div>
            <div class="mmc-price">--</div>
            <div class="mmc-meta"><span>Funding --</span><span>OI --</span></div>
          </a>
          <a href="/terminal" class="glass-card market-metric-card" data-card-coin="SOL">
            <div class="mmc-top"><span class="mmc-symbol">SOL-PERP</span><span class="mmc-badge up">--</span></div>
            <div class="mmc-price">--</div>
            <div class="mmc-meta"><span>Funding --</span><span>OI --</span></div>
          </a>
          <a href="/terminal" class="glass-card market-metric-card" data-card-coin="HYPE">
            <div class="mmc-top"><span class="mmc-symbol">HYPE-PERP</span><span class="mmc-badge up">--</span></div>
            <div class="mmc-price">--</div>
            <div class="mmc-meta"><span>Funding --</span><span>OI --</span></div>
          </a>
        </div>

        <div class="table-scroll-wrap">
          <table class="hv-table">
            <thead>
              <tr>
                <th>Contract</th>
                <th class="num">Mark price</th>
                <th class="num">24h change</th>
                <th class="num">Funding (1h)</th>
                <th class="num">Open interest</th>
                <th class="num">24h volume</th>
                <th class="num">Action</th>
              </tr>
            </thead>
            <tbody id="hv-derivatives-body">
              <tr><td colspan="7" style="text-align: center; color: var(--ink-muted); padding: 24px;">Loading live derivatives data...</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- Section 2: Economic Calendar -->
    <section class="hv-section" id="calendar">
      <div class="glass-panel section-shell">
        <div class="section-head">
          <div class="section-title-group">
            <h2>Economic Calendar</h2>
            <p>Upcoming global macro releases affecting dollar liquidity, yields, and crypto volatility (times shown in UTC+7).</p>
          </div>
          <div class="filter-pills" id="hv-cal-filters">
            <button type="button" class="filter-pill active" data-cal-filter="all">All</button>
            <button type="button" class="filter-pill" data-cal-filter="high">High impact</button>
            <button type="button" class="filter-pill" data-cal-filter="usd">USD</button>
          </div>
        </div>

        <div class="cal-spotlight" id="hv-cal-spotlight" style="display: none;">
          <div class="cal-spotlight-left">
            <span class="cal-spotlight-tag">Next high-impact catalyst</span>
            <span class="cal-spotlight-title" id="hv-cal-spot-title">--</span>
          </div>
          <span class="cal-spotlight-cd" id="hv-cal-spot-cd">--</span>
        </div>

        <div class="table-scroll-wrap">
          <table class="hv-table">
            <thead>
              <tr>
                <th>Date / time (UTC+7)</th>
                <th>Currency</th>
                <th>Event</th>
                <th>Impact</th>
                <th class="num">Forecast</th>
                <th class="num">Previous</th>
              </tr>
            </thead>
            <tbody id="hv-calendar-body">
              <tr><td colspan="6" style="text-align: center; color: var(--ink-muted); padding: 24px;">Loading upcoming macro events...</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- Section 3: Live Running Bitcoin Chart & Crypto Heatmap -->
    <section class="hv-section" id="live-market">
      <div class="live-market-grid">
        <div class="glass-panel section-shell">
          <div class="chart-card-head">
            <div>
              <div style="font-size: 13px; color: var(--ink-muted); margin-bottom: 4px; display: flex; align-items: center; gap: 8px;">
                <span>Bitcoin (BTC / USDT)</span>
                <span class="live-pill" id="hv-btc-ws-badge"><span class="live-pill-dot"></span>Live</span>
              </div>
              <div class="btc-header-meta">
                <span class="btc-live-px" id="hv-btc-live-px">--</span>
                <span class="mmc-badge up" id="hv-btc-live-chg">--</span>
              </div>
            </div>
            <div class="filter-pills" id="hv-btc-tf-pills">
              <button type="button" class="filter-pill" data-tf="15" data-ws="15m">15m</button>
              <button type="button" class="filter-pill active" data-tf="60" data-ws="1h">1H</button>
              <button type="button" class="filter-pill" data-tf="240" data-ws="4h">4H</button>
              <button type="button" class="filter-pill" data-tf="D" data-ws="1d">1D</button>
            </div>
          </div>
          <div id="hv-btc-chart"></div>
          <div class="chart-foot-note">
            <span id="hv-btc-status">Connecting live Binance candlestick feed...</span>
            <a href="/terminal" style="color: var(--accent); text-decoration: none; font-weight: 500;">Open full chart &amp; indicators &rsaquo;</a>
          </div>
        </div>

        <div class="glass-panel section-shell" style="display: flex; flex-direction: column;">
          <div class="chart-card-head" style="margin-bottom: 14px;">
            <div class="section-title-group">
              <h2 style="font-size: 20px;">Crypto Heatmap</h2>
              <p style="font-size: 13px;">24h momentum across major L1, AI, DeFi, and perpetual markets.</p>
            </div>
          </div>
          <div class="heatmap-grid" id="hv-heatmap-grid" style="flex: 1;">
            <div style="grid-column: 1 / -1; text-align: center; color: var(--ink-muted); padding: 40px 0;">Loading market heatmap...</div>
          </div>
          <div class="chart-foot-note" style="margin-top: 12px;">
            <span>Green = 24h gain &middot; Red = 24h pullback</span>
            <span id="hv-heatmap-updated">Auto-refresh 15s</span>
          </div>
        </div>
      </div>
    </section>

    <!-- Section 4: Extended Platform Introduction -->
    <section class="hv-section" id="overview">
      <div class="glass-panel section-shell">
        <div class="section-head">
          <div class="section-title-group">
            <h2>Built for serious execution</h2>
            <p>Everything needed to analyze market structure, monitor macro catalysts, route DEX orders, and review your trading edge inside one fast browser workspace.</p>
          </div>
        </div>

        <div class="features-grid-2x2">
          <div class="glass-card feature-glass-card">
            <div class="feature-icon-box" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
            </div>
            <h3>Rust WASM charting engine</h3>
            <p>Direct Binance Vision and Hyperliquid feeds paired with compiled WebAssembly indicators, GPU-composited radar scan overlays, and clear entry/TP/SL markers directly on the chart.</p>
          </div>
          <div class="glass-card feature-glass-card">
            <div class="feature-icon-box" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>
            </div>
            <h3>Direct DEX execution</h3>
            <p>Connect Hyperliquid or Variational Omni inside the unified DEX &amp; Positions workspace for manual order routing, real-time position monitoring, and instant order cleanup.</p>
          </div>
          <div class="glass-card feature-glass-card">
            <div class="feature-icon-box" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><path d="M12 7v4"/><line x1="8" y1="16" x2="8" y2="16"/><line x1="16" y1="16" x2="16" y2="16"/></svg>
            </div>
            <h3>Optional auto-trade engine</h3>
            <p>Off by default with zero background load until you toggle it on. Pick from built-in strategies or write your own, control order size and max positions, and follow live activity logs.</p>
          </div>
          <div class="glass-card feature-glass-card">
            <div class="feature-icon-box" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            </div>
            <h3>Personal daily PnL journal</h3>
            <p>Clean per-account trade calendar stored locally for your privacy. Log realized trades, track monthly win-rate and drawdown metrics, and export CSV reports in one click.</p>
          </div>
        </div>

        <div class="how-steps-bar">
          <div class="how-step">
            <div class="how-step-num">01 &middot; Authenticate</div>
            <h4>Non-custodial sign-in</h4>
            <p>Sign a single-use EIP-4361 message with your EVM wallet or use an isolated email session. No gas fee, no fund custody.</p>
          </div>
          <div class="how-step">
            <div class="how-step-num">02 &middot; Analyze</div>
            <h4>Live charts &amp; macro flow</h4>
            <p>Inspect multi-timeframe candles, derivatives funding, open interest, and upcoming high-impact economic events side by side.</p>
          </div>
          <div class="how-step">
            <div class="how-step-num">03 &middot; Execute</div>
            <h4>Manual or automated DEX</h4>
            <p>Place orders directly on Hyperliquid or Variational, or flip the Auto Trade switch to run your chosen strategy automatically.</p>
          </div>
        </div>

        <div class="how-cta-row">
          <a href="/terminal" class="btn-primary-glow" style="padding: 0 28px;">Launch Hyperview Terminal <span aria-hidden="true">&rsaquo;</span></a>
        </div>
      </div>
    </section>

    <!-- Section 5: Non-Custodial Security -->
    <section class="hv-section" id="security">
      <div class="glass-panel section-shell">
        <div class="security-row">
          <div>
            <h2 style="font-size: clamp(22px, 2.4vw, 26px); font-weight: 700; letter-spacing: -0.02em;">Cryptographic sign-in</h2>
            <p style="font-size: 14.5px; color: var(--ink-muted); margin-top: 8px; max-width: 56ch;">Identity is proven mathematically through standard wallet signatures or verified email sessions. Private keys never leave your device.</p>
            <ul class="security-list">
              <li>Single-use 256-bit EIP-4361 nonce challenges with 5-minute expiration.</li>
              <li>HMAC-signed HttpOnly session cookies built for stateless cloud restarts.</li>
              <li>Per-account isolation for watchlists, DEX configs, and personal trade logs.</li>
            </ul>
            <button type="button" class="btn-text-action" onclick="openLegalModal('security-audit')">Security architecture audit</button>
          </div>
          <div class="siwe-code-box">
            <div style="color: var(--ink-muted); margin-bottom: 6px;">// EIP-4361 challenge format</div>
            <div style="color: var(--ink);">${domain} wants you to sign in:</div>
            <div style="color: var(--accent);">0x71C...4e79</div>
            <div style="margin: 10px 0; border-top: 1px solid var(--line);"></div>
            <div>URI: https://${domain}</div>
            <div>Version: 1 | Chain: 1</div>
            <div>Nonce: 35fd851c64c9b78e568d51b68d8a</div>
            <div style="margin-top: 10px; color: var(--accent-3);">// Recovered via secp256k1: valid</div>
          </div>
        </div>
      </div>
    </section>

    <!-- Frosted-Glass Footer -->
    <footer class="glass-panel hv-footer" id="contact">
      <div>&copy; 2026 Hyperview. Non-custodial trading terminal.</div>
      <div class="footer-links">
        <a href="/terminal">Terminal</a>
        <a onclick="openLegalModal('terms')">Terms</a>
        <a onclick="openLegalModal('privacy')">Privacy</a>
        <a onclick="openLegalModal('disclaimer')">Risk Disclaimer</a>
        <a onclick="openLegalModal('contact')">Contact</a>
        <a href="https://github.com/Doffyyyy/TradingView-API" target="_blank" rel="noopener noreferrer">GitHub</a>
        <a href="https://t.me/_teml" target="_blank" rel="noopener noreferrer">Telegram</a>
        <a href="https://x.com/_teml" target="_blank" rel="noopener noreferrer">X</a>
      </div>
    </footer>
  </main>

  <!-- Legal & Contact Modal -->
  <div class="modal-backdrop-layer" id="legal-modal-backdrop">
    <div class="modal-dialog-box" role="dialog" aria-modal="true" aria-labelledby="legal-modal-title">
      <div class="modal-header-strip">
        <div class="modal-headline-text" id="legal-modal-title">Terms of Service</div>
        <button type="button" class="modal-close-btn" onclick="closeLegalModal()" aria-label="Close">&#10005;</button>
      </div>
      <div class="modal-scrollable-body" id="legal-modal-body"></div>
      <div class="modal-footer-strip">
        <span style="font-size: 13px; color: var(--ink-muted);" id="legal-modal-foot-meta">Hyperview Compliance</span>
        <button type="button" class="btn-modal-accept" onclick="closeLegalModal()">Close</button>
      </div>
    </div>
  </div>

  <!-- Stealth Admin Vault Modal (Ctrl+Shift+A, triple-click status dot, or ?mode=vault) -->
  <div class="modal-backdrop-layer" id="admin-vault-backdrop">
    <div class="modal-dialog-box admin-vault-dialog" role="dialog" aria-modal="true" aria-label="Operator Vault">
      <div class="modal-header-strip">
        <div class="modal-headline-text" style="color: #fca5a5;">Operator Vault</div>
        <button type="button" class="modal-close-btn" onclick="closeAdminVaultModal()" aria-label="Close">&#10005;</button>
      </div>
      <div class="modal-scrollable-body">
        <p style="font-size: 13.5px; margin-bottom: 14px;">Enter the configured operator master key from the server environment to authorize admin privileges.</p>
        <input type="password" id="stealth-vault-key-input" class="input-auth-field" placeholder="Master key" style="width: 100%; border-radius: 10px; margin-bottom: 12px;" onkeydown="if(event.key==='Enter') submitStealthAdminKey()">
        <button type="button" class="btn-primary-glow" id="btn-submit-vault" onclick="submitStealthAdminKey()" style="width: 100%;">Authorize</button>
        <div id="vault-auth-status" style="margin-top: 12px; font-size: 13px; text-align: center; min-height: 18px;"></div>
      </div>
    </div>
  </div>

  <div class="landing-toast-pill" id="landing-toast"></div>

  <script>
    const HV_DOMAIN = ${JSON.stringify(domain)};
    const prefersReducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function escHtml(v) {
      return String(v == null ? '' : v)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    const THEME_RGB = {
      cosmic: {
        nebulaA: [56, 189, 248],
        nebulaB: [139, 92, 246],
        nebulaC: [45, 212, 191],
        grid: [96, 165, 250],
        node: [186, 230, 253],
        edge: [56, 189, 248],
        packet: [63, 242, 197],
      },
      amber: {
        nebulaA: [246, 200, 95],
        nebulaB: [255, 122, 92],
        nebulaC: [217, 119, 6],
        grid: [245, 158, 11],
        node: [254, 243, 199],
        edge: [246, 200, 95],
        packet: [255, 122, 92],
      },
      emerald: {
        nebulaA: [63, 242, 197],
        nebulaB: [16, 185, 129],
        nebulaC: [182, 255, 0],
        grid: [52, 211, 153],
        node: [209, 250, 229],
        edge: [63, 242, 197],
        packet: [182, 255, 0],
      },
    };

    let activeTheme = 'cosmic';
    try {
      const saved = localStorage.getItem('hv_login_theme');
      if (saved && THEME_RGB[saved]) activeTheme = saved;
    } catch (_) {}

    function lerp(a, b, t) { return a + (b - a) * t; }
    function lerpRgb(c1, c2, t) {
      return [
        Math.round(lerp(c1[0], c2[0], t)),
        Math.round(lerp(c1[1], c2[1], t)),
        Math.round(lerp(c1[2], c2[2], t)),
      ];
    }

    const curPalette = {
      nebulaA: THEME_RGB[activeTheme].nebulaA.slice(),
      nebulaB: THEME_RGB[activeTheme].nebulaB.slice(),
      nebulaC: THEME_RGB[activeTheme].nebulaC.slice(),
      grid: THEME_RGB[activeTheme].grid.slice(),
      node: THEME_RGB[activeTheme].node.slice(),
      edge: THEME_RGB[activeTheme].edge.slice(),
      packet: THEME_RGB[activeTheme].packet.slice(),
    };

    function applyTheme(themeKey, persist) {
      if (!THEME_RGB[themeKey]) return;
      activeTheme = themeKey;
      document.documentElement.setAttribute('data-theme', themeKey);
      document.querySelectorAll('.hv-swatch-btn').forEach(function (btn) {
        btn.classList.toggle('active', btn.dataset.setTheme === themeKey);
      });
      if (persist) {
        try { localStorage.setItem('hv_login_theme', themeKey); } catch (_) {}
      }
      if (prefersReducedMotion && typeof window.__drawQuantumStatic === 'function') {
        Object.keys(curPalette).forEach(function (k) { curPalette[k] = THEME_RGB[themeKey][k].slice(); });
        window.__drawQuantumStatic();
      }
    }

    applyTheme(activeTheme, false);
    document.querySelectorAll('.hv-swatch-btn').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        applyTheme(btn.dataset.setTheme, true);
      });
    });

    function showToast(msg, isError) {
      const toast = document.getElementById('landing-toast');
      if (!toast) return;
      toast.textContent = msg;
      toast.style.borderColor = isError ? '#ef4444' : 'var(--accent-2)';
      toast.style.display = 'flex';
      setTimeout(function () { toast.style.display = 'none'; }, 4000);
    }

    // Header scroll deepening
    const topNav = document.getElementById('hv-top-nav');
    function syncNavScroll() {
      if (topNav) topNav.classList.toggle('scrolled', window.scrollY > 18);
    }
    window.addEventListener('scroll', syncNavScroll, { passive: true });
    syncNavScroll();

    // Auth method switcher
    document.querySelectorAll('.tab-trigger').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.tab-trigger').forEach(function (b) {
          b.classList.remove('active');
          b.setAttribute('aria-selected', 'false');
        });
        document.querySelectorAll('.auth-pane').forEach(function (p) { p.classList.remove('active'); });
        btn.classList.add('active');
        btn.setAttribute('aria-selected', 'true');
        const target = btn.getAttribute('data-tab-target');
        if (target) {
          const el = document.getElementById(target);
          if (el) el.classList.add('active');
        }
      });
    });

    // 1. Web3 Wallet Sign-In (EIP-4361 SIWE)
    const walletBtn = document.getElementById('btn-login-wallet');
    if (walletBtn) {
      walletBtn.addEventListener('click', async function () {
        const statusText = document.getElementById('wallet-auth-status-text');
        const btnLabel = document.getElementById('btn-login-wallet-label');
        if (!window.ethereum) {
          showToast('No EVM wallet detected. Install MetaMask, Rabby, or Phantom.', true);
          if (statusText) statusText.textContent = 'Install MetaMask, Rabby, or Phantom to sign in with a wallet.';
          return;
        }
        try {
          if (btnLabel) btnLabel.textContent = 'Connecting...';
          if (statusText) statusText.textContent = 'Requesting account permission from wallet...';
          const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
          if (!accounts || accounts.length === 0) throw new Error('No account selected');
          const userAddress = accounts[0];

          if (statusText) statusText.textContent = 'Requesting EIP-4361 nonce challenge...';
          const nonceRes = await fetch('/api/auth/wallet/nonce', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ address: userAddress })
          });
          const nonceData = await nonceRes.json();
          if (!nonceData.success) throw new Error(nonceData.error || 'Failed to generate nonce');

          if (statusText) statusText.textContent = 'Sign the message in your wallet (0 gas fee)...';
          if (btnLabel) btnLabel.textContent = 'Awaiting signature...';
          const signature = await window.ethereum.request({
            method: 'personal_sign',
            params: [nonceData.message, userAddress]
          });

          if (statusText) statusText.textContent = 'Verifying signature...';
          const verifyRes = await fetch('/api/auth/wallet/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ address: userAddress, signature: signature, message: nonceData.message })
          });
          const verifyData = await verifyRes.json();
          if (verifyData.success) {
            showToast('Signed in successfully. Opening terminal...');
            setTimeout(function () { window.location.href = '/terminal'; }, 600);
          } else {
            throw new Error(verifyData.error || 'Verification failed');
          }
        } catch (err) {
          showToast(err.message, true);
          if (statusText) statusText.textContent = err.message;
        } finally {
          if (btnLabel) btnLabel.textContent = 'Connect EVM Wallet & Sign In';
        }
      });
    }

    // 2. Google Sign-In (GIS) + 6-digit Email OTP Verification
    const HV_GOOGLE_CLIENT_ID = ${JSON.stringify(googleClientId)};
    const HV_EMAIL_OTP_CONFIGURED = ${JSON.stringify(emailOtpConfigured)};
    let loginOtpEmail = '';
    let loginOtpCooldownTimer = null;
    let loginGoogleInitialized = false;

    function setEmailAuthStatus(msg, isError) {
      const el = document.getElementById('email-auth-status-text');
      if (!el) return;
      el.style.color = isError ? '#f87171' : 'var(--accent)';
      el.textContent = msg || '';
    }

    async function handleGoogleCredential(response) {
      if (!response || !response.credential) {
        showToast('Google sign-in returned no credential.', true);
        return;
      }
      setEmailAuthStatus('Verifying Google account...', false);
      try {
        const res = await fetch('/api/auth/google/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ credential: response.credential })
        });
        const data = await res.json();
        if (data.success) {
          showToast('Welcome, ' + (data.user.displayId || data.user.email));
          setEmailAuthStatus('Google account verified. Redirecting...', false);
          setTimeout(function () { window.location.href = '/terminal'; }, 450);
        } else {
          showToast(data.error || 'Google sign-in failed', true);
          setEmailAuthStatus(data.error || 'Google sign-in failed', true);
        }
      } catch (e) {
        showToast(e.message, true);
        setEmailAuthStatus(e.message, true);
      }
    }

    function initGoogleSignInLogin() {
      const slot = document.getElementById('google-signin-slot');
      const fallbackBtn = document.getElementById('btn-google-fallback');
      if (!slot) return;

      if (!HV_GOOGLE_CLIENT_ID) {
        if (fallbackBtn) {
          fallbackBtn.addEventListener('click', function () {
            const msg = 'Google Sign-In chưa được cấu hình GOOGLE_CLIENT_ID trên server. Vui lòng dùng OTP Email hoặc ví Web3.';
            showToast(msg, true);
            setEmailAuthStatus(msg, true);
          });
        }
        return;
      }

      if (loginGoogleInitialized) return;
      let attempts = 0;
      const timer = setInterval(function () {
        attempts += 1;
        if (window.google && window.google.accounts && window.google.accounts.id) {
          clearInterval(timer);
          if (loginGoogleInitialized) return;
          loginGoogleInitialized = true;
          try {
            window.google.accounts.id.initialize({
              client_id: HV_GOOGLE_CLIENT_ID,
              callback: handleGoogleCredential,
              auto_select: false,
              cancel_on_tap_outside: true
            });
            slot.innerHTML = '';
            window.google.accounts.id.renderButton(slot, {
              type: 'standard',
              shape: 'pill',
              theme: 'filled_black',
              size: 'large',
              text: 'continue_with',
              width: 300
            });
          } catch (err) {
            setEmailAuthStatus('Google Sign-In init error: ' + err.message, true);
          }
        } else if (attempts >= 25) {
          clearInterval(timer);
          if (fallbackBtn) {
            fallbackBtn.onclick = function () {
              showToast('Could not load Google Sign-In script. Check network or use Email OTP.', true);
            };
          }
        }
      }, 200);
    }

    initGoogleSignInLogin();

    function startLoginResendCooldown(seconds) {
      const btn = document.getElementById('btn-login-resend-otp');
      if (loginOtpCooldownTimer) clearInterval(loginOtpCooldownTimer);
      let left = Math.max(0, Number(seconds) || 60);
      if (!btn) return;
      if (left <= 0) {
        btn.disabled = false;
        btn.textContent = 'Resend OTP';
        return;
      }
      btn.disabled = true;
      btn.textContent = 'Resend in ' + left + 's';
      loginOtpCooldownTimer = setInterval(function () {
        left -= 1;
        if (left <= 0) {
          clearInterval(loginOtpCooldownTimer);
          loginOtpCooldownTimer = null;
          btn.disabled = false;
          btn.textContent = 'Resend OTP';
        } else {
          btn.textContent = 'Resend in ' + left + 's';
        }
      }, 1000);
    }

    function showLoginOtpStep(email, cooldownSec) {
      loginOtpEmail = email;
      const step1 = document.getElementById('login-email-step1');
      const step2 = document.getElementById('login-email-step2');
      const targetEl = document.getElementById('login-otp-target-email');
      const otpInput = document.getElementById('login-otp-input');
      if (targetEl) targetEl.textContent = email;
      if (step1) step1.style.display = 'none';
      if (step2) step2.style.display = 'flex';
      if (otpInput) {
        otpInput.value = '';
        setTimeout(function () { otpInput.focus(); }, 60);
      }
      startLoginResendCooldown(cooldownSec || 60);
    }

    function resetLoginEmailStep() {
      const step1 = document.getElementById('login-email-step1');
      const step2 = document.getElementById('login-email-step2');
      if (loginOtpCooldownTimer) {
        clearInterval(loginOtpCooldownTimer);
        loginOtpCooldownTimer = null;
      }
      if (step2) step2.style.display = 'none';
      if (step1) step1.style.display = 'block';
      setEmailAuthStatus('', false);
      const input = document.getElementById('login-email-input');
      if (input) input.focus();
    }

    async function requestEmailOtp(isResend) {
      const input = document.getElementById('login-email-input');
      const email = isResend ? loginOtpEmail : (input ? input.value : '').trim();
      if (!email || email.indexOf('@') === -1) {
        showToast('Please enter a valid email address.', true);
        setEmailAuthStatus('Please enter a valid email address.', true);
        return;
      }
      const btn = document.getElementById('btn-login-email');
      const label = document.getElementById('btn-login-email-label');
      const resendBtn = document.getElementById('btn-login-resend-otp');
      if (btn) btn.disabled = true;
      if (resendBtn) resendBtn.disabled = true;
      if (label) label.textContent = 'Sending...';
      setEmailAuthStatus('Sending 6-digit OTP to ' + email + '...', false);
      try {
        const res = await fetch('/api/auth/email/request-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email })
        });
        const data = await res.json();
        if (data.success) {
          showLoginOtpStep(data.email || email, data.resendCooldownSec || 60);
          const note = data.message || 'OTP sent. Please check your inbox.';
          showToast(note);
          setEmailAuthStatus(note, false);
        } else {
          showToast(data.error || 'Could not send OTP', true);
          setEmailAuthStatus(data.error || 'Could not send OTP', true);
          if (data.waitSec && isResend) startLoginResendCooldown(data.waitSec);
          else if (resendBtn && isResend) resendBtn.disabled = false;
        }
      } catch (e) {
        showToast(e.message, true);
        setEmailAuthStatus(e.message, true);
        if (resendBtn && isResend) resendBtn.disabled = false;
      } finally {
        if (btn) btn.disabled = false;
        if (label) label.textContent = 'Send OTP';
      }
    }

    async function verifyEmailOtp() {
      const otpInput = document.getElementById('login-otp-input');
      const code = (otpInput ? otpInput.value : '').replace(/[^0-9]/g, '');
      if (code.length !== 6) {
        showToast('Please enter the 6-digit OTP code.', true);
        setEmailAuthStatus('Please enter all 6 digits from your email.', true);
        if (otpInput) otpInput.focus();
        return;
      }
      const btn = document.getElementById('btn-login-verify-otp');
      const label = document.getElementById('btn-login-verify-otp-label');
      if (btn) btn.disabled = true;
      if (label) label.textContent = 'Verifying...';
      setEmailAuthStatus('Checking OTP code...', false);
      try {
        const res = await fetch('/api/auth/email/verify-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: loginOtpEmail, code: code })
        });
        const data = await res.json();
        if (data.success) {
          showToast('Welcome, ' + (data.user.displayId || data.user.email));
          setEmailAuthStatus('Email verified. Redirecting...', false);
          setTimeout(function () { window.location.href = '/terminal'; }, 450);
        } else {
          showToast(data.error || 'Invalid OTP code', true);
          setEmailAuthStatus(data.error || 'Invalid OTP code', true);
          if (data.locked && otpInput) otpInput.value = '';
        }
      } catch (e) {
        showToast(e.message, true);
        setEmailAuthStatus(e.message, true);
      } finally {
        if (btn) btn.disabled = false;
        if (label) label.textContent = 'Verify';
      }
    }

    const emailBtn = document.getElementById('btn-login-email');
    if (emailBtn) emailBtn.addEventListener('click', function () { requestEmailOtp(false); });
    const emailInput = document.getElementById('login-email-input');
    if (emailInput) {
      emailInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') requestEmailOtp(false);
      });
    }
    const verifyOtpBtn = document.getElementById('btn-login-verify-otp');
    if (verifyOtpBtn) verifyOtpBtn.addEventListener('click', verifyEmailOtp);
    const otpInputEl = document.getElementById('login-otp-input');
    if (otpInputEl) {
      otpInputEl.addEventListener('input', function () {
        this.value = this.value.replace(/[^0-9]/g, '').slice(0, 6);
      });
      otpInputEl.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') verifyEmailOtp();
      });
    }
    const resendOtpBtn = document.getElementById('btn-login-resend-otp');
    if (resendOtpBtn) resendOtpBtn.addEventListener('click', function () { requestEmailOtp(true); });
    const changeEmailBtn = document.getElementById('btn-login-change-email');
    if (changeEmailBtn) changeEmailBtn.addEventListener('click', resetLoginEmailStep);
    if (!HV_EMAIL_OTP_CONFIGURED) {
      // Quietly ready; server handles local dev console delivery or 503 message in production.
    }

    // 3. Stealth Admin Vault
    function openAdminVaultModal() {
      const modal = document.getElementById('admin-vault-backdrop');
      if (modal) {
        modal.style.display = 'flex';
        setTimeout(function () {
          const inp = document.getElementById('stealth-vault-key-input');
          if (inp) inp.focus();
        }, 100);
      }
    }

    function closeAdminVaultModal() {
      const modal = document.getElementById('admin-vault-backdrop');
      if (modal) modal.style.display = 'none';
      const status = document.getElementById('vault-auth-status');
      if (status) status.textContent = '';
    }

    async function submitStealthAdminKey() {
      const input = document.getElementById('stealth-vault-key-input');
      const key = (input ? input.value : '').trim();
      const status = document.getElementById('vault-auth-status');
      const btn = document.getElementById('btn-submit-vault');
      if (!key) {
        if (status) { status.style.color = '#f87171'; status.textContent = 'Master key required.'; }
        if (input) input.focus();
        return;
      }
      if (status) { status.style.color = '#fbbf24'; status.textContent = 'Verifying...'; }
      if (btn) btn.disabled = true;
      try {
        const res = await fetch('/api/auth/claim-admin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ masterKey: key })
        });
        const data = await res.json();
        if (data.success) {
          if (status) { status.style.color = '#34d399'; status.textContent = 'Authorized. Redirecting...'; }
          setTimeout(function () { window.location.href = '/terminal'; }, 600);
        } else {
          if (status) { status.style.color = '#f87171'; status.textContent = data.error || 'Access denied'; }
        }
      } catch (e) {
        if (status) { status.style.color = '#f87171'; status.textContent = e.message; }
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    window.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'A' || e.key === 'a')) {
        e.preventDefault();
        openAdminVaultModal();
      }
      if (e.key === 'Escape') {
        closeAdminVaultModal();
        closeLegalModal();
      }
    });

    let dotClicks = 0;
    let dotTimer = null;
    const statusDot = document.querySelector('.brand-status-dot');
    if (statusDot) {
      statusDot.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        dotClicks++;
        clearTimeout(dotTimer);
        if (dotClicks >= 3) {
          dotClicks = 0;
          openAdminVaultModal();
        } else {
          dotTimer = setTimeout(function () { dotClicks = 0; }, 800);
        }
      });
    }

    if (window.location.search.indexOf('admin=1') !== -1 || window.location.search.indexOf('mode=vault') !== -1) {
      setTimeout(openAdminVaultModal, 300);
    }

    // 4. Legal & Contact Modals
    const LEGAL_CONTENT = {
      terms: {
        title: 'Terms of Service',
        body: '<h3>Acceptance of terms</h3>'
          + '<p>By accessing Hyperview at ' + escHtml(HV_DOMAIN) + ', you agree to comply with these Terms of Service. If you do not agree, stop using the platform.</p>'
          + '<h3>Software and market data</h3>'
          + '<p>Hyperview provides real-time charting, technical indicators, personal journaling, and optional DEX execution tools. Nothing displayed constitutes personalized financial advice.</p>'
          + '<h3>Non-custodial architecture</h3>'
          + '<p>Hyperview never retains custody of your funds or main wallet private keys. Wallet authentication and delegated exchange execution operate strictly through your own authorized keys.</p>'
          + '<h3>Acceptable use</h3>'
          + '<p>Do not attempt denial-of-service attacks, abuse rate limits, or bypass access controls.</p>'
      },
      privacy: {
        title: 'Privacy Policy',
        body: '<h3>Data minimization</h3>'
          + '<p>When connecting a wallet, only your public EVM address is used for authentication. When signing in with email, only the identifier you enter is used to isolate your workspace.</p>'
          + '<h3>Session security</h3>'
          + '<p>Sessions are stored in HMAC-signed HttpOnly cookies with SameSite=Lax protection so scripts cannot read your session token.</p>'
          + '<h3>Personal journal storage</h3>'
          + '<p>Personal Daily PnL Journal entries remain isolated per account inside your browser storage, and you can export or remove them at any time.</p>'
      },
      disclaimer: {
        title: 'Risk Disclaimer',
        body: '<h3>Derivative trading risk</h3>'
          + '<p>Trading cryptocurrencies and perpetual futures carries substantial risk of loss. Leverage magnifies both gains and losses.</p>'
          + '<h3>Automation disclaimer</h3>'
          + '<p>Optional DEX Auto Trade execution acts strictly on the strategy you enable. Always test with small sizes and review exchange risk limits before turning automation on.</p>'
      },
      contact: {
        title: 'Contact & Channels',
        body: '<div>'
          + '<a href="https://t.me/_teml" target="_blank" rel="noopener noreferrer" class="contact-channel-row"><span>Telegram Support</span><span>@_teml &rsaquo;</span></a>'
          + '<a href="https://x.com/_teml" target="_blank" rel="noopener noreferrer" class="contact-channel-row"><span>X (Twitter)</span><span>@_teml &rsaquo;</span></a>'
          + '<a href="mailto:admin@hyperview.ai.id" class="contact-channel-row"><span>Email</span><span>admin@hyperview.ai.id &rsaquo;</span></a>'
          + '<a href="https://github.com/Doffyyyy/TradingView-API" target="_blank" rel="noopener noreferrer" class="contact-channel-row"><span>GitHub Repository</span><span>Doffyyyy/TradingView-API &rsaquo;</span></a>'
          + '</div>'
      },
      'security-audit': {
        title: 'Security Architecture Audit',
        body: '<h3>Web3 SIWE (EIP-4361)</h3>'
          + '<p>Single-use 256-bit nonce challenge with 5-minute TTL, verified via <code>ethers.verifyMessage</code>. Zero gas fees and zero contract approvals requested.</p>'
          + '<h3>Stateless Session Hardening</h3>'
          + '<p>HMAC-SHA256 signed <code>hv1.*</code> tokens in <code>HttpOnly; SameSite=Lax</code> cookies (<code>Secure</code> over HTTPS) with immediate revocation on logout.</p>'
          + '<h3>HTTP Security Headers &amp; Rate Limits</h3>'
          + '<p>Enforces <code>X-Frame-Options: SAMEORIGIN</code>, <code>X-Content-Type-Options: nosniff</code>, <code>Referrer-Policy</code>, <code>Permissions-Policy</code>, and per-IP auth throttling.</p>'
          + '<h3>Public Mode Isolation</h3>'
          + '<p>Admin endpoints require explicit environment-configured <code>ADMIN_MASTER_KEY</code> or <code>ADMIN_EMAILS</code>. Hardcoded fallback credentials are disabled.</p>'
      }
    };

    function openLegalModal(key) {
      const data = LEGAL_CONTENT[key];
      if (!data) return;
      document.getElementById('legal-modal-title').textContent = data.title;
      document.getElementById('legal-modal-body').innerHTML = data.body;
      const footMeta = document.getElementById('legal-modal-foot-meta');
      if (footMeta) {
        footMeta.textContent = key === 'contact' ? 'Direct support channels' : 'Hyperview Compliance';
      }
      document.getElementById('legal-modal-backdrop').style.display = 'flex';
    }

    function closeLegalModal() {
      const backdrop = document.getElementById('legal-modal-backdrop');
      if (backdrop) backdrop.style.display = 'none';
    }

    const legalBackdrop = document.getElementById('legal-modal-backdrop');
    if (legalBackdrop) {
      legalBackdrop.addEventListener('click', function (e) {
        if (e.target.id === 'legal-modal-backdrop') closeLegalModal();
      });
    }

    // 5. Rich Multi-Layered Animated Canvas (Nebula + 3D Cyber Grid + Neural Constellation + Starfield)
    (function initQuantumCanvas() {
      const canvas = document.getElementById('hv-quantum-canvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      let w = 0;
      let h = 0;
      let dpr = 1;
      let rafId = null;

      const pointer = { x: -9999, y: -9999, smoothX: -9999, smoothY: -9999, nx: 0, ny: 0, active: false };
      const nodes = [];
      const stars = [];
      const packets = [];
      const ripples = [];
      const sparks = [];

      function seedScene() {
        nodes.length = 0;
        stars.length = 0;
        packets.length = 0;

        const isMobile = w < 700;
        const nodeCount = isMobile ? 36 : 72;
        const starCount = isMobile ? 45 : 90;

        for (let i = 0; i < nodeCount; i++) {
          const z = 0.25 + Math.random() * 0.95;
          nodes.push({
            x: Math.random() * w,
            y: Math.random() * h,
            vx: (Math.random() - 0.5) * 0.34 * z,
            vy: (Math.random() - 0.5) * 0.28 * z,
            z: z,
            r: 1.2 + z * 1.9,
            phase: Math.random() * Math.PI * 2,
          });
        }

        for (let i = 0; i < starCount; i++) {
          stars.push({
            x: Math.random() * w,
            y: Math.random() * h * 0.85,
            depth: 0.2 + Math.random() * 0.8,
            size: 0.6 + Math.random() * 1.3,
            phase: Math.random() * Math.PI * 2,
            speed: 0.008 + Math.random() * 0.02,
          });
        }
      }

      function resize() {
        dpr = Math.min(2, window.devicePixelRatio || 1);
        w = window.innerWidth;
        h = window.innerHeight;
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
        canvas.style.width = w + 'px';
        canvas.style.height = h + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (nodes.length === 0) seedScene();
        if (prefersReducedMotion) drawFrame(0);
      }

      window.addEventListener('resize', resize);
      window.addEventListener('mousemove', function (e) {
        pointer.x = e.clientX;
        pointer.y = e.clientY;
        pointer.nx = (e.clientX / Math.max(1, w)) - 0.5;
        pointer.ny = (e.clientY / Math.max(1, h)) - 0.5;
        if (!pointer.active) {
          pointer.smoothX = e.clientX;
          pointer.smoothY = e.clientY;
        }
        pointer.active = true;
      }, { passive: true });
      window.addEventListener('mouseleave', function () { pointer.active = false; });

      document.addEventListener('click', function (e) {
        if (e.target.closest('button, a, input, select, .modal-dialog-box, header')) return;
        if (prefersReducedMotion) return;
        const now = performance.now();
        ripples.push({ x: e.clientX, y: e.clientY, born: now });
        if (ripples.length > 5) ripples.shift();
        for (let s = 0; s < 14; s++) {
          const ang = (Math.PI * 2 * s) / 14 + Math.random() * 0.3;
          const spd = 1.4 + Math.random() * 2.8;
          sparks.push({
            x: e.clientX,
            y: e.clientY,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            life: 1,
            decay: 0.018 + Math.random() * 0.018,
            size: 1.1 + Math.random() * 1.4,
          });
        }
      });

      function rgba(arr, a) {
        return 'rgba(' + arr[0] + ',' + arr[1] + ',' + arr[2] + ',' + a.toFixed(3) + ')';
      }

      function drawFrame(nowMs) {
        const t = nowMs * 0.001;
        const target = THEME_RGB[activeTheme];
        if (!prefersReducedMotion) {
          Object.keys(curPalette).forEach(function (k) {
            curPalette[k] = lerpRgb(curPalette[k], target[k], 0.06);
          });
        }
        if (pointer.active) {
          pointer.smoothX = lerp(pointer.smoothX, pointer.x, 0.12);
          pointer.smoothY = lerp(pointer.smoothY, pointer.y, 0.12);
        }

        ctx.clearRect(0, 0, w, h);

        // Layer 1: Volumetric Drifting Nebula Aurora Clouds
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const blobs = [
          { x: w * (0.22 + Math.sin(t * 0.18) * 0.08), y: h * (0.26 + Math.cos(t * 0.14) * 0.07), r: Math.max(w, h) * 0.44, col: curPalette.nebulaA, a: 0.18 },
          { x: w * (0.78 + Math.cos(t * 0.15) * 0.09), y: h * (0.22 + Math.sin(t * 0.17) * 0.08), r: Math.max(w, h) * 0.42, col: curPalette.nebulaB, a: 0.19 },
          { x: w * (0.50 + Math.sin(t * 0.12 + 1.4) * 0.12), y: h * (0.64 + Math.cos(t * 0.16) * 0.07), r: Math.max(w, h) * 0.40, col: curPalette.nebulaC, a: 0.14 },
          { x: w * (0.18 + Math.cos(t * 0.11 + 2.5) * 0.07), y: h * (0.80 + Math.sin(t * 0.13) * 0.05), r: Math.max(w, h) * 0.34, col: curPalette.nebulaB, a: 0.11 },
        ];
        for (let i = 0; i < blobs.length; i++) {
          const b = blobs[i];
          const gx = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r);
          gx.addColorStop(0, rgba(b.col, b.a));
          gx.addColorStop(0.5, rgba(b.col, b.a * 0.38));
          gx.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = gx;
          ctx.fillRect(0, 0, w, h);
        }

        // Atmospheric vertical light scan pillars
        const pillarCount = w < 700 ? 3 : 5;
        for (let p = 0; p < pillarCount; p++) {
          const px = w * ((p + 0.5) / pillarCount) + Math.sin(t * 0.25 + p * 1.9) * (w * 0.045);
          const pw = 90 + (p % 2) * 55;
          const pg = ctx.createLinearGradient(px - pw, 0, px + pw, 0);
          pg.addColorStop(0, 'rgba(0,0,0,0)');
          pg.addColorStop(0.5, rgba(p % 2 === 0 ? curPalette.nebulaA : curPalette.nebulaB, 0.055));
          pg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = pg;
          ctx.fillRect(px - pw, 0, pw * 2, h);
        }
        ctx.restore();

        // Layer 2: Receding 3D Perspective Cyber-Grid Floor + Horizon Glow
        const horizonY = h * 0.56 + pointer.ny * -14;
        const vpX = w * 0.5 + pointer.nx * -36;
        ctx.save();
        const hzGlow = ctx.createRadialGradient(vpX, horizonY, 0, vpX, horizonY, w * 0.52);
        hzGlow.addColorStop(0, rgba(curPalette.grid, 0.20));
        hzGlow.addColorStop(0.5, rgba(curPalette.nebulaB, 0.06));
        hzGlow.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = hzGlow;
        ctx.fillRect(0, horizonY - 120, w, 240);

        // Horizontal perspective lines drifting toward viewer
        const hLines = 15;
        const drift = prefersReducedMotion ? 0 : (t * 0.22) % 1;
        for (let i = 0; i < hLines; i++) {
          const frac = (i + drift) / hLines;
          const depth = Math.pow(frac, 2.35);
          const y = horizonY + depth * (h - horizonY + 80);
          const alpha = depth * 0.26;
          ctx.strokeStyle = rgba(curPalette.grid, alpha);
          ctx.lineWidth = 0.7 + depth * 0.75;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
          ctx.stroke();
        }

        // Radial vertical perspective rails
        const vLines = w < 700 ? 12 : 20;
        const halfSpread = w * 1.45;
        for (let j = -vLines / 2; j <= vLines / 2; j++) {
          const ratio = j / (vLines / 2);
          const bottomX = vpX + ratio * halfSpread;
          const alpha = 0.06 + (1 - Math.abs(ratio)) * 0.16;
          ctx.strokeStyle = rgba(curPalette.grid, alpha);
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(vpX, horizonY);
          ctx.lineTo(bottomX, h + 10);
          ctx.stroke();
        }
        ctx.restore();

        // Layer 3: Twinkling Parallax Starfield
        for (let i = 0; i < stars.length; i++) {
          const s = stars[i];
          if (!prefersReducedMotion) {
            s.y -= s.speed;
            if (s.y < -4) { s.y = h * 0.75; s.x = Math.random() * w; }
          }
          const sx = s.x + pointer.nx * -28 * s.depth;
          const sy = s.y + pointer.ny * -18 * s.depth;
          const tw = prefersReducedMotion ? 0.65 : (0.3 + 0.7 * Math.sin(t * 2.1 + s.phase));
          ctx.fillStyle = rgba(curPalette.node, tw * (0.28 + s.depth * 0.42));
          ctx.beginPath();
          ctx.arc(sx, sy, s.size, 0, Math.PI * 2);
          ctx.fill();
        }

        // Layer 4: Interactive 3D Neural Constellation & Data Packets
        const maxDist = w < 700 ? 115 : 152;
        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          if (!prefersReducedMotion) {
            n.x += n.vx;
            n.y += n.vy;
            if (n.x < -30) n.x = w + 30;
            if (n.x > w + 30) n.x = -30;
            if (n.y < -30) n.y = h + 30;
            if (n.y > h + 30) n.y = -30;

            if (pointer.active) {
              const dx = pointer.smoothX - n.x;
              const dy = pointer.smoothY - n.y;
              const d = Math.hypot(dx, dy);
              if (d < 190 && d > 1) {
                n.x += (dx / d) * 0.16 * n.z;
                n.y += (dy / d) * 0.16 * n.z;
              }
            }
          }
        }

        // Edges + occasional packet spawn
        for (let i = 0; i < nodes.length; i++) {
          const a = nodes[i];
          for (let j = i + 1; j < nodes.length; j++) {
            const b = nodes[j];
            const dx = a.x - b.x;
            const dy = a.y - b.y;
            const dist = Math.hypot(dx, dy);
            if (dist < maxDist) {
              const strength = (1 - dist / maxDist);
              ctx.strokeStyle = rgba(curPalette.edge, strength * 0.24 * Math.min(a.z, b.z));
              ctx.lineWidth = 0.65 + strength * 0.7;
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(b.x, b.y);
              ctx.stroke();

              if (!prefersReducedMotion && packets.length < 18 && Math.random() < 0.00055) {
                packets.push({ a: a, b: b, p: 0, speed: 0.009 + Math.random() * 0.015 });
              }
            }
          }

          // Magnetic cursor filaments
          if (pointer.active) {
            const cd = Math.hypot(a.x - pointer.smoothX, a.y - pointer.smoothY);
            if (cd < 175) {
              const cf = 1 - cd / 175;
              ctx.strokeStyle = rgba(curPalette.packet, cf * 0.36);
              ctx.lineWidth = 0.9;
              ctx.beginPath();
              ctx.moveTo(a.x, a.y);
              ctx.lineTo(pointer.smoothX, pointer.smoothY);
              ctx.stroke();
            }
          }
        }

        // Sliding energy packets along constellation edges
        for (let k = packets.length - 1; k >= 0; k--) {
          const pk = packets[k];
          pk.p += pk.speed;
          if (pk.p >= 1) { packets.splice(k, 1); continue; }
          const px = lerp(pk.a.x, pk.b.x, pk.p);
          const py = lerp(pk.a.y, pk.b.y, pk.p);
          const pg = ctx.createRadialGradient(px, py, 0, px, py, 8);
          pg.addColorStop(0, rgba(curPalette.packet, 0.95));
          pg.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = pg;
          ctx.beginPath();
          ctx.arc(px, py, 8, 0, Math.PI * 2);
          ctx.fill();
        }

        // Luminous depth-sorted constellation nodes
        for (let i = 0; i < nodes.length; i++) {
          const n = nodes[i];
          const pulse = prefersReducedMotion ? 0.85 : (0.65 + 0.35 * Math.sin(t * 2.4 + n.phase));
          const halo = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.r * 4.2);
          halo.addColorStop(0, rgba(curPalette.node, 0.45 * n.z * pulse));
          halo.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.r * 4.2, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = rgba(curPalette.node, 0.78 * n.z);
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
          ctx.fill();
        }

        // Click shockwave rings
        for (let k = ripples.length - 1; k >= 0; k--) {
          const rp = ripples[k];
          const age = (nowMs - rp.born) * 0.001;
          if (age > 1.35) { ripples.splice(k, 1); continue; }
          const fade = 1 - age / 1.35;
          ctx.strokeStyle = rgba(curPalette.packet, fade * 0.45);
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(rp.x, rp.y, age * 280, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = rgba(curPalette.nebulaB, fade * 0.25);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(rp.x, rp.y, age * 190, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Click micro-sparks
        for (let s = sparks.length - 1; s >= 0; s--) {
          const sp = sparks[s];
          sp.x += sp.vx;
          sp.y += sp.vy;
          sp.vx *= 0.96;
          sp.vy *= 0.96;
          sp.life -= sp.decay;
          if (sp.life <= 0) { sparks.splice(s, 1); continue; }
          ctx.fillStyle = rgba(curPalette.packet, sp.life * 0.85);
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      window.__drawQuantumStatic = function () { drawFrame(0); };

      function loop(now) {
        if (!document.hidden) drawFrame(now);
        rafId = requestAnimationFrame(loop);
      }

      resize();
      if (prefersReducedMotion) {
        drawFrame(0);
      } else {
        rafId = requestAnimationFrame(loop);
      }
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden && !prefersReducedMotion && !rafId) {
          rafId = requestAnimationFrame(loop);
        }
      });
    })();

    // 6. Live Data Widgets
    const DERIV_COINS = [
      { coin: 'BTC', name: 'Bitcoin', group: 'majors', sym: 'BINANCE:BTCUSDT' },
      { coin: 'ETH', name: 'Ethereum', group: 'majors', sym: 'BINANCE:ETHUSDT' },
      { coin: 'SOL', name: 'Solana', group: 'majors', sym: 'BINANCE:SOLUSDT' },
      { coin: 'HYPE', name: 'Hyperliquid', group: 'majors', sym: 'HYPERLIQUID:HYPEUSDC' },
      { coin: 'TAO', name: 'Bittensor', group: 'alts', sym: 'BINANCE:TAOUSDT' },
      { coin: 'SUI', name: 'Sui', group: 'alts', sym: 'BINANCE:SUIUSDT' },
      { coin: 'ARB', name: 'Arbitrum', group: 'alts', sym: 'BINANCE:ARBUSDT' },
      { coin: 'LINK', name: 'Chainlink', group: 'alts', sym: 'BINANCE:LINKUSDT' }
    ];

    let derivRows = [];
    let activeDerivFilter = 'all';

    function fmtPx(px) {
      if (!px || isNaN(px)) return '--';
      if (px >= 1000) return '$' + px.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      if (px >= 1) return '$' + px.toFixed(2);
      return '$' + px.toFixed(4);
    }

    function fmtCompactUsd(v) {
      if (!v || isNaN(v)) return '--';
      if (v >= 1e12) return '$' + (v / 1e12).toFixed(2) + 't';
      if (v >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'b';
      if (v >= 1e6) return '$' + (v / 1e6).toFixed(2) + 'm';
      if (v >= 1e3) return '$' + (v / 1e3).toFixed(1) + 'k';
      return '$' + v.toFixed(0);
    }

    function renderDerivatives() {
      const tbody = document.getElementById('hv-derivatives-body');
      const filtered = derivRows.filter(function (r) {
        if (activeDerivFilter === 'all') return true;
        return r.group === activeDerivFilter;
      });

      // Hero mini-tickers + 4 metric cards
      derivRows.forEach(function (r) {
        const up = r.rawChange >= 0;
        const chgStr = (up ? '+' : '') + r.rawChange.toFixed(2) + '%';

        const pill = document.querySelector('[data-hero-coin="' + r.coin + '"]');
        if (pill) {
          const pxEl = pill.querySelector('.ht-px');
          const chgEl = pill.querySelector('.ht-chg');
          if (pxEl) pxEl.textContent = r.last;
          if (chgEl) {
            chgEl.textContent = chgStr;
            chgEl.className = 'ht-chg ' + (up ? 'is-up' : 'is-down');
          }
        }

        const card = document.querySelector('[data-card-coin="' + r.coin + '"]');
        if (card) {
          const badge = card.querySelector('.mmc-badge');
          const px = card.querySelector('.mmc-price');
          const meta = card.querySelector('.mmc-meta');
          if (badge) { badge.textContent = chgStr; badge.className = 'mmc-badge ' + (up ? 'up' : 'down'); }
          if (px) px.textContent = r.last;
          if (meta) meta.innerHTML = '<span>Funding ' + escHtml(r.funding) + '</span><span>OI ' + escHtml(r.openInterest) + '</span>';
        }
      });

      if (!tbody) return;
      if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--ink-muted);padding:20px;">No derivatives rows available.</td></tr>';
        return;
      }

      const htmlParts = [];
      for (let i = 0; i < filtered.length; i++) {
        const r = filtered[i];
        const up = r.rawChange >= 0;
        const chgStr = (up ? '+' : '') + r.rawChange.toFixed(2) + '%';
        const fUp = r.rawFunding >= 0;
        htmlParts.push(
          '<tr>'
          + '<td><div class="pair-cell"><span class="pair-badge">' + escHtml(r.coin.slice(0, 2)) + '</span><span>' + escHtml(r.coin) + '-PERP<span class="pair-sub">' + escHtml(r.name) + '</span></span></div></td>'
          + '<td class="num" style="font-weight:600;">' + escHtml(r.last) + '</td>'
          + '<td class="num"><span class="mmc-badge ' + (up ? 'up' : 'down') + '">' + escHtml(chgStr) + '</span></td>'
          + '<td class="num ' + (fUp ? 'is-up' : 'is-down') + '">' + escHtml(r.funding) + '</td>'
          + '<td class="num">' + escHtml(r.openInterest) + '</td>'
          + '<td class="num" style="color:var(--ink-muted);">' + escHtml(r.volume) + '</td>'
          + '<td class="num"><a href="/terminal" class="btn-table-trade">Trade &rsaquo;</a></td>'
          + '</tr>'
        );
      }
      tbody.innerHTML = htmlParts.join('');
    }

    async function fetchDerivatives() {
      const results = await Promise.all(DERIV_COINS.map(async function (item) {
        try {
          const res = await fetch('/api/hyperliquid/ticker?coin=' + encodeURIComponent(item.coin));
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const d = await res.json();
          return {
            coin: item.coin,
            name: item.name,
            group: item.group,
            sym: item.sym,
            last: d.last || '--',
            rawLast: Number(d.rawLast) || 0,
            rawChange: Number(d.rawChange) || 0,
            funding: d.funding || '0.0000%',
            rawFunding: Number(d.rawFunding) || 0,
            openInterest: d.openInterest || '--',
            volume: d.volume || '--'
          };
        } catch (e) {
          return {
            coin: item.coin,
            name: item.name,
            group: item.group,
            sym: item.sym,
            last: '--',
            rawLast: 0,
            rawChange: 0,
            funding: '--',
            rawFunding: 0,
            openInterest: '--',
            volume: '--'
          };
        }
      }));

      // Fallback via /api/watchlist/prices for any missing price
      const missingSyms = results.filter(function (r) { return r.rawLast <= 0 && r.sym.indexOf('BINANCE:') === 0; }).map(function (r) { return r.sym; });
      if (missingSyms.length > 0) {
        try {
          const fbRes = await fetch('/api/watchlist/prices', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ symbols: missingSyms })
          });
          if (fbRes.ok) {
            const fbData = await fbRes.json();
            const map = fbData.prices || {};
            results.forEach(function (r) {
              const q = map[r.sym];
              if (r.rawLast <= 0 && q && q.close > 0) {
                r.rawLast = Number(q.close);
                r.last = fmtPx(r.rawLast);
                r.rawChange = Number(q.change) || 0;
                if (q.volume) r.volume = fmtCompactUsd(Number(q.volume));
              }
            });
          }
        } catch (_) {}
      }

      derivRows = results;
      renderDerivatives();

      // Keep BTC header live price hydrated even before WS ticks
      const btcRow = results.find(function (r) { return r.coin === 'BTC'; });
      if (btcRow && btcRow.rawLast > 0) {
        const pxEl = document.getElementById('hv-btc-live-px');
        const chgEl = document.getElementById('hv-btc-live-chg');
        if (pxEl && pxEl.textContent === '--') pxEl.textContent = btcRow.last;
        if (chgEl) {
          const up = btcRow.rawChange >= 0;
          chgEl.textContent = (up ? '+' : '') + btcRow.rawChange.toFixed(2) + '%';
          chgEl.className = 'mmc-badge ' + (up ? 'up' : 'down');
        }
      }
    }

    document.querySelectorAll('[data-deriv-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('[data-deriv-filter]').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        activeDerivFilter = btn.getAttribute('data-deriv-filter') || 'all';
        renderDerivatives();
      });
    });

    // Economic Calendar Widget
    let calEvents = [];
    let calSpotlight = null;
    let activeCalFilter = 'all';

    function formatUtc7(iso) {
      const dt = new Date(iso);
      if (isNaN(dt.getTime())) return String(iso || '--');
      try {
        return dt.toLocaleString('en-GB', {
          timeZone: 'Asia/Bangkok',
          day: '2-digit',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false
        });
      } catch (_) {
        return dt.toISOString().slice(0, 16).replace('T', ' ');
      }
    }

    function formatCountdown(iso) {
      const diff = new Date(iso).getTime() - Date.now();
      if (isNaN(diff)) return '--';
      if (diff <= 0) return 'Live / Released';
      const d = Math.floor(diff / 86400000);
      const h = Math.floor((diff % 86400000) / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      if (d > 0) return 'In ' + d + 'd ' + h + 'h';
      return 'In ' + h + 'h ' + m + 'm';
    }

    function renderCalendar() {
      const tbody = document.getElementById('hv-calendar-body');
      const spotWrap = document.getElementById('hv-cal-spotlight');
      const spotTitle = document.getElementById('hv-cal-spot-title');
      const spotCd = document.getElementById('hv-cal-spot-cd');

      if (calSpotlight && spotWrap && spotTitle && spotCd) {
        spotWrap.style.display = 'flex';
        spotTitle.textContent = (calSpotlight.country ? calSpotlight.country + ' · ' : '') + (calSpotlight.title || 'Macro event');
        spotCd.textContent = formatCountdown(calSpotlight.date);
      }

      if (!tbody) return;
      const filtered = calEvents.filter(function (ev) {
        if (activeCalFilter === 'high') return String(ev.impact || '').toLowerCase() === 'high';
        if (activeCalFilter === 'usd') return String(ev.country || '').toUpperCase() === 'USD';
        return true;
      }).slice(0, 8);

      if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--ink-muted);padding:20px;">No events match the selected filter.</td></tr>';
        return;
      }

      const parts = [];
      for (let i = 0; i < filtered.length; i++) {
        const ev = filtered[i];
        const imp = String(ev.impact || 'Low').toLowerCase();
        const impCls = imp === 'high' ? 'impact-high' : (imp === 'medium' ? 'impact-medium' : 'impact-low');
        const impLabel = imp === 'high' ? 'High' : (imp === 'medium' ? 'Medium' : 'Low');
        parts.push(
          '<tr>'
          + '<td style="white-space:nowrap;color:var(--ink-muted);">' + escHtml(formatUtc7(ev.date)) + '</td>'
          + '<td><span class="ev-ccy">' + escHtml(ev.country || 'USD') + '</span></td>'
          + '<td><span style="font-weight:500;">' + escHtml(ev.title || '--') + '</span>' + (ev.category ? '<span class="ev-cat">' + escHtml(ev.category) + '</span>' : '') + '</td>'
          + '<td><span class="impact-pill ' + impCls + '">' + escHtml(impLabel) + '</span></td>'
          + '<td class="num">' + escHtml(ev.forecast || '--') + '</td>'
          + '<td class="num" style="color:var(--ink-muted);">' + escHtml(ev.previous || '--') + '</td>'
          + '</tr>'
        );
      }
      tbody.innerHTML = parts.join('');
    }

    async function fetchCalendar() {
      try {
        let res = await fetch('/api/macro/events?timeScope=UPCOMING_30D&hidePast=true');
        let data = res.ok ? await res.json() : null;
        let list = (data && Array.isArray(data.events)) ? data.events : [];
        if (list.length === 0) {
          res = await fetch('/api/macro/events?timeScope=ALL&hidePast=false');
          data = res.ok ? await res.json() : null;
          list = (data && Array.isArray(data.events)) ? data.events : [];
        }
        calEvents = list;
        calSpotlight = (data && data.nextHighImpact) || list.find(function (ev) { return String(ev.impact || '').toLowerCase() === 'high'; }) || null;
        renderCalendar();
      } catch (e) {
        const tbody = document.getElementById('hv-calendar-body');
        if (tbody) tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--ink-muted);padding:20px;">Macro calendar temporarily unavailable.</td></tr>';
      }
    }

    document.querySelectorAll('[data-cal-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('[data-cal-filter]').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        activeCalFilter = btn.getAttribute('data-cal-filter') || 'all';
        renderCalendar();
      });
    });

    // Live Crypto Heatmap Widget
    const HEATMAP_COINS = [
      { code: 'BTC', sym: 'BINANCE:BTCUSDT', cls: 'hm-btc' },
      { code: 'ETH', sym: 'BINANCE:ETHUSDT', cls: 'hm-eth' },
      { code: 'SOL', sym: 'BINANCE:SOLUSDT', cls: 'hm-sol' },
      { code: 'BNB', sym: 'BINANCE:BNBUSDT', cls: '' },
      { code: 'HYPE', sym: 'HYPERLIQUID:HYPEUSDC', cls: '' },
      { code: 'TAO', sym: 'BINANCE:TAOUSDT', cls: '' },
      { code: 'SUI', sym: 'BINANCE:SUIUSDT', cls: '' },
      { code: 'LINK', sym: 'BINANCE:LINKUSDT', cls: '' },
      { code: 'ARB', sym: 'BINANCE:ARBUSDT', cls: '' },
      { code: 'NEAR', sym: 'BINANCE:NEARUSDT', cls: '' },
      { code: 'ONDO', sym: 'BINANCE:ONDOUSDT', cls: '' },
      { code: 'AVAX', sym: 'BINANCE:AVAXUSDT', cls: '' }
    ];

    function heatColor(pct) {
      const mag = Math.min(1, Math.abs(pct) / 8);
      if (pct >= 0) {
        return 'linear-gradient(145deg, rgba(16, 185, 129, ' + (0.18 + mag * 0.44).toFixed(2) + '), rgba(6, 78, 59, ' + (0.28 + mag * 0.34).toFixed(2) + '))';
      }
      return 'linear-gradient(145deg, rgba(248, 113, 113, ' + (0.18 + mag * 0.44).toFixed(2) + '), rgba(127, 29, 29, ' + (0.28 + mag * 0.34).toFixed(2) + '))';
    }

    async function fetchHeatmap() {
      const grid = document.getElementById('hv-heatmap-grid');
      if (!grid) return;
      const binanceSyms = HEATMAP_COINS.filter(function (c) { return c.sym.indexOf('BINANCE:') === 0; }).map(function (c) { return c.sym; });
      let priceMap = {};
      let hypeData = null;
      try {
        const resArr = await Promise.all([
          fetch('/api/watchlist/prices', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ symbols: binanceSyms })
          }),
          fetch('/api/hyperliquid/ticker?coin=HYPE').catch(function () { return null; })
        ]);
        if (resArr[0] && resArr[0].ok) {
          const wData = await resArr[0].json();
          priceMap = wData.prices || {};
        }
        if (resArr[1] && resArr[1].ok) {
          hypeData = await resArr[1].json();
        }
      } catch (_) {}

      const tiles = [];
      for (let i = 0; i < HEATMAP_COINS.length; i++) {
        const item = HEATMAP_COINS[i];
        let close = 0;
        let chg = 0;
        if (item.code === 'HYPE' && hypeData && Number(hypeData.rawLast) > 0) {
          close = Number(hypeData.rawLast);
          chg = Number(hypeData.rawChange) || 0;
        } else if (priceMap[item.sym]) {
          close = Number(priceMap[item.sym].close) || 0;
          chg = Number(priceMap[item.sym].change) || 0;
        }
        const chgStr = (chg >= 0 ? '+' : '') + chg.toFixed(2) + '%';
        tiles.push(
          '<a href="/terminal" class="hm-tile ' + item.cls + '" style="background:' + heatColor(chg) + ';">'
          + '<span class="hm-sym">' + escHtml(item.code) + '</span>'
          + '<span class="hm-chg" style="color:' + (chg >= 0 ? '#a7f3d0' : '#fecaca') + ';">' + escHtml(close > 0 ? chgStr : '--') + '</span>'
          + '<span class="hm-px">' + escHtml(close > 0 ? fmtPx(close) : '--') + '</span>'
          + '</a>'
        );
      }
      grid.innerHTML = tiles.join('');
      const stamp = document.getElementById('hv-heatmap-updated');
      if (stamp) {
        stamp.textContent = 'Updated ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      }
    }

    // Live Running Bitcoin Candlestick Chart (LightweightCharts v4 + Binance Kline WebSocket)
    let btcChart = null;
    let btcCandleSeries = null;
    let btcVolSeries = null;
    let btcWs = null;
    let currentTf = '60';
    let currentWsInterval = '1h';

    function closeBtcWs() {
      if (btcWs) {
        try { btcWs.onclose = null; btcWs.close(); } catch (_) {}
        btcWs = null;
      }
    }

    function connectBtcWs(wsInterval) {
      closeBtcWs();
      const statusEl = document.getElementById('hv-btc-status');
      try {
        const ws = new WebSocket('wss://stream.binance.com:9443/ws/btcusdt@kline_' + wsInterval);
        btcWs = ws;
        ws.onopen = function () {
          if (statusEl) statusEl.textContent = 'Streaming live BTCUSDT (' + wsInterval.toUpperCase() + ') from Binance';
        };
        ws.onmessage = function (ev) {
          if (!btcCandleSeries || !btcVolSeries) return;
          try {
            const msg = JSON.parse(ev.data);
            const k = msg && msg.k;
            if (!k) return;
            const tSec = Math.floor(Number(k.t) / 1000);
            const o = parseFloat(k.o);
            const h = parseFloat(k.h);
            const l = parseFloat(k.l);
            const c = parseFloat(k.c);
            const v = parseFloat(k.v);
            btcCandleSeries.update({ time: tSec, open: o, high: h, low: l, close: c });
            btcVolSeries.update({
              time: tSec,
              value: v,
              color: c >= o ? 'rgba(52, 211, 153, 0.34)' : 'rgba(248, 113, 113, 0.34)'
            });
            const pxEl = document.getElementById('hv-btc-live-px');
            if (pxEl && c > 0) pxEl.textContent = fmtPx(c);
          } catch (_) {}
        };
        ws.onerror = function () {
          if (statusEl) statusEl.textContent = 'Historical candles loaded (live stream paused)';
        };
      } catch (_) {
        if (statusEl) statusEl.textContent = 'Historical candles loaded';
      }
    }

    async function loadBtcCandles(tf, wsInterval) {
      currentTf = tf;
      currentWsInterval = wsInterval;
      const statusEl = document.getElementById('hv-btc-status');
      if (statusEl) statusEl.textContent = 'Loading BTCUSDT ' + wsInterval.toUpperCase() + ' candles...';

      if (!btcChart) {
        const container = document.getElementById('hv-btc-chart');
        if (!container || !window.LightweightCharts) {
          if (statusEl) statusEl.textContent = 'Chart library unavailable';
          return;
        }
        btcChart = window.LightweightCharts.createChart(container, {
          width: container.clientWidth || 640,
          height: container.clientHeight || 380,
          layout: {
            background: { type: 'solid', color: 'transparent' },
            textColor: '#93a7c4',
            fontFamily: 'Inter, sans-serif',
            fontSize: 12
          },
          grid: {
            vertLines: { color: 'rgba(186, 224, 255, 0.06)' },
            horzLines: { color: 'rgba(186, 224, 255, 0.06)' }
          },
          crosshair: {
            mode: window.LightweightCharts.CrosshairMode ? window.LightweightCharts.CrosshairMode.Normal : 0
          },
          rightPriceScale: {
            borderColor: 'rgba(186, 224, 255, 0.14)'
          },
          timeScale: {
            borderColor: 'rgba(186, 224, 255, 0.14)',
            timeVisible: true,
            secondsVisible: false
          }
        });

        btcCandleSeries = btcChart.addCandlestickSeries({
          upColor: '#34d399',
          downColor: '#f87171',
          borderUpColor: '#34d399',
          borderDownColor: '#f87171',
          wickUpColor: '#34d399',
          wickDownColor: '#f87171'
        });

        btcVolSeries = btcChart.addHistogramSeries({
          priceFormat: { type: 'volume' },
          priceScaleId: ''
        });
        btcVolSeries.priceScale().applyOptions({ scaleMargins: { top: 0.78, bottom: 0 } });

        if (window.ResizeObserver) {
          const ro = new ResizeObserver(function (entries) {
            for (let i = 0; i < entries.length; i++) {
              const rect = entries[i].contentRect;
              if (rect.width > 0 && rect.height > 0 && btcChart) {
                btcChart.applyOptions({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
              }
            }
          });
          ro.observe(container);
        }
      }

      try {
        const res = await fetch('/api/history?symbol=BINANCE:BTCUSDT&timeframe=' + encodeURIComponent(tf) + '&range=180');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        const raw = Array.isArray(data.candles) ? data.candles : (Array.isArray(data) ? data : []);
        const byTime = new Map();
        for (let i = 0; i < raw.length; i++) {
          const c = raw[i];
          const tVal = Math.floor(Number(c.time));
          const o = Number(c.open);
          const h = Number(c.high);
          const l = Number(c.low);
          const cl = Number(c.close);
          const v = Number(c.volume) || 0;
          if (!isFinite(tVal) || !isFinite(o) || !isFinite(h) || !isFinite(l) || !isFinite(cl)) continue;
          byTime.set(tVal, { time: tVal, open: o, high: h, low: l, close: cl, volume: v });
        }
        const sorted = Array.from(byTime.values()).sort(function (a, b) { return a.time - b.time; });
        if (sorted.length > 0) {
          btcCandleSeries.setData(sorted.map(function (c) {
            return { time: c.time, open: c.open, high: c.high, low: c.low, close: c.close };
          }));
          btcVolSeries.setData(sorted.map(function (c) {
            return {
              time: c.time,
              value: c.volume,
              color: c.close >= c.open ? 'rgba(52, 211, 153, 0.34)' : 'rgba(248, 113, 113, 0.34)'
            };
          }));
          btcChart.timeScale().fitContent();
          const last = sorted[sorted.length - 1];
          const pxEl = document.getElementById('hv-btc-live-px');
          if (pxEl) pxEl.textContent = fmtPx(last.close);
        }
        connectBtcWs(wsInterval);
      } catch (e) {
        if (statusEl) statusEl.textContent = 'Unable to load candles right now';
      }
    }

    document.querySelectorAll('[data-tf]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('[data-tf]').forEach(function (b) { b.classList.remove('active'); });
        btn.classList.add('active');
        loadBtcCandles(btn.getAttribute('data-tf') || '60', btn.getAttribute('data-ws') || '1h');
      });
    });

    window.addEventListener('beforeunload', closeBtcWs);

    // Boot live widgets
    fetchDerivatives();
    fetchCalendar();
    fetchHeatmap();
    loadBtcCandles(currentTf, currentWsInterval);
    setInterval(function () { if (!document.hidden) fetchDerivatives(); }, 12000);
    setInterval(function () { if (!document.hidden) fetchHeatmap(); }, 15000);
    setInterval(function () {
      if (!document.hidden && calSpotlight) {
        const spotCd = document.getElementById('hv-cal-spot-cd');
        if (spotCd) spotCd.textContent = formatCountdown(calSpotlight.date);
      }
    }, 60000);
  </script>
</body>
</html>`;
}

module.exports = {
  getLoginPageHtml,
};

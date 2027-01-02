/**
 * Hyperview Trading Terminal: Minimal Dark Editorial Landing & Auth Portal
 *
 * Designed strictly with the `landing-page-design` system:
 *   - Typeface: Geist (UI) + Geist Mono (prices, numbers, OTP, code), zero italics, max weight 700
 *   - Flat dark surfaces: #000000 canvas, #181818 cards, #1F1F1F controls, #272727 borders, #313131 hover
 *   - Zero background gradients; single text gradient (#FFFFFF -> #9B9B9B) on the hero headline
 *   - Full 4-sided borders on cards, strict spacing scale, nested corner radius formula
 *   - Phosphor icons, cubic-bezier(0.22, 1, 0.36, 1) motion, IntersectionObserver reveals,
 *     word-by-word tagline reveal (requestAnimationFrame throttled), prefers-reduced-motion support
 *
 * Preserves 100% of auth flows and live market feeds:
 *   - Web3 Wallet Sign-In (EIP-4361 SIWE)
 *   - Google Sign-In (/api/auth/google/verify) & 6-digit Email OTP (/api/auth/email/request-otp, /verify-otp)
 *   - Stealth Admin Vault (Ctrl+Shift+A, triple-click status dot, ?mode=vault or ?admin=1)
 *   - Live Hyperliquid Perpetual Derivatives, Economic Calendar, BTCUSDT Candlestick Chart & Heatmap
 *   - Terms, Privacy & Contact Modals
 */

function getLoginPageHtml(config = {}) {
  const domain = String(config.domain || 'hyperview.ai.id');
  const googleClientId = String(config.googleClientId || '').trim();
  const emailOtpConfigured = Boolean(config.emailOtpConfigured);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Hyperview: Precision charts and direct DEX execution</title>
  <meta name="description" content="Track live perpetual derivatives, macro catalysts, and Bitcoin price action before routing orders directly to Hyperliquid or Variational Omni.">
  <meta property="og:title" content="Hyperview: Precision charts and direct DEX execution">
  <meta property="og:description" content="Non custodial crypto trading terminal with live Rust orderbook depth, verified Google or email OTP access, and direct DEX routing.">
  <meta property="og:type" content="website">
  <meta property="og:image" content="/public/favicon.svg?v=4">
  <link rel="icon" type="image/svg+xml" href="/public/favicon.svg?v=4">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400;500;600;700&family=Geist:wght@400;500;600;700&display=swap" rel="stylesheet">
  <script src="https://accounts.google.com/gsi/client" async defer></script>
  <script src="/public/lightweight-charts.js"></script>

  <style>
    :root {
      --bg: #060503;
      --surface: #0E0B07;
      --surface-warm: #14100A;
      --surface-hover: #1B150D;
      --border: rgba(232, 168, 56, 0.20);
      --border-strong: rgba(255, 213, 122, 0.36);
      --ink: #F7F3EB;
      --ink-muted: #A69782;
      --ink-subtle: #6E6253;
      --accent: #E8A838;
      --accent-bright: #FFD57A;
      --accent-cream: #FFF8DE;
      --accent-tint: rgba(232, 168, 56, 0.12);
      --up: #34D399;
      --up-bg: #102A22;
      --up-border: #1C4D3D;
      --down: #F87171;
      --down-bg: #2B1717;
      --down-border: #4D2525;
      --warn: #FBBF24;
      --warn-bg: #292110;
      --warn-border: #4A3A19;
      --font-sans: 'Geist', sans-serif;
      --font-mono: 'Geist Mono', monospace;
      --ease-out: cubic-bezier(0.22, 1, 0.36, 1);
      --sp-0: 0;
      --sp-25: 2px;
      --sp-50: 4px;
      --sp-75: 8px;
      --sp-100: 12px;
      --sp-200: 16px;
      --sp-300: 24px;
      --sp-400: 32px;
      --sp-500: 40px;
      --sp-600: 48px;
      --sp-700: 64px;
      --sp-800: 80px;
      --sp-900: 96px;
    }

    *, *::before, *::after {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    html {
      scroll-behavior: smooth;
      background: var(--bg);
      color: var(--ink);
      font-family: var(--font-sans);
      font-style: normal;
      -webkit-font-smoothing: antialiased;
      text-rendering: optimizeLegibility;
      overflow-x: hidden;
    }

    body {
      background: var(--bg);
      color: var(--ink);
      font-family: var(--font-sans);
      font-style: normal;
      min-height: 100vh;
      overflow-x: hidden;
    }

    em, i {
      font-style: normal;
    }

    a {
      color: inherit;
      text-decoration: none;
    }

    button, input {
      font-family: var(--font-sans);
      font-style: normal;
    }

    :focus-visible {
      outline: 2px solid var(--ink);
      outline-offset: 2px;
    }

    /* Named text styles from landing-page-design B1 */
    .heading-1 { font-size: 60px; line-height: 60px; font-weight: 600; letter-spacing: -0.04em; text-wrap: balance; }
    .heading-2 { font-size: 48px; line-height: 48px; font-weight: 600; letter-spacing: -0.03em; text-wrap: balance; }
    .heading-3 { font-size: 36px; line-height: 40px; font-weight: 600; letter-spacing: -0.03em; text-wrap: balance; }
    .heading-4 { font-size: 30px; line-height: 36px; font-weight: 600; letter-spacing: -0.02em; text-wrap: balance; }
    .heading-5 { font-size: 24px; line-height: 32px; font-weight: 600; letter-spacing: -0.02em; text-wrap: balance; }
    .heading-6 { font-size: 20px; line-height: 28px; font-weight: 600; letter-spacing: -0.01em; text-wrap: balance; }
    .title-1 { font-size: 20px; line-height: 28px; font-weight: 500; }
    .title-2 { font-size: 18px; line-height: 28px; font-weight: 500; }
    .title-3 { font-size: 16px; line-height: 24px; font-weight: 500; }
    .title-4 { font-size: 14px; line-height: 20px; font-weight: 500; }
    .title-5 { font-size: 12px; line-height: 16px; font-weight: 500; }
    .body-1 { font-size: 16px; line-height: 24px; font-weight: 600; text-wrap: pretty; }
    .body-2 { font-size: 16px; line-height: 24px; font-weight: 500; text-wrap: pretty; }
    .body-3 { font-size: 16px; line-height: 24px; font-weight: 400; text-wrap: pretty; }
    .body-4 { font-size: 14px; line-height: 20px; font-weight: 600; text-wrap: pretty; }
    .body-5 { font-size: 14px; line-height: 20px; font-weight: 500; text-wrap: pretty; }
    .body-6 { font-size: 14px; line-height: 20px; font-weight: 400; text-wrap: pretty; }
    .button-lg { font-size: 18px; line-height: 28px; font-weight: 600; }
    .button-md { font-size: 16px; line-height: 24px; font-weight: 600; }
    .button-sm { font-size: 14px; line-height: 20px; font-weight: 600; }
    .button-xsm { font-size: 12px; line-height: 16px; font-weight: 600; }
    .caption-1 { font-size: 14px; line-height: 20px; font-weight: 500; }
    .caption-2 { font-size: 14px; line-height: 20px; font-weight: 400; }
    .caption-3 { font-size: 12px; line-height: 16px; font-weight: 600; }
    .caption-4 { font-size: 12px; line-height: 16px; font-weight: 500; }
    .caption-5 { font-size: 12px; line-height: 16px; font-weight: 400; }

    .mono {
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
    }

    /* Skip link */
    .skip-link {
      position: fixed;
      top: 16px;
      left: 16px;
      z-index: 200;
      padding: 8px 12px;
      background: var(--ink);
      color: var(--bg);
      border-radius: 8px;
      transform: translateY(-200%);
      transition: transform 300ms var(--ease-out);
    }
    .skip-link:focus {
      transform: translateY(0);
    }

    /* Floating compact navbar (outer 16px, padding 8px -> inner 8px) */
    .nav-shell {
      position: fixed;
      top: 16px;
      left: 0;
      right: 0;
      z-index: 100;
      display: flex;
      justify-content: center;
      padding: 0 16px;
      pointer-events: none;
    }

    .nav-bar {
      pointer-events: auto;
      display: flex;
      align-items: center;
      gap: 24px;
      padding: 8px;
      border-radius: 16px;
      background: rgba(10, 8, 5, 0.82);
      border: 1px solid var(--border);
      backdrop-filter: blur(16px);
      -webkit-backdrop-filter: blur(16px);
      max-width: 100%;
      transition: border-color 300ms var(--ease-out);
    }
    .nav-bar:hover {
      border-color: var(--border-strong);
    }

    .nav-brand {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 4px 8px;
      border-radius: 8px;
      color: var(--ink);
      white-space: nowrap;
    }

    .nav-brand img {
      width: 24px;
      height: 24px;
      border-radius: 6px;
      display: block;
      transition: transform 600ms var(--ease-out);
    }
    .nav-brand:hover img {
      transform: rotate(45deg);
    }
    .nav-brand .title-4 {
      letter-spacing: 0.18em;
      text-transform: uppercase;
    }

    .brand-status-dot {
      width: 8px;
      height: 8px;
      border-radius: 9999px;
      background: var(--up);
      cursor: pointer;
      flex-shrink: 0;
      transition: transform 300ms var(--ease-out), opacity 300ms var(--ease-out);
    }
    .brand-status-dot:hover {
      transform: scale(1.25);
    }

    .nav-links {
      display: flex;
      align-items: center;
      gap: 4px;
      list-style: none;
    }

    .nav-link {
      display: inline-flex;
      align-items: center;
      padding: 8px 12px;
      border-radius: 8px;
      color: var(--ink-muted);
      white-space: nowrap;
      transition: color 300ms var(--ease-out), background-color 300ms var(--ease-out);
    }

    .nav-link:hover,
    .nav-link.active {
      color: var(--ink);
      background: var(--surface-hover);
    }

    .nav-actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .btn-primary {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 8px 12px;
      min-height: 40px;
      border-radius: 8px;
      border: 1px solid var(--ink);
      background: var(--ink);
      color: var(--bg);
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 300ms var(--ease-out), border-color 300ms var(--ease-out), transform 300ms var(--ease-out), opacity 300ms var(--ease-out);
    }
    .btn-primary:hover {
      background: var(--accent-bright);
      border-color: var(--accent-bright);
    }
    .btn-primary:active {
      transform: scale(0.98);
    }
    .btn-primary:disabled {
      opacity: 0.55;
      cursor: not-allowed;
      transform: none;
    }

    .btn-secondary {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 8px 12px;
      min-height: 40px;
      border-radius: 8px;
      border: 1px solid var(--border-strong);
      background: var(--surface-hover);
      color: var(--ink);
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 300ms var(--ease-out), border-color 300ms var(--ease-out), transform 300ms var(--ease-out), opacity 300ms var(--ease-out);
    }
    .btn-secondary:hover {
      background: rgba(232, 168, 56, 0.14);
      border-color: var(--border-strong);
    }
    .btn-secondary:active {
      transform: scale(0.98);
    }

    .nav-cta-sm {
      min-height: 36px;
      padding: 8px 12px;
      border-radius: 8px;
    }

    /* Animated Mobile Hamburger Toggle */
    .nav-toggle {
      display: none;
      width: 36px;
      height: 36px;
      border-radius: 8px;
      border: 1px solid var(--border-strong);
      background: var(--surface-hover);
      color: var(--ink);
      cursor: pointer;
      align-items: center;
      justify-content: center;
      flex-direction: column;
      gap: 4px;
      transition: background-color 300ms var(--ease-out), transform 300ms var(--ease-out);
    }
    .nav-toggle:active {
      transform: scale(0.98);
    }
    .nav-toggle-line {
      width: 16px;
      height: 2px;
      border-radius: 2px;
      background: var(--ink);
      transition: transform 500ms var(--ease-out), opacity 300ms var(--ease-out);
    }
    .nav-toggle[aria-expanded="true"] .nav-toggle-line:first-child {
      transform: translateY(3px) rotate(45deg);
    }
    .nav-toggle[aria-expanded="true"] .nav-toggle-line:last-child {
      transform: translateY(-3px) rotate(-45deg);
    }

    /* Full-height mobile drawer */
    .mobile-drawer {
      position: fixed;
      inset: 0;
      z-index: 98;
      background: #060503;
      display: flex;
      flex-direction: column;
      justify-content: center;
      padding: 80px 24px 32px;
      gap: 8px;
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transition: opacity 300ms var(--ease-out), visibility 300ms var(--ease-out);
    }
    .mobile-drawer.open {
      opacity: 1;
      visibility: visible;
      pointer-events: auto;
    }
    .mobile-drawer a {
      padding: 12px 16px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--ink);
      transform: translateY(24px);
      opacity: 0;
      transition: transform 500ms var(--ease-out), opacity 500ms var(--ease-out), background-color 300ms var(--ease-out);
    }
    .mobile-drawer.open a {
      transform: translateY(0);
      opacity: 1;
    }
    .mobile-drawer.open a:nth-child(1) { transition-delay: 0ms; }
    .mobile-drawer.open a:nth-child(2) { transition-delay: 60ms; }
    .mobile-drawer.open a:nth-child(3) { transition-delay: 120ms; }
    .mobile-drawer.open a:nth-child(4) { transition-delay: 180ms; }
    .mobile-drawer.open a:nth-child(5) { transition-delay: 240ms; }
    .mobile-drawer.open a:nth-child(6) { transition-delay: 300ms; }

    /* Signature Lapse Vertical Editorial Rail */
    .editorial-rail {
      position: fixed;
      left: 24px;
      top: 50%;
      transform: translateY(-50%);
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 16px;
      pointer-events: none;
      z-index: 5;
      opacity: 0.56;
    }
    .editorial-rail-text {
      writing-mode: vertical-rl;
      transform: rotate(180deg);
      font-size: 12px;
      line-height: 16px;
      font-weight: 400;
      letter-spacing: 0.38em;
      color: var(--ink);
      text-transform: uppercase;
    }
    .editorial-rail-line {
      width: 1px;
      height: 52px;
      background: var(--border-strong);
    }
    @media (max-width: 1279px) {
      .editorial-rail { display: none; }
    }

    /* Full-viewport Lapse Molten Gold orbital eclipse canvas */
    #hv-bg-canvas {
      position: fixed;
      inset: 0;
      width: 100%;
      height: 100%;
      z-index: 0;
      pointer-events: none;
      display: block;
    }

    /* Page layout container */
    main.page {
      position: relative;
      z-index: 2;
      width: 100%;
      max-width: 1200px;
      margin: 0 auto;
      padding: 96px 24px 64px;
    }

    section.band,
    #calendar,
    #live-market,
    #markets,
    #how-it-works,
    #security,
    #faq,
    #final-cta {
      scroll-margin-top: 96px;
    }

    section.band {
      padding: 64px 0;
    }

    /* Hero */
    .hero {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      padding: 32px 0 48px;
      gap: 24px;
    }

    .eyebrow-pill {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 4px 12px;
      border-radius: 9999px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--ink-muted);
    }

    .live-dot {
      position: relative;
      width: 8px;
      height: 8px;
      border-radius: 9999px;
      background: var(--up);
      flex-shrink: 0;
      box-shadow: 0 0 10px rgba(52, 211, 153, 0.7);
    }
    .live-dot::after,
    .brand-status-dot::after {
      content: '';
      position: absolute;
      inset: -3px;
      border-radius: 9999px;
      border: 1px solid rgba(52, 211, 153, 0.55);
      animation: liveRing 2400ms var(--ease-out) infinite;
      pointer-events: none;
    }
    .brand-status-dot {
      position: relative;
    }
    @keyframes liveRing {
      0% { transform: scale(0.7); opacity: 0.9; }
      70%, 100% { transform: scale(2.1); opacity: 0; }
    }

    .hero-title {
      max-width: 680px;
      background: linear-gradient(90deg, #FFF9EB 0%, #F4C86A 55%, #A88346 100%);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
    }

    .hero-sub {
      max-width: 680px;
      color: var(--ink-muted);
    }

    /* Frosted glass depth + cursor-tracking radial sheen */
    .auth-card,
    .panel,
    .card,
    .bento-card,
    .hiw-card,
    .sec-card,
    .ticker-card,
    .cta-card,
    footer.site-footer,
    details.faq-item {
      position: relative;
      overflow: hidden;
      background: rgba(14, 11, 7, 0.82);
      backdrop-filter: blur(18px) saturate(145%);
      -webkit-backdrop-filter: blur(18px) saturate(145%);
    }

    .auth-card::before,
    .panel::before,
    .card::before,
    .bento-card::before,
    .hiw-card::before,
    .sec-card::before,
    .ticker-card::before,
    .cta-card::before,
    details.faq-item::before {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: inherit;
      pointer-events: none;
      opacity: 0;
      transition: opacity 350ms var(--ease-out);
      background: radial-gradient(360px circle at var(--mx, 50%) var(--my, 20%), rgba(255, 213, 122, 0.10), transparent 65%);
      z-index: 0;
    }

    .auth-card:hover::before,
    .panel:hover::before,
    .card:hover::before,
    .bento-card:hover::before,
    .hiw-card:hover::before,
    .sec-card:hover::before,
    .ticker-card:hover::before,
    .cta-card:hover::before,
    details.faq-item:hover::before {
      opacity: 1;
    }

    .auth-card > *,
    .panel > *,
    .card > *,
    .bento-card > *,
    .hiw-card > *,
    .sec-card > *,
    .ticker-card > *,
    .cta-card > *,
    details.faq-item > * {
      position: relative;
      z-index: 1;
    }

    /* Auth Gateway Card (outer 24px, padding 16px -> inner 8px) */
    .auth-card {
      width: 100%;
      max-width: 520px;
      padding: 16px;
      border-radius: 24px;
      border: 1px solid rgba(255, 213, 122, 0.30);
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.62), 0 0 0 1px rgba(232, 168, 56, 0.08);
      display: flex;
      flex-direction: column;
      gap: 16px;
      text-align: left;
    }

    /* Segmented Tabs (outer 12px, padding 4px -> inner 8px) */
    .auth-tabs {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 4px;
      padding: 4px;
      border-radius: 12px;
      background: var(--bg);
      border: 1px solid var(--border);
    }

    .tab-trigger {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 8px 12px;
      border-radius: 8px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--ink-muted);
      cursor: pointer;
      transition: background-color 300ms var(--ease-out), color 300ms var(--ease-out), border-color 300ms var(--ease-out), transform 300ms var(--ease-out);
    }

    .tab-trigger:hover {
      color: var(--ink);
    }

    .tab-trigger:active {
      transform: scale(0.98);
    }

    .tab-trigger.active {
      background: var(--surface-hover);
      border-color: var(--border-strong);
      color: var(--ink);
    }

    .auth-pane {
      display: none;
      flex-direction: column;
      gap: 12px;
    }
    .auth-pane.active {
      display: flex;
    }

    .auth-action-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .auth-action-row > * {
      flex: 1 1 200px;
    }

    .auth-input {
      width: 100%;
      min-height: 40px;
      padding: 8px 12px;
      border-radius: 8px;
      border: 1px solid var(--border-strong);
      background: var(--bg);
      color: var(--ink);
      transition: border-color 300ms var(--ease-out);
    }
    .auth-input::placeholder {
      color: var(--ink-subtle);
    }
    .auth-input:focus {
      border-color: var(--ink);
    }

    .input-otp-field {
      width: 100%;
      min-height: 48px;
      padding: 8px 12px;
      border-radius: 8px;
      border: 1px solid var(--border-strong);
      background: var(--bg);
      color: var(--ink);
      font-family: var(--font-mono);
      font-size: 20px;
      line-height: 28px;
      font-weight: 600;
      letter-spacing: 0.36em;
      text-align: center;
      transition: border-color 300ms var(--ease-out);
    }
    .input-otp-field:focus {
      border-color: var(--ink);
    }

    .google-btn-slot {
      display: flex;
      justify-content: center;
      align-items: center;
      min-height: 40px;
      width: 100%;
      max-width: 100%;
      overflow: hidden;
      border-radius: 8px;
    }

    .btn-google-fallback {
      width: 100%;
      min-height: 40px;
      padding: 8px 12px;
      border-radius: 8px;
      border: 1px solid var(--ink);
      background: var(--ink);
      color: var(--bg);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      cursor: pointer;
      transition: background-color 300ms var(--ease-out), transform 300ms var(--ease-out);
    }
    .btn-google-fallback:hover {
      background: #E5E5E5;
    }
    .btn-google-fallback:active {
      transform: scale(0.98);
    }

    .auth-divider {
      display: flex;
      align-items: center;
      gap: 12px;
      color: var(--ink-subtle);
    }
    .auth-divider::before,
    .auth-divider::after {
      content: '';
      flex: 1;
      height: 1px;
      background: var(--border);
    }

    .email-row {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .email-row .auth-input {
      flex: 1 1 220px;
    }
    .email-row .btn-primary,
    .email-row .btn-secondary {
      flex: 0 0 auto;
    }

    .otp-target-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 12px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--bg);
    }
    .otp-target-email {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--ink);
    }

    .btn-link-inline {
      border: none;
      background: transparent;
      color: var(--ink);
      cursor: pointer;
      padding: 4px 8px;
      border-radius: 6px;
      white-space: nowrap;
      transition: background-color 300ms var(--ease-out), color 300ms var(--ease-out), opacity 300ms var(--ease-out);
    }
    .btn-link-inline:hover:not(:disabled) {
      background: var(--surface-hover);
    }
    .btn-link-inline:disabled {
      color: var(--ink-subtle);
      cursor: not-allowed;
    }

    .otp-meta-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      color: var(--ink-muted);
    }

    .auth-status {
      min-height: 20px;
      color: var(--ink-muted);
    }
    .auth-status.is-error {
      color: var(--down);
    }
    .auth-status.is-ok {
      color: var(--up);
    }

    .auth-foot-note {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      color: var(--ink-subtle);
    }
    .auth-foot-note a {
      color: var(--ink-muted);
      transition: color 300ms var(--ease-out);
    }
    .auth-foot-note a:hover {
      color: var(--ink);
    }

    /* Proof ticker strip */
    .ticker-strip {
      width: 100%;
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
      margin-top: 8px;
    }

    .ticker-card {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 12px 16px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--surface);
      transition: background-color 300ms var(--ease-out), border-color 300ms var(--ease-out), transform 300ms var(--ease-out);
    }
    .ticker-card:hover {
      background: var(--surface-hover);
      border-color: var(--border-strong);
      transform: translateY(-2px);
    }
    .ticker-left {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
    }
    .ticker-right {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 2px;
    }

    /* Hero visual: Chart + Heatmap */
    .workspace-grid {
      display: grid;
      grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
      gap: 16px;
      width: 100%;
    }

    .panel {
      padding: 16px;
      border-radius: 24px;
      border: 1px solid var(--border);
      background: var(--surface);
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-width: 0;
    }

    .panel-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .panel-title-group {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }

    .filter-group {
      display: inline-flex;
      gap: 4px;
      padding: 4px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--bg);
    }

    .filter-btn {
      padding: 4px 12px;
      border-radius: 8px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--ink-muted);
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 300ms var(--ease-out), color 300ms var(--ease-out), border-color 300ms var(--ease-out);
    }
    .filter-btn:hover {
      color: var(--ink);
    }
    .filter-btn.active {
      background: var(--surface-hover);
      border-color: var(--border-strong);
      color: var(--ink);
    }

    .chart-frame {
      width: 100%;
      height: 360px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--bg);
      overflow: hidden;
    }

    .badge {
      display: inline-flex;
      align-items: center;
      padding: 2px 8px;
      border-radius: 6px;
      border: 1px solid var(--border-strong);
      background: var(--surface-hover);
      color: var(--ink-muted);
      white-space: nowrap;
    }
    .badge.up {
      background: var(--up-bg);
      border-color: var(--up-border);
      color: var(--up);
    }
    .badge.down {
      background: var(--down-bg);
      border-color: var(--down-border);
      color: var(--down);
    }
    .badge.warn {
      background: var(--warn-bg);
      border-color: var(--warn-border);
      color: var(--warn);
    }

    .heatmap-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
      flex: 1;
    }

    .hm-tile {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 8px;
      padding: 12px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--bg);
      min-height: 76px;
      transition: transform 300ms var(--ease-out), border-color 300ms var(--ease-out);
    }
    .hm-tile:hover {
      transform: translateY(-2px);
      border-color: var(--border-strong);
    }

    /* Section Header */
    .section-head {
      display: flex;
      flex-direction: column;
      gap: 12px;
      margin-bottom: 32px;
      max-width: 680px;
    }

    .section-kicker {
      color: var(--ink-muted);
    }

    .section-desc {
      color: var(--ink-muted);
    }

    /* Benefits grid */
    .grid-4 {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 16px;
    }

    /* Bento Visual Showcase (Why Hyperview — Mẫu 1) */
    .bento-grid {
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr));
      gap: 16px;
    }
    .bento-span-7 { grid-column: span 7; }
    .bento-span-5 { grid-column: span 5; }
    .bento-span-6 { grid-column: span 6; }

    .bento-card {
      padding: 24px;
      border-radius: 24px;
      border: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 16px;
      min-width: 0;
      transition: border-color 300ms var(--ease-out), background-color 300ms var(--ease-out);
    }
    .bento-card:hover {
      border-color: rgba(255, 213, 122, 0.38);
    }
    .bento-head-row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    .bento-strat-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
    }
    .bento-strat-item {
      padding: 12px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: rgba(0, 0, 0, 0.45);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-width: 0;
      transition: border-color 300ms var(--ease-out), background-color 300ms var(--ease-out);
    }
    .bento-strat-item.is-on {
      border-color: rgba(52, 211, 153, 0.42);
      background: rgba(16, 185, 129, 0.08);
    }
    .bento-toggle {
      width: 36px;
      height: 20px;
      border-radius: 9999px;
      background: rgba(255, 255, 255, 0.12);
      border: 1px solid rgba(255, 255, 255, 0.18);
      position: relative;
      cursor: pointer;
      flex-shrink: 0;
      transition: background-color 240ms var(--ease-out), border-color 240ms var(--ease-out);
    }
    .bento-toggle::after {
      content: '';
      position: absolute;
      top: 2px;
      left: 2px;
      width: 14px;
      height: 14px;
      border-radius: 9999px;
      background: #CBD5E1;
      transition: transform 240ms var(--ease-out), background-color 240ms var(--ease-out);
    }
    .bento-toggle.on {
      background: rgba(52, 211, 153, 0.24);
      border-color: rgba(52, 211, 153, 0.65);
    }
    .bento-toggle.on::after {
      transform: translateX(16px);
      background: #34D399;
    }
    .bento-chip-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      justify-content: space-between;
    }
    .bento-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .bento-chip {
      padding: 4px 8px;
      border-radius: 6px;
      border: 1px solid var(--border);
      background: rgba(255, 255, 255, 0.04);
      color: var(--ink-muted);
      white-space: nowrap;
    }
    .bento-kpi-row {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
      text-align: center;
    }
    .bento-kpi-box {
      padding: 8px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: rgba(0, 0, 0, 0.45);
      min-width: 0;
    }
    .bento-cal-grid {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      gap: 8px;
    }
    .bento-cal-cell {
      border-radius: 8px;
      padding: 8px 4px;
      text-align: center;
      border: 1px solid var(--border);
      background: rgba(255, 255, 255, 0.04);
      color: var(--ink-muted);
      cursor: pointer;
      min-width: 0;
      transition: transform 200ms var(--ease-out), border-color 200ms var(--ease-out);
    }
    .bento-cal-cell:hover {
      transform: translateY(-2px);
      border-color: rgba(255, 213, 122, 0.55);
    }
    .bento-cal-cell.is-selected {
      outline: 2px solid var(--ink);
      outline-offset: 1px;
    }
    .bento-cal-cell.win-1 { background: rgba(16, 185, 129, 0.16); border-color: rgba(52, 211, 153, 0.3); color: #A7F3D0; }
    .bento-cal-cell.win-2 { background: rgba(16, 185, 129, 0.28); border-color: rgba(52, 211, 153, 0.45); color: #D1FAE5; }
    .bento-cal-cell.win-3 { background: rgba(16, 185, 129, 0.42); border-color: rgba(52, 211, 153, 0.7); color: #FFFFFF; }
    .bento-cal-cell.loss { background: rgba(248, 113, 113, 0.16); border-color: rgba(248, 113, 113, 0.36); color: #FECACA; }
    .bento-cal-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 12px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: rgba(0, 0, 0, 0.45);
      color: var(--ink-muted);
    }
    .bento-radar-box {
      position: relative;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: rgba(0, 0, 0, 0.58);
      padding: 16px;
      overflow: hidden;
    }
    .bento-radar-beam {
      position: absolute;
      top: 0;
      bottom: 0;
      left: 0;
      width: 28%;
      background: linear-gradient(90deg, transparent, rgba(232, 168, 56, 0.24), rgba(255, 213, 122, 0.14), transparent);
      animation: bentoScanSweep 3.4s var(--ease-out) infinite;
      pointer-events: none;
    }
    @keyframes bentoScanSweep {
      0% { transform: translateX(-100%); opacity: 0; }
      20%, 80% { opacity: 0.9; }
      100% { transform: translateX(360%); opacity: 0; }
    }
    .bento-ob-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }
    .bento-ob-col {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .bento-ob-row {
      position: relative;
      border-radius: 6px;
      padding: 4px 8px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      overflow: hidden;
      background: rgba(0, 0, 0, 0.45);
      border: 1px solid rgba(255, 255, 255, 0.06);
    }
    .bento-depth-ask {
      position: absolute;
      top: 0;
      bottom: 0;
      right: 0;
      background: rgba(248, 113, 113, 0.2);
      transform-origin: right center;
      animation: bentoDepthBreath 2.6s var(--ease-out) infinite;
      pointer-events: none;
    }
    .bento-depth-bid {
      position: absolute;
      top: 0;
      bottom: 0;
      left: 0;
      background: rgba(52, 211, 153, 0.2);
      transform-origin: left center;
      animation: bentoDepthBreath 2.3s var(--ease-out) infinite;
      pointer-events: none;
    }
    @keyframes bentoDepthBreath {
      0%, 100% { transform: scaleX(1); }
      50% { transform: scaleX(0.82); }
    }

    /* How It Works 3-step live signal pipeline */
    .hiw-card {
      padding: 24px;
      border-radius: 16px;
      border: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      gap: 24px;
      min-width: 0;
      transition: border-color 300ms var(--ease-out), transform 300ms var(--ease-out);
    }
    .hiw-card:hover {
      border-color: var(--hiw-border, rgba(255, 213, 122, 0.38));
      transform: translateY(-2px);
    }
    .hiw-step-amber {
      --hiw-accent: #F6C85F;
      --hiw-bg: rgba(246, 200, 95, 0.08);
      --hiw-border: rgba(246, 200, 95, 0.36);
      --hiw-rail: rgba(246, 200, 95, 0.28);
    }
    .hiw-step-cyan {
      --hiw-accent: #F7F3EB;
      --hiw-bg: rgba(247, 243, 235, 0.08);
      --hiw-border: rgba(247, 243, 235, 0.34);
      --hiw-rail: rgba(247, 243, 235, 0.26);
    }
    .hiw-step-emerald {
      --hiw-accent: #34D399;
      --hiw-bg: rgba(52, 211, 153, 0.08);
      --hiw-border: rgba(52, 211, 153, 0.36);
      --hiw-rail: rgba(52, 211, 153, 0.28);
    }
    .hiw-top {
      display: flex;
      align-items: center;
      gap: 16px;
    }
    .hiw-icon {
      width: 48px;
      height: 48px;
      border-radius: 12px;
      border: 1px solid var(--hiw-border);
      background: var(--hiw-bg);
      color: var(--hiw-accent);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .hiw-track {
      position: relative;
      flex: 1;
      height: 16px;
      display: flex;
      align-items: center;
      min-width: 40px;
    }
    .hiw-rail {
      position: relative;
      flex: 1;
      height: 1px;
      background: var(--hiw-rail);
      overflow: hidden;
    }
    .hiw-pulse {
      position: absolute;
      top: 0;
      bottom: 0;
      left: 0;
      width: 42%;
      background: linear-gradient(90deg, transparent, var(--hiw-accent), transparent);
      animation: hiwPulseGlide 2.7s var(--ease-out) infinite;
    }
    @keyframes hiwPulseGlide {
      0% { transform: translateX(-110%); opacity: 0; }
      25%, 75% { opacity: 1; }
      100% { transform: translateX(260%); opacity: 0; }
    }
    .hiw-arrow {
      color: var(--hiw-accent);
      opacity: 0.78;
      margin-left: -4px;
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
    }
    .hiw-end-dot {
      width: 8px;
      height: 8px;
      border-radius: 9999px;
      background: var(--hiw-accent);
      box-shadow: 0 0 10px rgba(52, 211, 153, 0.75);
      margin-left: 4px;
      flex-shrink: 0;
    }
    .hiw-copy {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    /* Security Vault & Capital Protection Bento */
    .sec-grid {
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr));
      gap: 16px;
    }
    .sec-span-12 { grid-column: span 12; }
    .sec-span-6 { grid-column: span 6; }

    .sec-card {
      padding: 24px;
      border-radius: 24px;
      border: 1px solid var(--border);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 20px;
      min-width: 0;
      transition: border-color 300ms var(--ease-out), background-color 300ms var(--ease-out);
    }
    .sec-card:hover {
      border-color: rgba(255, 213, 122, 0.38);
    }
    .sec-hero-split {
      display: grid;
      grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
      gap: 24px;
      align-items: center;
    }
    .sec-matrix {
      border-radius: 16px;
      border: 1px solid var(--border);
      background: rgba(0, 0, 0, 0.54);
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-width: 0;
    }
    .sec-perm-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid rgba(255, 255, 255, 0.06);
      background: rgba(255, 255, 255, 0.02);
      flex-wrap: wrap;
    }
    .sec-perm-label {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      color: var(--ink);
      min-width: 0;
    }
    .sec-guard-box {
      border-radius: 16px;
      border: 1px solid var(--border);
      background: rgba(0, 0, 0, 0.54);
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .sec-gauge {
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr));
      gap: 4px;
    }
    .sec-gauge-seg {
      height: 8px;
      border-radius: 3px;
      background: rgba(255, 255, 255, 0.08);
    }
    .sec-gauge-seg.safe { background: #34D399; }
    .sec-gauge-seg.warn { background: #F6C85F; }
    .sec-gauge-seg.stop { background: #F87171; }
    .sec-spec-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }
    .sec-spec-tile {
      border-radius: 12px;
      border: 1px solid var(--border);
      background: rgba(0, 0, 0, 0.54);
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }

    .grid-3 {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 16px;
    }

    .card {
      padding: 24px;
      border-radius: 16px;
      border: 1px solid var(--border);
      background: var(--surface);
      display: flex;
      flex-direction: column;
      gap: 12px;
      transition: border-color 300ms var(--ease-out), background-color 300ms var(--ease-out);
    }
    .card:hover {
      border-color: var(--border-strong);
      background: var(--surface-hover);
    }

    .icon-box {
      width: 40px;
      height: 40px;
      border-radius: 8px;
      border: 1px solid var(--border-strong);
      background: var(--bg);
      color: var(--ink);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .card-muted {
      color: var(--ink-muted);
    }

    /* Mandatory Tagline Reveal (B11) */
    .tagline-section {
      padding: 96px 0;
      display: flex;
      justify-content: center;
    }

    .tagline-text {
      max-width: 680px;
      color: var(--ink);
    }

    .reveal-word {
      display: inline;
      opacity: 0.28;
      transition: opacity 500ms var(--ease-out);
    }
    .reveal-word.lit {
      opacity: 1;
    }

    /* Tables */
    .table-wrap {
      width: 100%;
      overflow-x: auto;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--bg);
    }

    table.data-table {
      width: 100%;
      border-collapse: collapse;
      min-width: 640px;
    }

    .data-table th,
    .data-table td {
      padding: 12px 16px;
      text-align: left;
      border-bottom: 1px solid var(--border);
      white-space: nowrap;
    }
    .data-table tr:last-child td {
      border-bottom: none;
    }
    .data-table th {
      color: var(--ink-subtle);
      background: var(--surface);
    }
    .data-table tbody tr {
      transition: background-color 300ms var(--ease-out);
    }
    .data-table tbody tr:hover {
      background: var(--surface);
    }
    .data-table .num {
      text-align: right;
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
    }

    .pair-cell {
      display: inline-flex;
      align-items: center;
      gap: 12px;
    }
    .pair-badge {
      width: 32px;
      height: 32px;
      border-radius: 8px;
      border: 1px solid var(--border-strong);
      background: var(--surface);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--ink);
      font-family: var(--font-mono);
    }

    .cal-spotlight {
      display: none;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px;
      border-radius: 8px;
      border: 1px solid var(--warn-border);
      background: var(--warn-bg);
      flex-wrap: wrap;
    }

    /* Skeleton loading bars (never circular spinners) */
    .skeleton-line {
      height: 16px;
      border-radius: 4px;
      background: var(--surface-hover);
      animation: skelPulse 1200ms var(--ease-out) infinite alternate;
    }
    @keyframes skelPulse {
      from { opacity: 0.45; }
      to { opacity: 0.9; }
    }

    /* FAQ Accordion */
    .faq-list {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    details.faq-item {
      border-radius: 16px;
      border: 1px solid var(--border);
      background: var(--surface);
      padding: 16px 24px;
      transition: border-color 300ms var(--ease-out), background-color 300ms var(--ease-out);
    }
    details.faq-item[open] {
      border-color: var(--border-strong);
    }
    details.faq-item summary {
      list-style: none;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      color: var(--ink);
    }
    details.faq-item summary::-webkit-details-marker {
      display: none;
    }
    .faq-plus {
      width: 24px;
      height: 24px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--ink-muted);
      flex-shrink: 0;
      transition: transform 500ms var(--ease-out);
    }
    details.faq-item[open] .faq-plus {
      transform: rotate(45deg);
      color: var(--ink);
    }
    .faq-answer {
      margin-top: 12px;
      color: var(--ink-muted);
      max-width: 72ch;
    }

    /* Final CTA card */
    .cta-card {
      padding: 48px 24px;
      border-radius: 24px;
      border: 1px solid var(--border);
      background: var(--surface-warm);
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 16px;
    }
    .cta-card h2,
    .cta-card p {
      max-width: 680px;
    }

    /* Footer */
    footer.site-footer {
      margin-top: 48px;
      padding: 24px;
      border-radius: 16px;
      border: 1px solid var(--border);
      background: var(--surface);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
    .footer-links {
      display: flex;
      align-items: center;
      gap: 16px;
      flex-wrap: wrap;
    }
    .footer-link {
      background: transparent;
      border: none;
      padding: 4px 8px;
      border-radius: 6px;
      color: var(--ink-muted);
      cursor: pointer;
      transition: color 300ms var(--ease-out), background-color 300ms var(--ease-out);
    }
    .footer-link:hover {
      color: var(--ink);
      background: var(--surface-hover);
    }

    /* Modals */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      z-index: 150;
      background: rgba(0, 0, 0, 0.84);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      display: none;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }
    .modal-dialog {
      width: 100%;
      max-width: 520px;
      max-height: 85vh;
      border-radius: 24px;
      border: 1px solid var(--border-strong);
      background: var(--surface);
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .modal-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 24px;
    }
    .modal-body {
      padding: 0 24px 24px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 12px;
      color: var(--ink-muted);
    }
    .modal-body h3 {
      color: var(--ink);
      margin-top: 8px;
    }
    .modal-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 16px 24px;
      background: var(--bg);
    }
    .contact-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 16px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--ink);
      transition: background-color 300ms var(--ease-out), border-color 300ms var(--ease-out);
    }
    .contact-row:hover {
      background: var(--surface-hover);
      border-color: var(--border-strong);
    }

    /* Toast */
    .toast {
      position: fixed;
      bottom: 24px;
      right: 24px;
      z-index: 200;
      padding: 12px 16px;
      border-radius: 12px;
      border: 1px solid var(--border-strong);
      background: var(--surface);
      color: var(--ink);
      max-width: 360px;
      display: none;
      align-items: center;
      gap: 8px;
    }
    .toast.is-error {
      border-color: var(--down-border);
      color: var(--down);
    }
    .toast.is-ok {
      border-color: var(--up-border);
      color: var(--up);
    }

    /* Scroll Reveal (B7) */
    .scroll-reveal {
      opacity: 0;
      transform: translateY(32px);
      transition: opacity 700ms var(--ease-out), transform 700ms var(--ease-out);
    }
    .scroll-reveal.in-view {
      opacity: 1;
      transform: translateY(0);
    }

    /* Responsive */
    @media (max-width: 1024px) {
      .grid-4 {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .workspace-grid {
        grid-template-columns: 1fr;
      }
      .ticker-strip {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }

    @media (max-width: 768px) {
      .nav-bar {
        width: 100%;
        justify-content: space-between;
        gap: 8px;
      }
      .nav-links,
      .nav-cta-desktop {
        display: none;
      }
      .nav-toggle {
        display: inline-flex;
      }
      main.page {
        padding: 80px 16px 48px;
      }
      section.band {
        padding: 48px 0;
      }
      .hero {
        padding: 16px 0 32px;
        gap: 16px;
      }
      .heading-1 {
        font-size: 36px;
        line-height: 40px;
      }
      .heading-2 {
        font-size: 30px;
        line-height: 36px;
      }
      .heading-3 {
        font-size: 24px;
        line-height: 32px;
      }
      .grid-4,
      .grid-3 {
        grid-template-columns: 1fr;
      }
      .bento-span-7,
      .bento-span-5,
      .bento-span-6,
      .sec-span-6 {
        grid-column: span 12;
      }
      .sec-card {
        padding: 16px;
      }
      .sec-hero-split {
        grid-template-columns: 1fr;
        gap: 16px;
      }
      .sec-spec-grid {
        grid-template-columns: 1fr;
      }
      .bento-card {
        padding: 16px;
      }
      .bento-strat-grid {
        grid-template-columns: 1fr;
      }
      .bento-cal-grid {
        gap: 4px;
      }
      .bento-cal-cell {
        padding: 4px 2px;
      }
      .bento-cal-cell .mono {
        font-size: 11px;
        line-height: 14px;
        white-space: nowrap;
      }
      .bento-kpi-row {
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 4px;
      }
      .heatmap-grid {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .chart-frame {
        height: 280px;
      }
      .tagline-section {
        padding: 64px 0;
      }
      .cta-card {
        padding: 32px 16px;
      }
      .tab-trigger {
        padding: 8px 8px;
        white-space: nowrap;
        font-size: 12px;
        line-height: 16px;
      }
      .email-row .btn-primary,
      .email-row .btn-secondary {
        flex: 1 1 100%;
      }
      .toast {
        left: 16px;
        right: 16px;
        bottom: 16px;
        max-width: none;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      html {
        scroll-behavior: auto;
      }
      .scroll-reveal,
      .reveal-word,
      .mobile-drawer a {
        transform: none !important;
        transition: opacity 300ms var(--ease-out) !important;
      }
      .reveal-word {
        opacity: 1 !important;
      }
      .skeleton-line,
      .live-dot::after,
      .brand-status-dot::after,
      .bento-radar-beam,
      .bento-depth-ask,
      .bento-depth-bid,
      .hiw-pulse {
        animation: none;
      }
      .live-dot::after,
      .brand-status-dot::after,
      .bento-radar-beam,
      .hiw-pulse {
        display: none;
      }
    }
  </style>
</head>
<body>
  <canvas id="hv-bg-canvas" aria-hidden="true"></canvas>
  <aside class="editorial-rail" aria-hidden="true">
    <span class="editorial-rail-text">Hyperview</span>
    <span class="editorial-rail-line"></span>
  </aside>
  <a href="#main-content" class="skip-link button-sm">Skip to content</a>

  <div class="nav-shell">
    <header class="nav-bar" aria-label="Primary navigation">
      <a href="#top" class="nav-brand">
        <img src="/public/favicon.svg?v=4" alt="Hyperview logo">
        <span class="title-4">Hyperview</span>
        <span class="brand-status-dot" title="Core operational" role="img" aria-label="System operational"></span>
      </a>

      <nav aria-label="Sections">
        <ul class="nav-links">
          <li><a href="#live-market" class="nav-link title-4 active">Chart</a></li>
          <li><a href="#markets" class="nav-link title-4">Markets</a></li>
          <li><a href="#how-it-works" class="nav-link title-4">How it works</a></li>
          <li><a href="#security" class="nav-link title-4">Security</a></li>
          <li><a href="#faq" class="nav-link title-4">FAQ</a></li>
        </ul>
      </nav>

      <div class="nav-actions">
        <a href="/terminal" class="btn-primary button-sm nav-cta-sm nav-cta-desktop">Open terminal</a>
        <button type="button" class="nav-toggle" id="btn-mobile-menu" aria-label="Toggle menu" aria-expanded="false" aria-controls="mobile-drawer">
          <span class="nav-toggle-line"></span>
          <span class="nav-toggle-line"></span>
        </button>
      </div>
    </header>
  </div>

  <div class="mobile-drawer" id="mobile-drawer" aria-hidden="true">
    <a href="#live-market" class="title-2">Live chart</a>
    <a href="#markets" class="title-2">Markets and calendar</a>
    <a href="#how-it-works" class="title-2">How it works</a>
    <a href="#security" class="title-2">Security</a>
    <a href="#faq" class="title-2">FAQ</a>
    <a href="/terminal" class="btn-primary button-md" style="margin-top: 8px;">Open terminal</a>
  </div>

  <main id="main-content" class="page">
    <div id="top"></div>

    <!-- Hero -->
    <section class="hero" aria-label="Hero">
      <div class="eyebrow-pill caption-4">
        <span class="live-dot" aria-hidden="true"></span>
        <span>Live perpetual feeds and self custodial DEX routing</span>
      </div>

      <h1 class="heading-1 hero-title">Precision charts and<br>direct DEX execution</h1>

      <p class="body-3 hero-sub">Track live perpetual derivatives, macro catalysts, and Bitcoin price action before routing orders directly to Hyperliquid or Variational Omni.</p>

      <!-- Auth Gateway Card -->
      <div class="auth-card" id="gateway-console">
        <div class="auth-tabs" role="tablist" aria-label="Sign in method">
          <button type="button" class="tab-trigger button-sm active" data-tab-target="pane-wallet" role="tab" aria-selected="true">
            <svg width="16" height="16" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M216,64H56a8,8,0,0,1,0-16H192a8,8,0,0,0,0-16H56A24,24,0,0,0,32,56V184a24,24,0,0,0,24,24H216a16,16,0,0,0,16-16V80A16,16,0,0,0,216,64Zm0,128H56a8,8,0,0,1-8-8V78.63A23.84,23.84,0,0,0,56,80H216Zm-48-60a12,12,0,1,1,12,12A12,12,0,0,1,168,132Z"/></svg>
            <span>Web3 wallet</span>
          </button>
          <button type="button" class="tab-trigger button-sm" data-tab-target="pane-google" role="tab" aria-selected="false">
            <svg width="16" height="16" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M224,48H32a8,8,0,0,0-8,8V192a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V56A8,8,0,0,0,224,48ZM203.43,64,128,133.15,52.57,64ZM216,192H40V74.19l82.59,75.71a8,8,0,0,0,10.82,0L216,74.19V192Z"/></svg>
            <span>Google / email</span>
          </button>
        </div>

        <div class="auth-pane active" id="pane-wallet" role="tabpanel">
          <div class="auth-action-row">
            <button type="button" class="btn-primary button-sm" id="btn-login-wallet">
              <span id="btn-login-wallet-label">Connect EVM wallet</span>
            </button>
            <a href="/terminal" class="btn-secondary button-sm">Explore guest mode</a>
          </div>
          <div id="wallet-auth-status-text" class="auth-status caption-2" role="status" aria-live="polite"></div>
          <div class="auth-foot-note caption-5">
            <span>Zero gas fee. Single use EIP 4361 nonce.</span>
            <a href="#security">How verification works</a>
          </div>
        </div>

        <div class="auth-pane" id="pane-google" role="tabpanel">
          <div class="google-btn-slot" id="google-signin-slot">
            <button type="button" class="btn-google-fallback button-sm" id="btn-google-fallback">
              <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" fill="#EA4335"/></svg>
              <span>Continue with Google</span>
            </button>
          </div>

          <div class="auth-divider caption-5"><span>Or verify with 6 digit email OTP</span></div>

          <div id="login-email-step1">
            <div class="email-row">
              <input type="email" class="auth-input body-6" id="login-email-input" placeholder="you@gmail.com" autocomplete="email" aria-label="Email address">
              <button type="button" class="btn-primary button-sm" id="btn-login-email">
                <span id="btn-login-email-label">Send OTP</span>
              </button>
            </div>
          </div>

          <div id="login-email-step2" style="display:none; flex-direction: column; gap: 12px;">
            <div class="otp-target-bar">
              <span class="otp-target-email caption-1" id="login-otp-target-email"></span>
              <button type="button" class="btn-link-inline button-xsm" id="btn-login-change-email">Change</button>
            </div>
            <div class="email-row">
              <input type="text" class="input-otp-field" id="login-otp-input" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="000000" aria-label="6 digit OTP code">
              <button type="button" class="btn-primary button-sm" id="btn-login-verify-otp">
                <span id="btn-login-verify-otp-label">Verify code</span>
              </button>
            </div>
            <div class="otp-meta-row caption-5">
              <span>Valid for 5 minutes</span>
              <button type="button" class="btn-link-inline button-xsm" id="btn-login-resend-otp" disabled>Resend in 60s</button>
            </div>
          </div>

          <div id="email-auth-status-text" class="auth-status caption-2" role="status" aria-live="polite"></div>
          <div class="auth-foot-note caption-5">
            <span>Verified inbox only. No password stored.</span>
            <a href="/terminal">Explore guest mode</a>
          </div>
        </div>
      </div>

      <!-- Proof strip: Live perpetual prices -->
      <div class="ticker-strip" id="hv-hero-tickers" aria-label="Live perpetual prices">
        <a href="/terminal" class="ticker-card" data-hero-coin="BTC">
          <div class="ticker-left"><span class="title-4">BTC</span><span class="caption-5" style="color:var(--ink-subtle);">PERP</span></div>
          <div class="ticker-right"><span class="body-5 mono ht-px">Loading</span><span class="caption-4 mono ht-chg" style="color:var(--ink-muted);">Pending</span></div>
        </a>
        <a href="/terminal" class="ticker-card" data-hero-coin="ETH">
          <div class="ticker-left"><span class="title-4">ETH</span><span class="caption-5" style="color:var(--ink-subtle);">PERP</span></div>
          <div class="ticker-right"><span class="body-5 mono ht-px">Loading</span><span class="caption-4 mono ht-chg" style="color:var(--ink-muted);">Pending</span></div>
        </a>
        <a href="/terminal" class="ticker-card" data-hero-coin="SOL">
          <div class="ticker-left"><span class="title-4">SOL</span><span class="caption-5" style="color:var(--ink-subtle);">PERP</span></div>
          <div class="ticker-right"><span class="body-5 mono ht-px">Loading</span><span class="caption-4 mono ht-chg" style="color:var(--ink-muted);">Pending</span></div>
        </a>
        <a href="/terminal" class="ticker-card" data-hero-coin="HYPE">
          <div class="ticker-left"><span class="title-4">HYPE</span><span class="caption-5" style="color:var(--ink-subtle);">PERP</span></div>
          <div class="ticker-right"><span class="body-5 mono ht-px">Loading</span><span class="caption-4 mono ht-chg" style="color:var(--ink-muted);">Pending</span></div>
        </a>
      </div>
    </section>

    <!-- Live Chart + Market Heatmap Visual -->
    <section class="band scroll-reveal" id="live-market" aria-label="Live Bitcoin chart and market heatmap">
      <div class="workspace-grid">
        <article class="panel">
          <div class="panel-head">
            <div class="panel-title-group">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <h2 class="heading-6">Bitcoin live chart</h2>
                <span class="body-4 mono" id="hv-btc-live-px" style="color:var(--ink);">Loading</span>
                <span class="badge caption-4 mono" id="hv-btc-live-chg">Pending</span>
              </div>
              <p class="caption-2" id="hv-btc-status" style="color:var(--ink-muted);">Connecting to market feed</p>
            </div>
            <div class="filter-group" role="group" aria-label="Chart timeframe">
              <button type="button" class="filter-btn caption-4" data-tf="15" data-ws="15m">15m</button>
              <button type="button" class="filter-btn caption-4 active" data-tf="60" data-ws="1h">1H</button>
              <button type="button" class="filter-btn caption-4" data-tf="240" data-ws="4h">4H</button>
              <button type="button" class="filter-btn caption-4" data-tf="D" data-ws="1d">1D</button>
            </div>
          </div>
          <div class="chart-frame" id="hv-btc-chart" role="img" aria-label="Live BTCUSDT candlestick chart"></div>
        </article>

        <article class="panel">
          <div class="panel-head">
            <div class="panel-title-group">
              <h2 class="heading-6">Market heatmap</h2>
              <p class="caption-2" id="hv-heatmap-updated" style="color:var(--ink-muted);">Updating 12 perpetual pairs</p>
            </div>
            <a href="/terminal" class="caption-4" style="color:var(--ink);">View terminal</a>
          </div>
          <div class="heatmap-grid" id="hv-heatmap-grid">
            <div class="hm-tile"><div class="skeleton-line" style="width:40%;"></div><div class="skeleton-line" style="width:70%;"></div></div>
            <div class="hm-tile"><div class="skeleton-line" style="width:40%;"></div><div class="skeleton-line" style="width:70%;"></div></div>
            <div class="hm-tile"><div class="skeleton-line" style="width:40%;"></div><div class="skeleton-line" style="width:70%;"></div></div>
            <div class="hm-tile"><div class="skeleton-line" style="width:40%;"></div><div class="skeleton-line" style="width:70%;"></div></div>
            <div class="hm-tile"><div class="skeleton-line" style="width:40%;"></div><div class="skeleton-line" style="width:70%;"></div></div>
            <div class="hm-tile"><div class="skeleton-line" style="width:40%;"></div><div class="skeleton-line" style="width:70%;"></div></div>
          </div>
        </article>
      </div>
    </section>

    <!-- Benefits: Bento Visual Showcase (Mẫu 1) -->
    <section class="band scroll-reveal" id="benefits" aria-label="Why Hyperview">
      <div class="section-head">
        <div class="eyebrow-pill caption-4" style="width:fit-content;">
          <span class="live-dot" aria-hidden="true"></span>
          <span>Built to hunt asymmetric setups 24/7</span>
        </div>
        <h2 class="heading-3">Your automated trading desk, without the guesswork</h2>
        <p class="body-3 section-desc">Run multi strategy automation, inspect green streak daily PnL calendars, and route orders directly from your own wallet.</p>
      </div>

      <div class="bento-grid">
        <!-- Bento 1: Multi-Strategy Auto-Trade -->
        <article class="bento-card bento-span-7">
          <div class="bento-head-row">
            <div style="display:flex;flex-direction:column;gap:4px;max-width:440px;">
              <span class="caption-3" style="color:#7DD3FC;">Auto Trade Engine 24/7</span>
              <h3 class="heading-5">Multi strategy bots with disciplined exits</h3>
              <p class="body-6 card-muted">Toggle built in playbooks with one switch or run your own sandboxed JavaScript strategy code.</p>
            </div>
            <span class="badge up caption-3 mono" style="gap:8px;">
              <span class="live-dot" style="width:6px;height:6px;" aria-hidden="true"></span>
              <span id="bento-active-count">3 ACTIVE</span>
            </span>
          </div>

          <div class="bento-strat-grid" id="bento-strats"></div>

          <div class="bento-chip-row">
            <div class="bento-chips">
              <span class="bento-chip caption-5">Auto Trailing SL</span>
              <span class="bento-chip caption-5">2.0% Daily Stop Guard</span>
              <span class="bento-chip caption-5">Telegram Alerts</span>
            </div>
            <span class="caption-4 mono" style="color:var(--up);">Hyperliquid and Variational</span>
          </div>
        </article>

        <!-- Bento 2: Daily PnL Journal Green Streak Calendar -->
        <article class="bento-card bento-span-5">
          <div style="display:flex;flex-direction:column;gap:8px;">
            <div class="bento-head-row" style="align-items:center;">
              <span class="caption-3" style="color:var(--up);">Daily PnL Journal</span>
            </div>
            <h3 class="heading-6">Green streak calendar by month</h3>
          </div>

          <div class="bento-kpi-row">
            <div class="bento-kpi-box">
              <div class="caption-5" style="color:var(--ink-subtle);">Monthly PnL</div>
              <div class="body-4 mono" style="color:var(--up);">+$6,480</div>
            </div>
            <div class="bento-kpi-box">
              <div class="caption-5" style="color:var(--ink-subtle);">Win rate</div>
              <div class="body-4 mono" style="color:var(--ink);">71.4%</div>
            </div>
            <div class="bento-kpi-box">
              <div class="caption-5" style="color:var(--ink-subtle);">Green days</div>
              <div class="body-4 mono" style="color:var(--up);">15 / 20</div>
            </div>
          </div>

          <div style="display:flex;flex-direction:column;gap:8px;">
            <div class="bento-cal-grid" id="bento-cal-grid" role="group" aria-label="Sample monthly PnL calendar"></div>
            <div class="bento-cal-bar caption-5">
              <span id="bento-cal-detail">Select any day to preview closed trades</span>
              <span id="bento-cal-pnl" class="mono" style="color:var(--up);font-weight:600;">+$615</span>
            </div>
          </div>
        </article>

        <!-- Bento 3: Chart Radar and 3D Bias Compass -->
        <article class="bento-card bento-span-6">
          <div class="bento-head-row">
            <div style="display:flex;flex-direction:column;gap:4px;max-width:360px;">
              <span class="caption-3" style="color:#C4B5FD;">Chart Radar and 3D Bias</span>
              <h3 class="heading-6">Spot structure and Entry / TP / SL levels</h3>
              <p class="body-6 card-muted">Closed candle Chan bias compass paired with live breakout scanning directly on the chart.</p>
            </div>
            <div style="text-align:right;">
              <div class="caption-5" style="color:var(--ink-subtle);">Bias</div>
              <div class="heading-6 mono" style="color:var(--up);">83% Long</div>
            </div>
          </div>

          <div class="bento-radar-box">
            <div class="bento-radar-beam" aria-hidden="true"></div>
            <svg viewBox="0 0 360 112" style="width:100%;height:auto;display:block;position:relative;z-index:1;" role="img" aria-label="Breakout setup radar preview">
              <line x1="0" y1="26" x2="360" y2="26" stroke="rgba(52,211,153,0.45)" stroke-dasharray="4 4" />
              <line x1="0" y1="62" x2="360" y2="62" stroke="rgba(56,189,248,0.55)" stroke-dasharray="4 4" />
              <line x1="0" y1="90" x2="360" y2="90" stroke="rgba(248,113,113,0.45)" stroke-dasharray="4 4" />
              <g stroke-width="2">
                <line x1="28" y1="64" x2="28" y2="90" stroke="#F87171"/><rect x="23" y="70" width="10" height="14" rx="2" fill="#F87171"/>
                <line x1="56" y1="60" x2="56" y2="86" stroke="#34D399"/><rect x="51" y="66" width="10" height="14" rx="2" fill="#34D399"/>
                <line x1="84" y1="54" x2="84" y2="78" stroke="#34D399"/><rect x="79" y="58" width="10" height="14" rx="2" fill="#34D399"/>
                <line x1="112" y1="50" x2="112" y2="72" stroke="#F87171"/><rect x="107" y="56" width="10" height="10" rx="2" fill="#F87171"/>
                <line x1="140" y1="42" x2="140" y2="68" stroke="#34D399"/><rect x="135" y="48" width="10" height="15" rx="2" fill="#34D399"/>
                <line x1="168" y1="30" x2="168" y2="58" stroke="#34D399"/><rect x="163" y="34" width="10" height="18" rx="2" fill="#34D399"/>
                <line x1="196" y1="22" x2="196" y2="48" stroke="#34D399"/><rect x="191" y="28" width="10" height="14" rx="2" fill="#34D399"/>
              </g>
              <text x="232" y="20" fill="#34D399" font-size="12" font-family="Geist Mono, monospace">TP2 +4.5R</text>
              <text x="232" y="56" fill="#7DD3FC" font-size="12" font-family="Geist Mono, monospace">ENTRY LONG</text>
              <text x="232" y="104" fill="#F87171" font-size="12" font-family="Geist Mono, monospace">TRAILING SL</text>
            </svg>
          </div>
        </article>

        <!-- Bento 4: Rust 60 FPS Orderbook and Multi-Asset -->
        <article class="bento-card bento-span-6">
          <div class="bento-head-row">
            <div style="display:flex;flex-direction:column;gap:4px;max-width:360px;">
              <span class="caption-3" style="color:#67E8F9;">Rust WebAssembly Engine</span>
              <h3 class="heading-6">60 FPS orderbook across every market</h3>
              <p class="body-6 card-muted">Direct WebSocket feeds for Crypto perpetuals, US stocks, and commodities in one screen.</p>
            </div>
            <span class="badge caption-3 mono" style="color:#67E8F9;border-color:rgba(103,232,249,0.38);background:rgba(14,116,144,0.2);">60 FPS</span>
          </div>

          <div class="bento-ob-grid caption-4 mono">
            <div class="bento-ob-col">
              <div class="bento-ob-row">
                <span class="bento-depth-ask" style="width:82%;"></span>
                <span style="position:relative;color:var(--down);">49,810.50</span>
                <span style="position:relative;color:var(--ink);">14.2</span>
              </div>
              <div class="bento-ob-row">
                <span class="bento-depth-ask" style="width:58%;animation-delay:0.4s;"></span>
                <span style="position:relative;color:var(--down);">49,809.00</span>
                <span style="position:relative;color:var(--ink);">8.4</span>
              </div>
              <div class="bento-ob-row">
                <span class="bento-depth-ask" style="width:36%;animation-delay:0.8s;"></span>
                <span style="position:relative;color:var(--down);">49,808.50</span>
                <span style="position:relative;color:var(--ink);">3.9</span>
              </div>
            </div>
            <div class="bento-ob-col">
              <div class="bento-ob-row">
                <span class="bento-depth-bid" style="width:88%;"></span>
                <span style="position:relative;color:var(--up);">49,808.00</span>
                <span style="position:relative;color:var(--ink);">21.6</span>
              </div>
              <div class="bento-ob-row">
                <span class="bento-depth-bid" style="width:62%;animation-delay:0.35s;"></span>
                <span style="position:relative;color:var(--up);">49,807.50</span>
                <span style="position:relative;color:var(--ink);">11.0</span>
              </div>
              <div class="bento-ob-row">
                <span class="bento-depth-bid" style="width:44%;animation-delay:0.7s;"></span>
                <span style="position:relative;color:var(--up);">49,806.00</span>
                <span style="position:relative;color:var(--ink);">6.7</span>
              </div>
            </div>
          </div>

          <div class="bento-chips">
            <span class="bento-chip caption-5 mono">BTC</span>
            <span class="bento-chip caption-5 mono">HYPE</span>
            <span class="bento-chip caption-5 mono">NVDA</span>
            <span class="bento-chip caption-5 mono">SPX</span>
            <span class="bento-chip caption-5 mono">GOLD</span>
            <span class="badge up caption-5">Self custodial DEX</span>
          </div>
        </article>
      </div>
    </section>

    <!-- Mandatory Tagline Reveal Section (B11) -->
    <section class="tagline-section" id="tagline-reveal" aria-label="Core value statement">
      <p class="heading-2 tagline-text" id="tagline-words">One workspace for live charts, verified order flow, and direct DEX execution without handing over custody.</p>
    </section>

    <!-- Live Perpetuals & Economic Calendar -->
    <section class="band scroll-reveal" id="markets" aria-label="Live markets and economic calendar">
      <div class="section-head">
        <span class="caption-3 section-kicker">Market intelligence</span>
        <h2 class="heading-3">Perpetual derivatives and macro catalysts</h2>
        <p class="body-3 section-desc">Live Hyperliquid funding rates, open interest, and scheduled economic releases in one place.</p>
      </div>

      <div style="display:flex;flex-direction:column;gap:24px;">
        <article class="panel">
          <div class="panel-head">
            <div class="panel-title-group">
              <h3 class="heading-6">Crypto perpetual derivatives</h3>
              <p class="caption-2" style="color:var(--ink-muted);">Mark price, 24h change, funding rate, open interest, and notional volume.</p>
            </div>
            <div class="filter-group" role="group" aria-label="Filter derivatives">
              <button type="button" class="filter-btn caption-4 active" data-deriv-filter="all">All</button>
              <button type="button" class="filter-btn caption-4" data-deriv-filter="majors">Majors</button>
              <button type="button" class="filter-btn caption-4" data-deriv-filter="alts">Alts</button>
            </div>
          </div>

          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th class="caption-3">Pair</th>
                  <th class="caption-3 num">Last price</th>
                  <th class="caption-3 num">24h change</th>
                  <th class="caption-3 num">Funding</th>
                  <th class="caption-3 num">Open interest</th>
                  <th class="caption-3 num">Volume</th>
                  <th class="caption-3 num">Action</th>
                </tr>
              </thead>
              <tbody id="hv-deriv-body" class="body-6">
                <tr>
                  <td><div class="skeleton-line" style="width:120px;"></div></td>
                  <td class="num"><div class="skeleton-line" style="width:72px;margin-left:auto;"></div></td>
                  <td class="num"><div class="skeleton-line" style="width:64px;margin-left:auto;"></div></td>
                  <td class="num"><div class="skeleton-line" style="width:64px;margin-left:auto;"></div></td>
                  <td class="num"><div class="skeleton-line" style="width:72px;margin-left:auto;"></div></td>
                  <td class="num"><div class="skeleton-line" style="width:72px;margin-left:auto;"></div></td>
                  <td class="num"><div class="skeleton-line" style="width:56px;margin-left:auto;"></div></td>
                </tr>
                <tr>
                  <td><div class="skeleton-line" style="width:112px;"></div></td>
                  <td class="num"><div class="skeleton-line" style="width:72px;margin-left:auto;"></div></td>
                  <td class="num"><div class="skeleton-line" style="width:64px;margin-left:auto;"></div></td>
                  <td class="num"><div class="skeleton-line" style="width:64px;margin-left:auto;"></div></td>
                  <td class="num"><div class="skeleton-line" style="width:72px;margin-left:auto;"></div></td>
                  <td class="num"><div class="skeleton-line" style="width:72px;margin-left:auto;"></div></td>
                  <td class="num"><div class="skeleton-line" style="width:56px;margin-left:auto;"></div></td>
                </tr>
              </tbody>
            </table>
          </div>
        </article>

        <article class="panel" id="calendar">
          <div class="panel-head">
            <div class="panel-title-group">
              <h3 class="heading-6">Economic calendar</h3>
              <p class="caption-2" style="color:var(--ink-muted);">Upcoming macro releases displayed in UTC+7.</p>
            </div>
            <div class="filter-group" role="group" aria-label="Filter calendar">
              <button type="button" class="filter-btn caption-4 active" data-cal-filter="all">All</button>
              <button type="button" class="filter-btn caption-4" data-cal-filter="high">High impact</button>
              <button type="button" class="filter-btn caption-4" data-cal-filter="usd">USD</button>
            </div>
          </div>

          <div class="cal-spotlight" id="hv-cal-spotlight">
            <span class="caption-1" id="hv-cal-spot-title" style="color:var(--ink);">Next major event</span>
            <span class="badge warn caption-4 mono" id="hv-cal-spot-cd">Pending</span>
          </div>

          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th class="caption-3">Time</th>
                  <th class="caption-3">Region</th>
                  <th class="caption-3">Event</th>
                  <th class="caption-3">Impact</th>
                  <th class="caption-3 num">Forecast</th>
                  <th class="caption-3 num">Previous</th>
                </tr>
              </thead>
              <tbody id="hv-calendar-body" class="body-6">
                <tr>
                  <td><div class="skeleton-line" style="width:96px;"></div></td>
                  <td><div class="skeleton-line" style="width:40px;"></div></td>
                  <td><div class="skeleton-line" style="width:180px;"></div></td>
                  <td><div class="skeleton-line" style="width:64px;"></div></td>
                  <td class="num"><div class="skeleton-line" style="width:56px;margin-left:auto;"></div></td>
                  <td class="num"><div class="skeleton-line" style="width:56px;margin-left:auto;"></div></td>
                </tr>
              </tbody>
            </table>
          </div>
        </article>
      </div>
    </section>

    <!-- How it works -->
    <section class="band scroll-reveal" id="how-it-works" aria-label="How it works">
      <div class="section-head">
        <span class="caption-3 section-kicker">How it works</span>
        <h2 class="heading-3">From market noise to executed trade in seconds</h2>
      </div>

      <div class="grid-3">
        <article class="hiw-card hiw-step-amber">
          <div class="hiw-top">
            <div class="hiw-icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 256 256" fill="currentColor"><path d="M216,40H40A16,16,0,0,0,24,56V200a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V56A16,16,0,0,0,216,40Zm0,160H40V56H216V200ZM184,96a8,8,0,0,1-8,8H80a8,8,0,0,1,0-16h96A8,8,0,0,1,184,96Zm0,32a8,8,0,0,1-8,8H80a8,8,0,0,1,0-16h96A8,8,0,0,1,184,128Zm0,32a8,8,0,0,1-8,8H112a8,8,0,0,1,0-16h64A8,8,0,0,1,184,160Z"/></svg>
            </div>
            <div class="hiw-track" aria-hidden="true">
              <div class="hiw-rail"><span class="hiw-pulse" style="animation-delay:0s;"></span></div>
              <span class="hiw-arrow">
                <svg width="14" height="14" viewBox="0 0 256 256" fill="none" stroke="currentColor" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"><polyline points="96 48 176 128 96 208"/></svg>
              </span>
            </div>
          </div>
          <div class="hiw-copy">
            <h3 class="heading-5">Catalysts arrive.</h3>
            <p class="body-6 card-muted">Macro releases, funding shifts, and live order flow stream in. Hyperview filters the noise and scores Long vs Short market bias.</p>
          </div>
        </article>

        <article class="hiw-card hiw-step-cyan">
          <div class="hiw-top">
            <div class="hiw-icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 256 256" fill="currentColor"><path d="M232,120h-8.34A96.14,96.14,0,0,0,136,32.34V24a8,8,0,0,0-16,0v8.34A96.14,96.14,0,0,0,32.34,120H24a8,8,0,0,0,0,16h8.34A96.14,96.14,0,0,0,120,223.66V232a8,8,0,0,0,16,0v-8.34A96.14,96.14,0,0,0,223.66,136H232a8,8,0,0,0,0-16Zm-96,87.6V200a8,8,0,0,0-16,0v7.6A80.15,80.15,0,0,1,48.4,136H56a8,8,0,0,0,0-16H48.4A80.15,80.15,0,0,1,120,48.4V56a8,8,0,0,0,16,0V48.4A80.15,80.15,0,0,1,207.6,120H200a8,8,0,0,0,0,16h7.6A80.15,80.15,0,0,1,136,207.6ZM128,88a40,40,0,1,0,40,40A40,40,0,0,0,128,88Zm0,64a24,24,0,1,1,24-24A24,24,0,0,1,128,152Z"/></svg>
            </div>
            <div class="hiw-track" aria-hidden="true">
              <div class="hiw-rail"><span class="hiw-pulse" style="animation-delay:0.9s;"></span></div>
              <span class="hiw-arrow">
                <svg width="14" height="14" viewBox="0 0 256 256" fill="none" stroke="currentColor" stroke-width="22" stroke-linecap="round" stroke-linejoin="round"><polyline points="96 48 176 128 96 208"/></svg>
              </span>
            </div>
          </div>
          <div class="hiw-copy">
            <h3 class="heading-5">Confluence locks.</h3>
            <p class="body-6 card-muted">Multi strategy rules across Oliver Kell, Supertrend, and SMC confirm closed candles and plot Entry, Take Profit, and Trailing Stop on chart.</p>
          </div>
        </article>

        <article class="hiw-card hiw-step-emerald">
          <div class="hiw-top">
            <div class="hiw-icon" aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 256 256" fill="currentColor"><path d="M215.79,118.17a8,8,0,0,0-5-5.66L153.18,90.9l14.66-73.33a8,8,0,0,0-13.69-7l-112,120a8,8,0,0,0,3,13l57.63,21.61L88.16,238.43a8,8,0,0,0,13.69,7l112-120A8,8,0,0,0,215.79,118.17ZM109.37,214l10.47-52.38a8,8,0,0,0-5-9.06L62,132.71l84.62-90.66L136.16,94.43a8,8,0,0,0,5,9.06l52.8,19.8Z"/></svg>
            </div>
            <div class="hiw-track" aria-hidden="true">
              <div class="hiw-rail"><span class="hiw-pulse" style="animation-delay:1.8s;"></span></div>
              <span class="hiw-end-dot"></span>
            </div>
          </div>
          <div class="hiw-copy">
            <h3 class="heading-5">Orders fire.</h3>
            <p class="body-6 card-muted">Execution routes straight to Hyperliquid or Variational Omni from your own wallet, and every closed fill logs straight to your daily PnL journal.</p>
          </div>
        </article>
      </div>
    </section>

    <!-- Security Vault & Capital Protection -->
    <section class="band scroll-reveal" id="security" aria-label="Security architecture">
      <div class="section-head">
        <div class="eyebrow-pill caption-4" style="width:fit-content;">
          <svg width="14" height="14" viewBox="0 0 256 256" fill="currentColor" style="color:var(--up);" aria-hidden="true"><path d="M208,40H48A16,16,0,0,0,32,56v56c0,52.72,25.52,84.67,46.93,102.19,23.06,18.86,46,25.27,47,25.53a8,8,0,0,0,4.2,0c1-.26,23.91-6.67,47-25.53C198.48,196.67,224,164.72,224,112V56A16,16,0,0,0,208,40Zm-34.34,69.66-56,56a8,8,0,0,1-11.32,0l-24-24a8,8,0,0,1,11.32-11.32L112,148.69l50.34-50.35a8,8,0,0,1,11.32,11.32Z"/></svg>
          <span>Zero custody · Institutional risk guard</span>
        </div>
        <h2 class="heading-3">Your capital stays untouchable. Even at 3 AM.</h2>
        <p class="body-3 section-desc">Trade only delegated keys, automatic drawdown circuit breakers, and isolated VM execution protect your wallet from both attacks and bad trading days.</p>
      </div>

      <div class="sec-grid">
        <!-- Row 1: Full-width Cryptographic Custody Lock -->
        <article class="sec-card sec-span-12">
          <div class="sec-hero-split">
            <div style="display:flex;flex-direction:column;gap:14px;">
              <span class="caption-3" style="color:var(--up);">Cryptographic Custody Lock</span>
              <h3 class="heading-5">Trade only delegated signers. Zero withdrawal power.</h3>
              <p class="body-6 card-muted">Your master private key never leaves MetaMask, Rabby, or your hardware wallet. Delegated Hyperliquid Agent Keys are mathematically restricted on chain to order placement only, and single use EIP 4361 nonces expire after 5 minutes to kill replay attacks.</p>
              <div class="bento-chips">
                <span class="bento-chip caption-5">On chain scoped key</span>
                <span class="bento-chip caption-5">0 gas EIP 4361</span>
                <span class="badge up caption-5">Non custodial</span>
              </div>
            </div>

            <div class="sec-matrix" role="list" aria-label="Cryptographic permission matrix">
              <div class="sec-perm-row" role="listitem">
                <span class="sec-perm-label title-4">
                  <svg width="16" height="16" viewBox="0 0 256 256" fill="currentColor" style="color:var(--up);flex-shrink:0;" aria-hidden="true"><path d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm45.66,85.66-56,56a8,8,0,0,1-11.32,0l-24-24a8,8,0,0,1,11.32-11.32L112,148.69l50.34-50.35a8,8,0,0,1,11.32,11.32Z"/></svg>
                  <span>Wallet proof (EIP 4361)</span>
                </span>
                <span class="badge up caption-5 mono">0 GAS · SINGLE USE</span>
              </div>
              <div class="sec-perm-row" role="listitem">
                <span class="sec-perm-label title-4">
                  <svg width="16" height="16" viewBox="0 0 256 256" fill="currentColor" style="color:#7DD3FC;flex-shrink:0;" aria-hidden="true"><path d="M215.79,118.17a8,8,0,0,0-5-5.66L153.18,90.9l14.66-73.33a8,8,0,0,0-13.69-7l-112,120a8,8,0,0,0,3,13l57.63,21.61L88.16,238.43a8,8,0,0,0,13.69,7l112-120A8,8,0,0,0,215.79,118.17Z"/></svg>
                  <span>Place and cancel orders</span>
                </span>
                <span class="badge caption-5 mono" style="color:#7DD3FC;border-color:rgba(125,211,252,0.38);background:rgba(14,116,144,0.2);">TRADE ONLY</span>
              </div>
              <div class="sec-perm-row" role="listitem">
                <span class="sec-perm-label title-4">
                  <svg width="16" height="16" viewBox="0 0 256 256" fill="currentColor" style="color:var(--down);flex-shrink:0;" aria-hidden="true"><path d="M208,80H176V56a48,48,0,0,0-96,0V80H48A16,16,0,0,0,32,96V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V96A16,16,0,0,0,208,80ZM96,56a32,32,0,0,1,64,0V80H96Z"/></svg>
                  <span>Withdraw or transfer USDC</span>
                </span>
                <span class="badge down caption-5 mono">HARD BLOCKED</span>
              </div>
              <div class="sec-perm-row" role="listitem">
                <span class="sec-perm-label title-4">
                  <svg width="16" height="16" viewBox="0 0 256 256" fill="currentColor" style="color:var(--down);flex-shrink:0;" aria-hidden="true"><path d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm37.66,130.34a8,8,0,0,1-11.32,11.32L128,139.31l-26.34,26.35a8,8,0,0,1-11.32-11.32L116.69,128,90.34,101.66a8,8,0,0,1,11.32-11.32L128,116.69l26.34-26.35a8,8,0,0,1,11.32,11.32L139.31,128Z"/></svg>
                  <span>Master seed or private key</span>
                </span>
                <span class="badge down caption-5 mono">NEVER TOUCHED</span>
              </div>
            </div>
          </div>
        </article>

        <!-- Row 2 Left: 2.0% Daily Circuit Breaker -->
        <article class="sec-card sec-span-6">
          <div style="display:flex;flex-direction:column;gap:8px;">
            <div class="bento-head-row" style="align-items:center;">
              <span class="caption-3" style="color:#F6C85F;">Capital Protection</span>
              <span class="badge up caption-5 mono" style="gap:6px;">
                <span class="live-dot" style="width:6px;height:6px;" aria-hidden="true"></span>
                <span>ARMED</span>
              </span>
            </div>
            <h3 class="heading-6">2.0% Daily Circuit Breaker</h3>
            <p class="body-6 card-muted">Automated kill switch freezes new entries if daily loss touches 2.0% of equity, caps margin per position at 25%, and trails stops after TP1.</p>
          </div>

          <div class="sec-guard-box">
            <div class="bento-head-row" style="align-items:center;">
              <span class="caption-4" style="color:var(--ink-muted);">Daily drawdown cap</span>
              <span class="body-4 mono" style="color:var(--down);">-2.0% HARD STOP</span>
            </div>
            <div class="sec-gauge" aria-hidden="true">
              <span class="sec-gauge-seg safe"></span>
              <span class="sec-gauge-seg safe"></span>
              <span class="sec-gauge-seg safe"></span>
              <span class="sec-gauge-seg safe"></span>
              <span class="sec-gauge-seg safe"></span>
              <span class="sec-gauge-seg safe"></span>
              <span class="sec-gauge-seg warn"></span>
              <span class="sec-gauge-seg warn"></span>
              <span class="sec-gauge-seg warn"></span>
              <span class="sec-gauge-seg stop"></span>
              <span class="sec-gauge-seg stop"></span>
              <span class="sec-gauge-seg stop"></span>
            </div>
            <div class="sec-spec-grid">
              <div class="sec-spec-tile">
                <span class="caption-5" style="color:var(--ink-subtle);">Max position margin</span>
                <span class="title-4 mono" style="color:var(--ink);">25% equity</span>
              </div>
              <div class="sec-spec-tile">
                <span class="caption-5" style="color:var(--ink-subtle);">Auto trailing SL</span>
                <span class="title-4 mono" style="color:var(--up);">Locks after TP1</span>
              </div>
            </div>
          </div>
        </article>

        <!-- Row 2 Right: Zero-Trust VM Sandbox & Rust Core -->
        <article class="sec-card sec-span-6">
          <div style="display:flex;flex-direction:column;gap:8px;">
            <div class="bento-head-row" style="align-items:center;">
              <span class="caption-3" style="color:#C4B5FD;">Execution Isolation</span>
              <span class="badge caption-5 mono" style="color:#C4B5FD;border-color:rgba(196,181,253,0.38);background:rgba(91,33,182,0.2);">ZERO TRUST</span>
            </div>
            <h3 class="heading-6">Sandboxed VM and partitioned vaults</h3>
            <p class="body-6 card-muted">Custom JavaScript strategies execute inside an isolated 250ms VM with zero filesystem access, paired with Rust WebAssembly parsing and per account storage.</p>
          </div>

          <div class="sec-spec-grid">
            <div class="sec-spec-tile">
              <span class="caption-5" style="color:var(--ink-subtle);">Strategy VM timeout</span>
              <span class="title-4 mono" style="color:#C4B5FD;">250ms isolated</span>
            </div>
            <div class="sec-spec-tile">
              <span class="caption-5" style="color:var(--ink-subtle);">Orderbook runtime</span>
              <span class="title-4 mono" style="color:#7DD3FC;">Rust WASM</span>
            </div>
            <div class="sec-spec-tile">
              <span class="caption-5" style="color:var(--ink-subtle);">Replay shield</span>
              <span class="title-4 mono" style="color:var(--up);">5m nonce TTL</span>
            </div>
            <div class="sec-spec-tile">
              <span class="caption-5" style="color:var(--ink-subtle);">Account journals</span>
              <span class="title-4 mono" style="color:var(--ink);">Partitioned</span>
            </div>
          </div>
        </article>
      </div>
    </section>

    <!-- FAQ -->
    <section class="band scroll-reveal" id="faq" aria-label="Frequently asked questions">
      <div class="section-head">
        <span class="caption-3 section-kicker">FAQ</span>
        <h2 class="heading-3">Common questions before you sign in</h2>
      </div>

      <div class="faq-list">
        <details class="faq-item">
          <summary class="title-3">
            <span>Do I pay gas to sign in with an EVM wallet?</span>
            <span class="faq-plus" aria-hidden="true">+</span>
          </summary>
          <p class="body-6 faq-answer">No. Wallet login uses an off chain personal signature message to prove address ownership. It never sends an on chain transaction or requests token approvals.</p>
        </details>

        <details class="faq-item">
          <summary class="title-3">
            <span>How does email verification prevent fake Gmail addresses?</span>
            <span class="faq-plus" aria-hidden="true">+</span>
          </summary>
          <p class="body-6 faq-answer">Unverified direct login is turned off. Email sign in either verifies your inbox directly through Google OAuth or sends a single use 6 digit OTP that expires in 5 minutes.</p>
        </details>

        <details class="faq-item">
          <summary class="title-3">
            <span>Can I explore the terminal before connecting a wallet?</span>
            <span class="faq-plus" aria-hidden="true">+</span>
          </summary>
          <p class="body-6 faq-answer">Yes. Click Explore guest mode to open live charts, orderbook depth, and market indicators without creating an account or depositing funds.</p>
        </details>

        <details class="faq-item">
          <summary class="title-3">
            <span>Does Hyperview hold my funds or private keys?</span>
            <span class="faq-plus" aria-hidden="true">+</span>
          </summary>
          <p class="body-6 faq-answer">No. Hyperview is a non custodial interface. Trading execution routes directly through your own connected DEX wallet authorization.</p>
        </details>

        <details class="faq-item">
          <summary class="title-3">
            <span>Where does the live market data come from?</span>
            <span class="faq-plus" aria-hidden="true">+</span>
          </summary>
          <p class="body-6 faq-answer">Perpetual prices, funding rates, and open interest stream from Hyperliquid and Binance public feeds, paired with macro events from the built in calendar feed.</p>
        </details>

        <details class="faq-item">
          <summary class="title-3">
            <span>Is my trading journal visible to other accounts?</span>
            <span class="faq-plus" aria-hidden="true">+</span>
          </summary>
          <p class="body-6 faq-answer">No. Watchlists, custom strategies, and daily PnL journals are partitioned per authenticated user account.</p>
        </details>
      </div>
    </section>

    <!-- Risk Reversal + Final CTA -->
    <section class="band scroll-reveal" id="final-cta" aria-label="Get started">
      <div class="cta-card">
        <h2 class="heading-3">Open the terminal and inspect live market flow</h2>
        <p class="body-3" style="color:var(--ink-muted);">Free access. Zero gas fee to sign in. Explore in guest mode with no deposit required.</p>
        <div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:8px;">
          <a href="#gateway-console" class="btn-primary button-md">Sign in now</a>
          <a href="/terminal" class="btn-secondary button-md">Open guest terminal</a>
        </div>
      </div>
    </section>

    <!-- Footer -->
    <footer class="site-footer" id="contact">
      <div style="display:flex;align-items:center;gap:12px;">
        <img src="/public/favicon.svg?v=4" alt="Hyperview logo" style="width:24px;height:24px;border-radius:6px;">
        <span class="caption-1" style="color:var(--ink);">Hyperview</span>
        <span class="caption-5" style="color:var(--ink-subtle);">${domain.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</span>
      </div>

      <div class="footer-links">
        <button type="button" class="footer-link caption-4" onclick="openLegalModal('terms')">Terms</button>
        <button type="button" class="footer-link caption-4" onclick="openLegalModal('privacy')">Privacy</button>
        <button type="button" class="footer-link caption-4" onclick="openLegalModal('contact')">Contact</button>
        <a href="https://github.com/Doffyyyy/TradingView-API" target="_blank" rel="noopener noreferrer" class="footer-link caption-4">GitHub</a>
        <a href="/terminal" class="footer-link caption-4" style="color:var(--ink);">Open terminal</a>
      </div>
    </footer>
  </main>

  <!-- Legal & Contact Modal -->
  <div class="modal-backdrop" id="legal-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="legal-modal-title">
    <div class="modal-dialog">
      <div class="modal-head">
        <h2 class="heading-6" id="legal-modal-title">Terms of service</h2>
        <button type="button" class="btn-secondary button-xsm" id="btn-close-legal" style="min-height:32px;padding:4px 8px;">Close</button>
      </div>
      <div class="modal-body body-6" id="legal-modal-body"></div>
      <div class="modal-foot">
        <span class="caption-5" id="legal-modal-foot-meta" style="color:var(--ink-subtle);">Hyperview compliance</span>
        <button type="button" class="btn-primary button-sm" onclick="closeLegalModal()" style="min-height:36px;">Done</button>
      </div>
    </div>
  </div>

  <!-- Stealth Admin Vault Modal (Ctrl+Shift+A, triple-click status dot, or ?mode=vault) -->
  <div class="modal-backdrop" id="admin-vault-backdrop" role="dialog" aria-modal="true" aria-labelledby="vault-modal-title">
    <div class="modal-dialog" style="max-width:420px;">
      <div class="modal-head">
        <h2 class="heading-6" id="vault-modal-title">Admin vault</h2>
        <button type="button" class="btn-secondary button-xsm" onclick="closeAdminVaultModal()" style="min-height:32px;padding:4px 8px;">Close</button>
      </div>
      <div class="modal-body">
        <p class="body-6">Enter the configured master key to elevate your session.</p>
        <input type="password" class="auth-input body-6" id="stealth-vault-key-input" placeholder="Master key" autocomplete="current-password">
        <button type="button" class="btn-primary button-sm" id="btn-submit-vault">Authorize session</button>
        <div id="vault-auth-status" class="auth-status caption-2" role="status" aria-live="polite"></div>
      </div>
    </div>
  </div>

  <div class="toast body-6" id="landing-toast" role="status" aria-live="polite"></div>

  <script>
    const HV_DOMAIN = ${JSON.stringify(domain)};
    const HV_GOOGLE_CLIENT_ID = ${JSON.stringify(googleClientId)};
    const HV_EMAIL_OTP_CONFIGURED = ${JSON.stringify(emailOtpConfigured)};

    function escHtml(val) {
      return String(val === undefined || val === null ? '' : val)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }

    function fmtPx(num) {
      const n = Number(num);
      if (!isFinite(n) || n <= 0) return 'N/A';
      if (n >= 1000) return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      if (n >= 1) return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
      return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 6 });
    }

    function fmtCompactUsd(num) {
      const n = Number(num);
      if (!isFinite(n) || n <= 0) return 'N/A';
      if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
      if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
      if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
      return '$' + n.toFixed(0);
    }

    let toastTimer = null;
    function showToast(msg, isError) {
      const toast = document.getElementById('landing-toast');
      if (!toast) return;
      toast.textContent = msg;
      toast.className = 'toast body-6 ' + (isError ? 'is-error' : 'is-ok');
      toast.style.display = 'flex';
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { toast.style.display = 'none'; }, 4000);
    }

    // Mobile full-height menu drawer
    const mobileMenuBtn = document.getElementById('btn-mobile-menu');
    const mobileDrawer = document.getElementById('mobile-drawer');
    function setMobileMenu(open) {
      if (!mobileMenuBtn || !mobileDrawer) return;
      mobileMenuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      mobileDrawer.setAttribute('aria-hidden', open ? 'false' : 'true');
      mobileDrawer.classList.toggle('open', open);
    }
    if (mobileMenuBtn && mobileDrawer) {
      mobileMenuBtn.addEventListener('click', function () {
        const isOpen = mobileMenuBtn.getAttribute('aria-expanded') === 'true';
        setMobileMenu(!isOpen);
      });
      mobileDrawer.querySelectorAll('a').forEach(function (a) {
        a.addEventListener('click', function () { setMobileMenu(false); });
      });
    }

    // IntersectionObserver scroll reveals (B7)
    const revealEls = document.querySelectorAll('.scroll-reveal');
    if ('IntersectionObserver' in window) {
      const revObs = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('in-view');
            revObs.unobserve(entry.target);
          }
        });
      }, { threshold: 0.12, rootMargin: '0px 0px -32px 0px' });
      revealEls.forEach(function (el) { revObs.observe(el); });
    } else {
      revealEls.forEach(function (el) { el.classList.add('in-view'); });
    }

    // Mandatory word-by-word tagline reveal (B11, rAF throttled)
    (function initTaglineReveal() {
      const el = document.getElementById('tagline-words');
      if (!el) return;
      const text = (el.textContent || '').trim();
      const words = text.split(' ').filter(Boolean);
      const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.innerHTML = words.map(function (w) {
        return '<span class="reveal-word' + (reduced ? ' lit' : '') + '">' + escHtml(w) + '</span>';
      }).join(' ');
      if (reduced) return;

      const spans = el.querySelectorAll('.reveal-word');
      let ticking = false;
      function updateWords() {
        ticking = false;
        const rect = el.getBoundingClientRect();
        const vh = window.innerHeight || 800;
        const start = vh * 0.88;
        const end = vh * 0.28;
        const progress = Math.max(0, Math.min(1, (start - rect.top) / Math.max(1, start - end)));
        const litCount = Math.round(progress * spans.length);
        for (let i = 0; i < spans.length; i++) {
          spans[i].classList.toggle('lit', i < litCount);
        }
      }
      function onScroll() {
        if (!ticking) {
          ticking = true;
          window.requestAnimationFrame(updateWords);
        }
      }
      window.addEventListener('scroll', onScroll, { passive: true });
      window.addEventListener('resize', onScroll, { passive: true });
      updateWords();
    })();

    // Nav active link tracking via IntersectionObserver
    const navLinks = document.querySelectorAll('.nav-links .nav-link');
    const trackedSections = ['live-market', 'markets', 'how-it-works', 'security', 'faq'];
    if ('IntersectionObserver' in window) {
      const navObs = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            const id = '#' + entry.target.id;
            navLinks.forEach(function (lnk) {
              lnk.classList.toggle('active', lnk.getAttribute('href') === id);
            });
          }
        });
      }, { rootMargin: '-35% 0px -55% 0px' });
      trackedSections.forEach(function (secId) {
        const node = document.getElementById(secId);
        if (node) navObs.observe(node);
      });
    }

    let lastRenderedGoogleW = 0;

    function renderGoogleBtnResponsive() {
      const slot = document.getElementById('google-signin-slot');
      if (!slot || !loginGoogleInitialized || !(window.google && window.google.accounts && window.google.accounts.id)) return;
      const measured = slot.clientWidth || (slot.parentElement ? slot.parentElement.clientWidth : 0) || Math.min(340, window.innerWidth - 64);
      const targetW = Math.min(340, Math.max(220, Math.floor(measured)));
      if (Math.abs(targetW - lastRenderedGoogleW) < 8 && slot.childElementCount > 0) return;
      lastRenderedGoogleW = targetW;
      slot.innerHTML = '';
      window.google.accounts.id.renderButton(slot, {
        type: 'standard',
        shape: 'rectangular',
        theme: 'filled_black',
        size: 'large',
        text: 'continue_with',
        width: targetW
      });
    }

    // Auth method tabs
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
          const pane = document.getElementById(target);
          if (pane) pane.classList.add('active');
          if (target === 'pane-google') renderGoogleBtnResponsive();
        }
      });
    });

    window.addEventListener('resize', function () {
      const googlePane = document.getElementById('pane-google');
      if (googlePane && googlePane.classList.contains('active')) renderGoogleBtnResponsive();
    }, { passive: true });

    function setStatus(id, msg, state) {
      const el = document.getElementById(id);
      if (!el) return;
      el.className = 'auth-status caption-2' + (state === 'error' ? ' is-error' : (state === 'ok' ? ' is-ok' : ''));
      el.textContent = msg || '';
    }

    // 1. Web3 Wallet Sign-In (EIP-4361 SIWE)
    const walletBtn = document.getElementById('btn-login-wallet');
    if (walletBtn) {
      walletBtn.addEventListener('click', async function () {
        const btnLabel = document.getElementById('btn-login-wallet-label');
        if (!window.ethereum) {
          const msg = 'No EVM wallet found. Install MetaMask, Rabby, or Phantom to sign in.';
          showToast(msg, true);
          setStatus('wallet-auth-status-text', msg, 'error');
          return;
        }
        walletBtn.disabled = true;
        try {
          if (btnLabel) btnLabel.textContent = 'Connecting wallet';
          setStatus('wallet-auth-status-text', 'Requesting wallet address.', '');
          const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
          if (!accounts || accounts.length === 0) throw new Error('No wallet account was selected.');
          const userAddress = accounts[0];

          setStatus('wallet-auth-status-text', 'Creating single use verification nonce.', '');
          const nonceRes = await fetch('/api/auth/wallet/nonce', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ address: userAddress })
          });
          const nonceData = await nonceRes.json();
          if (!nonceData.success) throw new Error(nonceData.error || 'Could not create verification nonce.');

          if (btnLabel) btnLabel.textContent = 'Waiting for signature';
          setStatus('wallet-auth-status-text', 'Sign the free verification message in your wallet.', '');
          const signature = await window.ethereum.request({
            method: 'personal_sign',
            params: [nonceData.message, userAddress]
          });

          if (btnLabel) btnLabel.textContent = 'Verifying signature';
          setStatus('wallet-auth-status-text', 'Checking cryptographic signature.', '');
          const verifyRes = await fetch('/api/auth/wallet/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              address: userAddress,
              signature: signature,
              message: nonceData.message
            })
          });
          const verifyData = await verifyRes.json();
          if (verifyData.success) {
            setStatus('wallet-auth-status-text', 'Signed in as ' + verifyData.user.shortAddress + '. Opening terminal.', 'ok');
            showToast('Signed in as ' + verifyData.user.shortAddress, false);
            setTimeout(function () { window.location.href = '/terminal'; }, 450);
          } else {
            throw new Error(verifyData.error || 'Signature verification failed. Try again.');
          }
        } catch (err) {
          const errMsg = err && err.message ? err.message : 'Wallet verification failed.';
          showToast(errMsg, true);
          setStatus('wallet-auth-status-text', errMsg, 'error');
        } finally {
          walletBtn.disabled = false;
          if (btnLabel) btnLabel.textContent = 'Connect EVM wallet';
        }
      });
    }

    // 2. Google Sign-In (GIS) + 6 digit Email OTP
    let loginOtpEmail = '';
    let loginOtpCooldownTimer = null;
    let loginGoogleInitialized = false;

    async function handleGoogleCredential(response) {
      if (!response || !response.credential) {
        showToast('Google sign in returned no credential.', true);
        return;
      }
      setStatus('email-auth-status-text', 'Verifying Google account.', '');
      try {
        const res = await fetch('/api/auth/google/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ credential: response.credential })
        });
        const data = await res.json();
        if (data.success) {
          const label = data.user.displayId || data.user.email;
          setStatus('email-auth-status-text', 'Verified ' + label + '. Opening terminal.', 'ok');
          showToast('Signed in as ' + label, false);
          setTimeout(function () { window.location.href = '/terminal'; }, 450);
        } else {
          const msg = data.error || 'Google sign in failed.';
          showToast(msg, true);
          setStatus('email-auth-status-text', msg, 'error');
        }
      } catch (e) {
        showToast(e.message, true);
        setStatus('email-auth-status-text', e.message, 'error');
      }
    }

    function initGoogleSignInLogin() {
      const slot = document.getElementById('google-signin-slot');
      const fallbackBtn = document.getElementById('btn-google-fallback');
      if (!slot) return;

      if (!HV_GOOGLE_CLIENT_ID) {
        if (fallbackBtn) {
          fallbackBtn.addEventListener('click', function () {
            const msg = 'Google Sign In is not configured yet. Use email OTP or a Web3 wallet.';
            showToast(msg, true);
            setStatus('email-auth-status-text', msg, 'error');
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
            renderGoogleBtnResponsive();
          } catch (err) {
            setStatus('email-auth-status-text', 'Google Sign In error. ' + err.message, 'error');
          }
        } else if (attempts >= 25) {
          clearInterval(timer);
          if (fallbackBtn) {
            fallbackBtn.onclick = function () {
              showToast('Google Sign In script did not load. Check network or use email OTP.', true);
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
      setStatus('email-auth-status-text', '', '');
      const input = document.getElementById('login-email-input');
      if (input) input.focus();
    }

    async function requestEmailOtp(isResend) {
      const input = document.getElementById('login-email-input');
      const email = isResend ? loginOtpEmail : (input ? input.value : '').trim();
      if (!email || email.indexOf('@') === -1 || email.indexOf('.') === -1) {
        const msg = 'Enter a valid email address before requesting a code.';
        showToast(msg, true);
        setStatus('email-auth-status-text', msg, 'error');
        if (input) input.focus();
        return;
      }
      const btn = document.getElementById('btn-login-email');
      const label = document.getElementById('btn-login-email-label');
      const resendBtn = document.getElementById('btn-login-resend-otp');
      if (btn) btn.disabled = true;
      if (resendBtn) resendBtn.disabled = true;
      if (label) label.textContent = 'Sending';
      setStatus('email-auth-status-text', 'Sending 6 digit code to ' + email + '.', '');
      try {
        const res = await fetch('/api/auth/email/request-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email })
        });
        const data = await res.json();
        if (data.success) {
          showLoginOtpStep(data.email || email, data.resendCooldownSec || 60);
          const note = data.message || 'Verification code sent. Check your inbox.';
          showToast(note, false);
          setStatus('email-auth-status-text', note, 'ok');
        } else {
          const err = data.error || 'Could not send verification code.';
          showToast(err, true);
          setStatus('email-auth-status-text', err, 'error');
          if (data.waitSec && isResend) startLoginResendCooldown(data.waitSec);
          else if (resendBtn && isResend) resendBtn.disabled = false;
        }
      } catch (e) {
        showToast(e.message, true);
        setStatus('email-auth-status-text', e.message, 'error');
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
        const msg = 'Enter all 6 digits from the email we sent.';
        showToast(msg, true);
        setStatus('email-auth-status-text', msg, 'error');
        if (otpInput) otpInput.focus();
        return;
      }
      const btn = document.getElementById('btn-login-verify-otp');
      const label = document.getElementById('btn-login-verify-otp-label');
      if (btn) btn.disabled = true;
      if (label) label.textContent = 'Verifying';
      setStatus('email-auth-status-text', 'Checking verification code.', '');
      try {
        const res = await fetch('/api/auth/email/verify-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: loginOtpEmail, code: code })
        });
        const data = await res.json();
        if (data.success) {
          const labelName = data.user.displayId || data.user.email;
          setStatus('email-auth-status-text', 'Verified ' + labelName + '. Opening terminal.', 'ok');
          showToast('Signed in as ' + labelName, false);
          setTimeout(function () { window.location.href = '/terminal'; }, 450);
        } else {
          const err = data.error || 'Verification code did not match.';
          showToast(err, true);
          setStatus('email-auth-status-text', err, 'error');
          if (data.locked && otpInput) otpInput.value = '';
        }
      } catch (e) {
        showToast(e.message, true);
        setStatus('email-auth-status-text', e.message, 'error');
      } finally {
        if (btn) btn.disabled = false;
        if (label) label.textContent = 'Verify code';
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
      // Server handles local console delivery or 503 response cleanly.
    }

    // 3. Stealth Admin Vault
    function openAdminVaultModal() {
      const modal = document.getElementById('admin-vault-backdrop');
      if (modal) {
        modal.style.display = 'flex';
        setTimeout(function () {
          const inp = document.getElementById('stealth-vault-key-input');
          if (inp) inp.focus();
        }, 80);
      }
    }
    function closeAdminVaultModal() {
      const modal = document.getElementById('admin-vault-backdrop');
      if (modal) modal.style.display = 'none';
      setStatus('vault-auth-status', '', '');
    }
    window.closeAdminVaultModal = closeAdminVaultModal;

    async function submitStealthAdminKey() {
      const input = document.getElementById('stealth-vault-key-input');
      const key = (input ? input.value : '').trim();
      const btn = document.getElementById('btn-submit-vault');
      if (!key) {
        setStatus('vault-auth-status', 'Master key is required.', 'error');
        if (input) input.focus();
        return;
      }
      setStatus('vault-auth-status', 'Verifying key.', '');
      if (btn) btn.disabled = true;
      try {
        const res = await fetch('/api/auth/claim-admin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ masterKey: key })
        });
        const data = await res.json();
        if (data.success) {
          setStatus('vault-auth-status', 'Authorized. Opening terminal.', 'ok');
          setTimeout(function () { window.location.href = '/terminal'; }, 450);
        } else {
          setStatus('vault-auth-status', data.error || 'Access denied.', 'error');
        }
      } catch (e) {
        setStatus('vault-auth-status', e.message, 'error');
      } finally {
        if (btn) btn.disabled = false;
      }
    }
    const vaultBtn = document.getElementById('btn-submit-vault');
    if (vaultBtn) vaultBtn.addEventListener('click', submitStealthAdminKey);
    const vaultInp = document.getElementById('stealth-vault-key-input');
    if (vaultInp) {
      vaultInp.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') submitStealthAdminKey();
      });
    }
    const vaultBackdrop = document.getElementById('admin-vault-backdrop');
    if (vaultBackdrop) {
      vaultBackdrop.addEventListener('click', function (e) {
        if (e.target.id === 'admin-vault-backdrop') closeAdminVaultModal();
      });
    }

    let dotClicks = 0;
    let dotTimer = null;
    const statusDot = document.querySelector('.brand-status-dot');
    if (statusDot) {
      statusDot.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        dotClicks += 1;
        if (dotTimer) clearTimeout(dotTimer);
        if (dotClicks >= 3) {
          dotClicks = 0;
          openAdminVaultModal();
          return;
        }
        dotTimer = setTimeout(function () { dotClicks = 0; }, 700);
      });
    }

    if (window.location.search.indexOf('admin=1') !== -1 || window.location.search.indexOf('mode=vault') !== -1) {
      openAdminVaultModal();
    }

    // 4. Legal and Contact Modals
    const LEGAL_CONTENT = {
      terms: {
        title: 'Terms of service',
        body: '<h3 class="title-3">Acceptance of terms</h3>'
          + '<p>By accessing Hyperview at ' + escHtml(HV_DOMAIN) + ', you agree to use the interface for lawful market research and self custodial trading execution.</p>'
          + '<h3 class="title-3">Market risk</h3>'
          + '<p>Digital asset perpetual contracts carry substantial risk of loss. Charts, indicators, and calendar entries are informational tools rather than financial advice.</p>'
          + '<h3 class="title-3">Non custodial operation</h3>'
          + '<p>Orders execute directly through your connected wallet authorization. You retain full responsibility for managing keys, leverage, and risk limits.</p>'
      },
      privacy: {
        title: 'Privacy policy',
        body: '<h3 class="title-3">Session storage</h3>'
          + '<p>Hyperview stores signed HttpOnly cookies to keep your session active. We never store email passwords or wallet seed phrases.</p>'
          + '<h3 class="title-3">Account partitioning</h3>'
          + '<p>Watchlists, custom strategies, and daily PnL journals are isolated per verified account identifier.</p>'
          + '<h3 class="title-3">Third party feeds</h3>'
          + '<p>Public market prices stream from Hyperliquid and Binance endpoints directly to render charts and tables.</p>'
      },
      contact: {
        title: 'Contact channels',
        body: '<a href="https://t.me/_teml" target="_blank" rel="noopener noreferrer" class="contact-row"><span class="title-4">Telegram</span><span class="caption-2">@_teml</span></a>'
          + '<a href="https://x.com/_teml" target="_blank" rel="noopener noreferrer" class="contact-row"><span class="title-4">X</span><span class="caption-2">@_teml</span></a>'
          + '<a href="mailto:admin@hyperview.ai.id" class="contact-row"><span class="title-4">Email</span><span class="caption-2">admin@hyperview.ai.id</span></a>'
          + '<a href="https://github.com/Doffyyyy/TradingView-API" target="_blank" rel="noopener noreferrer" class="contact-row"><span class="title-4">GitHub</span><span class="caption-2">Doffyyyy/TradingView</span></a>'
      }
    };

    function openLegalModal(key) {
      const data = LEGAL_CONTENT[key];
      if (!data) return;
      document.getElementById('legal-modal-title').textContent = data.title;
      document.getElementById('legal-modal-body').innerHTML = data.body;
      const meta = document.getElementById('legal-modal-foot-meta');
      if (meta) meta.textContent = key === 'contact' ? 'Direct support channels' : 'Hyperview compliance';
      document.getElementById('legal-modal-backdrop').style.display = 'flex';
    }
    function closeLegalModal() {
      const b = document.getElementById('legal-modal-backdrop');
      if (b) b.style.display = 'none';
    }
    window.openLegalModal = openLegalModal;
    window.closeLegalModal = closeLegalModal;

    const closeLegalBtn = document.getElementById('btn-close-legal');
    if (closeLegalBtn) closeLegalBtn.addEventListener('click', closeLegalModal);
    const legalBackdrop = document.getElementById('legal-modal-backdrop');
    if (legalBackdrop) {
      legalBackdrop.addEventListener('click', function (e) {
        if (e.target.id === 'legal-modal-backdrop') closeLegalModal();
      });
    }

    window.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'A' || e.key === 'a')) {
        e.preventDefault();
        openAdminVaultModal();
      }
      if (e.key === 'Escape') {
        closeAdminVaultModal();
        closeLegalModal();
        setMobileMenu(false);
      }
    });

    // 5. Live Perpetual Derivatives Table + Hero Ticker Strip
    const DERIV_COINS = [
      { coin: 'BTC', name: 'Bitcoin', group: 'majors', sym: 'BINANCE:BTCUSDT' },
      { coin: 'ETH', name: 'Ethereum', group: 'majors', sym: 'BINANCE:ETHUSDT' },
      { coin: 'SOL', name: 'Solana', group: 'majors', sym: 'BINANCE:SOLUSDT' },
      { coin: 'HYPE', name: 'Hyperliquid', group: 'alts', sym: 'HYPERLIQUID:HYPEUSDC' },
      { coin: 'TAO', name: 'Bittensor', group: 'alts', sym: 'BINANCE:TAOUSDT' },
      { coin: 'SUI', name: 'Sui', group: 'alts', sym: 'BINANCE:SUIUSDT' },
      { coin: 'LINK', name: 'Chainlink', group: 'alts', sym: 'BINANCE:LINKUSDT' },
      { coin: 'AVAX', name: 'Avalanche', group: 'alts', sym: 'BINANCE:AVAXUSDT' }
    ];

    let derivRows = [];
    let activeDerivFilter = 'all';

    function renderDerivatives() {
      const tbody = document.getElementById('hv-deriv-body');
      const filtered = derivRows.filter(function (r) {
        if (activeDerivFilter === 'all') return true;
        return r.group === activeDerivFilter;
      });

      derivRows.forEach(function (r) {
        const pill = document.querySelector('[data-hero-coin="' + r.coin + '"]');
        if (pill && r.rawLast > 0) {
          const px = pill.querySelector('.ht-px');
          const chg = pill.querySelector('.ht-chg');
          const up = r.rawChange >= 0;
          if (px) px.textContent = r.last;
          if (chg) {
            chg.textContent = (up ? '+' : '') + r.rawChange.toFixed(2) + '%';
            chg.style.color = up ? 'var(--up)' : 'var(--down)';
          }
        }
      });

      if (!tbody) return;
      if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--ink-muted);padding:24px;">No perpetual markets match the selected filter.</td></tr>';
        return;
      }

      const parts = [];
      for (let i = 0; i < filtered.length; i++) {
        const r = filtered[i];
        const up = r.rawChange >= 0;
        const chgStr = r.rawLast > 0 ? ((up ? '+' : '') + r.rawChange.toFixed(2) + '%') : 'N/A';
        const fUp = r.rawFunding >= 0;
        parts.push(
          '<tr>'
          + '<td><div class="pair-cell"><span class="pair-badge caption-4">' + escHtml(r.coin.slice(0, 2)) + '</span><div><div class="title-4">' + escHtml(r.coin) + ' PERP</div><div class="caption-5" style="color:var(--ink-subtle);">' + escHtml(r.name) + '</div></div></div></td>'
          + '<td class="num">' + escHtml(r.last) + '</td>'
          + '<td class="num"><span class="badge caption-4 ' + (r.rawLast > 0 ? (up ? 'up' : 'down') : '') + '">' + escHtml(chgStr) + '</span></td>'
          + '<td class="num" style="color:' + (fUp ? 'var(--up)' : 'var(--down)') + ';">' + escHtml(r.funding) + '</td>'
          + '<td class="num">' + escHtml(r.openInterest) + '</td>'
          + '<td class="num" style="color:var(--ink-muted);">' + escHtml(r.volume) + '</td>'
          + '<td class="num"><a href="/terminal" class="caption-4" style="color:var(--ink);">Trade</a></td>'
          + '</tr>'
        );
      }
      tbody.innerHTML = parts.join('');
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
            last: d.last || 'N/A',
            rawLast: Number(d.rawLast) || 0,
            rawChange: Number(d.rawChange) || 0,
            funding: d.funding || 'N/A',
            rawFunding: Number(d.rawFunding) || 0,
            openInterest: d.openInterest || 'N/A',
            volume: d.volume || 'N/A'
          };
        } catch (_) {
          return {
            coin: item.coin,
            name: item.name,
            group: item.group,
            sym: item.sym,
            last: 'N/A',
            rawLast: 0,
            rawChange: 0,
            funding: 'N/A',
            rawFunding: 0,
            openInterest: 'N/A',
            volume: 'N/A'
          };
        }
      }));

      const missingSyms = results.filter(function (r) {
        return r.rawLast <= 0 && r.sym.indexOf('BINANCE:') === 0;
      }).map(function (r) { return r.sym; });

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

      const btcRow = results.find(function (r) { return r.coin === 'BTC'; });
      if (btcRow && btcRow.rawLast > 0) {
        const pxEl = document.getElementById('hv-btc-live-px');
        const chgEl = document.getElementById('hv-btc-live-chg');
        if (pxEl && pxEl.textContent === 'Loading') pxEl.textContent = btcRow.last;
        if (chgEl) {
          const up = btcRow.rawChange >= 0;
          chgEl.textContent = (up ? '+' : '') + btcRow.rawChange.toFixed(2) + '%';
          chgEl.className = 'badge caption-4 mono ' + (up ? 'up' : 'down');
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

    // 6. Economic Calendar
    let calEvents = [];
    let calSpotlight = null;
    let activeCalFilter = 'all';

    function formatUtc7(iso) {
      const dt = new Date(iso);
      if (isNaN(dt.getTime())) return String(iso || 'N/A');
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
      if (isNaN(diff)) return 'Pending';
      if (diff <= 0) return 'Released';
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
        spotTitle.textContent = (calSpotlight.country ? calSpotlight.country + ' ' : '') + (calSpotlight.title || 'Macro event');
        spotCd.textContent = formatCountdown(calSpotlight.date);
      }

      if (!tbody) return;
      const filtered = calEvents.filter(function (ev) {
        if (activeCalFilter === 'high') return String(ev.impact || '').toLowerCase() === 'high';
        if (activeCalFilter === 'usd') return String(ev.country || '').toUpperCase() === 'USD';
        return true;
      }).slice(0, 8);

      if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--ink-muted);padding:24px;">No macro events match the selected filter.</td></tr>';
        return;
      }

      const parts = [];
      for (let i = 0; i < filtered.length; i++) {
        const ev = filtered[i];
        const imp = String(ev.impact || 'Low').toLowerCase();
        const impCls = imp === 'high' ? 'down' : (imp === 'medium' ? 'warn' : '');
        const impLabel = imp === 'high' ? 'High' : (imp === 'medium' ? 'Medium' : 'Low');
        parts.push(
          '<tr>'
          + '<td class="mono" style="color:var(--ink-muted);">' + escHtml(formatUtc7(ev.date)) + '</td>'
          + '<td><span class="badge caption-4">' + escHtml(ev.country || 'USD') + '</span></td>'
          + '<td class="body-5">' + escHtml(ev.title || 'N/A') + '</td>'
          + '<td><span class="badge caption-4 ' + impCls + '">' + escHtml(impLabel) + '</span></td>'
          + '<td class="num">' + escHtml(ev.forecast || 'N/A') + '</td>'
          + '<td class="num" style="color:var(--ink-muted);">' + escHtml(ev.previous || 'N/A') + '</td>'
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
      } catch (_) {
        const tbody = document.getElementById('hv-calendar-body');
        if (tbody) tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--ink-muted);padding:24px;">Macro calendar is temporarily unavailable.</td></tr>';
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

    // 7. Flat Market Heatmap (no gradients)
    const HEATMAP_COINS = [
      { code: 'BTC', sym: 'BINANCE:BTCUSDT' },
      { code: 'ETH', sym: 'BINANCE:ETHUSDT' },
      { code: 'SOL', sym: 'BINANCE:SOLUSDT' },
      { code: 'BNB', sym: 'BINANCE:BNBUSDT' },
      { code: 'HYPE', sym: 'HYPERLIQUID:HYPEUSDC' },
      { code: 'TAO', sym: 'BINANCE:TAOUSDT' },
      { code: 'SUI', sym: 'BINANCE:SUIUSDT' },
      { code: 'LINK', sym: 'BINANCE:LINKUSDT' },
      { code: 'ARB', sym: 'BINANCE:ARBUSDT' },
      { code: 'NEAR', sym: 'BINANCE:NEARUSDT' },
      { code: 'ONDO', sym: 'BINANCE:ONDOUSDT' },
      { code: 'AVAX', sym: 'BINANCE:AVAXUSDT' }
    ];

    function flatHeatStyle(pct, hasData) {
      if (!hasData) return 'background:#000000;border-color:#272727;';
      const mag = Math.min(1, Math.abs(pct) / 8);
      if (pct >= 0) {
        const alpha = (0.14 + mag * 0.24).toFixed(2);
        return 'background:rgba(52, 211, 153, ' + alpha + ');border-color:rgba(52, 211, 153, 0.35);';
      }
      const alpha = (0.14 + mag * 0.24).toFixed(2);
      return 'background:rgba(248, 113, 113, ' + alpha + ');border-color:rgba(248, 113, 113, 0.35);';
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
        const hasData = close > 0;
        const chgStr = hasData ? ((chg >= 0 ? '+' : '') + chg.toFixed(2) + '%') : 'N/A';
        const chgColor = hasData ? (chg >= 0 ? 'var(--up)' : 'var(--down)') : 'var(--ink-muted)';
        tiles.push(
          '<a href="/terminal" class="hm-tile" style="' + flatHeatStyle(chg, hasData) + '">'
          + '<span class="title-4">' + escHtml(item.code) + '</span>'
          + '<div><div class="caption-4 mono" style="color:' + chgColor + ';">' + escHtml(chgStr) + '</div>'
          + '<div class="caption-5 mono" style="color:var(--ink-muted);">' + escHtml(hasData ? fmtPx(close) : 'N/A') + '</div></div>'
          + '</a>'
        );
      }
      grid.innerHTML = tiles.join('');
      const stamp = document.getElementById('hv-heatmap-updated');
      if (stamp) {
        stamp.textContent = 'Updated ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      }
    }

    // 8. Live BTCUSDT Candlestick Chart (LightweightCharts + Binance WS)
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
          if (statusEl) statusEl.textContent = 'Streaming live BTCUSDT ' + wsInterval.toUpperCase() + ' candles';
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
              color: c >= o ? 'rgba(52, 211, 153, 0.32)' : 'rgba(248, 113, 113, 0.32)'
            });
            const pxEl = document.getElementById('hv-btc-live-px');
            if (pxEl && c > 0) pxEl.textContent = fmtPx(c);
          } catch (_) {}
        };
        ws.onerror = function () {
          if (statusEl) statusEl.textContent = 'Historical candles loaded. Live stream paused.';
        };
      } catch (_) {
        if (statusEl) statusEl.textContent = 'Historical candles loaded.';
      }
    }

    async function loadBtcCandles(tf, wsInterval) {
      currentTf = tf;
      currentWsInterval = wsInterval;
      const statusEl = document.getElementById('hv-btc-status');
      if (statusEl) statusEl.textContent = 'Loading BTCUSDT ' + wsInterval.toUpperCase() + ' candles';

      if (!btcChart) {
        const container = document.getElementById('hv-btc-chart');
        if (!container || !window.LightweightCharts) {
          if (statusEl) statusEl.textContent = 'Chart library unavailable.';
          return;
        }
        btcChart = window.LightweightCharts.createChart(container, {
          width: container.clientWidth || 640,
          height: container.clientHeight || 360,
          layout: {
            background: { type: 'solid', color: '#060503' },
            textColor: '#A69782',
            fontFamily: 'Geist Mono, monospace',
            fontSize: 12
          },
          grid: {
            vertLines: { color: 'rgba(232, 168, 56, 0.08)' },
            horzLines: { color: 'rgba(232, 168, 56, 0.08)' }
          },
          crosshair: {
            mode: window.LightweightCharts.CrosshairMode ? window.LightweightCharts.CrosshairMode.Normal : 0
          },
          rightPriceScale: {
            borderColor: 'rgba(232, 168, 56, 0.20)'
          },
          timeScale: {
            borderColor: 'rgba(232, 168, 56, 0.20)',
            timeVisible: true,
            secondsVisible: false
          }
        });

        btcCandleSeries = btcChart.addCandlestickSeries({
          upColor: '#34D399',
          downColor: '#F87171',
          borderUpColor: '#34D399',
          borderDownColor: '#F87171',
          wickUpColor: '#34D399',
          wickDownColor: '#F87171'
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
              color: c.close >= c.open ? 'rgba(52, 211, 153, 0.32)' : 'rgba(248, 113, 113, 0.32)'
            };
          }));
          btcChart.timeScale().fitContent();
          const last = sorted[sorted.length - 1];
          const pxEl = document.getElementById('hv-btc-live-px');
          if (pxEl) pxEl.textContent = fmtPx(last.close);
        }
        connectBtcWs(wsInterval);
      } catch (_) {
        if (statusEl) statusEl.textContent = 'Unable to load candles right now.';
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

    // 9. Lapse Molten Gold Orbital Eclipse Canvas Background (Flow motion)
    (function initBgCanvas() {
      const canvas = document.getElementById('hv-bg-canvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      let width = 0;
      let height = 0;
      let dpr = 1;
      let phase = 0;
      const mouse = { x: -9999, y: -9999, tx: -9999, ty: -9999, active: false };

      const arcs = [];
      for (let i = 0; i < 34; i++) {
        const t = i / 33;
        arcs.push({
          radiusOffset: Math.pow(t, 1.38) * 520,
          thickness: 0.7 + (1 - t) * 3.8 + (i % 4 === 0 ? 1.1 : 0),
          alpha: (1 - t * 0.88) * (0.28 + (i % 3 === 0 ? 0.24 : 0.08)),
          spanStart: 0.55 + (i % 7) * 0.09,
          spanLength: 2.3 + (i % 5) * 0.24,
          hueShift: t
        });
      }

      const particles = [];
      for (let i = 0; i < 165; i++) {
        const t = Math.pow(Math.random(), 1.35);
        particles.push({
          rOffset: t * 500 + (Math.random() - 0.5) * 28,
          angle: Math.PI * (0.55 + Math.random() * 0.90),
          speed: (0.00018 + (1 - t) * 0.00048) * (0.7 + Math.random() * 0.8),
          size: 0.55 + Math.random() * 1.45,
          alpha: (0.20 + Math.random() * 0.65) * (1 - t * 0.68),
          twinklePhase: Math.random() * Math.PI * 2
        });
      }

      function rgbForRing(t, alpha) {
        if (t < 0.2) {
          const k = t / 0.2;
          return 'rgba(255,' + Math.round(248 - k * 35) + ',' + Math.round(220 - k * 98) + ',' + alpha.toFixed(3) + ')';
        }
        if (t < 0.58) {
          const k = (t - 0.2) / 0.38;
          return 'rgba(' + Math.round(232 - k * 48) + ',' + Math.round(168 - k * 53) + ',' + Math.round(56 - k * 26) + ',' + alpha.toFixed(3) + ')';
        }
        const k = (t - 0.58) / 0.42;
        return 'rgba(' + Math.round(122 - k * 78) + ',' + Math.round(72 - k * 48) + ',' + Math.round(20 - k * 14) + ',' + alpha.toFixed(3) + ')';
      }

      function resize() {
        dpr = Math.min(2, window.devicePixelRatio || 1);
        width = window.innerWidth || 1280;
        height = window.innerHeight || 720;
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (reduced) drawFrame(0);
      }

      resize();
      window.addEventListener('resize', resize, { passive: true });
      if (!reduced) {
        window.addEventListener('pointermove', function (e) {
          mouse.tx = e.clientX;
          mouse.ty = e.clientY;
          mouse.active = true;
        }, { passive: true });

        window.addEventListener('pointerleave', function () {
          mouse.active = false;
        }, { passive: true });

        // Track card radial sheen coordinates
        const sheenCards = document.querySelectorAll('.auth-card, .panel, .card, .bento-card, .hiw-card, .sec-card, .ticker-card, .cta-card, details.faq-item');
        sheenCards.forEach(function (card) {
          card.addEventListener('pointermove', function (e) {
            const rect = card.getBoundingClientRect();
            const mx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
            const my = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
            card.style.setProperty('--mx', mx.toFixed(1) + '%');
            card.style.setProperty('--my', my.toFixed(1) + '%');
          }, { passive: true });
        });
      }

      // Bento Visual Showcase interactions (strategy toggles + green streak calendar)
      (function initBentoShowcase() {
        const stratWrap = document.getElementById('bento-strats');
        const activeCountEl = document.getElementById('bento-active-count');
        const bentoStrats = [
          { name: 'Oliver Kell Cycle', meta: '15m / 1H · +2.4R avg', on: true },
          { name: 'Astra Supertrend', meta: '5m / 15m · Trend', on: true },
          { name: 'LuxAlgo SMC / FVG', meta: '15m / 1H · Order flow', on: true },
          { name: 'Custom JS Studio', meta: 'Any TF · Sandbox', on: false }
        ];

        function renderBentoStrats() {
          if (!stratWrap) return;
          const onCount = bentoStrats.filter(function (s) { return s.on; }).length;
          if (activeCountEl) activeCountEl.textContent = onCount + ' ACTIVE';
          stratWrap.innerHTML = bentoStrats.map(function (s, idx) {
            return '<div class="bento-strat-item' + (s.on ? ' is-on' : '') + '">'
              + '<div style="min-width:0;">'
              + '<div class="title-4" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escHtml(s.name) + '</div>'
              + '<div class="caption-5 mono" style="color:var(--ink-subtle);">' + escHtml(s.meta) + '</div>'
              + '</div>'
              + '<button type="button" class="bento-toggle' + (s.on ? ' on' : '') + '" data-bento-idx="' + idx + '" aria-pressed="' + (s.on ? 'true' : 'false') + '" aria-label="Toggle ' + escHtml(s.name) + '"></button>'
              + '</div>';
          }).join('');
          stratWrap.querySelectorAll('.bento-toggle').forEach(function (btn) {
            btn.addEventListener('click', function () {
              const i = Number(btn.getAttribute('data-bento-idx'));
              if (!isNaN(i) && bentoStrats[i]) {
                bentoStrats[i].on = !bentoStrats[i].on;
                renderBentoStrats();
              }
            });
          });
        }
        renderBentoStrats();

        const calWrap = document.getElementById('bento-cal-grid');
        const calDetail = document.getElementById('bento-cal-detail');
        const calPnl = document.getElementById('bento-cal-pnl');
        const sampleDays = [
          { d: '02', pnl: 340, trades: 3 }, { d: '03', pnl: 615, trades: 4 }, { d: '04', pnl: -120, trades: 2 },
          { d: '05', pnl: 490, trades: 3 }, { d: '06', pnl: 880, trades: 5 },
          { d: '09', pnl: 210, trades: 2 }, { d: '10', pnl: 1120, trades: 6 }, { d: '11', pnl: 430, trades: 3 },
          { d: '12', pnl: -95, trades: 1 }, { d: '13', pnl: 740, trades: 4 },
          { d: '16', pnl: 560, trades: 3 }, { d: '17', pnl: 0, trades: 0 }, { d: '18', pnl: 390, trades: 2 },
          { d: '19', pnl: 950, trades: 5 }, { d: '20', pnl: -165, trades: 2 },
          { d: '23', pnl: 420, trades: 3 }, { d: '24', pnl: 680, trades: 4 }, { d: '25', pnl: 295, trades: 2 },
          { d: '26', pnl: 510, trades: 3 }, { d: '27', pnl: 1030, trades: 5 }
        ];
        if (calWrap) {
          calWrap.innerHTML = sampleDays.map(function (c, idx) {
            let cls = '';
            if (c.pnl >= 800) cls = 'win-3';
            else if (c.pnl >= 450) cls = 'win-2';
            else if (c.pnl > 0) cls = 'win-1';
            else if (c.pnl < 0) cls = 'loss';
            const txt = c.pnl > 0 ? ('+$' + c.pnl) : (c.pnl < 0 ? ('-$' + Math.abs(c.pnl)) : '$0');
            return '<button type="button" class="bento-cal-cell ' + cls + (idx === 1 ? ' is-selected' : '') + '" data-bento-cal="' + idx + '">'
              + '<div class="caption-5" style="opacity:0.75;">' + c.d + '</div>'
              + '<div class="caption-4 mono" style="white-space:nowrap;">' + txt + '</div>'
              + '</button>';
          }).join('');
          calWrap.querySelectorAll('.bento-cal-cell').forEach(function (btn) {
            btn.addEventListener('click', function () {
              calWrap.querySelectorAll('.bento-cal-cell').forEach(function (b) { b.classList.remove('is-selected'); });
              btn.classList.add('is-selected');
              const c = sampleDays[Number(btn.getAttribute('data-bento-cal'))];
              if (!c) return;
              if (calDetail) calDetail.textContent = 'Day ' + c.d + ' · ' + c.trades + ' closed trades';
              if (calPnl) {
                calPnl.textContent = (c.pnl >= 0 ? '+$' : '-$') + Math.abs(c.pnl).toLocaleString('en-US');
                calPnl.style.color = c.pnl >= 0 ? 'var(--up)' : 'var(--down)';
              }
            });
          });
        }
      })();

      let lastTime = performance.now();
      function drawFrame(now) {
        const dt = reduced ? 0 : Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;
        phase += dt;

        ctx.clearRect(0, 0, width, height);
        ctx.fillStyle = '#060503';
        ctx.fillRect(0, 0, width, height);

        const mobile = width < 768;
        const cx = mobile ? width * 1.12 : width * 0.94;
        const cy = mobile ? height * 0.44 : height * 0.50;
        const baseR = mobile ? Math.min(width, height) * 0.46 : Math.min(width, height) * 0.42;

        // Ambient warm golden halo
        const halo = ctx.createRadialGradient(cx, cy, baseR * 0.85, cx, cy, baseR + 520);
        halo.addColorStop(0, 'rgba(255, 224, 148, 0.34)');
        halo.addColorStop(0.18, 'rgba(232, 168, 56, 0.16)');
        halo.addColorStop(0.46, 'rgba(122, 72, 20, 0.07)');
        halo.addColorStop(1, 'rgba(6, 5, 3, 0)');
        ctx.fillStyle = halo;
        ctx.fillRect(0, 0, width, height);

        // Subtle warm cursor ambient glow (desktop only)
        if (!reduced && !mobile) {
          if (mouse.active) {
            if (mouse.x < -1000) { mouse.x = mouse.tx; mouse.y = mouse.ty; }
            mouse.x += (mouse.tx - mouse.x) * 0.12;
            mouse.y += (mouse.ty - mouse.y) * 0.12;
            const mg = ctx.createRadialGradient(mouse.x, mouse.y, 0, mouse.x, mouse.y, 240);
            mg.addColorStop(0, 'rgba(255, 213, 122, 0.065)');
            mg.addColorStop(1, 'rgba(6, 5, 3, 0)');
            ctx.fillStyle = mg;
            ctx.fillRect(mouse.x - 240, mouse.y - 240, 480, 480);
          } else {
            mouse.x = -9999;
            mouse.y = -9999;
          }
        }

        // 34 concentric sweeping Molten Gold orbital arcs
        ctx.lineCap = 'round';
        for (let i = 0; i < arcs.length; i++) {
          const a = arcs[i];
          const r = baseR + a.radiusOffset;
          const sway = Math.sin(phase * 0.45 + i * 0.35) * 0.06;
          const start = Math.PI * a.spanStart + sway;
          const end = start + Math.PI * (a.spanLength * 0.45);
          ctx.beginPath();
          ctx.arc(cx, cy, r, start, end);
          ctx.strokeStyle = rgbForRing(a.hueShift, a.alpha);
          ctx.lineWidth = a.thickness;
          ctx.stroke();
        }

        // Blazing inner champagne rim
        const rimGrad = ctx.createRadialGradient(cx, cy, baseR - 2, cx, cy, baseR + 18);
        rimGrad.addColorStop(0, 'rgba(255, 248, 222, 0.95)');
        rimGrad.addColorStop(0.28, 'rgba(255, 213, 122, 0.52)');
        rimGrad.addColorStop(1, 'rgba(6, 5, 3, 0)');
        ctx.beginPath();
        ctx.arc(cx, cy, baseR + 5, Math.PI * 0.52, Math.PI * 1.48);
        ctx.strokeStyle = rimGrad;
        ctx.lineWidth = 10;
        ctx.stroke();

        // Dark eclipse core interior
        ctx.beginPath();
        ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
        ctx.fillStyle = '#020201';
        ctx.fill();

        // 165 drifting golden stardust particles
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          if (!reduced && dt > 0) {
            p.angle += p.speed * (dt * 60);
            if (p.angle > Math.PI * 1.52) p.angle = Math.PI * 0.48;
          }
          const r = baseR + p.rOffset;
          const x = cx + Math.cos(p.angle) * r;
          const y = cy + Math.sin(p.angle) * r;
          if (x < -10 || x > width + 10 || y < -10 || y > height + 10) continue;
          const twinkle = 0.65 + 0.35 * Math.sin(phase * 2.1 + p.twinklePhase);
          ctx.fillStyle = 'rgba(255, 226, 150, ' + (p.alpha * twinkle).toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(x, y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (reduced) {
        drawFrame(0);
        return;
      }

      let rafId = null;
      function loop(now) {
        if (!document.hidden) {
          drawFrame(now);
        }
        rafId = window.requestAnimationFrame(loop);
      }
      rafId = window.requestAnimationFrame(loop);
      window.addEventListener('beforeunload', function () {
        if (rafId !== null) window.cancelAnimationFrame(rafId);
      });
    })();
  </script>
</body>
</html>`;
}

module.exports = {
  getLoginPageHtml,
};

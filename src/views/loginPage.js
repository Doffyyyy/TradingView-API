/**
 * Hyperview Trading Terminal: Kinetic Topographic Silk Login & Gateway Page
 *
 * Design direction:
 *   - 3D Kinetic Topographic Silk Terrain (<canvas id="hv-topo-canvas">):
 *     depth-graded undulating contour ridges with translucent silk shading,
 *     interactive cursor gravity lift & spotlight, click sonar ripples, and
 *     subtle foreground crest glints.
 *   - Fluxora Dark-UI live palette switcher (Orbit & Ice default,
 *     Obsidian & Amber, Pine & Lime), persisted via localStorage.
 *
 * Preserves 100% of auth flows:
 *   - Web3 Wallet Sign-In (EIP-4361 SIWE)
 *   - Email Sign-In (/api/auth/direct-login)
 *   - Stealth Admin Vault (Ctrl+Shift+A, triple-click status dot, ?mode=vault)
 *   - Legal & Security Audit Modals
 */

function getLoginPageHtml(config = {}) {
  const domain = config.domain || 'hyperview.ai.id';

  return `<!DOCTYPE html>
<html lang="en" data-theme="ice">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Hyperview: Precision Charts and DEX Execution</title>
  <link rel="icon" type="image/svg+xml" href="/public/favicon.svg?v=3">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
  <script src="https://accounts.google.com/gsi/client" async defer></script>

  <style>
    :root,
    :root[data-theme="ice"] {
      --bg: #050c14;
      --bg-deep: #091826;
      --surface: #0b1623;
      --surface-translucent: rgba(7, 17, 28, 0.72);
      --line: rgba(205, 239, 255, 0.12);
      --line-strong: rgba(205, 239, 255, 0.24);
      --ink: #f1f8ff;
      --ink-muted: #8ea7be;
      --accent: #cdefff;
      --accent-2: #3ff2c5;
      --accent-ink: #050c14;
      --accent-glow: rgba(205, 239, 255, 0.26);
      --text-heading: 20px;
      --text-body: 15px;
      --text-ui: 13.5px;
    }

    :root[data-theme="amber"] {
      --bg: #0b0c10;
      --bg-deep: #15120d;
      --surface: #141312;
      --surface-translucent: rgba(16, 15, 14, 0.74);
      --line: rgba(246, 200, 95, 0.14);
      --line-strong: rgba(246, 200, 95, 0.28);
      --ink: #fbf8f1;
      --ink-muted: #a69d8b;
      --accent: #f6c85f;
      --accent-2: #fb923c;
      --accent-ink: #0d0e12;
      --accent-glow: rgba(246, 200, 95, 0.26);
    }

    :root[data-theme="lime"] {
      --bg: #071611;
      --bg-deep: #0b241b;
      --surface: #0d1f18;
      --surface-translucent: rgba(8, 24, 18, 0.74);
      --line: rgba(182, 255, 0, 0.13);
      --line-strong: rgba(182, 255, 0, 0.26);
      --ink: #f3fcee;
      --ink-muted: #8fad9b;
      --accent: #b6ff00;
      --accent-2: #34d399;
      --accent-ink: #071611;
      --accent-glow: rgba(182, 255, 0, 0.24);
    }

    * { box-sizing: border-box; margin: 0; padding: 0; }
    html { scroll-behavior: smooth; background: var(--bg); }

    body {
      background:
        radial-gradient(ellipse 90% 60% at 50% 0%, var(--bg-deep) 0%, var(--bg) 72%);
      color: var(--ink);
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      font-size: var(--text-body);
      font-variant-numeric: tabular-nums;
      -webkit-font-smoothing: antialiased;
      min-height: 100dvh;
      overflow-x: hidden;
      position: relative;
      transition: background-color 280ms cubic-bezier(0.22, 1, 0.36, 1), color 280ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    /* Full-bleed 3D Kinetic Topographic Silk Terrain Canvas */
    #hv-topo-canvas {
      position: fixed;
      inset: 0;
      width: 100vw;
      height: 100dvh;
      display: block;
      pointer-events: none;
      z-index: 0;
    }

    /* Soft directional readability veil around the headline area */
    .canvas-scrim {
      position: fixed;
      inset: 0;
      pointer-events: none;
      z-index: 1;
      background:
        radial-gradient(ellipse 68% 58% at 24% 38%, rgba(5, 10, 16, 0.56) 0%, rgba(5, 10, 16, 0.14) 64%, transparent 100%),
        linear-gradient(180deg, rgba(5, 10, 16, 0.38) 0%, transparent 24%, transparent 78%, rgba(5, 10, 16, 0.88) 100%);
    }

    /* Borderless Top Navigation */
    header.hv-nav {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      height: 64px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 36px;
      z-index: 100;
      background: transparent;
      border-bottom: 1px solid transparent;
      transition: background-color 200ms cubic-bezier(0.22, 1, 0.36, 1), border-color 200ms cubic-bezier(0.22, 1, 0.36, 1), backdrop-filter 200ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    header.hv-nav.scrolled {
      background: var(--surface-translucent);
      backdrop-filter: blur(18px) saturate(140%);
      -webkit-backdrop-filter: blur(18px) saturate(140%);
      border-bottom-color: var(--line);
    }

    .nav-left {
      display: flex;
      align-items: center;
      gap: 36px;
      min-width: 0;
    }

    .brand-group {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      text-decoration: none;
      color: var(--ink);
      flex-shrink: 0;
    }

    .brand-logo {
      width: 24px;
      height: 24px;
      border-radius: 6px;
      display: block;
    }

    .brand-title {
      font-size: 17px;
      font-weight: 700;
      letter-spacing: -0.025em;
      color: var(--ink);
    }

    .brand-status-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--accent-2);
      cursor: pointer;
      flex-shrink: 0;
      opacity: 0.92;
      transition: background-color 220ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .nav-links {
      display: flex;
      align-items: center;
      gap: 24px;
      list-style: none;
    }

    .nav-link {
      font-size: var(--text-ui);
      font-weight: 500;
      color: var(--ink-muted);
      text-decoration: none;
      white-space: nowrap;
      transition: color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .nav-link:hover { color: var(--ink); }

    .nav-right {
      display: flex;
      align-items: center;
      gap: 14px;
      flex-shrink: 0;
    }

    .nav-icon-link {
      width: 34px;
      height: 34px;
      border-radius: 999px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: var(--ink-muted);
      border: 1px solid transparent;
      text-decoration: none;
      transition: color 160ms cubic-bezier(0.22, 1, 0.36, 1), border-color 160ms cubic-bezier(0.22, 1, 0.36, 1), background-color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .nav-icon-link:hover {
      color: var(--ink);
      border-color: var(--line-strong);
      background: rgba(255, 255, 255, 0.05);
    }

    .btn-nav-primary {
      height: 36px;
      padding: 0 18px;
      border-radius: 999px;
      background: var(--ink);
      color: var(--bg);
      font-size: var(--text-ui);
      font-weight: 600;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      white-space: nowrap;
      transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .btn-nav-primary:hover {
      transform: translateY(-1px);
      opacity: 0.92;
    }

    /* Main Content Layer */
    main.landing-main {
      position: relative;
      z-index: 10;
      max-width: 1240px;
      margin: 0 auto;
      padding: 0 36px;
    }

    /* Opening Full-Bleed Hero */
    .hero-stage {
      position: relative;
      min-height: 100dvh;
      display: flex;
      flex-direction: column;
      justify-content: center;
      padding-top: 88px;
      padding-bottom: 72px;
    }

    .hero-content {
      max-width: 760px;
    }

    .hero-headline {
      font-size: clamp(2.85rem, 5.8vw, 4.9rem);
      font-weight: 700;
      line-height: 1.02;
      letter-spacing: -0.04em;
      color: var(--ink);
      margin-bottom: 20px;
    }

    .hero-subhead {
      font-size: 16px;
      line-height: 1.56;
      color: var(--ink-muted);
      max-width: 54ch;
      margin-bottom: 34px;
      font-weight: 400;
    }

    /* Minimal Hairline Auth Dock */
    .auth-dock {
      max-width: 540px;
    }

    .auth-selector-tabs {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px;
      border-radius: 999px;
      background: var(--surface-translucent);
      border: 1px solid var(--line);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      margin-bottom: 16px;
    }

    .tab-trigger {
      height: 32px;
      padding: 0 16px;
      border: none;
      border-radius: 999px;
      background: transparent;
      color: var(--ink-muted);
      font-family: inherit;
      font-size: var(--text-ui);
      font-weight: 500;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      transition: background-color 180ms cubic-bezier(0.22, 1, 0.36, 1), color 180ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .tab-trigger:hover { color: var(--ink); }

    .tab-trigger.active {
      background: rgba(255, 255, 255, 0.12);
      color: var(--ink);
      font-weight: 600;
    }

    .auth-pane { display: none; }
    .auth-pane.active {
      display: block;
      animation: paneReveal 200ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    @keyframes paneReveal {
      from { opacity: 0; transform: translateY(4px); }
      to { opacity: 1; transform: translateY(0); }
    }

    .cta-row {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }

    /* Solid Luminous Fluxora Accent Pill CTA */
    .btn-primary-glow {
      height: 48px;
      padding: 0 26px;
      border-radius: 999px;
      border: 1px solid transparent;
      background: var(--accent);
      color: var(--accent-ink);
      font-family: inherit;
      font-size: var(--text-ui);
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      white-space: nowrap;
      box-shadow: 0 10px 30px var(--accent-glow);
      transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms cubic-bezier(0.22, 1, 0.36, 1), background-color 220ms cubic-bezier(0.22, 1, 0.36, 1), color 220ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .btn-primary-glow:hover {
      transform: translateY(-1px);
      box-shadow: 0 14px 38px var(--accent-glow);
    }

    .btn-ghost-pill {
      height: 48px;
      padding: 0 22px;
      border-radius: 999px;
      border: 1px solid var(--line-strong);
      background: var(--surface-translucent);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      color: var(--ink);
      font-family: inherit;
      font-size: var(--text-ui);
      font-weight: 500;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      white-space: nowrap;
      transition: border-color 180ms cubic-bezier(0.22, 1, 0.36, 1), background-color 180ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .btn-ghost-pill:hover {
      border-color: var(--accent);
      background: rgba(255, 255, 255, 0.06);
    }

    .email-inline-form {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .input-auth-field {
      height: 48px;
      min-width: 260px;
      flex: 1;
      padding: 0 18px;
      border-radius: 999px;
      border: 1px solid var(--line-strong);
      background: var(--surface-translucent);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      color: var(--ink);
      font-family: inherit;
      font-size: var(--text-ui);
      outline: none;
      transition: border-color 160ms cubic-bezier(0.22, 1, 0.36, 1), background-color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .input-auth-field::placeholder { color: var(--ink-muted); opacity: 0.75; }
    .input-auth-field:focus {
      border-color: var(--accent);
      background: var(--surface);
    }

    .auth-status-note {
      margin-top: 12px;
      min-height: 20px;
      font-size: var(--text-ui);
      color: var(--ink-muted);
    }

    .auth-guest-inline {
      display: inline-block;
      margin-top: 12px;
      font-size: var(--text-ui);
      color: var(--ink-muted);
      text-decoration: none;
      transition: color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .auth-guest-inline:hover { color: var(--ink); }

    /* Bottom Hero Controls: Overview anchor + 3-dot Fluxora Palette Switcher */
    .hero-bottom-bar {
      position: absolute;
      bottom: 28px;
      left: 0;
      right: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }

    .hero-scroll-hint {
      font-size: var(--text-ui);
      color: var(--ink-muted);
      text-decoration: none;
      transition: color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .hero-scroll-hint:hover { color: var(--ink); }

    .hv-palette-switcher {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      padding: 6px 10px;
      border-radius: 999px;
      background: var(--surface-translucent);
      border: 1px solid var(--line);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
    }

    .hv-swatch-btn {
      width: 14px;
      height: 14px;
      border-radius: 50%;
      border: 2px solid transparent;
      padding: 0;
      cursor: pointer;
      outline: 2px solid transparent;
      outline-offset: 2px;
      transition: transform 160ms cubic-bezier(0.22, 1, 0.36, 1), outline-color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .hv-swatch-btn:hover { transform: scale(1.16); }
    .hv-swatch-btn.active { outline-color: var(--ink); }

    /* Below-the-Fold Minimal Hairline Sections */
    .hv-section {
      border-top: 1px solid var(--line);
      padding: 76px 0;
    }

    .features-row {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 44px;
    }

    .feature-item h2 {
      font-size: var(--text-heading);
      font-weight: 600;
      letter-spacing: -0.02em;
      color: var(--ink);
      margin-bottom: 10px;
    }

    .feature-item p {
      font-size: var(--text-body);
      line-height: 1.62;
      color: var(--ink-muted);
      max-width: 38ch;
    }

    /* Compact Non-Custodial Security Split */
    .security-row {
      display: grid;
      grid-template-columns: 1.05fr 0.95fr;
      gap: 56px;
      align-items: center;
    }

    .security-row h2 {
      font-size: var(--text-heading);
      font-weight: 600;
      letter-spacing: -0.02em;
      color: var(--ink);
      margin-bottom: 12px;
    }

    .security-row p {
      font-size: var(--text-body);
      line-height: 1.65;
      color: var(--ink-muted);
      max-width: 52ch;
      margin-bottom: 20px;
    }

    .security-list {
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin-bottom: 24px;
    }

    .security-list li {
      font-size: var(--text-body);
      line-height: 1.5;
      color: var(--ink);
      opacity: 0.88;
      padding-left: 18px;
      position: relative;
    }

    .security-list li::before {
      content: '';
      position: absolute;
      left: 0;
      top: 10px;
      width: 6px;
      height: 1px;
      background: var(--accent);
    }

    .btn-text-action {
      background: transparent;
      border: 1px solid var(--line-strong);
      border-radius: 999px;
      height: 40px;
      padding: 0 18px;
      color: var(--ink);
      font-family: inherit;
      font-size: var(--text-ui);
      font-weight: 500;
      cursor: pointer;
      transition: border-color 160ms cubic-bezier(0.22, 1, 0.36, 1), background-color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .btn-text-action:hover {
      border-color: var(--accent);
      background: rgba(255, 255, 255, 0.05);
    }

    .siwe-code-box {
      background: var(--surface-translucent);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      border: 1px solid var(--line);
      border-radius: 14px;
      padding: 24px 26px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 13px;
      line-height: 1.72;
      color: var(--ink-muted);
      overflow-x: auto;
    }

    /* Minimal Footer */
    footer.hv-footer {
      border-top: 1px solid var(--line);
      padding: 36px 0 44px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 20px;
      flex-wrap: wrap;
      font-size: var(--text-ui);
      color: var(--ink-muted);
    }

    .footer-links {
      display: flex;
      align-items: center;
      gap: 20px;
      flex-wrap: wrap;
    }

    .footer-links a {
      color: var(--ink-muted);
      text-decoration: none;
      cursor: pointer;
      transition: color 160ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .footer-links a:hover { color: var(--ink); }

    /* Clean Dark Glass Modals */
    .modal-backdrop-layer {
      position: fixed;
      inset: 0;
      z-index: 9000;
      background: rgba(3, 6, 10, 0.78);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      display: none;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }

    .modal-dialog-box {
      width: 100%;
      max-width: 680px;
      max-height: 86dvh;
      background: var(--surface);
      border: 1px solid var(--line-strong);
      border-radius: 16px;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      box-shadow: 0 32px 80px rgba(0, 0, 0, 0.75);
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
      transition: color 150ms cubic-bezier(0.22, 1, 0.36, 1), border-color 150ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .modal-close-btn:hover { color: var(--ink); border-color: var(--line-strong); }

    .modal-scrollable-body {
      padding: 22px 24px;
      overflow-y: auto;
      font-size: var(--text-body);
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
      font-size: var(--text-ui);
      font-weight: 600;
      cursor: pointer;
      transition: opacity 150ms cubic-bezier(0.22, 1, 0.36, 1);
    }

    .btn-modal-accept:hover { opacity: 0.9; }

    .contact-channel-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 14px 0;
      border-bottom: 1px solid var(--line);
      color: var(--ink);
      text-decoration: none;
      transition: color 160ms cubic-bezier(0.22, 1, 0.36, 1);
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
      border-radius: 12px;
      background: var(--surface);
      border: 1px solid var(--accent-2);
      color: var(--ink);
      font-size: var(--text-ui);
      font-weight: 500;
      z-index: 10000;
      display: none;
      align-items: center;
      gap: 8px;
      box-shadow: 0 18px 40px rgba(0, 0, 0, 0.65);
    }

    @media (max-width: 960px) {
      .nav-links { display: none; }
      .features-row { grid-template-columns: 1fr; gap: 32px; }
      .security-row { grid-template-columns: 1fr; gap: 32px; }
    }

    @media (max-width: 640px) {
      header.hv-nav { padding: 0 18px; height: 58px; }
      main.landing-main { padding: 0 18px; }
      .hero-stage { padding-top: 84px; padding-bottom: 72px; }
      .hero-bottom-bar { bottom: 18px; }
      .email-inline-form .input-auth-field { min-width: 100%; }
      .email-inline-form .btn-primary-glow { width: 100%; }
      .cta-row .btn-primary-glow, .cta-row .btn-ghost-pill { width: 100%; justify-content: center; }
      .hv-section { padding: 52px 0; }
      footer.hv-footer { flex-direction: column; align-items: flex-start; }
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
  <canvas id="hv-topo-canvas" aria-hidden="true"></canvas>
  <div class="canvas-scrim" aria-hidden="true"></div>

  <header class="hv-nav" id="hv-top-nav">
    <div class="nav-left">
      <a href="/" class="brand-group">
        <img src="/public/favicon.svg?v=3" alt="Hyperview" class="brand-logo">
        <span class="brand-title">Hyperview</span>
        <span class="brand-status-dot" title="Core operational"></span>
      </a>
      <ul class="nav-links">
        <li><a href="#overview" class="nav-link">Overview</a></li>
        <li><a href="#security" class="nav-link">Security</a></li>
        <li><a href="javascript:void(0)" onclick="openLegalModal('terms')" class="nav-link">Terms</a></li>
        <li><a href="javascript:void(0)" onclick="openLegalModal('privacy')" class="nav-link">Privacy</a></li>
        <li><a href="javascript:void(0)" onclick="openLegalModal('contact')" class="nav-link">Contact</a></li>
      </ul>
    </div>
    <div class="nav-right">
      <a href="https://github.com/Doffyyyy/TradingView-API" target="_blank" rel="noopener noreferrer" class="nav-icon-link" aria-label="GitHub repository" title="GitHub">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z"/></svg>
      </a>
      <a href="/terminal" class="btn-nav-primary">Open terminal</a>
    </div>
  </header>

  <main class="landing-main">
    <section class="hero-stage">
      <div class="hero-content">
        <h1 class="hero-headline">Precision charts and DEX execution.</h1>
        <p class="hero-subhead">Live crypto markets, direct Hyperliquid and Variational routing, and personal daily PnL tracking on one canvas.</p>

        <div class="auth-dock" id="gateway-console">
          <div class="auth-selector-tabs" role="tablist" aria-label="Sign-in method">
            <button type="button" class="tab-trigger active" data-tab-target="pane-wallet" role="tab" aria-selected="true">Web3 wallet</button>
            <button type="button" class="tab-trigger" data-tab-target="pane-google" role="tab" aria-selected="false">Email</button>
          </div>

          <div class="auth-pane active" id="pane-wallet" role="tabpanel">
            <div class="cta-row">
              <button type="button" class="btn-primary-glow" id="btn-login-wallet">
                <span id="btn-login-wallet-label">Connect EVM Wallet &amp; Sign In</span>
                <span aria-hidden="true">›</span>
              </button>
              <a href="/terminal" class="btn-ghost-pill">Explore guest mode</a>
            </div>
            <div id="wallet-auth-status-text" class="auth-status-note"></div>
          </div>

          <div class="auth-pane" id="pane-google" role="tabpanel">
            <div class="email-inline-form">
              <input type="email" class="input-auth-field" id="login-email-input" placeholder="Enter your email address" autocomplete="email">
              <button type="button" class="btn-primary-glow" id="btn-login-email">
                <span>Continue</span>
                <span aria-hidden="true">›</span>
              </button>
            </div>
            <a href="/terminal" class="auth-guest-inline">Or explore guest terminal ›</a>
          </div>
        </div>
      </div>

      <div class="hero-bottom-bar">
        <a href="#overview" class="hero-scroll-hint">Overview ›</a>
        <div class="hv-palette-switcher" role="group" aria-label="Color theme">
          <button type="button" class="hv-swatch-btn active" data-set-theme="ice" aria-label="Orbit and Ice theme" title="Orbit &amp; Ice" style="background: #cdefff;"></button>
          <button type="button" class="hv-swatch-btn" data-set-theme="amber" aria-label="Obsidian and Amber theme" title="Obsidian &amp; Amber" style="background: #f6c85f;"></button>
          <button type="button" class="hv-swatch-btn" data-set-theme="lime" aria-label="Pine and Lime theme" title="Pine &amp; Lime" style="background: #b6ff00;"></button>
        </div>
      </div>
    </section>

    <section class="hv-section" id="overview">
      <div class="features-row">
        <div class="feature-item">
          <h2>Live charting engine</h2>
          <p>Direct Binance Vision and Hyperliquid feeds paired with Rust WebAssembly indicators and GPU-composited chart overlays.</p>
        </div>
        <div class="feature-item">
          <h2>Direct DEX routing</h2>
          <p>Connect Hyperliquid or Variational Omni for manual execution, open position tracking, or toggleable per-account automation.</p>
        </div>
        <div class="feature-item">
          <h2>Personal PnL journal</h2>
          <p>Isolated daily trade logging per account with win-rate telemetry, drawdown tracking, and browser-side CSV export.</p>
        </div>
      </div>
    </section>

    <section class="hv-section" id="security">
      <div class="security-row">
        <div>
          <h2>Cryptographic sign-in</h2>
          <p>Identity is proven mathematically through standard wallet signatures or verified email sessions. Private keys never leave your wallet.</p>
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
          <div style="margin-top: 10px; color: var(--accent-2);">// Recovered via secp256k1: valid</div>
        </div>
      </div>
    </section>

    <footer class="hv-footer" id="contact">
      <div>© 2026 Hyperview. Non-custodial trading terminal.</div>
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
        <button type="button" class="modal-close-btn" onclick="closeLegalModal()" aria-label="Close">✕</button>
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
        <button type="button" class="modal-close-btn" onclick="closeAdminVaultModal()" aria-label="Close">✕</button>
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

    const THEME_RGB = {
      ice: {
        deep: [11, 37, 64],
        mid: [63, 242, 197],
        hi: [205, 239, 255],
        spot: [125, 211, 252],
        fill: [14, 48, 76],
      },
      amber: {
        deep: [58, 36, 16],
        mid: [251, 146, 60],
        hi: [246, 200, 95],
        spot: [251, 191, 36],
        fill: [42, 26, 12],
      },
      lime: {
        deep: [14, 52, 36],
        mid: [52, 211, 153],
        hi: [182, 255, 0],
        spot: [163, 230, 53],
        fill: [14, 47, 36],
      },
    };

    let activeTheme = 'ice';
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
      deep: THEME_RGB[activeTheme].deep.slice(),
      mid: THEME_RGB[activeTheme].mid.slice(),
      hi: THEME_RGB[activeTheme].hi.slice(),
      spot: THEME_RGB[activeTheme].spot.slice(),
      fill: THEME_RGB[activeTheme].fill.slice(),
    };

    function applyTheme(themeKey, persist = true) {
      if (!THEME_RGB[themeKey]) return;
      activeTheme = themeKey;
      document.documentElement.setAttribute('data-theme', themeKey);
      document.querySelectorAll('.hv-swatch-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.setTheme === themeKey);
      });
      if (persist) {
        try { localStorage.setItem('hv_login_theme', themeKey); } catch (_) {}
      }
      if (prefersReducedMotion && typeof window.__drawTopoStatic === 'function') {
        Object.keys(curPalette).forEach(k => { curPalette[k] = THEME_RGB[themeKey][k].slice(); });
        window.__drawTopoStatic();
      }
    }

    applyTheme(activeTheme, false);
    document.querySelectorAll('.hv-swatch-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        applyTheme(btn.dataset.setTheme, true);
      });
    });

    function showToast(msg, isError = false) {
      const toast = document.getElementById('landing-toast');
      if (!toast) return;
      toast.textContent = msg;
      toast.style.borderColor = isError ? '#ef4444' : 'var(--accent-2)';
      toast.style.display = 'flex';
      setTimeout(() => { toast.style.display = 'none'; }, 4000);
    }

    // Header surface separation on scroll
    const topNav = document.getElementById('hv-top-nav');
    const syncNavScroll = () => {
      if (!topNav) return;
      topNav.classList.toggle('scrolled', window.scrollY > 12);
    };
    window.addEventListener('scroll', syncNavScroll, { passive: true });
    syncNavScroll();

    // Auth method switcher
    document.querySelectorAll('.tab-trigger').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.tab-trigger').forEach(b => {
          b.classList.remove('active');
          b.setAttribute('aria-selected', 'false');
        });
        document.querySelectorAll('.auth-pane').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        btn.setAttribute('aria-selected', 'true');
        const target = btn.getAttribute('data-tab-target');
        if (target) document.getElementById(target)?.classList.add('active');
      });
    });

    // 1. Web3 Wallet Sign-In (EIP-4361 SIWE)
    document.getElementById('btn-login-wallet')?.addEventListener('click', async () => {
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
          body: JSON.stringify({ address: userAddress, signature, message: nonceData.message })
        });
        const verifyData = await verifyRes.json();
        if (verifyData.success) {
          showToast('Signed in successfully. Opening terminal...');
          setTimeout(() => { window.location.href = '/terminal'; }, 600);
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

    // 2. Email Sign-In
    async function submitEmailLogin() {
      const email = (document.getElementById('login-email-input')?.value || '').trim();
      if (!email || !email.includes('@')) {
        showToast('Please enter a valid email address.', true);
        return;
      }
      try {
        const res = await fetch('/api/auth/direct-login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: email })
        });
        const data = await res.json();
        if (data.success) {
          showToast('Welcome, ' + data.user.displayId);
          setTimeout(() => { window.location.href = '/terminal'; }, 550);
        } else {
          showToast(data.error || 'Sign-in failed', true);
        }
      } catch (e) {
        showToast(e.message, true);
      }
    }
    document.getElementById('btn-login-email')?.addEventListener('click', submitEmailLogin);
    document.getElementById('login-email-input')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submitEmailLogin();
    });

    // 3. Stealth Admin Vault
    function openAdminVaultModal() {
      const modal = document.getElementById('admin-vault-backdrop');
      if (modal) {
        modal.style.display = 'flex';
        setTimeout(() => { document.getElementById('stealth-vault-key-input')?.focus(); }, 100);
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
      const key = (input?.value || '').trim();
      const status = document.getElementById('vault-auth-status');
      const btn = document.getElementById('btn-submit-vault');
      if (!key) {
        if (status) { status.style.color = '#f87171'; status.textContent = 'Master key required.'; }
        input?.focus();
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
          setTimeout(() => { window.location.href = '/terminal'; }, 600);
        } else {
          if (status) { status.style.color = '#f87171'; status.textContent = data.error || 'Access denied'; }
        }
      } catch (e) {
        if (status) { status.style.color = '#f87171'; status.textContent = e.message; }
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    window.addEventListener('keydown', (e) => {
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
    document.querySelector('.brand-status-dot')?.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dotClicks++;
      clearTimeout(dotTimer);
      if (dotClicks >= 3) {
        dotClicks = 0;
        openAdminVaultModal();
      } else {
        dotTimer = setTimeout(() => { dotClicks = 0; }, 800);
      }
    });

    if (window.location.search.includes('admin=1') || window.location.search.includes('mode=vault')) {
      setTimeout(openAdminVaultModal, 300);
    }

    // 4. 3D Kinetic Topographic Silk Terrain Canvas
    (function initTopoCanvas() {
      const canvas = document.getElementById('hv-topo-canvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      let w = 0;
      let h = 0;
      let dpr = 1;
      const pointer = { x: -9999, y: -9999, smoothX: -9999, smoothY: -9999, active: false };
      const ripples = [];
      const glints = [];
      let rafId = null;

      function seedGlints() {
        glints.length = 0;
        for (let i = 0; i < 18; i++) {
          glints.push({
            u: Math.random(),
            rowBias: 0.45 + Math.random() * 0.52,
            speed: 0.015 + Math.random() * 0.025,
            size: 1.0 + Math.random() * 1.4,
            phase: Math.random() * Math.PI * 2,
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
        if (prefersReducedMotion) drawFrame(0);
      }

      window.addEventListener('resize', resize);
      window.addEventListener('mousemove', (e) => {
        pointer.x = e.clientX;
        pointer.y = e.clientY;
        if (!pointer.active) {
          pointer.smoothX = e.clientX;
          pointer.smoothY = e.clientY;
        }
        pointer.active = true;
      }, { passive: true });
      window.addEventListener('mouseleave', () => { pointer.active = false; });

      // Spawn physical sonar ripple on background click
      document.addEventListener('click', (e) => {
        if (e.target.closest('button, a, input, select, .modal-dialog-box, header')) return;
        if (prefersReducedMotion) return;
        ripples.push({ x: e.clientX, y: e.clientY, born: performance.now() });
        if (ripples.length > 5) ripples.shift();
      });

      function terrainY(x, baseY, depth, t) {
        const nx = x / Math.max(1, w);
        const ampScale = 0.35 + depth * 0.95;
        const w1 = Math.sin(nx * 5.2 + t * 0.55 + depth * 3.1) * 34 * ampScale;
        const w2 = Math.cos(nx * 10.6 - t * 0.38 + depth * 5.4) * 16 * ampScale;
        const w3 = Math.sin((nx * 2.4 - depth * 1.9) * Math.PI + t * 0.25) * 26 * ampScale;
        let y = baseY + w1 + w2 + w3;

        // Interactive Gaussian gravity lift toward pointer
        if (pointer.active) {
          const dx = x - pointer.smoothX;
          const dy = baseY - pointer.smoothY;
          const d2 = dx * dx + dy * dy;
          const r = 210;
          if (d2 < r * r * 2.4) {
            y -= Math.exp(-d2 / (r * r * 0.55)) * (32 + depth * 26);
          }
        }

        // Physical click sonar ripples
        for (let k = 0; k < ripples.length; k++) {
          const rp = ripples[k];
          const age = (t * 1000 - rp.born) * 0.001;
          if (age < 0 || age > 1.8) continue;
          const dist = Math.hypot(x - rp.x, baseY - rp.y);
          const waveFront = age * 460;
          const band = dist - waveFront;
          if (Math.abs(band) < 95) {
            const fade = Math.max(0, 1 - age / 1.8);
            y -= Math.cos(band * 0.052) * Math.exp(-(band * band) / 1600) * 24 * fade;
          }
        }
        return y;
      }

      function drawFrame(nowMs) {
        const t = nowMs * 0.001;
        const targetPal = THEME_RGB[activeTheme];
        if (!prefersReducedMotion) {
          Object.keys(curPalette).forEach(k => {
            curPalette[k] = lerpRgb(curPalette[k], targetPal[k], 0.08);
          });
        }
        if (pointer.active) {
          pointer.smoothX = lerp(pointer.smoothX, pointer.x, 0.12);
          pointer.smoothY = lerp(pointer.smoothY, pointer.y, 0.12);
        }

        // Prune expired ripples
        while (ripples.length > 0 && (nowMs - ripples[0].born) > 1850) {
          ripples.shift();
        }

        ctx.clearRect(0, 0, w, h);

        // Soft spotlight glow under pointer
        if (pointer.active) {
          const sp = ctx.createRadialGradient(pointer.smoothX, pointer.smoothY, 0, pointer.smoothX, pointer.smoothY, 300);
          sp.addColorStop(0, 'rgba(' + curPalette.spot.join(',') + ',0.13)');
          sp.addColorStop(0.55, 'rgba(' + curPalette.mid.join(',') + ',0.04)');
          sp.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = sp;
          ctx.fillRect(0, 0, w, h);
        }

        const isMobile = w < 640;
        const ridgeCount = isMobile ? 18 : 26;
        const horizonY = h * (isMobile ? 0.34 : 0.25);
        const floorY = h * 1.07;
        const segs = isMobile ? 48 : 88;
        const stepX = w / segs;

        // Render receding perspective contour ridges from back to front
        for (let r = 0; r < ridgeCount; r++) {
          const frac = r / (ridgeCount - 1);
          const depth = Math.pow(frac, 1.48); // tight at horizon, sweeping wide in foreground
          const baseY = horizonY + (floorY - horizonY) * depth;

          const col = frac < 0.55
            ? lerpRgb(curPalette.deep, curPalette.mid, frac / 0.55)
            : lerpRgb(curPalette.mid, curPalette.hi, (frac - 0.55) / 0.45);
          const alpha = 0.08 + Math.pow(frac, 1.35) * 0.46;

          ctx.beginPath();
          const y0 = terrainY(0, baseY, depth, t);
          ctx.moveTo(0, y0);
          for (let i = 1; i <= segs; i++) {
            const x = i * stepX;
            ctx.lineTo(x, terrainY(x, baseY, depth, t));
          }

          // Translucent silk layer fill on every other ridge for depth
          if (r % 2 === 0 || r === ridgeCount - 1) {
            ctx.save();
            ctx.lineTo(w, h + 10);
            ctx.lineTo(0, h + 10);
            ctx.closePath();
            const fGrad = ctx.createLinearGradient(0, baseY - 30, 0, baseY + 120);
            fGrad.addColorStop(0, 'rgba(' + curPalette.fill.join(',') + ',' + (0.06 + frac * 0.20).toFixed(3) + ')');
            fGrad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = fGrad;
            ctx.fill();
            ctx.restore();
          }

          // Specular contour ridge line
          ctx.strokeStyle = 'rgba(' + col.join(',') + ',' + alpha.toFixed(3) + ')';
          ctx.lineWidth = r % 5 === 0 ? 1.45 : (0.75 + frac * 0.55);
          ctx.stroke();
        }

        // Expanding sonar ring highlight outlines
        for (let k = 0; k < ripples.length; k++) {
          const rp = ripples[k];
          const age = (nowMs - rp.born) * 0.001;
          if (age < 0 || age > 1.8) continue;
          const fade = Math.max(0, 1 - age / 1.8);
          ctx.save();
          ctx.strokeStyle = 'rgba(' + curPalette.hi.join(',') + ',' + (fade * 0.28).toFixed(3) + ')';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(rp.x, rp.y, age * 460, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Subtle luminous glints drifting along foreground crests
        for (let i = 0; i < glints.length; i++) {
          const g = glints[i];
          const u = (g.u + (prefersReducedMotion ? 0 : t * g.speed)) % 1;
          const gx = u * w;
          const depth = Math.pow(g.rowBias, 1.48);
          const baseY = horizonY + (floorY - horizonY) * depth;
          const gy = terrainY(gx, baseY, depth, t);
          const tw = prefersReducedMotion ? 0.7 : (0.35 + 0.65 * Math.sin(t * 2.2 + g.phase));
          ctx.fillStyle = 'rgba(' + curPalette.hi.join(',') + ',' + (tw * 0.55).toFixed(3) + ')';
          ctx.beginPath();
          ctx.arc(gx, gy, g.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      window.__drawTopoStatic = () => drawFrame(0);

      function loop(now) {
        if (!document.hidden) drawFrame(now);
        rafId = requestAnimationFrame(loop);
      }

      seedGlints();
      resize();
      if (prefersReducedMotion) {
        drawFrame(0);
      } else {
        rafId = requestAnimationFrame(loop);
      }
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && !prefersReducedMotion && !rafId) {
          rafId = requestAnimationFrame(loop);
        }
      });
    })();

    // 5. Legal & Contact Modals
    const LEGAL_CONTENT = {
      terms: {
        title: 'Terms of Service',
        body: '<h3>Acceptance of terms</h3>'
          + '<p>By accessing Hyperview at ' + HV_DOMAIN + ', you agree to comply with these Terms of Service. If you do not agree, stop using the platform.</p>'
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
          + '<a href="https://t.me/_teml" target="_blank" rel="noopener noreferrer" class="contact-channel-row"><span>Telegram Support</span><span>@_teml ›</span></a>'
          + '<a href="https://x.com/_teml" target="_blank" rel="noopener noreferrer" class="contact-channel-row"><span>X (Twitter)</span><span>@_teml ›</span></a>'
          + '<a href="mailto:admin@hyperview.ai.id" class="contact-channel-row"><span>Email</span><span>admin@hyperview.ai.id ›</span></a>'
          + '<a href="https://github.com/Doffyyyy/TradingView-API" target="_blank" rel="noopener noreferrer" class="contact-channel-row"><span>GitHub Repository</span><span>Doffyyyy/TradingView-API ›</span></a>'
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

    document.getElementById('legal-modal-backdrop')?.addEventListener('click', (e) => {
      if (e.target.id === 'legal-modal-backdrop') closeLegalModal();
    });
  </script>
</body>
</html>`;
}

module.exports = {
  getLoginPageHtml,
};

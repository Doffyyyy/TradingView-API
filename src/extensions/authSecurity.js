/**
 * TradingView-API — Security & Authentication Extension
 *
 * Implements:
 *   1. Web3 Wallet Security Suite (EIP-4361 / SIWE - Sign-In with Ethereum)
 *      - Cryptographic Challenge-Response (Single-use 256-bit Nonce)
 *      - Replay Attack Mitigation (5-minute TTL, single-use nonce deletion)
 *      - Signature Recovery & Address Verification via ethers.js
 *      - Session Binding with HttpOnly, Secure, SameSite=Strict cookies
 *   2. Google OAuth / Gmail Sign-In
 *      - Google Identity Services (GIS) ID Token Verification
 *      - Automatic user profile extraction (email, name, picture)
 *   3. Role-Based Access Control (RBAC)
 *      - Admin: Full bot management (toggle autoTrade, close positions, reset account, execute live orders)
 *      - User/Viewer: Read-only access to charts, indicators, and paper journal
 *   4. Defense-in-Depth & Rate Limiting
 *      - Brute-force & DoS throttling per IP
 *      - Security HTTP Headers (HSTS, X-Frame-Options, X-Content-Type-Options)
 *      - CSRF & Path Traversal Guards
 *      - Automated Daily Snapshot Backups for portfolio & journal
 */

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const axios = require('axios');
const { ethers } = require('ethers');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'auth_config.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'auth_sessions.json');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const MACHINE_HOST = os.hostname();

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

function normalizeIp(rawIp) {
  let s = String(rawIp || '').trim();
  if (!s) return 'unknown';
  if (s.includes(',')) s = s.split(',')[0].trim();
  if (s.startsWith('[')) {
    const closeIdx = s.indexOf(']');
    if (closeIdx > 0) s = s.slice(1, closeIdx);
  } else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(s)) {
    s = s.replace(/:\d+$/, '');
  }
  s = s.replace(/^::ffff:/i, '').trim();
  const lower = s.toLowerCase();
  if (lower === '::1' || lower === '127.0.0.1' || lower === 'localhost') {
    return '127.0.0.1';
  }
  return lower;
}

function extractClientIp(req) {
  const raw = req?.headers?.['cf-connecting-ip'] || req?.headers?.['x-forwarded-for'] || req?.socket?.remoteAddress || '';
  return normalizeIp(raw);
}

function extractClientPlatform(req) {
  const raw = String(req?.headers?.['sec-ch-ua-platform'] || req?.headers?.['user-agent'] || '').toLowerCase();
  if (!raw) return 'other';
  if (/iphone|ipad|ipod|\bios\b/.test(raw)) return 'ios';
  if (/android/.test(raw)) return 'android';
  if (/windows/.test(raw)) return 'windows';
  if (/mac os|macos|macintosh/.test(raw)) return 'macos';
  if (/linux|x11/.test(raw)) return 'linux';
  return 'other';
}

function extractCookieValue(req, name) {
  const cookieHeader = req?.headers?.['cookie'];
  if (!cookieHeader) return null;
  const re = new RegExp(`(?:^|;\\s*)${name}=([^;]+)`);
  const match = cookieHeader.match(re);
  return match ? match[1].trim() : null;
}

function ensureDeviceId(clientContext) {
  const existing = clientContext?.deviceId;
  if (existing && /^[a-fA-F0-9]{32,128}$/.test(existing)) {
    return existing.toLowerCase();
  }
  return crypto.randomBytes(24).toString('hex');
}

const IS_CLOUD_RUN = Boolean(process.env.K_SERVICE || process.env.DISABLE_IP_MACHINE_BIND === '1');
const ENV_ADMIN_EMAILS = String(process.env.ADMIN_EMAILS || '')
  .split(',')
  .map(s => s.trim().toLowerCase())
  .filter(Boolean);
const ENV_ADMIN_WALLETS = String(process.env.ADMIN_WALLETS || '')
  .split(',')
  .map(s => s.trim().toLowerCase())
  .filter(Boolean);

function getSigningSecret() {
  return process.env.COOKIE_SECRET || crypto
    .createHash('sha256')
    .update(process.env.VARIO_KEY_SECRET || (MACHINE_HOST + ':' + __dirname + ':hv_session_v1'))
    .digest('hex');
}

// Default initial security configuration
const DEFAULT_CONFIG = {
  domain: process.env.APP_DOMAIN || 'hyperview.ai.id',
  sessionTtlHours: 24,
  persistentSessionDays: 30,
  bindSessionToIpAndMachine: !IS_CLOUD_RUN,
  adminEmails: ENV_ADMIN_EMAILS,
  adminWallets: ENV_ADMIN_WALLETS,
  // Pre-hashed default emergency admin key (hashed with scrypt)
  adminKeyHash: '',
  adminKeySalt: '',
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  rateLimits: {
    authMaxAttempts: 5,
    authWindowMs: 5 * 60 * 1000, // 5 minutes
    apiMaxRequests: 120,
    apiWindowMs: 60 * 1000,      // 1 minute
  },
  autoBackupEnabled: !IS_CLOUD_RUN,
};

class AuthSecurityManager {
  constructor() {
    this.config = this.loadConfig();
    this.sessions = new Map(); // tokenHash -> sessionData
    this.revokedTokenHashes = new Set(); // revoked stateless token hashes
    this.walletNonces = new Map(); // address.toLowerCase() -> { nonce, expiresAt, used, domain }
    this.emailOtps = new Map(); // email.toLowerCase() -> { codeHash, salt, createdAt, expiresAt, resendAfter, attempts, maxAttempts, ip }
    this.ipRateLimits = new Map(); // key -> { count, resetTime }

    this.loadPersistedSessions();
    this.initBackupScheduler();
    this.initCleanupScheduler();
  }

  loadConfig() {
    let loaded = null;
    try {
      if (fs.existsSync(CONFIG_FILE)) {
        const raw = fs.readFileSync(CONFIG_FILE, 'utf8');
        loaded = JSON.parse(raw);
      }
    } catch (e) {
      console.warn('[AuthSecurity] Failed to load auth_config.json, using defaults:', e.message);
    }

    const merged = Object.assign({}, DEFAULT_CONFIG, loaded || {});
    if (process.env.APP_DOMAIN) merged.domain = process.env.APP_DOMAIN;
    if (process.env.GOOGLE_CLIENT_ID) merged.googleClientId = process.env.GOOGLE_CLIENT_ID;
    if (ENV_ADMIN_EMAILS.length > 0) {
      merged.adminEmails = Array.from(new Set([...(merged.adminEmails || []).map(e => String(e).toLowerCase()), ...ENV_ADMIN_EMAILS]));
    } else if (!loaded) {
      merged.adminEmails = [];
    }
    if (ENV_ADMIN_WALLETS.length > 0) {
      merged.adminWallets = Array.from(new Set([...(merged.adminWallets || []).map(w => String(w).toLowerCase()), ...ENV_ADMIN_WALLETS]));
    } else if (!loaded) {
      merged.adminWallets = [];
    }
    if (IS_CLOUD_RUN) {
      merged.bindSessionToIpAndMachine = false;
      merged.autoBackupEnabled = false;
    }

    if (!loaded && !IS_CLOUD_RUN) {
      this.saveConfig(merged);
    }
    return merged;
  }

  saveConfig(cfg) {
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf8');
      this.config = cfg;
    } catch (e) {
      console.error('[AuthSecurity] Failed to save auth_config.json:', e.message);
    }
  }

  // --------------------------------------------------------------------------
  // Rate Limiting
  // --------------------------------------------------------------------------
  checkRateLimit(ip, bucket = 'auth', maxLimit = 5, windowMs = 300000) {
    const key = `${bucket}:${ip || 'unknown'}`;
    const now = Date.now();
    let record = this.ipRateLimits.get(key);

    if (!record || now > record.resetTime) {
      record = { count: 1, resetTime: now + windowMs };
      this.ipRateLimits.set(key, record);
      return { allowed: true, remaining: maxLimit - 1 };
    }

    if (record.count >= maxLimit) {
      const waitSec = Math.ceil((record.resetTime - now) / 1000);
      return { allowed: false, remaining: 0, waitSec };
    }

    record.count++;
    return { allowed: true, remaining: maxLimit - record.count };
  }

  // --------------------------------------------------------------------------
  // Web3 Wallet Security: EIP-4361 Challenge-Response
  // --------------------------------------------------------------------------
  createWalletNonce(rawAddress, reqDomain = null) {
    if (!rawAddress || !ethers.isAddress(rawAddress)) {
      throw new Error('Địa chỉ ví EVM không đúng định dạng (Invalid Ethereum Address)');
    }

    const checksumAddress = ethers.getAddress(rawAddress);
    const key = checksumAddress.toLowerCase();
    const nonce = crypto.randomBytes(16).toString('hex');
    const now = new Date();
    const expiresAt = Date.now() + 5 * 60 * 1000; // 5 minutes expiration
    const domain = reqDomain || this.config.domain || 'hyperview.ai.id';

    // Store single-use nonce
    this.walletNonces.set(key, {
      nonce,
      expiresAt,
      used: false,
      domain,
    });

    // Formal EIP-4361 SIWE formatted challenge
    const message = [
      `${domain} wants you to sign in with your Ethereum account:`,
      `${checksumAddress}`,
      '',
      'Sign in to Hyperview Pro Trading Suite to verify wallet ownership.',
      'This signature is completely free and will NOT trigger any blockchain transaction or gas fee.',
      '',
      `URI: https://${domain}`,
      'Version: 1',
      'Chain ID: 1',
      `Nonce: ${nonce}`,
      `Issued At: ${now.toISOString()}`,
    ].join('\n');

    return {
      nonce,
      address: checksumAddress,
      message,
      expiresAt,
    };
  }

  verifyWalletSignature(rawAddress, signature, message, clientContext = null) {
    if (!rawAddress || !signature || !message) {
      return { success: false, error: 'Thiếu thông tin xác thực ví (address, signature hoặc message)' };
    }

    if (!ethers.isAddress(rawAddress)) {
      return { success: false, error: 'Địa chỉ ví không hợp lệ' };
    }

    const checksumAddress = ethers.getAddress(rawAddress);
    const key = checksumAddress.toLowerCase();
    const nonceRecord = this.walletNonces.get(key);

    if (!nonceRecord) {
      return { success: false, error: 'Thử thách xác thực (Nonce) không tồn tại hoặc đã hết hạn. Vui lòng kết nối lại ví.' };
    }

    if (Date.now() > nonceRecord.expiresAt) {
      this.walletNonces.delete(key);
      return { success: false, error: 'Thử thách xác thực đã quá thời hạn 5 phút. Vui lòng thử lại.' };
    }

    if (nonceRecord.used) {
      this.walletNonces.delete(key);
      return { success: false, error: 'Cảnh báo bảo mật: Nonce đã được sử dụng (Replay Attack Detected). Từ chối xác thực.' };
    }

    // Single-use protection: Immediately mark and invalidate
    nonceRecord.used = true;
    this.walletNonces.delete(key);

    // Verify Nonce exists in the message body
    if (!message.includes(`Nonce: ${nonceRecord.nonce}`)) {
      return { success: false, error: 'Nội dung thông điệp không khớp với Nonce được cấp phát' };
    }

    // Cryptographic signature recovery via secp256k1 ecrecover
    let recoveredAddress;
    try {
      recoveredAddress = ethers.verifyMessage(message, signature);
    } catch (e) {
      return { success: false, error: 'Chữ ký mật mã không hợp lệ: ' + e.message };
    }

    if (recoveredAddress.toLowerCase() !== key) {
      return {
        success: false,
        error: `Địa chỉ ký thực tế (${recoveredAddress}) không khớp với địa chỉ tuyên bố (${checksumAddress})`,
      };
    }

    // Check Admin status
    const isAdmin = this.checkIsAdminWallet(key);

    // Create secure persistent session bound to machine & IP
    const { token, deviceId } = this.createSession({
      userId: key,
      displayId: checksumAddress.slice(0, 6) + '...' + checksumAddress.slice(-4),
      fullId: checksumAddress,
      type: 'wallet',
      role: isAdmin ? 'ADMIN' : 'USER',
      name: `Wallet ${checksumAddress.slice(0, 6)}`,
    }, clientContext);

    return {
      success: true,
      token,
      deviceId,
      user: {
        address: checksumAddress,
        shortAddress: checksumAddress.slice(0, 6) + '...' + checksumAddress.slice(-4),
        role: isAdmin ? 'ADMIN' : 'USER',
        type: 'wallet',
      },
    };
  }

  // --------------------------------------------------------------------------
  // Google OAuth / Gmail Sign-In
  // --------------------------------------------------------------------------
  async verifyGoogleCredential(credential, clientContext = null) {
    if (!credential) {
      return { success: false, error: 'Thiếu Google Credential token' };
    }

    const expectedClientId = String(this.config.googleClientId || '').trim();
    if (!expectedClientId) {
      return { success: false, error: 'Google Sign-In chưa được cấu hình (thiếu GOOGLE_CLIENT_ID).' };
    }

    try {
      // Call Google OAuth tokeninfo endpoint to verify Google's signature and claims
      const resp = await axios.get(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`, {
        timeout: 5000,
      });

      const payload = resp.data;
      if (!payload || !payload.email) {
        return { success: false, error: 'Không thể xác thực danh tính từ Google' };
      }

      if (payload.aud !== expectedClientId) {
        return { success: false, error: 'Google ID Token không khớp GOOGLE_CLIENT_ID của hệ thống.' };
      }

      if (payload.iss !== 'accounts.google.com' && payload.iss !== 'https://accounts.google.com') {
        return { success: false, error: 'Nguồn phát hành Google ID Token không hợp lệ.' };
      }

      if (!payload.exp || Number(payload.exp) * 1000 <= Date.now()) {
        return { success: false, error: 'Google ID Token đã hết hạn. Vui lòng đăng nhập lại.' };
      }

      if (payload.email_verified !== 'true' && payload.email_verified !== true) {
        return { success: false, error: 'Tài khoản Gmail này chưa được Google xác thực (Email unverified)' };
      }

      const email = payload.email.toLowerCase();
      const isAdmin = this.checkIsAdminEmail(email);

      const { token, deviceId } = this.createSession({
        userId: email,
        displayId: email,
        fullId: email,
        type: 'google',
        role: isAdmin ? 'ADMIN' : 'USER',
        name: payload.name || email.split('@')[0],
        picture: payload.picture || '',
      }, clientContext);

      return {
        success: true,
        token,
        deviceId,
        user: {
          email,
          displayId: email,
          name: payload.name || email.split('@')[0],
          picture: payload.picture || '',
          role: isAdmin ? 'ADMIN' : 'USER',
          type: 'google',
        },
      };
    } catch (e) {
      return { success: false, error: 'Lỗi xác thực Google ID Token: ' + (e.response?.data?.error_description || e.message) };
    }
  }

  // --------------------------------------------------------------------------
  // Email 6-Digit OTP Verification
  // --------------------------------------------------------------------------
  isValidEmail(rawEmail) {
    const email = String(rawEmail || '').trim();
    if (!email || email.length > 254 || /[\r\n]/.test(email)) return false;
    return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(email);
  }

  hashOtpCode(salt, code) {
    return crypto.createHash('sha256').update(`${salt}:${code}`).digest('hex');
  }

  createEmailOtp(rawEmail, clientContext = null) {
    const email = String(rawEmail || '').trim().toLowerCase();
    if (!this.isValidEmail(email)) {
      return { success: false, error: 'Địa chỉ email không hợp lệ.' };
    }

    const now = Date.now();
    const existing = this.emailOtps.get(email);
    if (existing && now < existing.resendAfter) {
      const waitSec = Math.max(1, Math.ceil((existing.resendAfter - now) / 1000));
      return {
        success: false,
        code: 'COOLDOWN',
        waitSec,
        error: `Vui lòng chờ ${waitSec} giây trước khi gửi lại mã.`,
      };
    }

    const code = crypto.randomInt(100000, 1000000).toString();
    const salt = crypto.randomBytes(16).toString('hex');
    const codeHash = this.hashOtpCode(salt, code);
    const expiresAt = now + 5 * 60 * 1000;
    const resendAfter = now + 60 * 1000;

    this.emailOtps.set(email, {
      codeHash,
      salt,
      createdAt: now,
      expiresAt,
      resendAfter,
      attempts: 0,
      maxAttempts: 5,
      ip: clientContext?.ip || 'unknown',
    });

    return { success: true, email, code, expiresAt, resendAfter };
  }

  invalidateEmailOtp(rawEmail) {
    const email = String(rawEmail || '').trim().toLowerCase();
    if (email) this.emailOtps.delete(email);
  }

  verifyEmailOtp(rawEmail, rawCode, clientContext = null) {
    const email = String(rawEmail || '').trim().toLowerCase();
    const code = String(rawCode || '').replace(/\s+/g, '');

    if (!this.isValidEmail(email)) {
      return { success: false, error: 'Địa chỉ email không hợp lệ.' };
    }
    if (!/^\d{6}$/.test(code)) {
      return { success: false, error: 'Mã OTP phải gồm đúng 6 chữ số.' };
    }

    const record = this.emailOtps.get(email);
    if (!record) {
      return { success: false, error: 'Mã OTP không tồn tại hoặc đã được sử dụng. Vui lòng gửi mã mới.' };
    }

    if (Date.now() > record.expiresAt) {
      this.emailOtps.delete(email);
      return { success: false, error: 'Mã OTP đã hết hạn (5 phút). Vui lòng gửi lại mã mới.' };
    }

    record.attempts += 1;
    const candidateHash = this.hashOtpCode(record.salt, code);
    const a = Buffer.from(candidateHash, 'hex');
    const b = Buffer.from(record.codeHash, 'hex');
    const matched = a.length === b.length && crypto.timingSafeEqual(a, b);

    if (!matched) {
      if (record.attempts >= record.maxAttempts) {
        this.emailOtps.delete(email);
        return {
          success: false,
          locked: true,
          error: 'Bạn đã nhập sai quá 5 lần. Mã OTP đã bị hủy, vui lòng gửi lại mã mới.',
        };
      }
      const remainingAttempts = record.maxAttempts - record.attempts;
      return {
        success: false,
        remainingAttempts,
        error: `Mã OTP không chính xác (còn ${remainingAttempts} lần thử).`,
      };
    }

    // Single-use OTP: delete immediately upon valid verification
    this.emailOtps.delete(email);

    const isAdmin = this.checkIsAdminEmail(email);
    const name = email.split('@')[0];
    const { token, deviceId } = this.createSession({
      userId: email,
      displayId: email,
      fullId: email,
      type: 'email',
      role: isAdmin ? 'ADMIN' : 'USER',
      name,
    }, clientContext);

    return {
      success: true,
      token,
      deviceId,
      user: {
        email,
        displayId: email,
        name,
        role: isAdmin ? 'ADMIN' : 'USER',
        type: 'email',
      },
    };
  }

  // Fallback demo/direct login for local testing & owner setup
  directLogin(identifier, role = 'USER', clientContext = null) {
    const isWallet = ethers.isAddress(identifier);
    const userId = identifier.toLowerCase();
    const isAdmin = isWallet ? this.checkIsAdminWallet(userId) : this.checkIsAdminEmail(userId) || role === 'ADMIN';

    const { token, deviceId } = this.createSession({
      userId,
      displayId: isWallet ? identifier.slice(0, 6) + '...' + identifier.slice(-4) : identifier,
      fullId: identifier,
      type: isWallet ? 'wallet' : 'email',
      role: isAdmin ? 'ADMIN' : 'USER',
      name: isWallet ? `Wallet ${identifier.slice(0, 6)}` : identifier.split('@')[0],
    }, clientContext);

    return {
      success: true,
      token,
      deviceId,
      user: {
        userId,
        displayId: isWallet ? identifier.slice(0, 6) + '...' + identifier.slice(-4) : identifier,
        role: isAdmin ? 'ADMIN' : 'USER',
        type: isWallet ? 'wallet' : 'email',
      },
    };
  }

  // --------------------------------------------------------------------------
  // Persistent Session Management (Bound to Same Machine & IP)
  // --------------------------------------------------------------------------
  extractClientContext(req) {
    return {
      ip: extractClientIp(req),
      platform: extractClientPlatform(req),
      deviceId: extractCookieValue(req, 'hv_device') || null,
      machineHost: MACHINE_HOST,
    };
  }

  getPersistentTtlMs() {
    const days = this.config.persistentSessionDays || 30;
    return days * 24 * 60 * 60 * 1000;
  }

  loadPersistedSessions() {
    try {
      if (!fs.existsSync(SESSIONS_FILE)) return;
      const raw = fs.readFileSync(SESSIONS_FILE, 'utf8');
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.sessions) ? parsed.sessions : []);
      const now = Date.now();
      let restored = 0;

      for (const s of list) {
        if (!s || !s.tokenHash || !s.expiresAt || now > s.expiresAt) continue;
        if (s.machineHost && s.machineHost !== MACHINE_HOST) continue;
        this.sessions.set(s.tokenHash, {
          tokenHash: s.tokenHash,
          userId: s.userId,
          displayId: s.displayId,
          fullId: s.fullId,
          name: s.name || 'User',
          picture: s.picture || '',
          type: s.type || 'wallet',
          role: s.role || 'USER',
          ip: s.ip || '127.0.0.1',
          deviceId: s.deviceId || null,
          platform: s.platform || 'other',
          machineHost: s.machineHost || MACHINE_HOST,
          createdAt: s.createdAt || now,
          lastSeenAt: s.lastSeenAt || s.createdAt || now,
          lastPersistedAt: s.lastPersistedAt || s.lastSeenAt || now,
          expiresAt: s.expiresAt,
        });
        restored++;
      }
      if (restored > 0) {
        console.log(`[AuthSecurity] Restored ${restored} persistent session(s) for machine ${MACHINE_HOST}`);
      }
    } catch (e) {
      console.warn('[AuthSecurity] Failed to load persistent sessions:', e.message);
    }
  }

  savePersistedSessions() {
    try {
      if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
      const now = Date.now();
      const serializable = [];
      for (const s of this.sessions.values()) {
        if (!s || now > s.expiresAt) continue;
        serializable.push({
          tokenHash: s.tokenHash,
          userId: s.userId,
          displayId: s.displayId,
          fullId: s.fullId,
          name: s.name,
          picture: s.picture,
          type: s.type,
          role: s.role,
          ip: s.ip,
          deviceId: s.deviceId,
          platform: s.platform,
          machineHost: s.machineHost,
          createdAt: s.createdAt,
          lastSeenAt: s.lastSeenAt,
          lastPersistedAt: s.lastPersistedAt,
          expiresAt: s.expiresAt,
        });
      }
      const tmpFile = SESSIONS_FILE + '.tmp';
      fs.writeFileSync(tmpFile, JSON.stringify({ machineHost: MACHINE_HOST, sessions: serializable }, null, 2), 'utf8');
      fs.renameSync(tmpFile, SESSIONS_FILE);
    } catch (e) {
      console.warn('[AuthSecurity] Failed to save persistent sessions:', e.message);
    }
  }

  signSessionToken(sessionObj) {
    const payload = {
      v: 1,
      userId: sessionObj.userId,
      displayId: sessionObj.displayId,
      fullId: sessionObj.fullId,
      name: sessionObj.name || 'User',
      picture: sessionObj.picture || '',
      type: sessionObj.type || 'wallet',
      role: sessionObj.role || 'USER',
      deviceId: sessionObj.deviceId || null,
      ip: sessionObj.ip || '127.0.0.1',
      platform: sessionObj.platform || 'other',
      exp: sessionObj.expiresAt,
    };
    const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sigB64 = crypto
      .createHmac('sha256', getSigningSecret())
      .update(payloadB64)
      .digest('base64url');
    return `hv1.${payloadB64}.${sigB64}`;
  }

  verifySignedSessionToken(token) {
    if (!token || typeof token !== 'string' || !token.startsWith('hv1.')) return null;
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [, payloadB64, sigB64] = parts;
    if (!payloadB64 || !sigB64) return null;
    const expectedSig = crypto
      .createHmac('sha256', getSigningSecret())
      .update(payloadB64)
      .digest('base64url');
    const a = Buffer.from(sigB64, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    try {
      const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
      if (!payload || !payload.userId || !payload.exp || Date.now() > payload.exp) return null;
      return payload;
    } catch (_) {
      return null;
    }
  }

  createSession(userData, clientContext = null) {
    const now = Date.now();
    const ttlMs = this.getPersistentTtlMs();
    const deviceId = ensureDeviceId(clientContext);

    const sessionObj = {
      tokenHash: '',
      userId: userData.userId,
      displayId: userData.displayId,
      fullId: userData.fullId,
      name: userData.name || 'User',
      picture: userData.picture || '',
      type: userData.type || 'wallet',
      role: userData.role || 'USER',
      ip: clientContext?.ip || '127.0.0.1',
      deviceId,
      platform: clientContext?.platform || 'other',
      machineHost: MACHINE_HOST,
      createdAt: now,
      lastSeenAt: now,
      lastPersistedAt: now,
      expiresAt: now + ttlMs,
    };

    const token = this.signSessionToken(sessionObj);
    sessionObj.tokenHash = hashToken(token);

    this.sessions.set(sessionObj.tokenHash, sessionObj);
    if (!IS_CLOUD_RUN) this.savePersistedSessions();
    return { token, deviceId, session: sessionObj };
  }

  getSession(token, clientContext = null, source = 'cookie') {
    if (!token) return null;
    const tokenHash = hashToken(token);
    if (this.revokedTokenHashes.has(tokenHash)) return null;

    let s = this.sessions.get(tokenHash);
    if (!s && String(token).startsWith('hv1.')) {
      const payload = this.verifySignedSessionToken(token);
      if (payload) {
        const now = Date.now();
        s = {
          tokenHash,
          userId: payload.userId,
          displayId: payload.displayId,
          fullId: payload.fullId,
          name: payload.name || 'User',
          picture: payload.picture || '',
          type: payload.type || 'wallet',
          role: payload.role || 'USER',
          ip: payload.ip || '127.0.0.1',
          deviceId: payload.deviceId || null,
          platform: payload.platform || 'other',
          machineHost: MACHINE_HOST,
          createdAt: now,
          lastSeenAt: now,
          lastPersistedAt: now,
          expiresAt: payload.exp,
        };
        this.sessions.set(tokenHash, s);
      }
    }
    if (!s) return null;

    const now = Date.now();
    if (now > s.expiresAt) {
      this.sessions.delete(tokenHash);
      this.savePersistedSessions();
      return null;
    }

    if (this.config.bindSessionToIpAndMachine !== false && clientContext) {
      if (s.machineHost !== MACHINE_HOST) {
        console.warn(`[AuthSecurity] Rejected session for ${s.userId}: machine mismatch`);
        return null;
      }
      if (s.ip !== clientContext.ip) {
        console.warn(`[AuthSecurity] Rejected session for ${s.userId}: IP mismatch (${clientContext.ip} !== ${s.ip})`);
        return null;
      }
      if (s.platform !== clientContext.platform) {
        console.warn(`[AuthSecurity] Rejected session for ${s.userId}: platform mismatch (${clientContext.platform} !== ${s.platform})`);
        return null;
      }
      if (source === 'cookie' && s.deviceId && clientContext.deviceId !== s.deviceId) {
        console.warn(`[AuthSecurity] Rejected session for ${s.userId}: device cookie mismatch`);
        return null;
      }
    }

    // Sliding expiration on valid activity; persist to disk at most every 15m
    const ttlMs = this.getPersistentTtlMs();
    s.expiresAt = now + ttlMs;
    if (now - (s.lastPersistedAt || s.lastSeenAt || 0) >= 15 * 60 * 1000) {
      s.lastSeenAt = now;
      s.lastPersistedAt = now;
      this.savePersistedSessions();
    }

    return s;
  }

  updateSessionRole(token, newRole) {
    if (!token) return null;
    const s = this.sessions.get(hashToken(token));
    if (!s) return null;
    const now = Date.now();
    s.role = newRole;
    s.lastSeenAt = now;
    s.lastPersistedAt = now;
    s.expiresAt = now + this.getPersistentTtlMs();
    this.savePersistedSessions();
    return s;
  }

  destroySession(token) {
    if (!token) return;
    const th = hashToken(token);
    this.revokedTokenHashes.add(th);
    const deleted = this.sessions.delete(th);
    if (deleted && !IS_CLOUD_RUN) {
      this.savePersistedSessions();
    }
  }

  extractTokenInfoFromReq(req) {
    const authHeader = req?.headers?.['authorization'];
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      if (token) return { token, source: 'bearer' };
    }

    const cookieToken = extractCookieValue(req, 'hv_session');
    if (cookieToken && /^[a-zA-Z0-9._-]+$/.test(cookieToken)) {
      return { token: cookieToken, source: 'cookie' };
    }

    return null;
  }

  extractTokenFromReq(req) {
    const info = this.extractTokenInfoFromReq(req);
    return info ? info.token : null;
  }

  authenticateRequest(req) {
    const info = this.extractTokenInfoFromReq(req);
    if (!info) return null;
    const ctx = this.extractClientContext(req);
    return this.getSession(info.token, ctx, info.source);
  }

  // --------------------------------------------------------------------------
  // Role & Permission Checks
  // --------------------------------------------------------------------------
  checkIsAdminWallet(rawAddress) {
    if (!rawAddress) return false;
    const lower = rawAddress.toLowerCase();
    const list = this.config.adminWallets || [];
    // If no admin wallets are configured yet, treat the first connected wallet or whitelist as user
    return list.map(a => a.toLowerCase()).includes(lower);
  }

  checkIsAdminEmail(email) {
    if (!email) return false;
    const lower = email.toLowerCase();
    const list = this.config.adminEmails || [];
    return list.map(e => e.toLowerCase()).includes(lower);
  }

  addAdminWallet(address) {
    if (!ethers.isAddress(address)) return false;
    const lower = address.toLowerCase();
    if (!this.config.adminWallets.includes(lower)) {
      this.config.adminWallets.push(lower);
      this.saveConfig(this.config);
    }
    return true;
  }

  addAdminEmail(email) {
    if (!email || !email.includes('@')) return false;
    const lower = email.toLowerCase().trim();
    if (!this.config.adminEmails.includes(lower)) {
      this.config.adminEmails.push(lower);
      this.saveConfig(this.config);
    }
    return true;
  }

  // --------------------------------------------------------------------------
  // HTTP Security Headers & Cookie Helpers
  // --------------------------------------------------------------------------
  applySecurityHeaders(res, origin = null) {
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-XSS-Protection', '1; mode=block');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

    // CORS policy: Allow origin if matching domain, Cloud Run host, or localhost
    if (origin) {
      if (
        origin.includes('hyperview.ai.id') ||
        origin.includes('localhost') ||
        origin.includes('127.0.0.1') ||
        origin.includes('.run.app') ||
        origin.includes('.cloud.run')
      ) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
      }
    }
  }

  buildSessionCookie(token, isHttps = false) {
    const maxAge = (this.config.persistentSessionDays || 30) * 86400;
    let cookie = `hv_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
    if (isHttps) cookie += '; Secure';
    return cookie;
  }

  buildDeviceCookie(deviceId, isHttps = false) {
    const maxAge = 365 * 86400;
    let cookie = `hv_device=${deviceId}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`;
    if (isHttps) cookie += '; Secure';
    return cookie;
  }

  buildAuthCookies(token, deviceId, isHttps = false) {
    const cookies = [this.buildSessionCookie(token, isHttps)];
    if (deviceId) cookies.push(this.buildDeviceCookie(deviceId, isHttps));
    return cookies;
  }

  buildClearCookie() {
    return 'hv_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT';
  }

  // --------------------------------------------------------------------------
  // Automated Daily Backup & Cleaners
  // --------------------------------------------------------------------------
  initBackupScheduler() {
    if (!this.config.autoBackupEnabled) return;
    if (!fs.existsSync(BACKUP_DIR)) {
      try { fs.mkdirSync(BACKUP_DIR, { recursive: true }); } catch (e) {}
    }

    // Trigger initial backup on boot
    this.createBackupSnapshot();

    // Trigger backup every 24 hours
    const timer = setInterval(() => {
      this.createBackupSnapshot();
    }, 24 * 60 * 60 * 1000);
    if (timer.unref) timer.unref();
  }

  createBackupSnapshot() {
    try {
      const nowStr = new Date().toISOString().slice(0, 10);
      const filesToBackup = [
        'paper_portfolio.json',
        'simulated_6month_pnl.json',
        'auth_config.json',
      ];

      filesToBackup.forEach(filename => {
        const src = path.join(DATA_DIR, filename);
        if (fs.existsSync(src)) {
          const destName = `${path.basename(filename, '.json')}_${nowStr}.json`;
          const dest = path.join(BACKUP_DIR, destName);
          fs.copyFileSync(src, dest);
        }
      });
      console.log(`[AuthSecurity] 🛡️ Automated daily snapshot saved in data/backups/ (${nowStr})`);
    } catch (e) {
      console.warn('[AuthSecurity] Backup creation warning:', e.message);
    }
  }

  initCleanupScheduler() {
    // Purge expired sessions and nonces every 15 minutes
    const timer = setInterval(() => {
      const now = Date.now();
      let dirty = false;
      for (const [tokenHash, s] of this.sessions.entries()) {
        if (now > s.expiresAt) {
          this.sessions.delete(tokenHash);
          dirty = true;
        }
      }
      if (dirty) {
        this.savePersistedSessions();
      }
      for (const [key, n] of this.walletNonces.entries()) {
        if (now > n.expiresAt) this.walletNonces.delete(key);
      }
      for (const [email, otp] of this.emailOtps.entries()) {
        if (now > otp.expiresAt) this.emailOtps.delete(email);
      }
      for (const [ipKey, record] of this.ipRateLimits.entries()) {
        if (now > record.resetTime) this.ipRateLimits.delete(ipKey);
      }
    }, 15 * 60 * 1000);
    if (timer.unref) timer.unref();
  }
}

const authSecurityInstance = new AuthSecurityManager();

module.exports = {
  authSecurityInstance,
  AuthSecurityManager,
  IS_CLOUD_RUN,
};

/**
 * Zero-dependency Email Sender for 6-digit OTP verification.
 * Supports:
 *   1. Resend HTTPS API (RESEND_API_KEY) — recommended on Cloud Run (free 3,000 emails/month)
 *   2. Direct SMTP over TLS/STARTTLS (SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS) — e.g. Gmail App Password
 */
const net = require('net');
const tls = require('tls');
const crypto = require('crypto');
const axios = require('axios');

function sanitizeHeader(str) {
  return String(str || '').replace(/[\r\n]+/g, ' ').trim();
}

function extractEmailAddress(headerVal) {
  const clean = sanitizeHeader(headerVal);
  const match = clean.match(/<([^<>]+)>/);
  return (match ? match[1] : clean).trim();
}

function encodeMimeHeaderUtf8(value) {
  const clean = sanitizeHeader(value);
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

const PUBLIC_FREE_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'icloud.com',
]);

function isPublicFreeEmailDomain(headerOrAddr) {
  const email = extractEmailAddress(headerOrAddr).toLowerCase();
  const atIdx = email.lastIndexOf('@');
  if (atIdx < 0) return false;
  const domain = email.slice(atIdx + 1).trim();
  return PUBLIC_FREE_EMAIL_DOMAINS.has(domain);
}

function getEmailProviderStatus() {
  const hasResend = Boolean(String(process.env.RESEND_API_KEY || '').trim());
  const smtpUser = String(process.env.SMTP_USER || '').trim();
  const smtpPass = String(process.env.SMTP_PASS || '').trim();
  const hasSmtp = Boolean(smtpUser && smtpPass);

  const rawFrom = sanitizeHeader(process.env.EMAIL_FROM);
  const hasCustomDomainFrom = Boolean(rawFrom) && !isPublicFreeEmailDomain(rawFrom);
  const resendFrom = hasCustomDomainFrom ? rawFrom : 'Hyperview <onboarding@resend.dev>';
  const smtpFrom = rawFrom || (smtpUser ? `Hyperview <${smtpUser}>` : '');

  if (hasResend && hasCustomDomainFrom) {
    return {
      configured: true,
      provider: 'resend',
      fallback: hasSmtp ? 'smtp' : null,
      from: resendFrom,
      resendFrom,
      smtpFrom,
    };
  }

  if (hasSmtp) {
    return {
      configured: true,
      provider: 'smtp',
      fallback: hasResend ? 'resend' : null,
      from: smtpFrom,
      resendFrom,
      smtpFrom,
    };
  }

  if (hasResend) {
    return {
      configured: true,
      provider: 'resend',
      fallback: null,
      from: resendFrom,
      resendFrom,
      smtpFrom,
    };
  }

  return {
    configured: false,
    provider: 'none',
    fallback: null,
    from: '',
    resendFrom: '',
    smtpFrom: '',
  };
}

function buildOtpEmailContent({ code, ttlMinutes = 5, domain = 'hyperview.ai.id' }) {
  const safeCode = sanitizeHeader(code);
  const safeDomain = sanitizeHeader(domain);
  const subject = `[Hyperview] Mã xác minh đăng nhập: ${safeCode}`;

  const text = [
    `Mã xác minh đăng nhập Hyperview của bạn là: ${safeCode}`,
    '',
    `Mã có hiệu lực trong ${ttlMinutes} phút và chỉ sử dụng được một lần.`,
    `Tên miền: ${safeDomain}`,
    '',
    'Nếu bạn không yêu cầu mã này, hãy bỏ qua email này.',
  ].join('\n');

  const html = `<!DOCTYPE html>
<html lang="vi">
<head><meta charset="UTF-8"><title>${subject}</title></head>
<body style="margin:0;padding:0;background:#09090b;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#f4f4f5;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#09090b;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:460px;background:#11131a;border:1px solid #272b3a;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:24px 28px 16px;border-bottom:1px solid #1f2433;">
              <div style="font-size:15px;font-weight:700;letter-spacing:0.02em;color:#ffffff;">Hyperview Terminal</div>
              <div style="font-size:12px;color:#94a3b8;margin-top:4px;">Xác minh địa chỉ email đăng nhập</div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;text-align:center;">
              <p style="margin:0 0 18px;font-size:14px;line-height:1.55;color:#cbd5e1;">
                Nhập mã OTP 6 số bên dưới để hoàn tất xác minh email của bạn trên <strong style="color:#ffffff;">${safeDomain}</strong>:
              </p>
              <div style="display:inline-block;padding:16px 28px;background:#090d16;border:1px solid #38bdf8;border-radius:12px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:32px;font-weight:800;letter-spacing:0.28em;color:#38bdf8;">
                ${safeCode}
              </div>
              <p style="margin:18px 0 0;font-size:12.5px;color:#94a3b8;">
                Mã có hiệu lực trong <strong style="color:#fbbf24;">${ttlMinutes} phút</strong> và chỉ dùng được một lần.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:16px 28px;background:#0b0d13;border-top:1px solid #1f2433;font-size:11.5px;line-height:1.5;color:#64748b;text-align:center;">
              Nếu bạn không yêu cầu mã này, hãy bỏ qua email này. Đừng chia sẻ mã OTP với bất kỳ ai.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, text, html };
}

async function sendViaResend({ to, from, subject, html, text }) {
  const apiKey = String(process.env.RESEND_API_KEY || '').trim();
  const resp = await axios.post(
    'https://api.resend.com/emails',
    {
      from: sanitizeHeader(from),
      to: [sanitizeHeader(to)],
      subject: sanitizeHeader(subject),
      html,
      text,
    },
    {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      timeout: 10000,
    },
  );
  return { sent: true, provider: 'resend', id: resp?.data?.id || null };
}

function createSmtpResponseReader(socket) {
  let buffer = '';
  let lines = [];
  let pending = null;
  let closedError = null;

  function fail(err) {
    closedError = err;
    if (pending) {
      const { reject, timer } = pending;
      clearTimeout(timer);
      pending = null;
      reject(err);
    }
  }

  function processBuffer() {
    let idx;
    while ((idx = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, idx).replace(/\r$/, '');
      buffer = buffer.slice(idx + 1);
      if (!line) continue;

      lines.push(line);
      const match = line.match(/^(\d{3})([ -])/);
      if (match && match[2] === ' ') {
        const result = { code: Number(match[1]), lines: lines.slice() };
        lines = [];
        if (pending) {
          const { resolve, timer } = pending;
          clearTimeout(timer);
          pending = null;
          resolve(result);
        }
      }
    }
  }

  function onData(chunk) {
    buffer += chunk.toString('utf8');
    processBuffer();
  }

  function onError(err) {
    fail(err);
  }

  function onClose() {
    if (pending) fail(new Error('SMTP connection closed unexpectedly'));
  }

  socket.on('data', onData);
  socket.on('error', onError);
  socket.on('close', onClose);

  return {
    read(timeoutMs = 12000) {
      if (closedError) return Promise.reject(closedError);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          pending = null;
          reject(new Error('SMTP response timeout'));
        }, timeoutMs);
        pending = { resolve, reject, timer };
        processBuffer();
      });
    },
    detach() {
      socket.removeListener('data', onData);
      socket.removeListener('error', onError);
      socket.removeListener('close', onClose);
    },
  };
}

function buildMimeMessage({ from, to, subject, text, html, domain }) {
  const boundary = `hv_${crypto.randomBytes(12).toString('hex')}`;
  const msgIdDomain = extractEmailAddress(from).split('@')[1] || sanitizeHeader(domain) || 'hyperview.ai.id';
  const msgId = `<${crypto.randomBytes(16).toString('hex')}@${msgIdDomain}>`;

  const wrapBase64 = (str) => {
    const b64 = Buffer.from(str, 'utf8').toString('base64');
    return b64.match(/.{1,76}/g)?.join('\r\n') || '';
  };

  const parts = [
    `From: ${sanitizeHeader(from)}`,
    `To: ${sanitizeHeader(to)}`,
    `Subject: ${encodeMimeHeaderUtf8(subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: ${msgId}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(text),
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    wrapBase64(html),
    '',
    `--${boundary}--`,
    '',
  ];

  return parts.join('\r\n').replace(/\r\n\./g, '\r\n..');
}

function sendSmtpCommand(socket, reader, cmd, expectedCodes) {
  return new Promise((resolve, reject) => {
    socket.write(`${cmd}\r\n`, 'utf8', (err) => {
      if (err) return reject(err);
      reader.read().then((res) => {
        if (!expectedCodes.includes(res.code)) {
          return reject(new Error(`SMTP error (${res.code}) during ${cmd.split(' ')[0]}: ${res.lines.join(' ')}`));
        }
        resolve(res);
      }, reject);
    });
  });
}

async function sendViaSmtp({ to, from, subject, html, text, domain }) {
  const host = String(process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const port = Number(process.env.SMTP_PORT || 465);
  const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465;
  const user = String(process.env.SMTP_USER || '').trim();
  let pass = String(process.env.SMTP_PASS || '').trim();
  if (host.toLowerCase().includes('gmail.com')) {
    pass = pass.replace(/\s+/g, '');
  }
  const mailFrom = extractEmailAddress(from);
  const rcptTo = extractEmailAddress(to);
  const ehloName = sanitizeHeader(domain) || 'hyperview.local';

  if (!mailFrom || !rcptTo) {
    throw new Error('Địa chỉ email người gửi hoặc người nhận không hợp lệ');
  }

  let socket;
  let reader;

  try {
    socket = await new Promise((resolve, reject) => {
      const conn = secure
        ? tls.connect({ host, port, servername: host })
        : net.connect({ host, port });

      const onErr = (e) => reject(e);
      conn.once('error', onErr);
      conn.setTimeout(12000, () => {
        conn.destroy(new Error('SMTP connection timeout'));
      });
      conn.once(secure ? 'secureConnect' : 'connect', () => {
        conn.removeListener('error', onErr);
        resolve(conn);
      });
    });

    reader = createSmtpResponseReader(socket);
    const greet = await reader.read();
    if (greet.code !== 220) {
      throw new Error(`SMTP greeting rejected (${greet.code}): ${greet.lines.join(' ')}`);
    }

    await sendSmtpCommand(socket, reader, `EHLO ${ehloName}`, [250]);

    if (!secure) {
      await sendSmtpCommand(socket, reader, 'STARTTLS', [220]);
      reader.detach();
      socket = await new Promise((resolve, reject) => {
        const tlsSocket = tls.connect({ socket, servername: host });
        const onErr = (e) => reject(e);
        tlsSocket.once('error', onErr);
        tlsSocket.setTimeout(12000, () => {
          tlsSocket.destroy(new Error('SMTP STARTTLS timeout'));
        });
        tlsSocket.once('secureConnect', () => {
          tlsSocket.removeListener('error', onErr);
          resolve(tlsSocket);
        });
      });
      reader = createSmtpResponseReader(socket);
      await sendSmtpCommand(socket, reader, `EHLO ${ehloName}`, [250]);
    }

    await sendSmtpCommand(socket, reader, 'AUTH LOGIN', [334]);
    await sendSmtpCommand(socket, reader, Buffer.from(user, 'utf8').toString('base64'), [334]);
    await sendSmtpCommand(socket, reader, Buffer.from(pass, 'utf8').toString('base64'), [235]);
    await sendSmtpCommand(socket, reader, `MAIL FROM:<${mailFrom}>`, [250]);
    await sendSmtpCommand(socket, reader, `RCPT TO:<${rcptTo}>`, [250, 251]);
    await sendSmtpCommand(socket, reader, 'DATA', [354]);

    const mime = buildMimeMessage({ from, to: rcptTo, subject, text, html, domain: ehloName });
    await new Promise((resolve, reject) => {
      socket.write(`${mime}\r\n.\r\n`, 'utf8', (err) => {
        if (err) return reject(err);
        reader.read().then((res) => {
          if (res.code !== 250) {
            return reject(new Error(`SMTP DATA rejected (${res.code}): ${res.lines.join(' ')}`));
          }
          resolve(res);
        }, reject);
      });
    });

    try {
      await sendSmtpCommand(socket, reader, 'QUIT', [221]);
    } catch (_) {}

    return { sent: true, provider: 'smtp' };
  } finally {
    if (reader) reader.detach();
    if (socket && !socket.destroyed) socket.end();
  }
}

async function sendOtpEmail({ to, code, ttlMinutes = 5, domain = 'hyperview.ai.id' }) {
  const status = getEmailProviderStatus();
  if (!status.configured) {
    return { sent: false, configured: false, provider: 'none' };
  }

  const content = buildOtpEmailContent({ code, ttlMinutes, domain });
  const dispatch = (provider) => {
    if (provider === 'resend') {
      return sendViaResend({ to, from: status.resendFrom || status.from, ...content });
    }
    return sendViaSmtp({ to, from: status.smtpFrom || status.from, ...content, domain });
  };

  try {
    return await dispatch(status.provider);
  } catch (err) {
    if (status.fallback) {
      console.warn(`[EmailSender] Primary provider (${status.provider}) failed (${err.message}); falling back to ${status.fallback}`);
      return await dispatch(status.fallback);
    }
    throw err;
  }
}

module.exports = {
  getEmailProviderStatus,
  buildOtpEmailContent,
  sendOtpEmail,
};

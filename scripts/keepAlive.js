/**
 * Keep-alive pinger for Cloud Run Starter Tier.
 *
 * Usage:
 *   CLOUD_RUN_URL=https://your-service.cloud.run npm run keep-alive
 *   node scripts/keepAlive.js --once --url=https://your-service.cloud.run
 */
'use strict';

function getArgValue(prefix) {
  const match = process.argv.find((a) => a.startsWith(prefix));
  return match ? match.slice(prefix.length).trim() : '';
}

const rawBaseUrl = getArgValue('--url=') || process.env.CLOUD_RUN_URL || '';
const runOnce = process.argv.includes('--once');
const intervalMs = Math.max(60000, Number(process.env.KEEP_ALIVE_INTERVAL_MS || 480000)); // default 8m

if (!rawBaseUrl) {
  console.error('Missing CLOUD_RUN_URL. Example:');
  console.error('  CLOUD_RUN_URL=https://your-service.cloud.run npm run keep-alive');
  console.error('  node scripts/keepAlive.js --once --url=https://your-service.cloud.run');
  process.exit(1);
}

const healthUrl = rawBaseUrl.replace(/\/+$/, '') + '/healthz';

async function ping() {
  const ts = new Date().toISOString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(healthUrl, {
      method: 'GET',
      signal: controller.signal,
      headers: { 'User-Agent': 'hyperview-keep-alive/1.0' },
    });
    const body = await res.text();
    if (!res.ok) {
      console.error(`[${ts}] FAIL ${res.status} ${healthUrl} :: ${body.slice(0, 120)}`);
      return false;
    }
    console.log(`[${ts}] OK ${res.status} ${healthUrl} :: ${body.slice(0, 120)}`);
    return true;
  } catch (err) {
    console.error(`[${ts}] ERROR ${healthUrl} :: ${err.message}`);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

(async () => {
  const ok = await ping();
  if (runOnce) {
    process.exit(ok ? 0 : 1);
  }
  console.log(`Keep-alive loop active: pinging ${healthUrl} every ${Math.round(intervalMs / 60000)}m`);
  setInterval(() => {
    ping().catch(() => {});
  }, intervalMs);
})();

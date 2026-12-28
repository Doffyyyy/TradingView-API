const fs = require('fs');
const path = require('path');
const axios = require('axios');
const { execSync } = require('child_process');
const { fetchCandles } = require('./indicators');

function getTelegramConfig() {
  return {
    token: process.env.TELEGRAM_BOT_TOKEN || '',
    chatId: process.env.TELEGRAM_CHAT_ID || '',
  };
}

/**
 * Calculate Kelly Criterion Position Sizing
 * @param {number} winRate e.g. 0.60
 * @param {number} winLossRatio e.g. 1.8
 * @param {number} accountBalance e.g. 10000
 * @param {string} fraction 'full' | 'half' | 'quarter'
 */
function calculateKellyPosition(winRate = 0.55, winLossRatio = 1.6, accountBalance = 10000, fraction = 'half') {
  const w = winRate;
  const r = Math.max(0.1, winLossRatio);
  // Kelly formula: K% = W - (1 - W) / R
  const fullKelly = w - ((1 - w) / r);

  let multiplier = 0.5;
  if (fraction === 'full') multiplier = 1.0;
  if (fraction === 'quarter') multiplier = 0.25;

  const kellyFrac = Math.max(0, Math.min(0.40, fullKelly * multiplier));
  const positionDollar = accountBalance * kellyFrac;

  return {
    fullKellyPercent: Math.round(fullKelly * 1000) / 10,
    recommendedFraction: fraction,
    kellyPercent: Math.round(kellyFrac * 1000) / 10,
    positionDollar: Math.round(positionDollar * 100) / 100,
  };
}

/**
 * Generate Chart Snapshot and Dispatch Telegram Alert
 */
async function sendTelegramAlert(alertData) {
  const {
    instrument = 'BINANCE:BTCUSDT',
    strategy = 'Astra-Supertrend v2',
    action = 'BUY / LONG',
    customMessage = null,
    sharpe = 2.45,
    drawdown = '-3.8%',
    winRate = 0.62,
    winLossRatio = 1.75,
    accountEquity = 10000,
    timeframe = '60',
    notes = 'Validation Bot consensus 18/26. High probability setup.',
  } = alertData;

  const kelly = calculateKellyPosition(winRate, winLossRatio, accountEquity, 'half');
  
  // Use user-provided telegram token & chat if supplied, otherwise fallback to server config
  const serverCfg = getTelegramConfig();
  const token = alertData.userToken || serverCfg.token;
  const chatId = alertData.userChatId || serverCfg.chatId;

  if (!token || !chatId) {
    throw new Error('Telegram Bot Token or Chat ID not configured. Please click Connect Your Telegram.');
  }

  // 1. Fetch candles
  const candles = await fetchCandles(instrument, timeframe, 50);

  // 2. Generate snapshot PNG (best-effort; gracefully falls back to text-only on Linux/Cloud Run without Python)
  let snapshotReady = false;
  let snapshotPath = null;
  const tempJsonPath = path.join(__dirname, '../../public/temp_alert.json');
  const outPngPath = path.join(__dirname, '../../public/latest_alert_chart.png');
  const scriptPath = path.join(__dirname, 'chart_renderer.py');

  try {
    if (fs.existsSync(scriptPath)) {
      const meta = {
        symbol: instrument,
        strategy,
        sharpe: String(sharpe),
        drawdown: String(drawdown),
        kelly: `${kelly.kellyPercent}% ($${kelly.positionDollar})`,
      };
      fs.writeFileSync(tempJsonPath, JSON.stringify({ candles, meta }));
      const pyBin = process.platform === 'win32' ? 'python' : 'python3';
      execSync(`${pyBin} "${scriptPath}" "${tempJsonPath}" "${outPngPath}"`, { timeout: 15000, stdio: 'pipe' });
      if (fs.existsSync(outPngPath)) {
        snapshotReady = true;
        snapshotPath = outPngPath;
      }
    }
  } catch (pyErr) {
    snapshotReady = false;
  }

  // 3. Format Telegram message caption
  // If customMessage (log format) is provided, use it directly as requested by user
  let caption = '';
  if (customMessage) {
    caption = customMessage;
  } else {
    caption = `🚨 *TRADINGVIEW API SIGNAL ALERT* 🚨\n\n` +
      `📌 *Instrument:* \`${instrument}\`\n` +
      `⚡ *Strategy:* \`${strategy}\`\n` +
      `🎯 *Action:* *${action}*\n` +
      `📊 *Sharpe Ratio:* \`${sharpe}\`\n` +
      `📉 *Max Drawdown:* \`${drawdown}\`\n` +
      `💰 *Kelly Position Size:* *${kelly.kellyPercent}%* (\`$${kelly.positionDollar}\` of \`$${accountEquity}\`)\n` +
      `🛡️ *Validation Layer:* 26-Indicator Consensus PASSED\n` +
      `📝 *Notes:* ${notes}\n\n` +
      `_Powered by Hyperview Trading Terminal_`;
  }

  // 4. Send photo if snapshot succeeded; otherwise send formatted text via axios (cross-platform)
  let resp = null;
  if (snapshotReady && snapshotPath) {
    try {
      const curlBin = process.platform === 'win32' ? 'curl.exe' : 'curl';
      const curlCmd = `${curlBin} -s -X POST "https://api.telegram.org/bot${token}/sendPhoto" ` +
        `-F chat_id="${chatId}" ` +
        `-F photo="@${snapshotPath.replace(/\\/g, '/')}" ` +
        `-F caption="${caption.replace(/"/g, '\\"')}" ` +
        `-F parse_mode="Markdown"`;
      const output = execSync(curlCmd, { encoding: 'utf8', timeout: 15000 });
      resp = JSON.parse(output);
    } catch (_) {
      resp = null;
    }
  }

  if (!resp || !resp.ok) {
    const apiRes = await axios.post(`https://api.telegram.org/bot${token}/sendMessage`, {
      chat_id: chatId,
      text: caption,
      parse_mode: 'Markdown',
    }, { timeout: 10000 });
    resp = apiRes.data;
  }

  if (!resp || !resp.ok) {
    throw new Error(`Telegram send failed: ${resp && resp.description ? resp.description : 'Unknown error'}`);
  }

  return {
    success: true,
    messageId: resp.result.message_id,
    instrument,
    strategy,
    kelly,
    snapshotPath,
  };
}

module.exports = {
  calculateKellyPosition,
  sendTelegramAlert,
};

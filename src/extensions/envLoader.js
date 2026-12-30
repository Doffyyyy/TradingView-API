/**
 * Zero-dependency .env loader.
 * Loads KEY=VALUE pairs from <repoRoot>/.env into process.env
 * ONLY when the variable is not already set in the environment.
 */
const fs = require('fs');
const path = require('path');

function loadEnvFile(envPath = path.join(__dirname, '..', '..', '.env')) {
  try {
    if (!fs.existsSync(envPath)) return false;
    const raw = fs.readFileSync(envPath, 'utf8');
    const lines = raw.split(/\r?\n/);

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;

      const normalized = line.startsWith('export ') ? line.slice(7).trim() : line;
      const eqIdx = normalized.indexOf('=');
      if (eqIdx <= 0) continue;

      const key = normalized.slice(0, eqIdx).trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
      if (process.env[key] !== undefined) continue;

      let value = normalized.slice(eqIdx + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
        (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
      ) {
        const quote = value[0];
        value = value.slice(1, -1);
        if (quote === '"') {
          value = value.replace(/\\n/g, '\n').replace(/\\r/g, '\r');
        }
      } else {
        const commentIdx = value.indexOf(' #');
        if (commentIdx >= 0) value = value.slice(0, commentIdx).trim();
      }

      process.env[key] = value;
    }
    return true;
  } catch (err) {
    console.warn('[envLoader] Failed to read .env file:', err.message);
    return false;
  }
}

loadEnvFile();

module.exports = { loadEnvFile };

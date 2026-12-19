const { timingSafeEqual, createHash } = require('node:crypto');

const defaultUrl = 'http://127.0.0.1:8000';
function aiConfiguration(environment = process.env) {
  const flag = environment.AI_ENABLED ?? 'false';
  if (!['true', 'false'].includes(flag)) throw new Error('AI_ENABLED must be true or false.');
  if (flag === 'false') return { enabled: false };
  const raw = environment.AI_SERVICE_URL || defaultUrl;
  const url = URL.parse(raw);
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url?.hostname);
  if (!url || raw !== url.origin || (url.protocol !== 'https:' && !(url.protocol === 'http:' && local))) {
    throw new Error('AI_SERVICE_URL must be an HTTPS origin or a loopback HTTP origin.');
  }
  const token = environment.AI_SERVICE_TOKEN;
  if (!/^[A-Za-z0-9_-]{43,128}$/.test(token ?? '') || new Set(token).size < 16) {
    throw new Error('AI_SERVICE_TOKEN must be generated from at least 32 random bytes.');
  }
  const timeout = Number(environment.AI_TIMEOUT_MS || 3500);
  if (!Number.isInteger(timeout) || timeout < 50 || timeout > 10000) throw new Error('AI_TIMEOUT_MS must be between 50 and 10000.');
  return { enabled: true, origin: url.origin, token, timeout };
}

function tokenMatches(value, secret) {
  if (typeof value !== 'string' || value.length > 128) return false;
  const hash = input => createHash('sha256').update(input).digest();
  return timingSafeEqual(hash(value), hash(secret));
}

module.exports = { aiConfiguration, tokenMatches };

const { aiConfiguration } = require('../config/ai');
const ApiError = require('../utils/apiError');

const maxResponseBytes = 2_000_000;

async function readResponse(response) {
  if (!response.body) throw new Error('Empty upstream response');
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxResponseBytes) throw new Error('Upstream response too large');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return JSON.parse(Buffer.concat(chunks, bytes).toString('utf8'));
}

async function requestAI(path, body) {
  const configuration = aiConfiguration();
  if (!configuration.enabled) throw new ApiError(503, 'AI features are disabled.');
  try {
    const headers = { 'X-AI-Service-Token': configuration.token };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(configuration.origin + path, {
      method: body === undefined ? 'GET' : 'POST', headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'error', signal: AbortSignal.timeout(configuration.timeout),
    });
    if (!response.ok) await response.body?.cancel();
    if (response.status === 404 && /^\/v1\/forecast\/(?!summary$)[^/]+$/.test(path)) {
      throw new ApiError(404, 'This product has no synthetic training history.');
    }
    if (!response.ok) throw new Error('Upstream response failed');
    const payload = await readResponse(response);
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Invalid upstream result');
    return payload;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(503, 'AI service is temporarily unavailable.');
  }
}

module.exports = requestAI;

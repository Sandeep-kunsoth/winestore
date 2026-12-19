const assert = require('node:assert/strict');
const { test } = require('node:test');
const { randomBytes } = require('node:crypto');
const { createServer } = require('node:http');
const { once } = require('node:events');
const fixture = require('./customerFixtures')();
const { Product, Review } = fixture.models;
const requestAI = require('../services/aiClient');
const { validateRuntime } = require('../config/environment');
const { excludedFile, findingsFor } = require('../../testing/check-release-index.cjs');

test('reviews remain authoritative on a projected page and when ratings determine the full result set', async () => {
  const product = await Product.findOne({ sku: 'DEMO-IW-001' });
  await Review.create({ user: fixture.customer._id, product: product._id, rating: 5, moderationStatus: 'published' });
  await Review.create({ user: fixture.other._id, product: product._id, rating: 1, moderationStatus: 'pending' });
  const path = '/products/search?q=' + product.sku;
  const listed = await fixture.request(path + '&limit=1');
  assert.equal(listed.pagination.total, 1);
  assert.equal(listed.items[0].averageRating, 5);
  assert.equal(listed.items[0].reviewCount, 1);
  const rated = await fixture.request(path + '&minRating=5&sort=rating&limit=1');
  assert.deepEqual(rated.pagination, listed.pagination);
  assert.deepEqual(rated.items, listed.items);
  const review = await Review.findOne({ user: fixture.customer._id, product: product._id });
  review.withdrawnAt = new Date();
  await review.save();
  assert.equal((await fixture.request(path + '&minRating=5')).pagination.total, 0);
});

test('AI upstream errors and oversized bodies have a bounded, sanitized response', async () => {
  const token = randomBytes(32).toString('base64url');
  const server = createServer((req, res) => {
    assert.equal(req.headers['x-ai-service-token'], token);
    if (req.url.startsWith('/v1/forecast')) return res.writeHead(404).end('Upstream error details');
    res.setHeader('Content-Type', 'application/json');
    res.end(req.url === '/health' ? '{"status":"ok"}' : '{"answer":"' + 'x'.repeat(2_100_000) + '"}');
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  Object.assign(process.env, { AI_ENABLED: 'true', AI_SERVICE_TOKEN: token, AI_TIMEOUT_MS: '3000',
    AI_SERVICE_URL: 'http://127.0.0.1:' + server.address().port });
  try {
    assert.deepEqual(await requestAI('/health'), { status: 'ok' });
    await assert.rejects(requestAI('/v1/chat', { message: 'help' }), { statusCode: 503, message: 'AI service is temporarily unavailable.' });
    await assert.rejects(requestAI('/v1/forecast/summary'), { statusCode: 503 });
    await assert.rejects(requestAI('/v1/forecast/DEMO-SKU'), { statusCode: 404 });
    const state = await fixture.request('/ai/status', { details: true, access: null });
    assert.equal(state.headers.get('cache-control'), 'private, no-store');
  } finally {
    process.env.AI_ENABLED = 'false';
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test('production rejects nonrandom credential placeholders even when their lengths are sufficient', () => {
  const environment = {
    NODE_ENV: 'production', FRONTEND_URL: 'https://shop.example.test',
    IMAGE_STORAGE: 'cloudinary', CLOUDINARY_CLOUD_NAME: 'example', CLOUDINARY_API_KEY: '101', CLOUDINARY_API_SECRET: 'test-only',
    SMTP_HOST: 'mail.example.test', SMTP_USER: 'fixture', SMTP_PASSWORD: 'test-only', SMTP_FROM: 'fixture@example.test',
    JWT_ACCESS_SECRET: 'replace-me-with-your-long-jwt-signing-key', JWT_REFRESH_SECRET: randomBytes(32).toString('hex'),
  };
  const uri = 'mongodb+srv://' + 'fixture' + ':' + 'test-only' + '@test.example.test/winestore_db';
  assert.throws(() => validateRuntime(environment, { uri }), /random values/);
  environment.JWT_ACCESS_SECRET = randomBytes(32).toString('hex');
  assert.equal(validateRuntime(environment, { uri }).host, '0.0.0.0');
});

test('Git release checks detect likely credentials without exposing their value', () => {
  assert.equal(excludedFile('ai-services/.venv/Scripts/uvicorn.exe'), true);
  assert.equal(excludedFile('backend/.env.production'), true);
  assert.equal(excludedFile('backend/.env.example'), false);
  assert.equal(excludedFile('ai-services/models/sentiment.joblib'), false);
  const found = findingsFor('fixture.txt', Buffer.from('JWT_ACCESS_SECRET=' + 'generated-test-data'));
  assert.deepEqual(found, ['fixture.txt:1 environment credential']);
  assert.deepEqual(findingsFor('runtime.js', Buffer.from('JWT_ACCESS_SECRET === JWT_REFRESH_SECRET')), []);
  assert.deepEqual(findingsFor('test.json', Buffer.from([0, 3, 4])), []);
});

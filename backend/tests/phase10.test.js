const assert = require('node:assert/strict');
const { test, beforeEach, after } = require('node:test');
const { randomBytes } = require('node:crypto');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { Types } = require('mongoose');
const fixture = require('./customerFixtures')();
const { request, randomKey, address } = fixture;
const { Product, Review, Order } = fixture.models;
const { aiConfiguration } = require('../config/ai');

const token = randomBytes(32).toString('base64url');
let upstream, visible, hidden, mode = 'normal', last;
beforeEach(async () => {
  if (upstream) return;
  [visible, hidden] = await Promise.all([Product.findOne({ sku: 'DEMO-IW-001' }), Product.findOne({ sku: 'DEMO-IW-002' })]);
  hidden.isPublished = false;
  await hidden.save();
  upstream = createServer(async (req, res) => {
    if (req.headers['x-ai-service-token'] !== token) return res.writeHead(401).end();
    if (mode === 'slow') return;
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    last = { path: req.url, body: chunks.length ? JSON.parse(Buffer.concat(chunks)) : null };
    const answers = {
      '/health': { status: 'ok', models: { search: true } },
      '/v1/search': { results: [{ id: String(hidden._id), score: 0.99 }, { id: String(visible._id), score: 0.8 }] },
      '/v1/chat': { answer: 'Approved website help.', matched: true },
      '/v1/forecast/summary': { horizons: { 7: 9, 14: 18, 30: 40 } },
      ['/v1/forecast/' + visible.sku]: { horizons: { 7: 2, 14: 4, 30: 8 } },
      '/v1/sentiment': { labels: last.body?.texts?.map(() => 'positive'), model: { version: 'fixture' } },
    };
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(answers[req.url] ?? {}));
  }).listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  Object.assign(process.env, { AI_ENABLED: 'true', AI_SERVICE_TOKEN: token,
    AI_SERVICE_URL: 'http://127.0.0.1:' + upstream.address().port, AI_TIMEOUT_MS: '500' });
});

after(async () => {
  upstream?.closeAllConnections();
  if (upstream?.listening) await new Promise(resolve => upstream.close(resolve));
});

test('authenticated catalog export contains only allowed public product fields', async () => {
  await request('/ai/internal/catalog', { access: null }, 401);
  const data = await request('/ai/internal/catalog', { access: null, headers: { 'X-AI-Service-Token': token } });
  const row = data.find(product => product.id === String(visible._id));
  assert.ok(row && !data.some(product => product.id === String(hidden._id)));
  assert.deepEqual(Object.keys(row).sort(), ['brand', 'category', 'classification', 'countryOfOrigin', 'description', 'id', 'name', 'sku', 'subcategory']);
});

test('semantic candidates are rechecked against current visibility, stock, price and filters', async () => {
  const result = await request('/products/semantic-search?q=anything&limit=2');
  assert.equal(result.mode, 'semantic');
  assert.equal(result.pagination.total, 1);
  assert.equal(result.items[0]._id, String(visible._id));
  assert.equal(result.items[0].pricePaise, visible.pricePaise);
  assert.equal(typeof result.items[0].stock.availableStock, 'number');
  assert.equal((await request('/products/semantic-search?q=anything&classification=non-alcoholic')).pagination.total, 0);
});

test('private upstream failures time out and conventional catalog and public help fallback remain usable', async () => {
  process.env.AI_TIMEOUT_MS = '70';
  mode = 'slow';
  try {
    const result = await request('/products/semantic-search?q=wine');
    assert.equal(result.mode, 'keyword');
    assert.ok(result.items.length);
    await request('/ai/chat', { method: 'POST', access: null, body: { message: 'help' } }, 503);
    assert.equal((await request('/ai/status')).available, false);
  } finally {
    mode = 'normal';
    process.env.AI_TIMEOUT_MS = '500';
  }
  process.env.AI_ENABLED = 'false';
  try {
    assert.deepEqual(await request('/ai/status'), { enabled: false, available: false });
    assert.equal((await request('/products/semantic-search?q=wine')).mode, 'keyword');
  } finally { process.env.AI_ENABLED = 'true'; }
});

test('administrator AI endpoints reject guest and customer access and resolve existing product IDs', async () => {
  await request('/admin/ai/forecast/summary', { access: null }, 401);
  await request('/admin/ai/sentiment/reviews', {}, 403);
  const auth = { access: fixture.adminLogin.access };
  assert.equal((await request('/admin/ai/forecast/summary', auth)).horizons[30], 40);
  assert.equal((await request('/admin/ai/forecast/' + visible._id, auth)).productId, String(visible._id));
  await request('/admin/ai/forecast/' + new Types.ObjectId(), auth, 404);
});

test('chat validates input and only reads an owned simulated order in Express', async () => {
  const config = { method: 'POST' };
  await request('/ai/chat', { ...config, body: { message: ' ', format: 'bad' } }, 400);
  const input = { message: 'What is my order status?' };
  await request('/ai/chat', { ...config, access: null, body: input });
  assert.deepEqual(last.body, input);
  const destination = await request('/addresses', { method: 'POST', body: address() }, 201);
  await request('/cart/items', { method: 'POST', body: { productId: String(visible._id), quantity: 1 } }, 201);
  const order = await request('/orders/demo', { method: 'POST', key: randomKey(),
    body: { addressId: destination._id, paymentOutcome: 'success' } }, 201);
  const body = { ...input, orderId: order._id };
  await request('/ai/chat', { ...config, access: null, body }, 401);
  await request('/ai/chat', { ...config, access: fixture.otherLogin.access, body }, 404);
  await request('/ai/chat', { ...config, access: fixture.adminLogin.access, body }, 403);
  const owned = await request('/ai/chat', { ...config, body });
  assert.match(owned.answer, /Simulated order .* confirmed/);
  assert.equal(Object.hasOwn(last.body, 'orderId'), false);
  assert.equal(await Order.countDocuments(), 1);
});

test('sentiment uses published review text only and preserves review moderation', async () => {
  const stored = await Review.create({ user: fixture.customer._id, product: visible._id, rating: 4,
    comment: 'Fictional helpful feedback. Contact fixture@example.test', moderationStatus: 'published' });
  await Review.create({ user: fixture.other._id, product: visible._id, rating: 2,
    comment: 'Private draft must stay in Express.', moderationStatus: 'pending' });
  const admin = { access: fixture.adminLogin.access };
  const report = await request('/admin/ai/sentiment/summary', admin);
  assert.deepEqual(report.counts, { positive: 1, neutral: 0, negative: 0 });
  assert.deepEqual(last.body.texts, ['Fictional helpful feedback. Contact [email]']);
  const reviews = await request('/admin/ai/sentiment/reviews', admin);
  assert.equal(reviews.pagination.total, 1);
  assert.equal(reviews.items[0]._id, String(stored._id));
  await request('/admin/ai/sentiment/analyze', { ...admin, method: 'POST', body: { text: 'Helpful website.' } });
  assert.equal((await Review.findById(stored._id)).moderationStatus, 'published');
});

test('AI deployment config rejects plaintext off-loopback, credentials and caller-controlled paths', () => {
  for (const url of ['http://external.example.com', 'https://user:pass@external.example.com',
    'https://external.example.com/private', 'https://external.example.com/?next=host']) {
    assert.throws(() => aiConfiguration({ AI_ENABLED: 'true', AI_SERVICE_URL: url, AI_SERVICE_TOKEN: token }), /origin/);
  }
});

const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { createServer } = require('node:http');
const { after, before, test } = require('node:test');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

const database = 'winestore_test_db';
const connection = `mongodb://127.0.0.1:27017/${database}`;
const suffix = '_phase5_' + randomBytes(8).toString('hex');
Object.assign(process.env, {
  NODE_ENV: 'test', FRONTEND_URL: 'http://localhost:4200',
  JWT_ACCESS_SECRET: randomBytes(64).toString('hex'), JWT_REFRESH_SECRET: randomBytes(64).toString('hex'),
  ADMIN_EMAIL: 'inventory-admin@example.test', ADMIN_PASSWORD: 'StockTest1!' + randomBytes(12).toString('hex'),
});
mongoose.pluralize((name) => name.toLowerCase() + suffix);
const { models } = require('../../database/indexes');
const { seedAll } = require('../seeders/seed');
const { issueSession } = require('../utils/generateToken');
const { recoverPendingChanges } = require('../services/managementOperationService');
const { recoverBatches } = require('../services/inventoryService');
const { runStockAlerts, startStockAlertJob } = require('../jobs/stockAlertJob');
const { Inventory, Product, InventoryLog, AuditLog, User, Notification, Order, ManagementOperation } = mongoose.models;

let server;
let origin;
let administrator;
let customer;
let access;
let customerAccess;
let wine;
let reserve;
let another;
let other;
let alert;

async function connect() {
  await mongoose.connect(connection, { dbName: database, serverSelectionTimeoutMS: 5000 });
  assert.equal(mongoose.connection.name, database);
}

async function session(account) {
  const { accessToken, session: record } = issueSession(account._id);
  await User.updateOne({ _id: account._id }, { $push: { refreshSessions: record } });
  return accessToken;
}

async function stopServer() {
  if (server?.listening) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}

async function startServer() {
  await stopServer();
  delete require.cache[require.resolve('../app')];
  server = createServer(require('../app')).listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}/api`;
}

before(async () => {
  await connect();
  await seedAll();
  administrator = await User.findOne({ role: 'admin' });
  customer = await User.create({
    email: 'inventory-customer@example.test', fullName: 'Inventory Customer', mobileNumber: '+919876543210',
    dateOfBirth: '1990-04-20', state: 'Goa', emailVerified: true, termsAcceptedAt: new Date(),
    passwordHash: await bcrypt.hash('StockTest2!' + randomBytes(12).toString('hex'), 10),
  });
  [access, customerAccess] = await Promise.all([session(administrator), session(customer)]);
  [wine, another, other, alert] = await Promise.all(['DEMO-IW-001', 'DEMO-IW-002', 'DEMO-IW-003', 'DEMO-IW-004']
    .map((sku) => Product.findOne({ sku }).lean()));
  const stock = await Inventory.findOne({ product: wine._id });
  stock.reservedStock = 4;
  await stock.save();
  reserve = stock.reservedStock;
  await startServer();
});

after(async () => {
  try {
    await stopServer();
    if (mongoose.connection.readyState === mongoose.STATES.connected) {
      assert.equal(mongoose.connection.name, database);
      for (const Model of models) {
        const name = Model.collection.collectionName;
        assert.ok(name.endsWith(suffix));
        await mongoose.connection.dropCollection(name).catch((error) => {
          if (error.codeName !== 'NamespaceNotFound') throw error;
        });
      }
    }
  } finally {
    await mongoose.disconnect();
  }
});

async function request(path, { method = 'GET', token = access, key, body } = {}, status = 200) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  if (key !== undefined) headers['Idempotency-Key'] = key;
  if (body !== undefined && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(body);
  }
  const response = await fetch(origin + path, { method, headers, body });
  const result = await response.json();
  const allowed = Array.isArray(status) ? status : [status];
  assert.ok(allowed.includes(response.status), `${method} ${path}: returned ${response.status}, expected ${allowed.join(' or ')}. ${JSON.stringify(result)}`);
  assert.equal(result.success, response.status < 300 && response.status !== 207);
  return Array.isArray(status) ? response.status : result.data;
}

const stockOf = (product) => Inventory.findOne({ product: product._id }).lean();
const priceOf = async (product) => (await Product.findById(product._id).lean()).pricePaise;
const stockPath = (product) => `/admin/inventory/${product._id}/adjust`;
const pricePath = (product) => `/products/${product._id}/price`;
const adjustment = (adjustmentType, quantity, reason = 'Fixture stock change') => ({ adjustmentType, quantity, reason });

function mutate(path, body, { key = randomUUID(), status = 200, method = 'PATCH' } = {}) {
  return request(path, { method, key, body }, status);
}

function csv(contents, name = 'sample.csv', type = 'text/csv') {
  const form = new FormData();
  form.append('file', new Blob([contents], { type }), name);
  return form;
}

test('inventory and price management require an administrator and validate product identifiers', async () => {
  await request('/admin/inventory', { token: null }, 401);
  await request('/admin/inventory/summary', { token: customerAccess }, 403);
  await request('/admin/inventory/import/preview', { method: 'POST', body: csv('fixture'), token: customerAccess }, 403);
  await request(`/products/${wine._id}/stock`, { method: 'PATCH', body: adjustment('restock', 1), token: null }, 401);
  await request(pricePath(wine), { method: 'PATCH', body: { pricePaise: 100, reason: 'Fixture' }, token: customerAccess }, 403);
  await request(`/admin/products/${wine._id}/price-history`, { token: customerAccess }, 403);
  await request('/admin/inventory/not-an-id', {}, 400);
  await mutate(stockPath({ _id: new mongoose.Types.ObjectId() }), adjustment('restock', 1), { status: 404 });
});

test('inventory lists and filters by product, SKU, taxonomy, status and page', async () => {
  const count = await request('/admin/inventory?limit=2');
  assert.equal(count.pagination.total, 100);
  assert.equal(count.items.length, 2);
  const page = await request('/admin/inventory?limit=2&page=2');
  assert.ok(page.items.every((row) => !count.items.some(({ _id }) => _id === row._id)));
  const details = await request(`/admin/inventory/${wine._id}`);
  assert.equal(details.reservedStock, 4);
  assert.equal(details.product.sku, wine.sku);
  for (const q of [wine.sku, wine.name, details.brand.name, details.category.name]) {
    const result = await request(`/admin/inventory?${new URLSearchParams({ q, limit: '50' })}`);
    assert.ok(result.items.some((row) => row.product._id === String(wine._id)));
  }
  assert.ok((await request(`/admin/inventory?category=${details.category.slug}&brand=${details.brand._id}`)).items
    .every((entry) => entry.category._id === details.category._id && entry.brand._id === details.brand._id));
  await request('/admin/inventory?status%5B%24ne%5D=low-stock', {}, 400);
});

test('all adjustment types preserve reservations and write immutable, attributable history', async () => {
  const before = await stockOf(wine);
  const operations = [
    ['restock', 10, before.availableStock + 10], ['reduction', 3, before.availableStock + 7],
    ['damaged', 2, before.availableStock + 5], ['returned', 4, before.availableStock + 9], ['correction', 9, 9],
  ];
  let expected = before.availableStock;
  for (const [type, quantity, updated] of operations) {
    const path = type === 'restock' ? `/products/${wine._id}/stock` : stockPath(wine);
    const data = await mutate(path, adjustment(type, quantity));
    assert.equal(data.previousValue, expected);
    assert.equal(data.updatedValue, updated);
    assert.equal(data.adjustmentQuantity, updated - expected);
    assert.equal(data.administrator, String(administrator._id));
    assert.equal(data.sku, wine.sku);
    const entry = await InventoryLog.findOne({ operationId: data.operationId });
    assert.equal(entry.adjustmentType, type);
    assert.equal(entry.previousStock, expected);
    assert.equal(entry.updatedStock, updated);
    assert.equal(entry.reason, 'Fixture stock change');
    assert.ok(entry.createdAt instanceof Date);
    assert.ok(await AuditLog.exists({ operationId: data.operationId, before: expected, after: updated }));
    expected = updated;
  }
  const after = await stockOf(wine);
  assert.equal(after.availableStock, 9);
  assert.equal(after.reservedStock, reserve);
  assert.ok(after.lastRestockedAt > before.lastRestockedAt);
  const history = await request(`/admin/inventory/${wine._id}/history?limit=3`);
  assert.equal(history.pagination.total, 5);
  assert.equal(history.items.length, 3);
  const damage = await request(`/admin/inventory/history?productId=${wine._id}&adjustmentType=damaged`);
  assert.equal(damage.pagination.total, 1);
  const event = await InventoryLog.findById(damage.items[0]._id);
  event.reason = 'Attempted edit';
  await assert.rejects(event.save(), /append-only/);
});

test('rejects malformed amounts and reasons and never withdraws reserved stock', async () => {
  await request(stockPath(wine), { method: 'PATCH', body: adjustment('restock', 1) }, 400);
  for (const input of [adjustment('restock', -1), adjustment('restock', 1.5), adjustment('restock', 0),
    adjustment('returned', '1'), adjustment('unknown', 1), adjustment('damaged', 1, ' '), adjustment('restock', Number.MAX_SAFE_INTEGER + 1)]) {
    await mutate(stockPath(wine), input, { status: 400 });
  }
  await mutate(stockPath(wine), adjustment('reduction', 10), { status: 409 });
  const stock = await stockOf(wine);
  assert.equal(stock.availableStock, 9);
  assert.equal(stock.reservedStock, reserve);
});

test('concurrent operations and retries preserve stock and detect changed key reuse', async () => {
  const key = 'same-stock-key';
  const input = adjustment('restock', 3);
  const [first, retry] = await Promise.all([mutate(stockPath(wine), input, { key }), mutate(`/products/${wine._id}/stock`, {
    reason: input.reason, quantity: input.quantity, adjustmentType: input.adjustmentType,
  }, { key })]);
  assert.deepEqual(first, retry);
  await mutate(stockPath(wine), adjustment('restock', 4), { key, status: 409 });
  await mutate(stockPath(other), input, { key, status: 409 });
  await mutate(pricePath(wine), { pricePaise: 23456, reason: 'Key conflict' }, { key, status: 409 });
  assert.equal(await InventoryLog.countDocuments({ operationId: first.operationId }), 1);
  const changes = await Promise.all(Array.from({ length: 5 }, () => mutate(stockPath(wine), adjustment('restock', 2))));
  assert.deepEqual(changes.map(({ previousValue }) => previousValue).sort((a, b) => a - b), [12, 14, 16, 18, 20]);
  assert.equal((await stockOf(wine)).availableStock, 22);
  const statuses = await Promise.all(['withdrawal-one', 'withdrawal-two'].map((key) => (
    mutate(stockPath(wine), adjustment('reduction', 20), { key, status: [200, 409] })
  )));
  assert.deepEqual(statuses.sort(), [200, 409]);
  assert.equal((await stockOf(wine)).availableStock, 2);
  assert.equal((await stockOf(wine)).reservedStock, reserve);
});

test('retains a durable stock event after a failed history write and recovers it after reconnecting', async (context) => {
  const input = adjustment('restock', 5, 'Restart recovery fixture');
  const key = 'restart-stock';
  const before = await stockOf(wine);
  const fail = context.mock.method(InventoryLog.collection, 'updateOne', async () => { throw new Error('Fixture history interruption'); });
  try {
    await mutate(stockPath(wine), input, { key, status: 503 });
  } finally {
    fail.mock.restore();
  }
  const staged = await Inventory.findOne({ product: wine._id }).select('+pendingChange').lean();
  assert.equal(staged.availableStock, before.availableStock + 5);
  const id = staged.pendingChange.operationId;
  assert.equal(await InventoryLog.countDocuments({ operationId: id }), 0);
  await mongoose.disconnect();
  await connect();
  assert.deepEqual(await recoverPendingChanges(), { completed: 1, errors: 0 });
  assert.deepEqual(await recoverPendingChanges(), { completed: 0, errors: 0 });
  const replay = await mutate(stockPath(wine), input, { key });
  assert.equal(replay.operationId, String(id));
  assert.equal((await stockOf(wine)).availableStock, before.availableStock + 5);
  assert.equal(await InventoryLog.countDocuments({ operationId: id }), 1);
  assert.equal(await AuditLog.countDocuments({ operationId: id }), 1);
});

test('price history is exact, immutable and independent of existing order snapshots', async () => {
  const original = await priceOf(wine);
  const order = await Order.create({
    orderId: 'PHASE5-SNAPSHOT', customer: customer._id,
    items: [{ product: wine._id, name: wine.name, sku: wine.sku, quantity: 1, volumeMl: wine.volumeMl, unitPricePaise: original }],
    deliveryAddress: { recipientName: 'Inventory Customer', phoneNumber: '+919876543210', line1: '12 Fixture Road', city: 'Panaji', state: 'Goa', postalCode: '403001' },
    subtotalPaise: original, totalPaise: original,
  });
  for (const pricePaise of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1, '500']) {
    await mutate(pricePath(wine), { pricePaise, reason: 'Invalid price' }, { status: 400 });
  }
  await mutate(`/products/${wine._id}`, { pricePaise: 500 }, { status: 400 });
  await mutate(`/products/${wine._id}`, { availableStock: 500 }, { status: 400 });
  const updated = await mutate(pricePath(wine), { pricePaise: original + 100, reason: 'Price adjustment' });
  assert.equal(updated.previousValue, original);
  const prices = await Promise.all([70101, 70202, 70303].map((pricePaise) => mutate(pricePath(wine), { pricePaise, reason: 'Parallel pricing' })));
  const chain = new Map(prices.map(({ previousValue, updatedValue }) => [previousValue, updatedValue]));
  let price = original + 100;
  for (let index = 0; index < prices.length; index++) {
    assert.ok(chain.has(price));
    price = chain.get(price);
  }
  assert.equal(await priceOf(wine), price);
  const history = await request(`/admin/products/${wine._id}/price-history`);
  assert.equal(history.pagination.total, 4);
  assert.ok(history.items.some((entry) => entry.previousPricePaise === original && entry.reason === 'Price adjustment'));
  assert.equal((await Order.findById(order._id)).items[0].unitPricePaise, original);
});

test('price audit failures recover without charging a second change', async (context) => {
  const input = { pricePaise: 91123, reason: 'Price audit recovery' };
  const key = 'recover-price';
  const fail = context.mock.method(AuditLog.collection, 'updateOne', async () => { throw new Error('Fixture audit interruption'); });
  try {
    await mutate(pricePath(wine), input, { key, status: 503 });
  } finally {
    fail.mock.restore();
  }
  assert.equal(await priceOf(wine), input.pricePaise);
  assert.deepEqual(await recoverPendingChanges(), { completed: 1, errors: 0 });
  const replay = await mutate(pricePath(wine), input, { key });
  assert.equal(replay.updatedValue, input.pricePaise);
  assert.notEqual(replay.previousValue, input.pricePaise);
  assert.equal(await AuditLog.countDocuments({ operationId: replay.operationId, action: 'product.price' }), 1);
});

test('bulk inventory validates every SKU, reports row errors and replays completed requests', async () => {
  await startServer();
  const route = '/admin/inventory/bulk-adjust';
  const rows = [{ sku: another.sku, ...adjustment('restock', 3) }, { sku: other.sku, ...adjustment('restock', 7) }];
  const startingStock = (await stockOf(another)).availableStock;
  for (const invalid of [[rows[0], { ...rows[1], sku: 'MISSING-SKU' }], [rows[0], rows[0]]]) {
    const result = await mutate(route, { rows: invalid }, { method: 'POST', status: 422 });
    assert.equal(result.rows[1].status, 'invalid');
    assert.equal((await stockOf(another)).availableStock, startingStock);
  }
  const key = 'json-bulk-inventory';
  const result = await mutate(route, { rows }, { key, method: 'POST' });
  assert.equal(result.succeeded, 2);
  assert.equal(result.status, 'completed');
  assert.deepEqual(await mutate(route, { rows }, { key, method: 'POST' }), result);
  assert.equal((await stockOf(another)).availableStock, startingStock + 3);
  assert.equal(await InventoryLog.countDocuments({ batchOperationId: result.operationId }), 2);
  assert.ok(await AuditLog.exists({ operationId: result.operationId, action: 'inventory.bulk-adjust' }));
  await mutate(route, { rows: rows.slice().reverse() }, { key, method: 'POST', status: 409 });
});

test('partial bulk failures identify each row and a retry completes without repeating applied rows', async (context) => {
  const input = { rows: [{ sku: another.sku, ...adjustment('restock', 2) }, { sku: other.sku, ...adjustment('returned', 4) }] };
  const before = await Promise.all([stockOf(another), stockOf(other)]);
  const update = InventoryLog.collection.updateOne.bind(InventoryLog.collection);
  const fail = context.mock.method(InventoryLog.collection, 'updateOne', async (...args) => {
    if (args[1].$setOnInsert.sku === another.sku) throw new Error('Fixture row interruption');
    return update(...args);
  });
  const settings = { key: 'retryable-batch', method: 'POST' };
  let batchId;
  try {
    const partial = await mutate('/admin/inventory/bulk-adjust', input, { ...settings, status: 207 });
    assert.deepEqual(partial.rows.map(({ status }) => status), ['retryable', 'applied']);
    assert.equal(partial.retryable, 1);
    batchId = partial.operationId;
  } finally {
    fail.mock.restore();
  }
  await recoverPendingChanges();
  await recoverBatches();
  assert.ok(await AuditLog.exists({ operationId: batchId, action: 'inventory.bulk-adjust' }));
  const completed = await mutate('/admin/inventory/bulk-adjust', input, settings);
  assert.equal(completed.operationId, batchId);
  assert.equal(completed.succeeded, 2);
  assert.equal((await stockOf(another)).availableStock, before[0].availableStock + 2);
  assert.equal((await stockOf(other)).availableStock, before[1].availableStock + 4);
});

test('CSV preview and import handle quoted fields, file limits and invalid records', async () => {
  const header = 'SKU,Adjustment type,Quantity,Reason\r\n';
  const data = `${header}${another.sku},restock,2,"Fixture, with comma"\r\n${other.sku},returned,3,Fixture\r\n`;
  const previewPath = '/admin/inventory/import/preview';
  const before = await stockOf(another);
  const preview = await request(previewPath, { method: 'POST', body: csv(data) });
  assert.ok(preview.valid);
  assert.equal(preview.rows[0].updatedValue, before.availableStock + 2);
  assert.equal((await stockOf(another)).availableStock, before.availableStock);
  const unknown = await request(previewPath, { method: 'POST', body: csv(`${header}UNKNOWN-SKU,restock,1,Fixture`) }, 422);
  assert.equal(unknown.rows[0].status, 'invalid');
  for (const contents of [`${header}${another.sku},restock,1,"unclosed`,
    `${header}${another.sku},restock,1`, `${header}${another.sku},restock,1.5,Fixture`,
    header + `${another.sku},restock,1,Fixture\n`.repeat(101), 'SKU,SKU,Quantity,Reason\n']) {
    await request(previewPath, { method: 'POST', body: csv(contents) }, 400);
  }
  await request(previewPath, { method: 'POST', body: csv(data, 'image.png', 'image/png') }, 400);
  await request(previewPath, { method: 'POST', body: csv(Buffer.alloc(256 * 1024 + 2, 'A')) }, 413);
  const settings = { method: 'POST', key: 'fixture-import' };
  const imported = await mutate('/admin/inventory/import', csv(data), settings);
  assert.equal(imported.succeeded, 2);
  assert.deepEqual(await mutate('/admin/inventory/import', csv(data), settings), imported);
  assert.ok(await AuditLog.exists({ operationId: imported.operationId, action: 'inventory.import' }));
  assert.ok(await InventoryLog.exists({ batchOperationId: imported.operationId, reason: 'Fixture, with comma' }));
});

test('bulk pricing accepts JSON and CSV, reports validation failures and audits all successful rows', async () => {
  const path = '/admin/products/bulk-price';
  const before = await priceOf(another);
  const rows = [
    { sku: another.sku, pricePaise: 55111, reason: 'Bulk price fixture' },
    { sku: other.sku, pricePaise: 55222, reason: 'Bulk price fixture' },
  ];
  await mutate(path, { rows: [rows[0], { ...rows[1], sku: 'UNKNOWN-SKU' }] }, { status: 422 });
  assert.equal(await priceOf(another), before);
  const key = 'json-bulk-price';
  const json = await mutate(path, { rows }, { key });
  assert.deepEqual(await mutate(path, { rows }, { key }), json);
  assert.equal(json.succeeded, 2);
  assert.equal(await priceOf(another), 55111);
  assert.equal(await AuditLog.countDocuments({ batchOperationId: json.operationId, action: 'product.price' }), 2);
  const result = await mutate(path, csv(`SKU,PricePaise,Reason\n${another.sku},56111,CSV pricing fixture`));
  assert.equal(result.succeeded, 1);
  assert.ok(await AuditLog.exists({ operationId: result.operationId, action: 'product.bulk-price' }));
  assert.equal(await priceOf(another), 56111);
});

test('stock monitoring creates, deduplicates, updates and resolves administrator alerts', async () => {
  const stop = startStockAlertJob();
  await stop();
  const filter = { user: administrator._id, stockAlertProduct: alert._id };
  assert.equal(await Notification.countDocuments(filter), 0);
  await mutate(`/admin/inventory/${alert._id}/threshold`, { lowStockThreshold: 5, reason: 'Threshold fixture' }, { status: 409 });
  const threshold = await mutate(`/admin/inventory/${alert._id}/threshold`, { lowStockThreshold: 6, reason: 'Threshold fixture' });
  assert.ok(await AuditLog.exists({ operationId: threshold.operationId, action: 'inventory.threshold', after: 6 }));
  await mutate(stockPath(alert), adjustment('correction', 6));
  const low = await request(`/admin/inventory/low-stock?q=${alert.sku}`);
  assert.equal(low.items[0].status, 'low-stock');
  await Promise.all([runStockAlerts(), runStockAlerts()]);
  const first = await Notification.findOne(filter).lean();
  assert.equal(first.stockStatus, 'low-stock');
  assert.equal(first.resolvedAt, null);
  await runStockAlerts();
  assert.equal(await Notification.countDocuments(filter), 1);
  assert.deepEqual((await Notification.findOne(filter)).updatedAt, first.updatedAt);
  await mutate(stockPath(alert), adjustment('damaged', 6));
  assert.equal((await request(`/admin/inventory/out-of-stock?q=${alert.sku}`)).items[0].status, 'out-of-stock');
  assert.equal((await request(`/admin/inventory/low-stock?q=${alert.sku}`)).items.length, 0);
  await runStockAlerts();
  const zero = await Notification.findOne(filter);
  assert.equal(String(zero._id), String(first._id));
  assert.equal(zero.stockStatus, 'out-of-stock');
  await mutate(stockPath(alert), adjustment('restock', 7));
  await runStockAlerts();
  const restored = await Notification.findOne(filter);
  assert.equal(restored.stockStatus, 'in-stock');
  assert.ok(restored.resolvedAt instanceof Date);
  assert.equal(await Notification.countDocuments(filter), 1);
  assert.equal(await Notification.countDocuments({ user: customer._id, type: 'inventory' }), 0);
});

test('dashboard totals are precise and public catalog reflects current price, stock and active status', async () => {
  const max = Number.MAX_SAFE_INTEGER;
  await mutate(pricePath(other), { pricePaise: max, reason: 'Exact arithmetic fixture' });
  await mutate(stockPath(other), adjustment('correction', max));
  await mutate(stockPath(other), adjustment('restock', 1), { status: 409 });
  const stocks = await Inventory.find().populate('product', 'pricePaise').lean();
  const value = stocks.reduce((sum, stock) => sum + (BigInt(stock.availableStock) + BigInt(stock.reservedStock)) * BigInt(stock.product.pricePaise), 0n);
  const total = stocks.reduce((sum, stock) => sum + BigInt(stock.availableStock) + BigInt(stock.reservedStock), 0n);
  const dashboard = await request('/admin/inventory/summary');
  assert.equal(dashboard.totalProducts, 100);
  assert.equal(dashboard.activeProducts, await Product.countDocuments({ isActive: true }));
  assert.equal(dashboard.totalStockUnits, total.toString());
  assert.equal(dashboard.totalReservedUnits, reserve);
  assert.equal(dashboard.inventoryValuePaise, value.toString());
  assert.equal(dashboard.inStockProducts + dashboard.lowStockProducts + dashboard.outOfStockProducts, 100);
  assert.equal(dashboard.categoryDistribution.length, 5);
  assert.equal(dashboard.recentAdjustments.length, 5);
  assert.equal(dashboard.recentPriceChanges.length, 5);

  const q = `/products?maxPricePaise=${max}&sort=price-desc&limit=1&inStock=true`;
  const browse = await request(q, { token: null });
  assert.equal(browse.items[0].sku, other.sku);
  assert.equal(browse.items[0].pricePaise, max);
  assert.equal(browse.items[0].stock.status, 'in-stock');
  await mutate(stockPath(other), adjustment('correction', 0));
  const hiddenByFilter = await request(q, { token: null });
  assert.notEqual(hiddenByFilter.items[0].sku, other.sku);
  assert.equal((await request(`/products/${other._id}`, { token: null })).stock.status, 'out-of-stock');
  await request(`/products/${other._id}`, { method: 'DELETE' });
  await mutate(stockPath(other), adjustment('restock', 1));
  await request(`/products/${other._id}`, { token: null }, 404);
  assert.equal((await request(`/admin/inventory/${other._id}`)).availableStock, 1);
  assert.ok(await ManagementOperation.countDocuments({ state: 'succeeded' }) > 25);
});

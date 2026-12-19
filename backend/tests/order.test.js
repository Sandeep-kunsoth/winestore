const assert = require('node:assert/strict');
const { test } = require('node:test');
const mongoose = require('mongoose');
const fixture = require('./customerFixtures')();
const { request, address, randomKey } = fixture;
const { Cart, Product, Inventory, InventoryLog, StateRegulation, Order, Payment, Notification, ManagementOperation } = fixture.models;
const { recoverDemoOrders } = require('../services/orderService');
const { recoverPendingChanges } = require('../services/managementOperationService');

let destination;
let otherDestination;
let product;
let paid;

function add(line = product, quantity = 1, options = {}) {
  return request('/cart/items', { method: 'POST', body: { productId: String(line._id), quantity }, ...options }, 201);
}

function checkout(paymentOutcome, { key = randomKey(), addressId = destination._id, status = 201, ...options } = {}) {
  return request('/orders/demo', { method: 'POST', key, body: { addressId, paymentOutcome }, ...options }, status);
}

function cancel(order, { key = randomKey(), status = 200, ...options } = {}) {
  return request(`/orders/${order._id}/cancel`, { method: 'POST', key, body: { reason: 'Fictional cancellation reason.' }, ...options }, status);
}

function stock(item = product) {
  return Inventory.findOne({ product: item._id }).lean();
}

test('sandbox checkout gates account, region, ownership, synthetic fixtures and environment', async () => {
  product = await Product.findOne({ sku: 'DEMO-IW-001' });
  const postAddress = (body, access) => request('/addresses', { method: 'POST', body, access }, 201);
  destination = await postAddress(address());
  otherDestination = await postAddress(address(), fixture.otherLogin.access);
  await request('/orders', { access: null }, 401);
  await checkout('success', { access: null, status: 401 });
  await checkout('success', { access: fixture.adminLogin.access, status: 403 });
  await add();
  const preview = () => request('/orders/demo/preview', { method: 'POST', body: { addressId: destination._id } });
  const result = await preview();
  assert.equal(result.demonstration, true);
  assert.equal(result.deliveryAddress.postalCode, '000000');
  assert.notEqual(result.deliveryAddress.line1, destination.line1);
  assert.equal(result.totalPaise, product.pricePaise);
  assert.equal(result.educationalNotice, false);
  await checkout('success', { addressId: otherDestination._id, status: 404 });
  const realRegion = await postAddress(address({ state: 'Goa' }));
  const demoPreview = await request('/orders/demo/preview', { method: 'POST', body: { addressId: realRegion._id } });
  assert.equal(demoPreview.educationalNotice, true);
  await request('/orders/demo', { method: 'POST', body: { addressId: destination._id, paymentOutcome: 'success' } }, 400);
  await request('/orders/demo', { method: 'POST', key: randomKey(), body: {
    addressId: destination._id, paymentOutcome: 'success', cardNumber: 'fixture',
  } }, 400);
  await StateRegulation.updateOne({ _id: fixture.rule._id }, { $set: { verified: false } });
  try {
    const flagged = await request('/orders/demo/preview', { method: 'POST', body: { addressId: destination._id } });
    assert.equal(flagged.educationalNotice, true);
  } finally {
    await StateRegulation.updateOne({ _id: fixture.rule._id }, { $set: { verified: true } });
  }
  process.env.NODE_ENV = 'production';
  try {
    await checkout('success', { status: 403 });
  } finally {
    process.env.NODE_ENV = 'test';
  }
  product.name = 'Changed Fixture Name';
  await product.save();
  const renamedPreview = await request('/orders/demo/preview', { method: 'POST', body: { addressId: destination._id } });
  assert.equal(renamedPreview.demonstration, true);
  const original = require('../data/legacy/indian-wines.json').find(({ sku }) => sku === product.sku);
  product.name = original.name;
  await product.save();
  assert.equal(await Order.countDocuments(), 0);
});

test('successful checkout is idempotent and stores exact immutable demo snapshots and payment', async () => {
  const before = await stock();
  const key = randomKey();
  const [first, replay] = await Promise.all([checkout('success', { key }), checkout('success', { key })]);
  paid = first;
  assert.equal(first._id, replay._id);
  assert.equal(first.mode, 'simulated');
  assert.equal(first.status, 'confirmed');
  assert.equal(first.paymentStatus, 'paid');
  assert.equal(first.totalPaise, product.pricePaise);
  assert.match(first.orderId, /^DEMO-/);
  assert.equal(await Order.countDocuments(), 1);
  assert.equal(await Payment.countDocuments({ order: first._id }), 1);
  assert.equal((await stock()).availableStock, before.availableStock - 1);
  assert.equal((await stock()).reservedStock, before.reservedStock + 1);
  const event = await InventoryLog.findOne({ order: first._id, adjustmentType: 'demo-reserve' }).lean();
  assert.equal(event.customer.toString(), String(fixture.customer._id));
  assert.equal(event.adjustmentQuantity, -1);
  assert.equal(event.updatedReservedStock, before.reservedStock + 1);
  assert.equal((await request('/cart')).itemCount, 0);
  await checkout('pending', { key, status: 409 });
  const pay = await request(`/payments/${first._id}`);
  assert.equal(pay.events[0].type, 'simulated-success');
  assert.equal(pay.demonstration, true);
  const posted = await request(`/products/${product._id}/reviews`, { method: 'POST', body: { rating: 5, comment: 'Fictional purchase review.' } }, 201);
  assert.equal(posted.verifiedDemoOrder, true);
  product.pricePaise += 101;
  await product.save();
  await request(`/addresses/${destination._id}`, { method: 'PATCH', body: { line1: 'Different fixture address' } });
  const invoice = await request(`/orders/${first._id}/invoice`);
  assert.match(invoice.notice, /Invalid for commercial/);
  assert.equal(invoice.totalPaise, first.totalPaise);
  assert.equal(invoice.deliveryAddress.line1, first.deliveryAddress.line1);
  assert.equal(invoice.items[0].unitPricePaise, first.items[0].unitPricePaise);
  const snapshot = await Order.findById(first._id);
  snapshot.items[0].name = 'Attempted snapshot edit';
  await assert.rejects(snapshot.save(), /immutable/);
});

test('orders, tracking, invoice, payment, cancellation and dashboard cannot expose another account', async () => {
  const access = fixture.otherLogin.access;
  for (const path of [`/orders/${paid._id}`, `/orders/${paid._id}/tracking`, `/orders/${paid._id}/invoice`, `/payments/${paid._id}`]) {
    await request(path, { access }, 404);
  }
  await cancel(paid, { access, status: 404 });
  assert.equal((await request('/orders', { access })).pagination.total, 0);
  const dashboard = await request('/users/dashboard');
  assert.equal(dashboard.recentOrders[0]._id, paid._id);
  assert.equal(dashboard.orderStatusSummary.confirmed, 1);
  assert.deepEqual((await request('/users/dashboard', { access })).recentOrders, []);
  const tracking = await request(`/orders/${paid._id}/tracking`);
  assert.deepEqual(tracking.statusHistory.map(({ status }) => status), ['pending', 'confirmed']);
});

test('cancelling a paid order is idempotent, returns stock once and records a simulated refund', async () => {
  const before = await stock();
  const key = randomKey();
  const [first, replay] = await Promise.all([cancel(paid, { key }), cancel(paid, { key })]);
  assert.equal(first._id, replay._id);
  assert.equal(first.status, 'cancelled');
  assert.equal(first.paymentStatus, 'refunded');
  assert.equal(first.statusHistory.filter(({ status }) => status === 'cancelled').length, 1);
  assert.equal((await stock()).availableStock, before.availableStock + 1);
  assert.equal((await stock()).reservedStock, before.reservedStock - 1);
  const pay = await request(`/payments/${paid._id}`);
  assert.equal(pay.events.at(-1).type, 'simulated-refund');
  assert.equal(pay.refunds[0].amountPaise, paid.totalPaise);
  assert.equal(pay.refunds.length, 1);
  await cancel(paid, { status: 409 });
});

test('failed payments preserve the cart and pending payments reserve stock until they are voided', async () => {
  await add();
  const before = await stock();
  const failed = await checkout('failure');
  assert.equal(failed.paymentStatus, 'failed');
  assert.equal(failed.status, 'cancelled');
  assert.equal((await request(`/payments/${failed._id}`)).events[0].type, 'simulated-failure');
  assert.deepEqual(await stock(), before);
  assert.equal((await request('/cart')).itemCount, 1);
  const pending = await checkout('pending');
  assert.equal(pending.status, 'pending');
  assert.equal((await stock()).reservedStock, before.reservedStock + 1);
  const voided = await cancel(pending);
  assert.equal(voided.paymentStatus, 'voided');
  const pay = await request(`/payments/${pending._id}`);
  assert.deepEqual(pay.events.map(({ type }) => type), ['simulated-pending', 'simulated-void']);
  assert.equal(pay.refunds.length, 0);
  assert.equal((await stock()).availableStock, before.availableStock);
  assert.equal((await stock()).reservedStock, before.reservedStock);
});

test('durable creation and cancellation recover from interrupted payment writes', async (context) => {
  await add();
  const before = await stock();
  const key = randomKey();
  const failedPayment = context.mock.method(Payment.prototype, 'save', async () => { throw new Error('Fictional payment write failure'); });
  try {
    await checkout('success', { key, status: 503 });
  } finally {
    failedPayment.mock.restore();
  }
  const operation = await ManagementOperation.findOne({ customer: fixture.customer._id, orderAction: 'create', state: 'pending' });
  assert.ok(operation);
  await request(`/orders/${operation._id}`, {}, 404);
  assert.equal((await stock()).reservedStock, before.reservedStock + 1);
  await mongoose.disconnect();
  await fixture.connect();
  await recoverPendingChanges();
  await recoverDemoOrders();
  const created = await checkout('success', { key });
  assert.equal(created._id, String(operation._id));
  assert.equal(await InventoryLog.countDocuments({ order: created._id, adjustmentType: 'demo-reserve' }), 1);

  const cancelKey = randomKey();
  const failedRefund = context.mock.method(Payment.collection, 'updateOne', async () => { throw new Error('Fictional refund write failure'); });
  try {
    await cancel(created, { key: cancelKey, status: 503 });
  } finally {
    failedRefund.mock.restore();
  }
  assert.equal((await stock()).reservedStock, before.reservedStock);
  await recoverDemoOrders();
  const cancelled = await cancel(created, { key: cancelKey });
  assert.equal(cancelled.paymentStatus, 'refunded');
  assert.equal(await InventoryLog.countDocuments({ order: created._id, adjustmentType: 'demo-release' }), 1);
  assert.equal(await Notification.countDocuments({ user: fixture.customer._id, eventKey: `demo-order:${created._id}` }), 1);
  assert.equal((await request(`/payments/${created._id}`)).refunds.length, 1);
});

test('a later stock conflict compensates earlier lines without creating a payment or going negative', async (context) => {
  const second = await Product.findOne({ sku: 'DEMO-IW-002' });
  await add();
  await add(second);
  const before = await stock();
  const beforeCount = await Order.countDocuments();
  const lookup = Inventory.collection.findOne.bind(Inventory.collection);
  let changed = false;
  const remove = context.mock.method(Inventory.collection, 'findOne', async (filter, ...args) => {
    if (!changed && filter.product?.equals(second._id)) {
      changed = true;
      await Inventory.collection.updateOne({ product: second._id }, { $set: { availableStock: 0 }, $inc: { __v: 1 } });
    }
    return lookup(filter, ...args);
  });
  const key = randomKey();
  try {
    await checkout('success', { key, status: 409 });
  } finally {
    remove.mock.restore();
  }
  await checkout('success', { key, status: 409 });
  const operation = await ManagementOperation.findOne({ customer: fixture.customer._id, key: `customer:${fixture.customer._id}:request:${key}` });
  assert.ok(operation);
  assert.equal(operation.state, 'rejected');
  assert.equal(await Order.countDocuments(), beforeCount);
  assert.equal(await Payment.countDocuments({ order: operation._id }), 0);
  assert.equal((await stock()).availableStock, before.availableStock);
  assert.equal((await stock()).reservedStock, before.reservedStock);
  assert.equal((await stock(second)).availableStock, 0);
  assert.equal(await InventoryLog.countDocuments({ order: operation._id }), 2);
  assert.equal((await Cart.findOne({ customer: fixture.customer._id }).select('+checkoutOperation')).checkoutOperation, undefined);
});

test('separate customers racing for one demo unit cannot oversell inventory', async () => {
  const item = await Product.findOne({ sku: 'DEMO-NA-001' });
  const initial = await Inventory.findOne({ product: item._id });
  initial.availableStock = 1;
  await initial.save();
  await request('/cart', { method: 'DELETE' });
  await Promise.all([add(item), add(item, 1, { access: fixture.otherLogin.access })]);
  const outcomes = await Promise.all([
    checkout('success', { status: [201, 409], details: true }),
    checkout('success', { addressId: otherDestination._id, access: fixture.otherLogin.access, status: [201, 409], details: true }),
  ]);
  assert.deepEqual(outcomes.map(({ status }) => status).sort(), [201, 409]);
  const won = outcomes.findIndex(({ status }) => status === 201);
  const after = await stock(item);
  assert.equal(after.availableStock, 0);
  assert.equal(after.reservedStock, 1);
  await cancel(outcomes[won].data, { access: won === 0 ? fixture.login.access : fixture.otherLogin.access });
  assert.equal((await stock(item)).availableStock, 1);
  assert.equal((await stock(item)).reservedStock, 0);
});

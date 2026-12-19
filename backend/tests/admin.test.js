const assert = require('node:assert/strict');
const { before, after, test } = require('node:test');
const { mkdtemp, readdir, unlink, rmdir } = require('node:fs/promises');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const sharp = require('sharp');
const { parse } = require('csv-parse/sync');
const fixture = require('./customerFixtures')();
const { request, randomKey } = fixture;
const { AuditLog, Inventory, InventoryLog, Notification, Order, Payment, Product, Review, Settings, StateRegulation, User } = fixture.models;
const { isEligible } = require('../services/ageVerificationService');
const { recoverDemoOrders } = require('../services/orderService');
const { recoverCustomerAccess } = require('../services/customerAccessService');

let bannerDirectory;
let mailDirectory;
let address;
let product;

before(async () => {
  bannerDirectory = await mkdtemp(join(tmpdir(), 'winestore-admin-banners-'));
  mailDirectory = await mkdtemp(join(tmpdir(), 'winestore-admin-mail-'));
  process.env.TEST_BANNER_UPLOAD_DIRECTORY = bannerDirectory;
  process.env.DEV_MAIL_DIRECTORY = mailDirectory;
  delete process.env.SMTP_HOST;
});

after(async () => {
  for (const directory of [bannerDirectory, mailDirectory].filter(Boolean)) {
    for (const file of await readdir(directory)) await unlink(join(directory, file));
    await rmdir(directory);
  }
});

function admin(path, options = {}, status = 200) {
  return request(path.startsWith('/admin') ? path : `/admin${path}`, { access: fixture.adminLogin.access, ...options }, status);
}

function action(path, body, { method = 'PATCH', key = randomKey(), status = 200 } = {}) {
  return admin(path, { method, body, key }, status);
}

async function demo(paymentOutcome = 'success', quantity = 1) {
  address ??= await request('/addresses', { method: 'POST', body: fixture.address() }, 201);
  product ??= await Product.findOne({ sku: 'DEMO-IW-001' });
  await request('/cart/items', { method: 'POST', body: { productId: String(product._id), quantity } }, 201);
  return request('/orders/demo', { method: 'POST', key: randomKey(), body: { addressId: address._id, paymentOutcome } }, 201);
}

async function payFor(order) {
  return Payment.findOne({ order: order._id }).lean();
}

async function csv(path) {
  const result = await fetch(fixture.url(`/api/admin${path}`), { headers: { Authorization: `Bearer ${fixture.adminLogin.access}` } });
  assert.equal(result.status, 200);
  assert.match(result.headers.get('Content-Type'), /text\/csv/);
  assert.match(result.headers.get('Content-Disposition'), /^attachment/);
  return parse(await result.text(), { columns: true });
}

test('administrator role protects operational routes and the dashboard reads inventory and empty demo data', async () => {
  for (const path of ['/dashboard', '/orders', '/payments', '/users', '/reviews', '/banners', '/analytics/revenue', '/support/tickets', '/settings', '/regulations', '/auditlogs']) {
    await admin(path, { access: null }, 401);
    await admin(path, { access: fixture.login.access }, 403);
  }
  const data = await admin('/dashboard');
  assert.equal(data.products.total, 100);
  assert.equal(data.products.active + data.products.inactive, data.products.total);
  assert.deepEqual(data.catalog, { categories: 5, subcategories: 20, brands: 22 });
  assert.equal(data.customers.total, 2);
  assert.equal(data.customers.newRegistrations, 2);
  assert.equal(data.inventory.availableUnits, 2561);
  assert.equal(data.orders.total, 0);
  assert.equal(data.simulatedFinances.simulatedRevenuePaise, '0');
  assert.equal(data.simulatedFinances.simulatedRefundsPaise, '0');
  const overview = await admin('/analytics/overview?period=custom&from=2001-01-01&to=2001-01-07');
  assert.deepEqual(overview.orders.series, []);
  assert.deepEqual(overview.revenue.series, []);
  assert.equal(overview.revenue.simulatedNetPaise, '0');
  assert.equal(overview.customers.registrations, 0);
  assert.equal(overview.range.timezone, 'UTC');
});

test('customer query, block, unblock, revocation and protections preserve credentials and roles', async () => {
  const id = String(fixture.customer._id);
  const listing = await admin(`/users?q=${encodeURIComponent(fixture.customer.email)}&status=active&sort=oldest`);
  assert.equal(listing.items.length, 1);
  assert.equal(listing.items[0]._id, id);
  assert.equal((await admin('/users?from=2001-01-01&to=2001-01-03')).pagination.total, 0);
  const person = await admin(`/users/${id}`);
  for (const field of ['passwordHash', 'refreshSessions', 'passwordReset', 'emailVerification', 'dateOfBirth']) assert.ok(!Object.hasOwn(person, field));
  await admin(`/users/${fixture.admin._id}`, {}, 404);
  await action(`/users/${fixture.admin._id}/block`, { reason: 'Fixture attempt' }, { status: 403 });
  await action(`/users/${id}/block`, { reason: 'Fixture block', role: 'admin' }, { status: 400 });
  const blockKey = randomKey();
  const blocked = await action(`/users/${id}/block`, { reason: 'Fixture block' }, { key: blockKey });
  assert.equal(blocked.status, 'blocked');
  await request('/users/profile', {}, 401);
  await request('/auth/login', { method: 'POST', access: null, body: { email: fixture.customer.email, password: fixture.password }, headers: { Origin: process.env.FRONTEND_URL, 'X-CSRF-Protection': '1' } }, 403);
  assert.equal((await User.findById(id).select('+refreshSessions')).refreshSessions.length, 0);
  assert.equal((await action(`/users/${id}/unblock`, { reason: 'Fixture unblock' })).status, 'active');
  assert.equal((await action(`/users/${id}/block`, { reason: 'Fixture block' }, { key: blockKey })).status, 'active');
  await request('/users/profile', {}, 401);
  fixture.login = await fixture.session(fixture.customer);
  assert.equal((await request('/users/profile')).email, fixture.customer.email);
  assert.equal((await admin(`/users/${id}/orders`)).pagination.total, 0);
  assert.equal((await admin(`/users/${id}/reviews`)).pagination.total, 0);
  assert.equal((await admin(`/users/${id}/support`)).pagination.total, 0);
  assert.equal((await AuditLog.findOne({ action: 'customer.block' })).reason, 'Fixture block');
});

test('simulated order transitions are idempotent and demo completion consumes the reserved units once', async () => {
  const order = await demo('success', 2);
  const payment = await payFor(order);
  const stock = () => Inventory.findOne({ product: product._id }).lean();
  const before = await stock();
  assert.equal((await admin(`/orders?orderId=${order.orderId}&customer=${fixture.customer._id}&status=confirmed&paymentStatus=paid`)).pagination.total, 1);
  assert.equal((await admin(`/users/${fixture.customer._id}/orders`)).pagination.total, 1);
  await action(`/orders/${order._id}/status`, { status: 'delivered' }, { status: 409 });
  const key = randomKey();
  const [a, b] = await Promise.all([1, 2].map(() => action(`/orders/${order._id}/status`, { status: 'processing' }, { key })));
  assert.equal(a._id, b._id);
  assert.equal(a.status, 'processing');
  await action(`/orders/${order._id}/status`, { status: 'shipped' }, { key, status: 409 });
  await action(`/orders/${order._id}/status`, { status: 'shipped' });
  const completed = await action(`/orders/${order._id}/status`, { status: 'delivered' });
  assert.equal(completed.status, 'delivered');
  assert.deepEqual(completed.items, order.items);
  assert.deepEqual(completed.deliveryAddress, order.deliveryAddress);
  assert.deepEqual(completed.statusHistory.map(({ status }) => status), ['pending', 'confirmed', 'processing', 'shipped', 'delivered']);
  assert.equal((await stock()).reservedStock, before.reservedStock - 2);
  assert.equal((await stock()).availableStock, before.availableStock);
  assert.equal(await InventoryLog.countDocuments({ order: order._id, adjustmentType: 'demo-complete' }), 1);
  await action(`/orders/${order._id}/cancel`, { reason: 'Fixture invalid' }, { method: 'POST', status: 409 });
  assert.equal((await admin('/orders/summary')).completed, 1);
  assert.equal((await admin(`/payments/${payment._id}`)).demonstration, true);
});

test('partial refunds stay within the payment and cancellation refunds only the remainder', async () => {
  const order = await demo();
  const payment = await payFor(order);
  const stockBefore = await Inventory.findOne({ product: product._id });
  const refundPath = `/payments/${payment._id}/refund`;
  const post = { method: 'POST' };
  await action(refundPath, { amountPaise: 1, reason: 'Fixture', cvv: 'fixture' }, { ...post, status: 400 });
  await action(refundPath, { amountPaise: order.totalPaise + 1, reason: 'Fixture excessive refund' }, { ...post, status: 409 });
  const key = randomKey();
  const body = { amountPaise: 123, reason: 'Fixture partial demonstration refund' };
  const [first, replay] = await Promise.all([action(refundPath, body, { ...post, key }), action(refundPath, body, { ...post, key })]);
  assert.equal(first.status, 'partially_refunded');
  assert.equal(replay.refunds.length, 1);
  await action(refundPath, { ...body, amountPaise: 124 }, { ...post, key, status: 409 });
  const cancelled = await action(`/orders/${order._id}/cancel`, { reason: 'Fixture cancellation' }, post);
  assert.equal(cancelled.paymentStatus, 'refunded');
  assert.equal(cancelled.status, 'cancelled');
  assert.deepEqual((await payFor(order)).refunds.map(({ amountPaise }) => amountPaise), [123, order.totalPaise - 123]);
  assert.equal((await Inventory.findOne({ product: product._id })).reservedStock, stockBefore.reservedStock - 1);
  assert.equal(await AuditLog.countDocuments({ targetId: payment._id, action: 'payment.refund' }), 1);
});

test('pending payment void uses cancellation, releases stock and prevents duplicate events', async () => {
  const order = await demo('pending');
  const payment = await payFor(order);
  assert.equal((await admin(`/payments?order=${order._id}&status=pending`)).pagination.total, 1);
  await action(`/orders/${order._id}/status`, { status: 'processing' }, { status: 409 });
  const key = randomKey();
  const args = { method: 'POST', key };
  const body = { reason: 'Fixture pending void' };
  const route = `/payments/${payment._id}/void`;
  assert.equal((await action(route, body, args)).status, 'voided');
  assert.equal((await action(route, body, args)).events.length, 2);
  assert.equal((await Order.findById(order._id)).status, 'cancelled');
  assert.equal(await InventoryLog.countDocuments({ order: order._id, adjustmentType: 'demo-release' }), 1);
  assert.equal(await AuditLog.countDocuments({ targetId: payment._id, action: 'payment.void' }), 1);
});

test('refund journal recovers after the payment write and before the administrator audit', async (context) => {
  const order = await demo();
  const payment = await payFor(order);
  const update = AuditLog.collection.updateOne.bind(AuditLog.collection);
  const mock = context.mock.method(AuditLog.collection, 'updateOne', async (...args) => {
    if (args[1].$setOnInsert.action === 'payment.refund') throw new Error('Fixture audit failure');
    return update(...args);
  });
  const body = { amountPaise: 500, reason: 'Fixture durable refund' };
  const args = { method: 'POST', key: randomKey() };
  try {
    await action(`/payments/${payment._id}/refund`, body, { ...args, status: 503 });
  } finally {
    mock.mock.restore();
  }
  assert.equal((await payFor(order)).refunds.length, 1);
  await recoverDemoOrders();
  const result = await action(`/payments/${payment._id}/refund`, body, args);
  assert.equal(result.refunds.length, 1);
  assert.equal(await AuditLog.countDocuments({ targetId: payment._id, action: 'payment.refund' }), 1);
  assert.equal((await Order.findById(order._id).select('+workflow')).workflow, 'ready');
});

test('review moderation updates public ratings and preserves customer content', async () => {
  await fixture.restartServer();
  await action('/settings', { featureFlags: { reviewModerationRequired: true } });
  const review = await request(`/products/${product._id}/reviews`, { method: 'POST', body: { rating: 5, title: 'Fixture rating', comment: 'Fictional original comment' } }, 201);
  assert.equal(review.moderationStatus, 'pending');
  assert.equal((await admin('/reviews/summary')).pending, 1);
  assert.equal((await admin('/reviews?status=pending&rating=5')).items[0]._id, review._id);
  assert.equal((await request(`/products/${product._id}`)).reviewCount, 0);
  await action(`/reviews/${review._id}/approve`, { rating: 1 }, { status: 400 });
  await action(`/reviews/${review._id}/approve`, { reason: 'Fixture approval' });
  assert.equal((await request(`/products/${product._id}`)).averageRating, 5);
  const edited = await request(`/reviews/${review._id}`, { method: 'PATCH', body: { title: 'Updated fixture rating' } });
  assert.equal(edited.moderationStatus, 'pending');
  assert.equal((await request(`/products/${product._id}`)).reviewCount, 0);
  await action(`/reviews/${review._id}/approve`, { reason: 'Fixture approval after customer edit' });
  await action(`/reviews/${review._id}/hide`, { reason: 'Fixture hide' });
  assert.equal((await request(`/products/${product._id}/reviews`)).items.length, 0);
  await action(`/reviews/${review._id}/reject`, { reason: 'Fixture rejection' });
  const record = await admin(`/reviews/${review._id}`);
  assert.equal(record.rating, 5);
  assert.equal(record.comment, 'Fictional original comment');
  assert.deepEqual(record.moderationHistory.map(({ status }) => status), ['published', 'published', 'hidden', 'rejected']);
  assert.equal(await AuditLog.countDocuments({ targetId: review._id }), 4);
  assert.ok(await Notification.exists({ user: fixture.admin._id, title: 'Review awaiting moderation' }));
});

function bannerForm(image, mime = 'image/png', changes = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries({ title: 'Fixture Hero', imageAlt: 'Fixture image', linkPath: '/products', ...changes })) form.append(key, value);
  form.append('image', new Blob([image], { type: mime }), 'example.png');
  return form;
}

test('banners support safe uploads, scheduling, reorder, status, and orphan cleanup', async () => {
  const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: 'red' } }).png().toBuffer();
  const existing = await request('/banners', { access: null });
  assert.ok(existing.length > 0);
  const upload = (body, status) => admin('/banners', { method: 'POST', body }, status);
  await upload(bannerForm(Buffer.from('<svg/>')), 400);
  await upload(bannerForm(png, 'image/png', { linkPath: '//example.test' }), 400);
  await upload(bannerForm(png, 'image/png', { linkPath: '/%2fexample.test' }), 400);
  assert.deepEqual(await readdir(bannerDirectory), []);
  const banner = await upload(bannerForm(png), 201);
  assert.match(banner.imagePath, /^\/uploads\/banners\/[0-9a-f-]+\.png$/);
  assert.equal((await fetch(fixture.url(banner.imagePath))).status, 200);
  assert.equal((await fetch(fixture.url('/uploads/banners/placeholder.svg'))).status, 200);
  assert.equal((await fetch(fixture.url('/uploads/banners/%2e%2e%2f.env'))).status, 404);
  const scheduled = await upload({ title: 'Fixture Scheduled', imageAlt: 'Future fixture', startsAt: new Date(Date.now() + 86400000).toISOString() }, 201);
  assert.equal((await request('/banners', { access: null })).some(({ _id }) => _id === scheduled._id), false);
  await action('/banners/reorder', { items: [{ id: banner._id, displayOrder: 9 }, { id: scheduled._id, displayOrder: 3 }] });
  assert.equal((await admin(`/banners/${banner._id}`)).displayOrder, 9);
  await action(`/banners/${banner._id}/status`, { isActive: false });
  assert.equal((await request('/banners', { access: null })).some(({ _id }) => _id === banner._id), false);
  const updated = await action(`/banners/${banner._id}`, bannerForm(png, 'image/png', { title: 'Fixture Hero Revised' }));
  assert.notEqual(updated.imagePath, banner.imagePath);
  assert.equal((await fetch(fixture.url(banner.imagePath))).status, 404);
  await admin(`/banners/${banner._id}`, { method: 'DELETE' });
  assert.equal((await fetch(fixture.url(updated.imagePath))).status, 404);
  assert.deepEqual(await readdir(bannerDirectory), []);
  assert.ok((await admin('/banners')).items.length >= existing.length);
});

test('dated analytics reconcile stored demo events and CSV neutralizes formula cells', async () => {
  const day = new Date().toISOString().slice(0, 10);
  const report = await admin(`/analytics/revenue?period=custom&from=${day}&to=${day}`);
  const payments = await Payment.find().lean();
  const events = payments.flatMap(({ events }) => events);
  const exact = (type) => events.filter((event) => event.type === type).reduce((sum, event) => sum + BigInt(event.amountPaise), 0n).toString();
  assert.equal(report.simulatedRevenuePaise, exact('simulated-success'));
  assert.equal(report.simulatedRefundsPaise, exact('simulated-refund'));
  assert.equal(report.series.length, 1);
  const products = await admin('/analytics/products?period=weekly');
  assert.equal(products.byCategory.length, 5);
  assert.equal(products.byCollection.indian + products.byCollection.international, 100);
  const inventory = await admin('/analytics/inventory?period=monthly');
  assert.equal(inventory.categoryDistribution.length, 5);
  assert.ok(inventory.stockTransitions.length > 0);
  assert.equal((await admin('/analytics/customers')).registrations, 2);
  assert.ok((await admin('/analytics/orders')).total > 0);
  await admin('/reports?period=custom&from=2025-02-29&to=2025-03-01', {}, 400);
  await admin('/reports?from=2000-01-01&to=2025-01-01', {}, 400);
  const reportRows = await csv('/reports/export?type=revenue');
  assert.ok(reportRows.some(({ metric, value }) => metric === 'simulatedRevenuePaise' && value === report.simulatedRevenuePaise));
  const text = '=1+1';
  await action(`/users/${fixture.other._id}/block`, { reason: text });
  const logs = await csv('/auditlogs/export?action=customer.block');
  const secured = logs.find(({ reason }) => reason.includes('=1+1'));
  assert.equal(secured.reason, `'${text}`);
  assert.ok(!Object.hasOwn(secured, 'email'));
  const list = await admin('/auditlogs?action=customer.block');
  assert.ok((await admin(`/auditlogs/${list.items[0]._id}`)).operationId);
  await admin(`/auditlogs/${list.items[0]._id}`, { method: 'DELETE' }, 404);
});

test('support tickets, registration alerts, and administrator inbox retain role isolation', async () => {
  const ticket = await request('/support/tickets', { method: 'POST', body: { subject: 'Fixture assistance', category: 'order', message: 'Fictional initial question.' } }, 201);
  assert.equal((await admin('/support/tickets?category=order&status=open')).items[0]._id, ticket._id);
  assert.equal((await admin('/support/tickets/summary')).open, 1);
  const reply = await action(`/support/tickets/${ticket._id}/reply`, { message: 'Fictional administrator response.' }, { method: 'POST', status: 201 });
  assert.equal(reply.replies[0].author, String(fixture.admin._id));
  await request(`/support/tickets/${ticket._id}/reply`, { method: 'POST', body: { message: 'Fictional follow-up.' } }, 201);
  await action(`/support/tickets/${ticket._id}/status`, { status: 'in_progress' });
  await action(`/support/tickets/${ticket._id}/status`, { status: 'resolved' });
  await action(`/support/tickets/${ticket._id}/status`, { status: 'closed' });
  await action(`/support/tickets/${ticket._id}/status`, { status: 'open' }, { status: 409 });
  assert.equal((await admin(`/support/tickets/${ticket._id}`)).message, 'Fictional initial question.');
  assert.equal((await admin(`/users/${fixture.customer._id}/support`)).pagination.total, 1);
  await request('/auth/register', { method: 'POST', access: null, body: {
    fullName: 'Fictional Admin Test Registrant', email: 'admin-test-registrant@example.test', mobileNumber: '9876543210', state: fixture.state,
    dateOfBirth: '1990-01-01', password: fixture.password, confirmPassword: fixture.password, termsAccepted: true,
  } }, 201);
  const access = fixture.adminLogin.access;
  const inbox = await request('/notifications?limit=50', { access });
  assert.ok(inbox.items.some(({ title }) => title === 'New customer registration'));
  assert.ok(inbox.items.some(({ title }) => title === 'New customer support ticket'));
  const adminMessage = inbox.items.find(({ title }) => title === 'New customer registration');
  const customerInbox = await request('/notifications');
  assert.ok(customerInbox.items.some(({ title }) => title === 'Support reply added'));
  await request(`/notifications/${adminMessage._id}/read`, { method: 'PATCH' }, 404);
  await request(`/notifications/${customerInbox.items[0]._id}`, { method: 'DELETE', access }, 404);
  await request(`/notifications/${adminMessage._id}/read`, { method: 'PATCH', access });
  await request('/notifications/read-all', { method: 'PATCH', access });
  assert.equal((await request('/notifications/unread-count', { access })).count, 0);
});

test('settings hide private config, regional drafts stay fail-closed, and profile keeps credentials', async () => {
  await action('/settings', { featureFlags: { checkoutSimulationEnabled: true } }, { status: 400 });
  await action('/settings', { currency: 'USD' }, { status: 400 });
  await action('/settings', { notificationPreferences: { $set: true } }, { status: 400 });
  const configured = await action('/settings', { storeName: 'Fictional Demo Store', storeDescription: 'Fixture description', supportEmail: 'support@example.test',
    lowStock: { defaultThreshold: 9 }, homepage: { showBanners: false }, notificationPreferences: { stock: false }, publicAnnouncement: 'Demo announcement' });
  assert.equal(configured.lowStock.defaultThreshold, 9);
  const publicData = await request('/settings/public', { access: null });
  assert.equal(publicData.homepage.showBanners, false);
  for (const field of ['lowStock', 'notificationPreferences', 'updatedBy', 'checkoutSimulationEnabled']) assert.ok(!Object.hasOwn(publicData, field));
  assert.equal((await Settings.findOne()).featureFlags.checkoutSimulationEnabled, false);

  const draft = await action('/regulations', { state: 'Fictional Secondary Territory', allowed: true, source: 'https://example.test/draft',
    effectiveFrom: '2020-01-01T00:00:00Z' }, { method: 'POST', status: 201 });
  assert.equal(draft.verified, false);
  await action(`/regulations/${draft._id}`, { verified: true }, { status: 400 });
  assert.equal(await isEligible({ dateOfBirth: fixture.customer.dateOfBirth, state: draft.state }), false);
  const time = new Date();
  await StateRegulation.updateOne({ _id: fixture.rule._id }, { $set: { verifiedAt: time, verifiedBy: fixture.admin._id } });
  const updated = await action(`/regulations/${fixture.rule._id}`, { effectiveUntil: '2021-01-01T00:00:00Z' });
  assert.equal(updated.verified, false);
  assert.equal(updated.verifiedAt, time.toISOString());
  assert.equal(updated.verifiedBy, String(fixture.admin._id));
  assert.equal((await admin(`/regulations/${draft._id}`)).state, draft.state);

  const before = await User.findById(fixture.admin._id).select('+passwordHash');
  await action('/profile', { fullName: 'Fictional Admin Name', currentPassword: 'wrong' }, { status: 401 });
  await action('/profile', { email: 'new-credential@example.test', currentPassword: process.env.ADMIN_PASSWORD }, { status: 400 });
  const profile = await action('/profile', { fullName: 'Fictional Admin Name', currentPassword: process.env.ADMIN_PASSWORD });
  assert.equal((await admin('/profile')).fullName, profile.fullName);
  assert.ok(!Object.hasOwn(profile, 'passwordHash'));
  assert.equal((await User.findById(fixture.admin._id).select('+passwordHash')).passwordHash, before.passwordHash);
  assert.equal(await User.countDocuments({ role: 'admin' }), 1);
});

test('audit-write interruption leaves sessions revoked and the access change recoverable', async (context) => {
  const id = fixture.other._id;
  await action(`/users/${id}/unblock`, { reason: 'Prepare the fictional recovery test' });
  const session = await fixture.session(fixture.other);
  const update = AuditLog.collection.updateOne.bind(AuditLog.collection);
  const mock = context.mock.method(AuditLog.collection, 'updateOne', async (...args) => {
    if (args[1].$setOnInsert.action === 'customer.block') throw new Error('Fixture audit failure');
    return update(...args);
  });
  const key = randomKey();
  const body = { reason: 'Fictional interrupted access change' };
  try {
    await action(`/users/${id}/block`, body, { key, status: 503 });
  } finally {
    mock.mock.restore();
  }
  await request('/users/profile', { access: session.access }, 401);
  assert.ok((await User.findById(id).select('+pendingAccessChange')).pendingAccessChange?.operationId);
  await recoverCustomerAccess();
  assert.equal((await action(`/users/${id}/block`, body, { key })).status, 'blocked');
  assert.equal(await AuditLog.countDocuments({ targetId: id, reason: body.reason }), 1);
  assert.equal((await User.findById(id).select('+pendingAccessChange')).pendingAccessChange, undefined);
});

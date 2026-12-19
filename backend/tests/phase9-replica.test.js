const assert = require('node:assert/strict');
const { test, before, after } = require('node:test');
const { randomBytes, randomUUID } = require('node:crypto');
const mongoose = require('mongoose');

const enabled = process.env.WINES_TEST_REPLICA === '1';
const name = 'winestore_test_db';
const uri = 'mongodb://127.0.0.1:27029/' + name + '?directConnection=true';
const suffix = '_phase9_replica_' + randomBytes(6).toString('hex');
mongoose.pluralize(model => model.toLowerCase() + suffix);
Object.assign(process.env, {
  NODE_ENV: 'test', DEMO_CHECKOUT_ENABLED: 'true',
  ADMIN_EMAIL: 'replica-fixture@example.test', ADMIN_PASSWORD: randomBytes(20).toString('hex') + 'Ab1!',
});

const { models } = require('../../database/indexes');
const { seedAll } = require('../seeders/seed');
const { supportsTransactions } = require('../config/transactions');
const { executeChange } = require('../services/managementOperationService');
const productService = require('../services/productService');
const orderService = require('../services/orderService');
const addresses = require('../controllers/addressController');
const subcategories = require('../controllers/subcategoryController');
const banners = require('../controllers/bannerController');
const { changeCustomerAccess } = require('../services/customerAccessService');
const { hashPassword } = require('../utils/passwordUtils');
const { Category, Subcategory, Product, Inventory, InventoryLog, AuditLog, User, Address, StateRegulation, Cart, Order, Payment, Banner } = mongoose.models;
let administrator;
let customer;
let connectionVerified = false;
const territory = 'Replica Fictional Province';

before(async () => {
  if (!enabled) return;
  // Inspect the loopback replica before opening the Mongoose application database.
  const probe = new mongoose.mongo.MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    const hello = await probe.db('admin').command({ hello: 1 });
    assert.equal(hello.setName, 'winestore_ci');
    assert.equal(hello.isWritablePrimary, true);
  } finally { await probe.close(); }
  await mongoose.connect(uri, { dbName: name, serverSelectionTimeoutMS: 5000 });
  assert.equal(mongoose.connection.name, name);
  connectionVerified = true;
  await seedAll();
  administrator = await User.findOne({ role: 'admin' });
  customer = await User.create({ fullName: 'Replica Fixture', email: 'replica-customer@example.test',
    mobileNumber: '+919876543210', dateOfBirth: new Date('1990-01-01'), state: territory, emailVerified: true,
    termsAcceptedAt: new Date(), passwordHash: await hashPassword(randomBytes(18).toString('hex')) });
});

after(async () => {
  if (!enabled) return;
  try {
    if (connectionVerified) {
      assert.equal(mongoose.connection.name, name);
      for (const Model of models) {
        assert.ok(Model.collection.collectionName.endsWith(suffix));
        await mongoose.connection.dropCollection(Model.collection.collectionName).catch(error => {
          if (error.codeName !== 'NamespaceNotFound') throw error;
        });
      }
    }
  } finally { await mongoose.disconnect(); }
});

function response() {
  return { status(code) { this.code = code; return this; }, json(payload) { this.payload = payload; return this; } };
}

test('a replica transaction rolls back stock and history together and an idempotent retry applies once', { skip: !enabled }, async () => {
  assert.equal(await supportsTransactions(), true);
  const product = await Product.findOne();
  const before = await Inventory.findOne({ product: product._id });
  const key = randomUUID();
  const options = {
    Model: Inventory, selector: { product: product._id }, product, administrator: administrator._id, key,
    action: 'inventory.adjust', input: { reason: 'Replica stock fixture', quantity: 2 },
    adjust: current => ({ previousValue: current.availableStock, updatedValue: current.availableStock + 2,
      adjustmentType: 'restock', changes: { availableStock: current.availableStock + 2 } }),
  };
  const original = AuditLog.collection.updateOne;
  AuditLog.collection.updateOne = async () => { throw new Error('Injected audit failure'); };
  try {
    await assert.rejects(executeChange(options), { statusCode: 503 });
  } finally { AuditLog.collection.updateOne = original; }
  assert.equal((await Inventory.findById(before._id)).availableStock, before.availableStock);
  assert.equal(await InventoryLog.countDocuments({ product: product._id }), 0);
  const first = await executeChange(options);
  const retry = await executeChange(options);
  assert.equal(String(retry.operationId), String(first.operationId));
  assert.equal((await Inventory.findById(before._id)).availableStock, before.availableStock + 2);
  assert.equal(await InventoryLog.countDocuments({ product: product._id }), 1);
  assert.equal(await AuditLog.countDocuments({ operationId: first.operationId }), 1);
});

test('the replica serializes subcategory reparenting against assigning a product', { skip: !enabled }, async () => {
  const [parent, other] = await Category.find().limit(2);
  const subtype = await Subcategory.create({ category: parent._id, name: 'Replica Taxonomy Fixture', slug: 'replica-taxonomy-fixture' });
  const originalProduct = await Product.findOne().lean();
  const input = {
    name: 'Replica catalog fixture', sku: 'REPLICA-TEST-001', description: 'Fictional replica fixture',
    brand: originalProduct.brand, category: parent._id, subcategory: subtype._id, pricePaise: 1501,
    countryOfOrigin: 'IN', stateOfOrigin: 'Fixture Territory', volumeMl: 330, alcoholPercentage: 0,
    classification: 'non-alcoholic', isPublished: false,
  };
  const both = await Promise.allSettled([
    productService.createProduct(input, [], async () => {}),
    subcategories.update({ catalogId: subtype._id, input: { category: other._id }, audit: async () => {} }, response()),
  ]);
  assert.equal(both.filter(result => result.status === 'fulfilled').length, 1);
  const current = await Subcategory.findById(subtype._id);
  const inserted = await Product.findOne({ sku: input.sku });
  if (inserted) assert.equal(String(inserted.category), String(current.category));
  else assert.equal(String(current.category), String(other._id));
});

test('replica default-address changes retain exactly one owned default', { skip: !enabled }, async () => {
  const base = { user: customer._id, recipientName: 'Fixture Recipient', phoneNumber: '+919876543210',
    line1: 'Fixture Street', city: 'Fixture City', state: territory, postalCode: '100001' };
  const [first, second, third] = await Address.create([
    { ...base, isDefault: true }, { ...base, line1: 'Second Fixture' }, { ...base, line1: 'Third Fixture' },
  ]);
  await addresses.setDefault({ catalogId: second._id, user: customer }, response());
  assert.equal(String((await Address.findOne({ user: customer._id, isDefault: true }))._id), String(second._id));
  const outcomes = await Promise.allSettled([first, third].map(address =>
    addresses.setDefault({ catalogId: address._id, user: customer }, response())));
  assert.ok(outcomes.some(outcome => outcome.status === 'fulfilled'));
  assert.equal(await Address.countDocuments({ user: customer._id, isDefault: true }), 1);
});

test('replica checkout atomically records the simulated order and payment, and survives replay and cancellation', { skip: !enabled }, async () => {
  await StateRegulation.create({ state: territory, verified: true, allowed: true, minimumAge: 21 });
  const address = await Address.create({ user: customer._id, recipientName: 'Fixture Recipient', phoneNumber: '+919876543210',
    line1: 'Synthetic Fixture Street', city: 'Fixture City', state: territory, postalCode: '100001' });
  const product = await Product.findOne({ sku: 'DEMO-CD-001' });
  const cart = await Cart.create({ customer: customer._id, items: [{ product: product._id, quantity: 1 }] });
  const input = { addressId: address._id, paymentOutcome: 'success' };
  const key = randomUUID();
  const order = await orderService.create(customer, input, key);
  const replay = await orderService.create(customer, input, key);
  assert.equal(String(order._id), String(replay._id));
  assert.equal(await Order.countDocuments({ _id: order._id }), 1);
  assert.equal(await Payment.countDocuments({ order: order._id, status: 'paid' }), 1);
  assert.equal((await Cart.findById(cart._id)).items.length, 0);
  const cancelled = await orderService.cancel(customer, order._id, 'Synthetic fixture cancellation', randomUUID());
  assert.equal(cancelled.status, 'cancelled');
  assert.equal((await Payment.findOne({ order: order._id })).status, 'refunded');
});

test('replica account access and session revocation roll back if the matching audit event fails', { skip: !enabled }, async () => {
  await User.collection.updateOne({ _id: customer._id }, { $set: { refreshSessions: [
    { id: randomUUID(), tokenHash: randomBytes(32).toString('hex'), expiresAt: new Date(Date.now() + 120_000) },
  ] } });
  const options = { userId: customer._id, administrator: administrator._id, blocking: true, rawKey: randomUUID(), reason: 'Replica fixture' };
  const original = AuditLog.collection.updateOne;
  AuditLog.collection.updateOne = async () => { throw new Error('Injected customer audit failure'); };
  try { await assert.rejects(changeCustomerAccess(options), { statusCode: 503 }); }
  finally { AuditLog.collection.updateOne = original; }
  let record = await User.collection.findOne({ _id: customer._id });
  assert.equal(record.status, 'active');
  assert.equal(record.refreshSessions.length, 1);
  await changeCustomerAccess(options);
  await changeCustomerAccess(options);
  record = await User.collection.findOne({ _id: customer._id });
  assert.equal(record.status, 'blocked');
  assert.equal(record.refreshSessions.length, 0);
  assert.equal(await AuditLog.countDocuments({ action: 'customer.block', targetId: customer._id }), 1);
});

test('replica banner metadata and audit persist together', { skip: !enabled }, async () => {
  const before = await Banner.findOne({ isActive: true });
  const input = { title: 'Replica fictional editorial' };
  const request = { catalogId: before._id, user: administrator, input };
  const original = AuditLog.prototype.save;
  AuditLog.prototype.save = async () => { throw new Error('Injected banner audit failure'); };
  try { await assert.rejects(banners.mutate('update')(request, response()), /Injected banner audit failure/); }
  finally { AuditLog.prototype.save = original; }
  assert.equal((await Banner.findById(before._id)).title, before.title);
  await banners.mutate('update')(request, response());
  assert.equal((await Banner.findById(before._id)).title, input.title);
  assert.equal(await AuditLog.countDocuments({ action: 'banner.update', targetId: before._id }), 1);
});


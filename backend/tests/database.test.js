const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { access } = require('node:fs/promises');
const { join } = require('node:path');
const { after, before, test } = require('node:test');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

const database = 'winestore_test_db';
const suffix = '_phase3_' + randomBytes(8).toString('hex');
mongoose.pluralize((name) => name.toLowerCase() + suffix);
const { models, ensureIndexes } = require('../../database/indexes');
const {
  User, Category, Subcategory, Brand, Product, Inventory, InventoryLog, Cart, Wishlist, Address, Review,
  Notification, Order, Payment, Banner, SupportTicket, StateRegulation, AuditLog, Settings,
} = mongoose.models;
const { seedAll } = require('../seeders/seed');
const { seedProducts } = require('../seeders/productSeeder');
const { isEligible } = require('../services/ageVerificationService');

const counts = {
  users: 1, categories: 5, subcategories: 20, brands: 22, products: 100, inventories: 100, banners: 3, stateregulations: 6,
};
const addressFields = {
  recipientName: 'Fixture Customer', phoneNumber: '+919876543210', line1: '12 Example Road',
  city: 'Fixture City', state: 'Fixture Territory', postalCode: '400001', country: 'IN',
};
let customer;
let administrator;
let product;
let order;
let targetInventory;

before(async () => {
  await mongoose.connect(`mongodb://127.0.0.1:27017/${database}`, { dbName: database, serverSelectionTimeoutMS: 5000 });
  assert.equal(mongoose.connection.name, database);
  await ensureIndexes();
  Object.assign(process.env, {
    NODE_ENV: 'test',
    ADMIN_EMAIL: 'seed-admin@example.test',
    ADMIN_PASSWORD: 'Seed1!' + randomBytes(12).toString('hex'),
  });
  const passwordHash = await bcrypt.hash('Fixture1!' + randomBytes(12).toString('hex'), 10);
  customer = await User.create({
    fullName: 'Fixture Customer', email: 'customer@example.test', mobileNumber: addressFields.phoneNumber,
    passwordHash, dateOfBirth: '1990-04-20', state: 'Goa', termsAcceptedAt: new Date(), emailVerified: true,
  });
});

after(async () => {
  try {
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

function invalid(promise, path) {
  return assert.rejects(promise, (error) => {
    assert.equal(error.name, 'ValidationError');
    assert.ok(error.errors[path], `Expected invalid path ${path}; received ${Object.keys(error.errors).join(', ')}`);
    return true;
  });
}

function duplicate(promise) {
  return assert.rejects(promise, (error) => error.code === 11000);
}

function fieldsFrom(document, ...omit) {
  const fields = document.toObject();
  for (const field of ['_id', '__v', 'createdAt', 'updatedAt', ...omit]) delete fields[field];
  return fields;
}

test('seedAll provisions every collection and loads the fictional catalog in dependency order', async () => {
  assert.deepEqual(await seedAll(), counts);
  administrator = await User.findOne({ role: 'admin' });
  product = await Product.findOne({ sku: 'DEMO-IW-001' });
  targetInventory = await Inventory.findOne({ product: product._id });

  const collections = new Set((await mongoose.connection.listCollections()).map(({ name }) => name));
  for (const Model of models) {
    assert.ok(collections.has(Model.collection.collectionName));
    const indexes = await Model.listIndexes();
    assert.ok(indexes.length >= 2, `${Model.modelName} has database indexes`);
  }
  for (const [key, Model] of Object.entries({
    categories: Category, subcategories: Subcategory, brands: Brand, products: Product, inventories: Inventory,
    banners: Banner, stateregulations: StateRegulation,
  })) {
    assert.equal(await Model.countDocuments(), counts[key]);
  }
  const catalog = await Product.find().populate('brand category subcategory').lean();
  assert.equal(new Set(catalog.map(({ _id }) => String(_id))).size, 100);
  assert.equal(new Set(catalog.map(({ subcategory }) => String(subcategory._id))).size, 20);
  assert.deepEqual(new Set(catalog.map((item) => item.originCollection)), new Set(['indian', 'international']));
  for (const item of catalog) {
    assert.equal(String(item.category._id), String(item.subcategory.category));
    assert.ok(item.brand.slug);
    assert.equal(item.originCollection, item.countryOfOrigin === 'IN' ? 'indian' : 'international');
    assert.ok(!Object.hasOwn(item, 'availableStock') && !Object.hasOwn(item, 'reservedStock'));
    for (const image of item.images) await access(join(__dirname, '..', image.slice(1)));
  }
  for (const { imagePath } of await Banner.find()) await access(join(__dirname, '..', imagePath.slice(1)));
  const search = await Product.find({ $text: { $search: 'Basalt' } });
  assert.deepEqual(search.map(({ sku }) => sku), ['DEMO-IW-001']);
});

test('all Phase 3 models validate their required fields', async () => {
  const requiredPaths = [
    [Category, 'name', 'slug'], [Subcategory, 'name', 'category', 'slug'], [Brand, 'name', 'slug'],
    [Product, 'name', 'sku', 'slug', 'brand', 'category', 'subcategory', 'volumeMl',
      'classification', 'description', 'pricePaise'],
    [Inventory, 'product'], [InventoryLog, 'product', 'administrator', 'adjustmentQuantity', 'previousStock', 'updatedStock', 'reason'],
    [Cart, 'customer'], [Wishlist, 'customer'], [Address, 'user', 'recipientName', 'phoneNumber', 'line1', 'city', 'state', 'postalCode'],
    [Review, 'user', 'product', 'rating'], [Notification, 'user', 'title', 'message'],
    [Order, 'orderId', 'customer', 'items', 'deliveryAddress', 'subtotalPaise', 'totalPaise'], [Payment, 'paymentId', 'order', 'amountPaise'],
    [Banner, 'slug', 'title', 'imagePath', 'imageAlt'], [SupportTicket, 'customer', 'subject', 'message'],
    [StateRegulation, 'state'], [AuditLog, 'administrator', 'action', 'targetType', 'outcome'], [Settings, 'storeName'],
  ];
  for (const [Model, ...paths] of requiredPaths) {
    await assert.rejects(new Model().validate(), (error) => {
      assert.equal(error.name, 'ValidationError');
      for (const path of paths) assert.ok(error.errors[path], `${Model.modelName}.${path} must be required`);
      return true;
    });
  }
});

test('catalog enforces identifiers, origin, numeric fields and valid relationships', async () => {
  await duplicate(Category.create({ name: 'Duplicate', slug: 'WINES' }));
  await duplicate(Brand.create({ name: 'Duplicate', slug: (await Brand.findById(product.brand)).slug }));
  const subcategory = await Subcategory.findById(product.subcategory);
  await duplicate(Subcategory.create(fieldsFrom(subcategory)));
  await duplicate(Product.create({ ...fieldsFrom(product), slug: 'duplicate-sku' }));
  await duplicate(Product.create({ ...fieldsFrom(product), sku: 'DEMO-DUPLICATE-SLUG' }));

  const fixture = { ...fieldsFrom(product), sku: 'DEMO-ORIGIN-TEST', slug: 'demo-origin-test' };
  const unknownId = new mongoose.Types.ObjectId();
  for (const [fields, path] of [
    [{ pricePaise: -1 }, 'pricePaise'], [{ pricePaise: 6.5 }, 'pricePaise'],
    [{ pricePaise: Number.MAX_SAFE_INTEGER + 1 }, 'pricePaise'], [{ volumeMl: 0 }, 'volumeMl'],
    [{ alcoholPercentage: 101 }, 'alcoholPercentage'], [{ classification: 'non-alcoholic' }, 'classification'],
    [{ countryOfOrigin: 'India' }, 'countryOfOrigin'], [{ images: [''] }, 'images.0'],
    [{ averageRating: 6 }, 'averageRating'], [{ reviewCount: -1 }, 'reviewCount'],
    [{ brand: 'invalid' }, 'brand'], [{ brand: unknownId }, 'brand'], [{ category: unknownId }, 'category'],
    [{ subcategory: unknownId }, 'subcategory'], [{ category: (await Category.findOne({ slug: 'beers' }))._id }, 'subcategory'],
  ]) await invalid(Product.create({ ...fixture, ...fields }), path);

  const moved = await Product.create({ ...fixture, originCollection: 'international' });
  assert.equal(moved.originCollection, 'indian');
  moved.countryOfOrigin = 'FR';
  moved.stateOfOrigin = 'Occitanie';
  await moved.save();
  assert.equal((await Product.findById(moved._id)).originCollection, 'international');
  await invalid(Subcategory.create({ ...fieldsFrom(subcategory), category: unknownId }), 'category');
});

test('inventory rejects negative and fractional values and detects concurrent saves', async () => {
  await duplicate(Inventory.create({ product: product._id }));
  const nonexistent = new mongoose.Types.ObjectId();
  await invalid(Inventory.create({ product: nonexistent }), 'product');
  for (const field of ['availableStock', 'reservedStock', 'lowStockThreshold']) {
    await invalid(Inventory.create({ product: product._id, [field]: -1 }), field);
    await invalid(Inventory.create({ product: product._id, [field]: 0.5 }), field);
  }
  await assert.rejects(Inventory.updateOne({ _id: targetInventory._id }, { $inc: { availableStock: -1000 } }), /use save/);
  await assert.rejects(Inventory.bulkWrite([{ updateOne: { filter: { _id: targetInventory._id }, update: { $inc: { availableStock: -1000 } } } }]), /use save/);
  const stale = await Inventory.findById(targetInventory._id);
  targetInventory.availableStock += 7;
  targetInventory.reservedStock = 2;
  targetInventory.lowStockThreshold = 9;
  targetInventory.lastRestockedAt = new Date('2025-02-01T08:00:00Z');
  await targetInventory.save();
  stale.availableStock += 1;
  await assert.rejects(stale.save(), { name: 'VersionError' });

  const adjustment = {
    product: product._id, administrator: administrator._id, adjustmentQuantity: 7,
    previousStock: targetInventory.availableStock - 7, updatedStock: targetInventory.availableStock, reason: 'Fixture stock adjustment',
  };
  const entry = await InventoryLog.create(adjustment);
  assert.ok(entry.createdAt instanceof Date);
  await invalid(InventoryLog.create({ ...adjustment, adjustmentQuantity: 1 }), 'adjustmentQuantity');
  await invalid(InventoryLog.create({ ...adjustment, administrator: customer._id }), 'administrator');
  entry.reason = 'Changed';
  await assert.rejects(entry.save(), /append-only/);
});

test('customer models enforce ownership references, one cart and wishlist, and unique reviews', async () => {
  const item = { product: product._id, quantity: 2 };
  const unknownId = new mongoose.Types.ObjectId();
  for (const quantity of [0, -1, 1.5]) {
    await invalid(Cart.create({ customer: customer._id, items: [{ ...item, quantity }] }), 'items.0.quantity');
  }
  await invalid(Cart.create({ customer: customer._id, items: [{ product: unknownId, quantity: 1 }] }), 'items.0.product');
  await invalid(Cart.create({ customer: customer._id, items: [item, item] }), 'items');
  await invalid(Cart.create({ customer: administrator._id }), 'customer');
  await Cart.create({ customer: customer._id, items: [item] });
  await duplicate(Cart.create({ customer: customer._id }));
  assert.equal((await Cart.findOne().populate('items.product')).items[0].product.sku, product.sku);

  await invalid(Wishlist.create({ customer: customer._id, products: [product._id, product._id] }), 'products');
  await invalid(Wishlist.create({ customer: customer._id, products: [unknownId] }), 'products.0');
  await Wishlist.create({ customer: customer._id, products: [product._id] });
  await duplicate(Wishlist.create({ customer: customer._id }));

  for (const rating of [0, 6, 2.5]) {
    await invalid(Review.create({ user: customer._id, product: product._id, rating }), 'rating');
  }
  await invalid(Review.create({ user: customer._id, product: unknownId, rating: 3 }), 'product');
  await Review.create({ user: customer._id, product: product._id, rating: 5 });
  await duplicate(Review.create({ user: customer._id, product: product._id, rating: 1 }));

  await invalid(Address.create({ ...addressFields, user: unknownId }), 'user');
  await invalid(Address.create({ ...addressFields, user: customer._id, phoneNumber: '12345' }), 'phoneNumber');
  await Address.create({ ...addressFields, user: customer._id, isDefault: true });
  await duplicate(Address.create({ ...addressFields, user: customer._id, isDefault: true }));
  const notification = { title: 'Fixture update', message: 'Your demo order is ready.' };
  await invalid(Notification.create({ ...notification, user: unknownId }), 'user');
  const created = await Notification.create({ ...notification, user: customer._id });
  assert.equal(String((await created.populate('user')).user._id), String(customer._id));
});

test('orders keep exact and immutable snapshots with simulated statuses and payments', async () => {
  const items = [{ product: product._id, name: product.name, sku: product.sku, volumeMl: product.volumeMl, quantity: 3, unitPricePaise: 19999 }];
  const fields = {
    orderId: 'DEMO-ORDER-001', customer: customer._id, items, deliveryAddress: addressFields,
    subtotalPaise: 59997, discountPaise: 100, deliveryChargePaise: 2499, totalPaise: 62396,
  };
  await invalid(Order.create({ ...fields, totalPaise: 62395 }), 'totalPaise');
  await invalid(Order.create({ ...fields, discountPaise: 60000 }), 'discountPaise');
  await invalid(Order.create({ ...fields, subtotalPaise: 59996 }), 'subtotalPaise');
  await invalid(Order.create({ ...fields, items: [{ ...items[0], unitPricePaise: Number.MAX_SAFE_INTEGER }] }), 'subtotalPaise');
  await invalid(Order.create({ ...fields, mode: 'live' }), 'mode');
  await invalid(Order.create({ ...fields, status: 'cancelled' }), 'cancellation');
  order = await Order.create(fields);
  await duplicate(Order.create(fields));
  assert.equal(order.statusHistory[0].status, 'pending');
  assert.equal(order.mode, 'simulated');

  product.name = 'Edited demo product';
  product.pricePaise += 100;
  await product.save();
  const address = await Address.findOne({ user: customer._id });
  address.line1 = '34 Another Example Road';
  await address.save();
  const snapshot = await Order.findById(order._id);
  assert.equal(snapshot.items[0].name, items[0].name);
  assert.equal(snapshot.items[0].unitPricePaise, items[0].unitPricePaise);
  assert.equal(snapshot.deliveryAddress.line1, addressFields.line1);
  snapshot.items[0].name = 'Changed snapshot';
  await assert.rejects(snapshot.save(), /snapshots are immutable/);
  await assert.rejects(Order.findOneAndUpdate({ _id: order._id }, { $set: { 'deliveryAddress.line1': 'Changed' } }), /use save/);

  order.status = 'cancelled';
  order.cancellation = { reason: 'Simulated cancellation', cancelledBy: customer._id };
  await order.save();
  assert.deepEqual(order.statusHistory.map(({ status }) => status), ['pending', 'cancelled']);

  const paymentFields = { paymentId: 'DEMO-PAYMENT-001', order: order._id, amountPaise: order.totalPaise, status: 'paid' };
  await invalid(Payment.create({ ...paymentFields, amountPaise: order.totalPaise - 1 }), 'amountPaise');
  await invalid(Payment.create({ ...paymentFields, order: new mongoose.Types.ObjectId() }), 'order');
  await invalid(Payment.create({ ...paymentFields, mode: 'gateway' }), 'mode');
  const payment = await Payment.create(paymentFields);
  assert.equal(payment.mode, 'simulated');
  await duplicate(Payment.create({ ...paymentFields, paymentId: 'DEMO-PAYMENT-002' }));
  payment.refunds.push({ refundId: 'DEMO-REFUND-001', amountPaise: order.totalPaise + 1, reason: 'Cancelled' });
  await invalid(payment.save(), 'refunds');
  payment.refunds[0].amountPaise = 100;
  payment.status = 'partially_refunded';
  await payment.save();
  payment.refunds.push({ refundId: 'DEMO-REFUND-001', amountPaise: 100, reason: 'Duplicate' });
  await invalid(payment.save(), 'refunds');
  payment.refunds.pop();
  payment.refunds.push({ refundId: 'DEMO-REFUND-002', amountPaise: order.totalPaise - 100, reason: 'Cancelled' });
  payment.status = 'refunded';
  await payment.save();
});

test('homepage, support, rules, audit and settings validate roles and states', async () => {
  const banner = await Banner.findOne({ isActive: true });
  await duplicate(Banner.create(fieldsFrom(banner)));
  await invalid(Banner.create({ ...fieldsFrom(banner), slug: 'bad-banner', linkPath: '//example.test' }), 'linkPath');
  await invalid(Banner.create({ ...fieldsFrom(banner), slug: 'bad-banner', displayOrder: -1 }), 'displayOrder');

  const ticketFields = { customer: customer._id, subject: 'Fixture query', message: 'How does this simulation work?' };
  await invalid(SupportTicket.create({ ...ticketFields, status: 'invalid' }), 'status');
  await invalid(SupportTicket.create({ ...ticketFields, assignedTo: customer._id }), 'assignedTo');
  const ticket = await SupportTicket.create({ ...ticketFields, replies: [{ author: administrator._id, message: 'Fixture reply' }] });
  assert.equal((await ticket.populate('replies.author')).replies[0].author.role, 'admin');

  await invalid(StateRegulation.create({ state: 'Fixture Territory', minimumAge: -1 }), 'minimumAge');
  await invalid(StateRegulation.create({ state: 'Fixture Territory', verifiedBy: customer._id }), 'verifiedBy');
  await duplicate(StateRegulation.create({ state: ' GOA ' }));
  const drafts = await StateRegulation.find();
  assert.equal(drafts.length, 6);
  assert.ok(drafts.every(({ verified, allowed, minimumAge }) => !verified && !allowed && minimumAge == null));
  assert.equal(await isEligible(customer), false);
  const draft = await StateRegulation.findOne({ state: 'goa' });
  draft.allowed = true;
  draft.minimumAge = 18;
  await draft.save();
  assert.equal(await isEligible(customer), false);

  const event = { administrator: administrator._id, action: 'fixture.adjust', targetType: 'Inventory', targetId: targetInventory._id, outcome: 'success' };
  await invalid(AuditLog.create({ ...event, administrator: customer._id }), 'administrator');
  const entry = await AuditLog.create(event);
  assert.ok(entry.createdAt instanceof Date);
  entry.action = 'fixture.changed';
  await assert.rejects(entry.save(), /append-only/);
  await invalid(Settings.create({ storeName: 'Fixture', defaultDeliveryChargePaise: -1 }), 'defaultDeliveryChargePaise');
  await invalid(Settings.create({ storeName: 'Fixture', updatedBy: customer._id }), 'updatedBy');
  const settings = await Settings.create({ storeName: 'Fixture', updatedBy: administrator._id });
  assert.equal(settings.featureFlags.checkoutSimulationEnabled, false);
  await duplicate(Settings.create({ storeName: 'Duplicate' }));
});

test('reseeding preserves catalog changes, existing inventory, rules and accounts, and repairs missing inventory', async () => {
  const beforeInventory = await Inventory.findById(targetInventory._id).lean();
  const beforeProduct = await Product.findById(product._id).lean();
  const beforeAddress = await Address.findOne({ user: customer._id }).lean();
  const beforeOrder = await Order.findById(order._id).lean();
  const beforeRegulation = await StateRegulation.findOne({ state: 'goa' }).lean();
  const readAccounts = () => User.find().select('+passwordHash').sort({ role: 1 }).lean();
  const beforeAccounts = await readAccounts();
  process.env.ADMIN_EMAIL = 'new-seeder@example.test';
  process.env.ADMIN_PASSWORD = 'Fixture2!' + randomBytes(12).toString('hex');

  const nothingInserted = Object.fromEntries(Object.keys(counts).map((collection) => [collection, 0]));
  assert.deepEqual(await seedAll(), nothingInserted);
  assert.deepEqual(await seedAll(), nothingInserted);
  assert.deepEqual(await readAccounts(), beforeAccounts);
  assert.deepEqual(await Inventory.findById(targetInventory._id).lean(), beforeInventory);
  assert.deepEqual(await Product.findById(product._id).lean(), beforeProduct);
  assert.deepEqual(await Address.findOne({ user: customer._id }).lean(), beforeAddress);
  assert.deepEqual(await Order.findById(order._id).lean(), beforeOrder);
  assert.deepEqual(await StateRegulation.findOne({ state: 'goa' }).lean(), beforeRegulation);

  const fixture = await Product.findOne({ sku: 'DEMO-IW-002' });
  assert.equal((await Inventory.deleteOne({ product: fixture._id })).deletedCount, 1);
  const concurrent = await Promise.all([seedProducts(), seedProducts()]);
  assert.equal(concurrent.reduce((sum, result) => sum + result.inventories, 0), 1);
  assert.ok(concurrent.every((result) => result.products === 0));
  assert.equal(await Inventory.countDocuments({ product: fixture._id }), 1);
  assert.deepEqual(await Inventory.findById(targetInventory._id).lean(), beforeInventory);
});

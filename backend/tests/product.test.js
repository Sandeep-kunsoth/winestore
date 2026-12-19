const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const { mkdtemp, readdir, rm } = require('node:fs/promises');
const { createServer } = require('node:http');
const { tmpdir } = require('node:os');
const { join, resolve, dirname, basename } = require('node:path');
const { after, before, test } = require('node:test');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const sharp = require('sharp');

const database = 'winestore_test_db';
const suffix = '_phase4_' + randomBytes(8).toString('hex');
Object.assign(process.env, {
  NODE_ENV: 'test', FRONTEND_URL: 'http://localhost:4200',
  JWT_ACCESS_SECRET: randomBytes(64).toString('hex'), JWT_REFRESH_SECRET: randomBytes(64).toString('hex'),
  ADMIN_EMAIL: 'catalog-admin@example.test', ADMIN_PASSWORD: 'Catalog1!' + randomBytes(12).toString('hex'),
});
mongoose.pluralize((name) => name.toLowerCase() + suffix);
const { models } = require('../../database/indexes');
const { seedAll } = require('../seeders/seed');
const { issueSession } = require('../utils/generateToken');
const { databaseConfiguration } = require('../config/environment');
const { PRODUCT_PLACEHOLDER, PRODUCT_IMAGE_MAX_BYTES } = require('../utils/constants');
const { AuditLog, User, Product, Inventory, Category, Cart } = mongoose.models;

let server;
let baseUrl;
let directory;
let admin;
let customer;
let adminToken;
let customerToken;
let sample;
let product;

async function createSession(user) {
  const { accessToken, session } = issueSession(user._id);
  await User.updateOne({ _id: user._id }, { $push: { refreshSessions: session } });
  return accessToken;
}

async function closeServer() {
  if (server?.listening) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}

async function startServer() {
  await closeServer();
  delete require.cache[require.resolve('../app')];
  server = createServer(require('../app')).listen(0, '127.0.0.1');
  await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${server.address().port}`;
}

before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'winestore-product-images-'));
  process.env.TEST_PRODUCT_UPLOAD_DIRECTORY = directory;
  await mongoose.connect(`mongodb://127.0.0.1:27017/${database}`, { dbName: database, serverSelectionTimeoutMS: 5000 });
  assert.equal(mongoose.connection.name, database);
  await seedAll();
  admin = await User.findOne({ role: 'admin' });
  customer = await User.create({
    email: 'catalog-customer@example.test', fullName: 'Catalog Customer', mobileNumber: '+919876543210',
    dateOfBirth: '1990-04-20', state: 'Goa', emailVerified: true, termsAcceptedAt: new Date(),
    passwordHash: await bcrypt.hash('Customer1!' + randomBytes(12).toString('hex'), 10),
  });
  [adminToken, customerToken] = await Promise.all([createSession(admin), createSession(customer)]);
  sample = await Product.findOne({ sku: 'DEMO-IW-001' }).populate('brand category subcategory').lean();
  await startServer();
});

after(async () => {
  try {
    await closeServer();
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
    if (directory) {
      assert.equal(dirname(resolve(directory)),resolve(tmpdir()));
      assert.match(basename(directory),/^winestore-product-images-[a-z0-9]+$/i);
      await rm(directory,{recursive:true});
    }
  }
});

async function request(path, { method = 'GET', token, body } = {}, status = 200) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  let payload = body;
  if (body !== undefined && !(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const response = await fetch(`${baseUrl}/api${path}`, { method, headers, body: payload });
  const result = await response.json();
  assert.equal(response.status, status, `${method} ${path}: ${result.message}`);
  assert.equal(result.success, status < 400);
  if (status >= 400) assert.equal(result.data, null);
  return result.data;
}

function mutate(method, path, body, status = 200) {
  return request(path, { method, body, token: adminToken }, status);
}

function fixture(overrides = {}) {
  return {
    name: 'Fixture Rose Orchard', brand: String(sample.brand._id), category: String(sample.category._id),
    subcategory: String(sample.subcategory._id), countryOfOrigin: 'IN', stateOfOrigin: 'Goa', volumeMl: 750,
    alcoholPercentage: 12, classification: 'alcoholic', description: 'A fictional catalog fixture.', pricePaise: 123456,
    ...overrides,
  };
}

function form(fields, files) {
  const data = new FormData();
  for (const [field, value] of Object.entries(fields)) data.append(field, Array.isArray(value) ? JSON.stringify(value) : String(value));
  for (const { buffer, mime, name } of files) data.append('images', new Blob([buffer], { type: mime }), name);
  return data;
}

async function reviewed(fields) {
  return form({ ...fields, imageVerified: true, isPublished: true }, [
    { buffer: await image('webp'), mime: 'image/webp', name: 'upload-test.webp' },
  ]);
}

async function image(format) {
  return sharp({ create: { width: 12, height: 12, channels: 3, background: '#' + randomBytes(3).toString('hex') } }).toFormat(format).toBuffer();
}

test('development selects the project database and production respects inherited settings', () => {
  const local = { MONGODB_URI: 'mongodb://localhost:27017/winestore_db' };
  const conflicting = { MONGODB_URI: 'mongodb://localhost:27017/wine_store' };
  assert.deepEqual(databaseConfiguration({ ...conflicting, NODE_ENV: 'development' }, local), {
    uri: local.MONGODB_URI, dbName: 'winestore_db',
  });
  assert.deepEqual(databaseConfiguration({ ...conflicting, NODE_ENV: 'production' }, local), { uri: conflicting.MONGODB_URI });
  assert.equal(databaseConfiguration({ ...conflicting, NODE_ENV: 'test' }, local).dbName, database);
});

test('guests can browse catalog, product details, featured, new arrivals and related products', async () => {
  assert.deepEqual(await request('/health'), { server: 'up', mongodb: 'connected' });
  await Product.collection.updateOne({ _id: sample._id }, { $unset: { isPublished: 1 } });
  const catalog = await request('/products?limit=5');
  assert.equal(catalog.items.length, 5);
  assert.ok(catalog.pagination.total > 70 && catalog.pagination.total <= 100);
  const item = await request(`/products/${sample._id}`);
  assert.equal(item.name, sample.name);
  assert.equal(item.brand.name, sample.brand.name);
  assert.equal(item.category.name, sample.category.name);
  assert.deepEqual(item.images, [PRODUCT_PLACEHOLDER]);
  assert.equal(item.isPublished, true);
  assert.equal(item.stock.availableStock, (await Inventory.findOne({ product: sample._id })).availableStock);
  assert.equal(item.stock.inStock, true);
  assert.ok(!Object.hasOwn(item.stock, 'reservedStock'));
  assert.ok((await request('/products/featured')).items.every(({ isFeatured }) => isFeatured));
  const arrivals = await request('/products/new-arrivals?limit=2');
  assert.ok(arrivals.items[0].createdAt >= arrivals.items[1].createdAt);
  const related = await request(`/products/${sample._id}/related?limit=5`);
  assert.equal(related.items.length, 5);
  assert.ok(related.items.every((entry) => entry.category._id === item.category._id && entry._id !== item._id));
  await request('/products/invalid', {}, 400);
  await request(`/products/${new mongoose.Types.ObjectId()}`, {}, 404);
  const inactive = await Product.findOne({ isActive: false });
  await request(`/products/${inactive._id}`, {}, 404);
});

test('search covers all six catalog fields and treats keyword regex characters literally', async () => {
  const descriptionPhrase = sample.description.split(' with ').at(-1);
  for (const q of [sample.name, sample.sku, sample.brand.name, sample.category.name, sample.subcategory.name, descriptionPhrase]) {
    const result = await request(`/products/search?${new URLSearchParams({ q, limit: '50' })}`);
    assert.ok(result.items.some(({ _id }) => _id === String(sample._id)), q);
  }
  assert.equal((await request(`/products/search?${new URLSearchParams({ q: '.*' })}`)).pagination.total, 0);
  await request('/products/search', {}, 400);
});

test('filters, collections, all sort modes and pagination use current catalog data', async () => {
  const rated = await Product.findById(sample._id);
  rated.averageRating = 4.75;
  rated.reviewCount = 4;
  await rated.save();
  const params = new URLSearchParams({
    category: sample.category.slug, subcategory: String(sample.subcategory._id), brand: sample.brand.slug,
    collection: 'indian', countryOfOrigin: 'in', minPricePaise: String(sample.pricePaise), maxPricePaise: String(sample.pricePaise),
    volumeMl: String(sample.volumeMl), classification: sample.classification, minRating: '4.5', inStock: 'true',
  });
  const filtered = await request(`/products?${params}`);
  assert.deepEqual(filtered.items.map(({ _id }) => _id), [String(sample._id)]);
  const empty = await request('/products?inStock=false');
  assert.ok(empty.items.length > 0 && empty.items.every(({ stock }) => !stock.inStock));
  for (const origin of ['indian', 'international']) {
    const { items } = await request(`/products/collections/${origin}?limit=5`);
    assert.equal(items.length, 5);
    assert.ok(items.every(({ originCollection, countryOfOrigin }) => originCollection === origin && (countryOfOrigin === 'IN') === (origin === 'indian')));
  }
  for (const [sort, compare] of [
    ['price-asc', (a, b) => a.pricePaise <= b.pricePaise], ['price-desc', (a, b) => a.pricePaise >= b.pricePaise],
    ['name-asc', (a, b) => a.name.localeCompare(b.name, 'en') <= 0], ['name-desc', (a, b) => a.name.localeCompare(b.name, 'en') >= 0],
    ['latest', (a, b) => a.createdAt >= b.createdAt], ['rating', (a, b) => a.averageRating >= b.averageRating],
  ]) {
    const first = await request(`/products?sort=${sort}&limit=3`);
    assert.ok(first.items.slice(1).every((item, index) => compare(first.items[index], item)), sort);
    if (sort === 'price-asc') {
      const second = await request(`/products?sort=${sort}&limit=3&page=2`);
      assert.equal(second.pagination.page, 2);
      assert.equal(second.pagination.total, first.pagination.total);
      assert.ok(second.items.every((item) => !first.items.some((entry) => entry._id === item._id)));
      assert.ok(compare(first.items.at(-1), second.items[0]));
    }
  }
});

test('catalog rejects malformed filters, operator-shaped inputs and unauthorized mutations', async () => {
  for (const value of ['category%5B%24ne%5D=x', 'q=a&q=b', 'limit=51', 'minPricePaise=20&maxPricePaise=10', 'sort=unlisted', 'inStock=1']) {
    await request(`/products?${value}`, {}, 400);
  }
  await request('/admin/products', {}, 401);
  await request('/products', { method: 'POST', body: fixture() }, 401);
  await request('/products', { method: 'POST', token: customerToken, body: fixture() }, 403);
  await request('/admin/categories', { token: customerToken }, 403);
  await request(`/products/${sample._id}`, { method: 'DELETE', token: customerToken }, 403);
});

test('administrator creates, edits, features, deactivates, and reactivates products without changing price or references', async () => {
  product = await mutate('POST', '/products', fixture(), 201);
  assert.equal(product.isPublished, false);
  const publishedEarly = await mutate('PATCH', '/products/' + product._id, { isPublished: true });
  assert.equal(publishedEarly.isPublished, true);
  assert.match(product.sku, /^WS-[A-Z0-9-]+$/);
  assert.match(product.slug, /^fixture-rose-orchard-/);
  assert.deepEqual(product.images, [PRODUCT_PLACEHOLDER]);
  assert.equal(product.pricePaise, 123456);
  assert.equal(product.stock.initialized, true);
  assert.equal(product.stock.availableStock, 0);
  const internal = await Product.findById(product._id).lean();
  assert.ok(!Object.hasOwn(internal, 'availableStock'));
  assert.equal(await Inventory.countDocuments({ product: product._id }), 1);
  const changed = await mutate('PATCH', `/products/${product._id}`, { description: 'An updated fixture.', volumeMl: 500 });
  assert.equal(changed.volumeMl, 500);
  assert.equal(changed.description, 'An updated fixture.');
  assert.equal(changed.pricePaise, product.pricePaise);
  assert.equal(changed.slug, product.slug);
  await mutate('PATCH', `/products/${product._id}`, { pricePaise: 1 }, 400);
  assert.equal((await mutate('PATCH', `/admin/products/${product._id}/featured`, { isFeatured: true })).isFeatured, true);
  await Cart.create({ customer: customer._id, items: [{ product: product._id, quantity: 1 }] });
  await mutate('DELETE', `/products/${product._id}`);
  await request(`/products/${product._id}`, {}, 404);
  assert.equal((await mutate('GET', `/admin/products/${product._id}`)).isActive, false);
  assert.ok((await mutate('GET', `/admin/products?isActive=false&q=${product.sku}`)).items.some(({ _id }) => _id === product._id));
  assert.ok(await Cart.exists({ 'items.product': product._id }));
  await mutate('PATCH', '/admin/products/' + product._id + '/activate');
  const published = await mutate('PATCH', '/products/' + product._id, await reviewed({}));
  assert.match(published.images[0],/^\/uploads\/products\/wines\/red-wine\/[a-z0-9-]+-500ml-[a-f0-9]{12}\.webp$/);
  assert.equal((await fetch(baseUrl + published.images[0])).status,200);
  await request(`/products/${product._id}`);
  await mutate('PATCH', `/products/${product._id}`, { isPublished: false });
  await request(`/products/${product._id}`, {}, 404);
  await mutate('PATCH', `/products/${product._id}`, { isPublished: true });
  await request(`/products/${product._id}`);
  const actions = await AuditLog.find({ targetId: product._id, administrator: admin._id }).distinct('action');
  assert.deepEqual(actions.sort(), ['product.activate', 'product.create', 'product.deactivate', 'product.featured', 'product.update']);
});

test('invalid references, unsafe body fields, invalid quantities, prices and duplicates are rejected', async () => {
  const id = () => String(new mongoose.Types.ObjectId());
  for (const [changes, status] of [
    [{ brand: id() }, 400], [{ category: id() }, 400], [{ subcategory: id() }, 400], [{ brand: { $ne: null } }, 400],
    [{ pricePaise: -5 }, 400], [{ pricePaise: 1.5 }, 400], [{ volumeMl: 0 }, 400], [{ volumeMl: 1.5 }, 400],
    [{ alcoholPercentage: 110 }, 400], [{ alcoholPercentage: 0 }, 400], [{ availableStock: 100 }, 400],
    [{ sku: product.sku }, 409], [{ slug: product.slug }, 409],
  ]) await mutate('POST', '/products', fixture({ name: 'New test product', ...changes }), status);
  const beers = await Category.findOne({ slug: 'beers' });
  await mutate('POST', '/products', fixture({ category: String(beers._id) }), 400);
});

test('failure to initialize inventory leaves a recoverable draft outside the public catalog', async (context) => {
  const mocked = context.mock.method(Inventory, 'create', async () => { throw new Error('Fixture failure'); });
  try {
    await mutate('POST', '/products', fixture({ name: 'Staging failure sample', sku: 'DEMO-STAGED-TEST' }), 503);
  } finally {
    mocked.mock.restore();
  }
  const failed = await Product.findOne({ sku: 'DEMO-STAGED-TEST' });
  assert.equal(failed.isPublished, false);
  assert.equal(await Inventory.countDocuments({ product: failed._id }), 0);
  await request(`/products/${failed._id}`, {}, 404);
  assert.equal((await mutate('GET', `/admin/products/${failed._id}`)).stock.initialized, false);
  assert.ok(await AuditLog.exists({ targetId: failed._id, outcome: 'failure', action: 'product.create' }));
  await mutate('PATCH', '/products/' + failed._id, await reviewed({}));
  assert.equal((await request(`/products/${failed._id}`)).stock.inStock, false);
});

test('taxonomy CRUD protects references and removes inactive taxonomy products from the public catalog', async () => {
  // Use a fresh server for the remaining scenarios so the shared IP stays within the API rate limit.
  await startServer();
  const category = await mutate('POST', '/admin/categories', { name: 'Fixture Category' }, 201);
  const subcategory = await mutate('POST', '/admin/subcategories', { name: 'Fixture Subcategory', category: category._id }, 201);
  const brand = await mutate('POST', '/admin/brands', { name: 'Fixture Brand', countryOfOrigin: 'in', logo: 'https://example.test/logo.png' }, 201);
  assert.equal(brand.countryOfOrigin, 'IN');
  assert.equal(brand.logo, 'https://example.test/logo.png');
  await mutate('POST', '/admin/categories', { name: 'fixture category' }, 409);
  await mutate('POST', '/admin/subcategories', { name: 'Fixture Subcategory', category: category._id }, 409);
  await mutate('POST', '/admin/brands', { name: 'fixture brand' }, 409);
  await mutate('POST', '/admin/subcategories', { name: 'Invalid Parent', category: String(new mongoose.Types.ObjectId()) }, 400);
  await mutate('PATCH', `/admin/categories/${category._id}`, { name: 'Fixture Category Edited', description: 'Example category' });
  await mutate('PATCH', `/admin/subcategories/${subcategory._id}`, { name: 'Fixture Subcategory Edited' });
  await mutate('PATCH', `/admin/brands/${brand._id}`, { name: 'Fixture Brand Edited', logo: null, description: 'Example brand' });
  const demo = await mutate('POST', '/products', await reviewed(fixture({ name: 'Taxonomy product', category: category._id, subcategory: subcategory._id, brand: brand._id })), 201);
  assert.equal((await request(`/categories/${category._id}`)).productCount, 1);
  assert.equal((await request(`/categories/${category._id}/subcategories`))[0]._id, subcategory._id);
  assert.equal((await request(`/subcategories/${subcategory._id}`)).productCount, 1);
  assert.equal((await request(`/brands/${brand._id}`)).productCount, 1);
  assert.ok((await request('/categories')).some(({ _id }) => _id === category._id));
  assert.ok((await request('/subcategories')).some(({ _id }) => _id === subcategory._id));
  assert.ok((await request('/brands')).some(({ _id }) => _id === brand._id));
  await mutate('PATCH', `/admin/subcategories/${subcategory._id}`, { category: String(sample.category._id) }, 409);
  const empty = await mutate('POST', '/admin/subcategories', { name: 'Fixture Subcategory Edited', category: String(sample.category._id) }, 201);
  await mutate('PATCH', `/admin/subcategories/${empty._id}`, { category: category._id }, 409);
  const transferred = await mutate('PATCH', `/admin/subcategories/${empty._id}`, { category: category._id, name: 'Transferred empty subcategory' });
  assert.equal(transferred.category, category._id);

  await mutate('DELETE', `/admin/categories/${category._id}`);
  await request(`/categories/${category._id}`, {}, 404);
  await request(`/subcategories/${subcategory._id}`, {}, 404);
  await request(`/products/${demo._id}`, {}, 404);
  assert.ok((await mutate('GET', '/admin/categories')).some((item) => item._id === category._id && !item.isActive));
  await mutate('PATCH', `/admin/categories/${category._id}`, { isActive: true });
  await request(`/products/${demo._id}`);
  await mutate('DELETE', `/admin/subcategories/${subcategory._id}`);
  await request(`/products/${demo._id}`, {}, 404);
  await request('/admin/subcategories', {}, 401);
  const inactiveSubcategory = (await mutate('GET', '/admin/subcategories')).find((item) => item._id === subcategory._id);
  assert.equal(inactiveSubcategory.isActive, false);
  assert.equal(inactiveSubcategory.category, category._id);
  await mutate('PATCH', `/admin/subcategories/${subcategory._id}`, { isActive: true });
  await mutate('DELETE', `/admin/brands/${brand._id}`);
  await request(`/brands/${brand._id}`, {}, 404);
  await request(`/products/${demo._id}`, {}, 404);
  assert.ok((await mutate('GET', '/admin/brands')).some((item) => item._id === brand._id && !item.isActive));
  assert.ok(await Product.exists({ _id: demo._id, brand: brand._id, subcategory: subcategory._id, category: category._id }));
  assert.ok(await AuditLog.exists({ targetId: brand._id, action: 'brand.deactivate', administrator: admin._id }));
});

test('JPEG, PNG and WebP uploads can be served, retained, removed and replaced by the placeholder', async () => {
  const otherFiles = await readdir(directory);
  const files = await Promise.all(['jpeg', 'png', 'webp'].map(async (format) => ({ buffer: await image(format), mime: `image/${format}`, name: 'beverage.img' })));
  const created = await mutate('POST', '/products', form(fixture({ name: 'Image product' }), files), 201);
  assert.equal(created.images.length, 3);
  for (const [index, path] of created.images.entries()) {
    assert.match(path, /^\/uploads\/products\/[a-f\d-]+\.(jpg|png|webp)$/);
    const response = await fetch(`${baseUrl}${path}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), files[index].mime);
    assert.ok((await response.arrayBuffer()).byteLength > 0);
  }
  assert.equal((await fetch(`${baseUrl}/uploads/products/%2e%2e%2f.env`)).status, 404);
  assert.equal((await fetch(`${baseUrl}/uploads/products/%2e%2e%2fbanners%2fplaceholder.svg`)).status, 404);
  const change = await mutate('PATCH', `/products/${created._id}`, { images: [created.images[1]] });
  assert.deepEqual(change.images, [created.images[1]]);
  assert.equal((await fetch(`${baseUrl}${created.images[0]}`)).status, 404);
  const replaced = await mutate('PATCH', `/products/${created._id}`, form({ images: [created.images[1]] }, [files[0]]));
  assert.equal(replaced.images.length, 2);
  assert.equal(replaced.images[0], created.images[1]);
  assert.equal((await fetch(`${baseUrl}${replaced.images[1]}`)).status, 200);
  const cleared = await mutate('PATCH', `/products/${created._id}`, { images: [] });
  assert.deepEqual(cleared.images, [PRODUCT_PLACEHOLDER]);
  assert.equal((await fetch(`${baseUrl}${PRODUCT_PLACEHOLDER}`)).status, 200);
  assert.deepEqual(await readdir(directory), otherFiles);
});

test('upload validation rejects oversized, spoofed and unsupported files and removes partial uploads', async () => {
  const otherFiles = await readdir(directory);
  const png = { buffer: await image('png'), mime: 'image/png', name: 'fixture.png' };
  const bad = { buffer: Buffer.from('invalid image'), mime: 'image/png', name: 'bad.png' };
  const svg = { buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), mime: 'image/svg+xml', name: 'vector.svg' };
  const over = { buffer: Buffer.alloc(PRODUCT_IMAGE_MAX_BYTES + 1), mime: 'image/png', name: 'large.png' };
  const fields = fixture({ name: 'Rejected image product' });
  for (const files of [[png, bad], [{ ...png, mime: 'image/jpeg' }], [svg], [over], Array(6).fill(png)]) {
    await mutate('POST', '/products', form(fields, files), 400);
    assert.deepEqual(await readdir(directory), otherFiles);
  }
  await mutate('POST', '/products', form({ ...fields, sku: product.sku }, [png]), 409);
  assert.deepEqual(await readdir(directory), otherFiles);
  await mutate('PATCH', `/products/${product._id}`, { images: ['/uploads/products/other.png'] }, 400);
  await request('/products', { method: 'POST', token: customerToken, body: form(fields, [png]) }, 403);
});

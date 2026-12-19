const assert = require('node:assert/strict');
const { test, before, after } = require('node:test');
const { randomBytes } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { createServer, request: upstreamRequest } = require('node:http');
const { once } = require('node:events');
const { mkdtemp, unlink, rmdir } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const mongoose = require('mongoose');
const sharp = require('sharp');
const database = 'winestore_test_db';
const suffix = '_phase9_' + randomBytes(6).toString('hex');
mongoose.pluralize(name => name.toLowerCase() + suffix);
process.env.NODE_ENV = 'test';
process.env.FRONTEND_URL = 'http://localhost:4200';
process.env.ALLOWED_ORIGINS = 'https://preview.example.test';

const {
  databaseConfiguration, mongoOptions, validateRuntime, smtpConfiguration,
} = require('../config/environment');
const { publicOrigin } = require('../../frontend/scripts/vercel-hosting.cjs');
const migration = require('../../database/catalog-migration');
const { planImages } = require('../../database/migrate-images');
const { withLease } = require('../services/runtimeLeaseService');
const { MongoQuotaStore } = require('../middleware/rateLimitMiddleware');
const { decodeImage, saveImages, recoverImageCleanup, managedReference } = require('../services/imageService');
const { supportsTransactions, runTransaction } = require('../config/transactions');
const { seedAdministrator } = require('../seeders/adminSeeder');

const app = require('../app');
const { models } = require('../../database/indexes');
const { ImageCleanup, Product } = mongoose.models;
const transient = new Set();
const oid = () => new mongoose.Types.ObjectId();
const adminPassword = () => randomBytes(18).toString('hex') + 'A1!';
const env = () => ({
  NODE_ENV: 'production', FRONTEND_URL: 'https://shop.example.com',
  MONGODB_URI: 'mongodb+srv://fixture:secret@fixture.mongodb.net/winestore_db',
  JWT_ACCESS_SECRET: randomBytes(32).toString('hex'), JWT_REFRESH_SECRET: randomBytes(32).toString('hex'),
  IMAGE_STORAGE: 'cloudinary', CLOUDINARY_CLOUD_NAME: 'fixture', CLOUDINARY_API_KEY: '123456',
  CLOUDINARY_API_SECRET: randomBytes(24).toString('hex'),
  SMTP_HOST: 'mail.example.com', SMTP_USER: 'fixture', SMTP_PASSWORD: randomBytes(24).toString('hex'),
  SMTP_FROM: 'notices@example.com', TRUST_PROXY_HOPS: '1', PORT: '10081',
});
let server;
let origin;

before(async () => {
  await mongoose.connect('mongodb://127.0.0.1:27017/' + database, { dbName: database, serverSelectionTimeoutMS: 5000 });
  assert.equal(mongoose.connection.name, database);
  await Promise.all([ImageCleanup.init(), Product.init()]);
  server = createServer(app).listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = 'http://127.0.0.1:' + server.address().port;
});

after(async () => {
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  try {
    if (mongoose.connection.name === database) {
      const names = new Set([...transient, ...models.map(model => model.collection.collectionName)]);
      for (const name of names) {
        assert.ok(name.endsWith(suffix));
        await mongoose.connection.dropCollection(name).catch(error => {
          if (error.codeName !== 'NamespaceNotFound') throw error;
        });
      }
    }
  } finally { await mongoose.disconnect(); }
});

test('cloud environment preserves the remote URI, and tests always select the loopback test database', () => {
  const production = env();
  const file = { MONGODB_URI: 'mongodb://127.0.0.1:27017/winestore_db' };
  const db = databaseConfiguration(production, file);
  assert.equal(db.uri, production.MONGODB_URI);
  assert.equal(databaseConfiguration({ NODE_ENV: 'development', MONGODB_URI: production.MONGODB_URI }, file).uri, production.MONGODB_URI);
  assert.deepEqual(databaseConfiguration({ ...production, NODE_ENV: 'test' }, file),
    { uri: 'mongodb://127.0.0.1:27017/winestore_test_db', dbName: database });
  const config = validateRuntime(production, db);
  assert.equal(config.host, '0.0.0.0');
  assert.equal(config.port, 10081);
  assert.equal(config.options.maxPoolSize, 20);
  assert.equal(config.options.tls, true);
});

test('production rejects unsafe TLS, origins, missing services, weak admin credentials and enabled demo checkout', () => {
  for (const suffix of ['?tls=false', '?tlsInsecure=true', '?tlsAllowInvalidCertificates=true', '?tlsAllowInvalidHostnames=true']) {
    const production = env();
    assert.throws(() => mongoOptions({ uri: production.MONGODB_URI + suffix }, { cloud: true }), /MongoDB|TLS/);
  }
  for (const patch of [
    { FRONTEND_URL: 'http://app.example.com' }, { ALLOWED_ORIGINS: '*' },
    { FRONTEND_URL: 'https://app.example.com/' }, { IMAGE_STORAGE: 'local' }, { CLOUDINARY_API_SECRET: '' },
    { SMTP_PASSWORD: '' }, { DEMO_CHECKOUT_ENABLED: 'true' }, { ADMIN_EMAIL: 'admin@example.com', ADMIN_PASSWORD: 'Admin@123' },
    { JWT_ACCESS_SECRET: 'a'.repeat(48) }, { PORT: '0' }, { TRUST_PROXY_HOPS: '9' }, { MONGODB_URI: 'mongodb://127.0.0.1:27017/winestore_db' },
  ]) {
    const production = { ...env(), ...patch };
    assert.throws(() => validateRuntime(production, databaseConfiguration(production)), Error);
  }
  const production = { ...env(), ADMIN_EMAIL: 'admin@example.com', ADMIN_PASSWORD: adminPassword() };
  assert.doesNotThrow(() => validateRuntime(production, databaseConfiguration(production)));
  assert.equal(smtpConfiguration(production).requireTLS, true);
  assert.equal(smtpConfiguration({ ...production, SMTP_PORT: '465', SMTP_SECURE: 'true' }).secure, true);
});

test('the production entry point fails safely on missing configuration before starting HTTP', () => {
  const production = { ...process.env, ...env(), MONGODB_URI: '', ALLOWED_ORIGINS: '' };
  const result = spawnSync(process.execPath, [join(__dirname, '..', 'server.js')], { env: production, encoding: 'utf8', timeout: 30_000 });
  assert.ifError(result.error);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Startup failed: Configure a valid MONGODB_URI/);
  assert.ok(!result.stdout.includes('listening'));
});

test('CORS and CSRF independently enforce the exact origin allowlist', async () => {
  const approved = await fetch(origin + '/api/auth/login', { method: 'OPTIONS', headers: {
    Origin: 'https://preview.example.test', 'Access-Control-Request-Method': 'POST',
  } });
  assert.equal(approved.status, 204);
  assert.equal(approved.headers.get('Access-Control-Allow-Origin'), 'https://preview.example.test');
  assert.equal(approved.headers.get('Access-Control-Allow-Credentials'), 'true');
  for (const [source, header, status] of [
    ['https://Preview.example.test', '1', 403], ['https://preview.example.test', '0', 403],
    ['https://preview.example.test', '1', 400], ['https://other.example.test', '1', 403],
  ]) {
    const result = await fetch(origin + '/api/auth/login', { method: 'POST', headers: {
      Origin: source, 'X-CSRF-Protection': header, 'Content-Type': 'application/json',
    }, body: '{}' });
    assert.equal(result.status, status);
    if (source !== 'https://preview.example.test') assert.equal(result.headers.get('Access-Control-Allow-Origin'), null);
  }
});

test('the same-origin proxy forwards login, secure refresh rotation and logout cookies', async () => {
  const proxy = createServer((request, response) => {
    const upstream = upstreamRequest(origin, { path: request.url, method: request.method, headers: request.headers }, incoming => {
      response.writeHead(incoming.statusCode, incoming.headers);
      incoming.pipe(response);
    });
    upstream.on('error', () => response.writeHead(502).end());
    request.pipe(upstream);
  }).listen(0, '127.0.0.1');
  await once(proxy, 'listening');
  const publicUrl = 'http://127.0.0.1:' + proxy.address().port;
  const { ALLOWED_ORIGINS, REFRESH_COOKIE_SECURE } = process.env;
  process.env.ALLOWED_ORIGINS = publicUrl;
  process.env.REFRESH_COOKIE_SECURE = 'true';
  process.env.ADMIN_EMAIL = 'proxy-fixture@example.test';
  process.env.ADMIN_PASSWORD = adminPassword();
  process.env.JWT_ACCESS_SECRET = randomBytes(32).toString('hex');
  process.env.JWT_REFRESH_SECRET = randomBytes(32).toString('hex');
  const post = (action, body, cookie) => fetch(publicUrl + '/api/auth/' + action, {
    method: 'POST', headers: { Origin: publicUrl, 'X-CSRF-Protection': '1', 'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body),
  });
  try {
    await seedAdministrator();
    const login = await post('login', { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD });
    assert.equal(login.status, 200);
    const initial = await login.json();
    const [sessionCookie, ...attributes] = login.headers.getSetCookie()[0].split('; ');
    for (const required of ['Path=/api/auth', 'HttpOnly', 'Secure', 'SameSite=Lax']) {
      assert.ok(attributes.includes(required), 'Missing cookie attribute ' + required);
    }
    assert.ok(attributes.every(attribute => !/^domain=/i.test(attribute)));
    const refresh = await post('refresh', {}, sessionCookie);
    assert.equal(refresh.status, 200);
    const rotated = await refresh.json();
    assert.notEqual(rotated.data.accessToken, initial.data.accessToken);
    const next = refresh.headers.getSetCookie()[0];
    assert.ok(next.split(';')[0] !== sessionCookie, 'The refresh cookie must rotate');
    const logout = await post('logout', {}, next.split(';')[0]);
    assert.equal(logout.status, 200);
    assert.match(logout.headers.getSetCookie()[0], /^winestore_refresh=;/);
    const loggedOut = await post('refresh', {}, next.split(';')[0]);
    assert.equal(loggedOut.status, 401);
  } finally {
    process.env.ALLOWED_ORIGINS = ALLOWED_ORIGINS;
    if (REFRESH_COOKIE_SECURE === undefined) delete process.env.REFRESH_COOKIE_SECURE;
    else process.env.REFRESH_COOKIE_SECURE = REFRESH_COOKIE_SECURE;
    await new Promise(resolve => proxy.close(resolve));
  }
});

test('the database lease coordinates workers and the shared rate window counts concurrent requests', async () => {
  const hold = Promise.withResolvers();
  const acquired = Promise.withResolvers();
  const first = withLease('maintenance', 5_000, async assertHeld => {
    await assertHeld();
    acquired.resolve();
    await hold.promise;
    return 1;
  });
  try {
    await Promise.race([acquired.promise, first]);
    assert.equal(await withLease('maintenance', 5_000, () => 99), null);
  } finally { hold.resolve(); }
  assert.equal((await first).value, 1);
  assert.deepEqual(await withLease('maintenance', 5_000, () => 2), { value: 2 });
  const quotaA = new MongoQuotaStore('login');
  const quotaB = new MongoQuotaStore('login');
  for (const store of [quotaA, quotaB]) store.init({ windowMs: 10_000 });
  const results = await Promise.all([quotaA.increment('fixture'), quotaB.increment('fixture')]);
  assert.deepEqual(results.map(result => result.totalHits).sort(), [1, 2]);
  assert.equal(results[0].resetTime.getTime(), results[1].resetTime.getTime());
  assert.equal(await supportsTransactions(), false);
  assert.equal(await runTransaction(session => session), null);
});

function catalogDb(tag) {
  return { collection(name) {
    assert.ok(migration.names.includes(name));
    const physical = tag + '_' + name + suffix;
    transient.add(physical);
    return mongoose.connection.db.collection(physical);
  } };
}

test('catalog migration preserves identifiers, paise, stock and index options with an exclusive backup and replay verification', async () => {
  const source = catalogDb('source');
  const target = catalogDb('destination');
  const [category, subcategory, brand, product, inventory] = Array.from({ length: 5 }, oid);
  await source.collection('categories').insertOne({ _id: category, slug: 'category' });
  await source.collection('subcategories').insertOne({ _id: subcategory, category, slug: 'subcategory' });
  await source.collection('brands').insertOne({ _id: brand, slug: 'brand' });
  await source.collection('products').insertOne({ _id: product, category, subcategory, brand, sku: 'FIXTURE-01', slug: 'fixture-01', pricePaise: 8_999_999_999_999_997 });
  await source.collection('products').createIndex([['sku', 1]], { unique: true, name: 'fixture_sku_key' });
  await source.collection('inventories').insertOne({ _id: inventory, product, availableStock: 27, reservedStock: 0, lowStockThreshold: 5 });
  await source.collection('settings').insertOne({ _id: oid(), key: 'store', updatedBy: oid(), featureFlags: { checkoutSimulationEnabled: true } });
  await source.collection('stateregulations').insertOne({ _id: oid(), state: 'example', verified: true, verifiedBy: oid() });
  const snapshot = migration.sanitize(await migration.readCatalog(source));
  assert.equal(snapshot.settings.docs[0].updatedBy, undefined);
  assert.equal(snapshot.stateregulations.docs[0].verified, false);
  assert.equal(snapshot.settings.docs[0].featureFlags.checkoutSimulationEnabled, false);
  const previous = await migration.readCatalog(target);
  const plan = migration.planMigration(snapshot, previous);
  assert.equal(plan.products.missing.length, 1);
  const directory = await mkdtemp(join(tmpdir(), 'winestore-migration-test-'));
  let file;
  try {
    file = await migration.backup({ version: 1, source: snapshot, previous }, directory);
    assert.equal(String((await migration.readBackup(file)).source.products.docs[0]._id), String(product));
    assert.equal((await migration.applyCatalog(target, snapshot, plan)).products, 1);
    const current = await migration.readCatalog(target);
    assert.equal(current.products.docs[0].pricePaise, 8_999_999_999_999_997);
    assert.equal(current.inventories.docs[0].availableStock, 27);
    assert.equal(current.products.indexes[0].options.unique, true);
    assert.equal(migration.planMigration(snapshot, current).products.missing.length, 0);
    await target.collection('products').updateOne({ _id: product }, { $set: { pricePaise: 19 } });
    assert.equal(migration.planMigration(snapshot, await migration.readCatalog(target)).products.conflicts, 1);
  } finally {
    if (file) await unlink(file);
    await rmdir(directory);
  }
});

test('catalog preview rejects missing references and reserved demonstration units', async () => {
  const snapshot = await migration.readCatalog(catalogDb('empty'));
  const row = { _id: oid(), sku: 'INVALID-1', slug: 'invalid-1', category: oid(), brand: oid(), subcategory: oid() };
  snapshot.products.docs.push(row);
  assert.throws(() => migration.validateCatalog(snapshot), /reference/);
  snapshot.inventories.docs.push({ _id: oid(), product: row._id, availableStock: 1, reservedStock: 1 });
  assert.throws(() => migration.sanitize(snapshot), /reservations/);
  assert.throws(() => migration.explicitTarget({ MIGRATION_TARGET_URI: 'mongodb://127.0.0.1:27017/winestore_db',
    MIGRATION_TARGET_DATABASE: 'winestore_db' }), /remote MongoDB/);
});

test('the cloud storage boundary decodes raster content and defers deletion until references are absent', async () => {
  const environment = { IMAGE_STORAGE: 'cloudinary' };
  const uploaded = [];
  const removed = [];
  const cloud = 'fixture';
  const client = {
    cloud,
    async upload(contents, publicId, format) {
      assert.ok(contents.length);
      const url = `https://res.cloudinary.com/${cloud}/image/upload/v123/${publicId}.${format}`;
      uploaded.push(url);
      return { public_id: publicId, secure_url: url };
    },
    async destroy(id) { removed.push(id); return { result: 'ok' }; },
  };
  await assert.rejects(decodeImage({ buffer: Buffer.from('plain text'), mimetype: 'image/png' }), {statusCode:400});
  const raster = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#641c34' } }).png().toBuffer();
  const [url] = await saveImages([{ buffer: raster, mimetype: 'image/png' }], 'products', environment, () => client);
  assert.equal(uploaded.length, 1);
  const publicId = managedReference(url, cloud);
  assert.ok(publicId.startsWith('winestore/products/'));
  assert.equal(managedReference(url.replace('res.cloudinary.com', 'images.example.com'), cloud), null);
  assert.equal(managedReference(url + '?change=1', cloud), null);
  const row = { _id: oid(), images: [url] };
  await Product.collection.insertOne(row);
  await ImageCleanup.collection.updateOne({ _id: publicId }, { $set: { retryAt: new Date(0) } });
  await recoverImageCleanup(environment, () => client);
  assert.deepEqual(removed, []);
  assert.equal(await ImageCleanup.countDocuments({ _id: publicId }), 0);
  await Product.collection.deleteOne({ _id: row._id });
  await ImageCleanup.collection.insertOne({ _id: publicId, kind: 'products', retryAt: new Date(0) });
  await recoverImageCleanup(environment, () => client);
  assert.deepEqual(removed, [publicId]);
  assert.equal(await ImageCleanup.countDocuments({ _id: publicId }), 0);
});

test('the image transfer plans generated paths and hosting requires a public HTTPS proxy origin', async () => {
  const snapshot = await migration.readCatalog(catalogDb('images'));
  snapshot.products.docs.push({ images: ['/uploads/products/placeholder.svg',
    '/uploads/products/11111111-2222-3333-4444-555555555555.png', 'https://example.com/sample.png'] });
  const result = planImages(snapshot);
  assert.equal(result.length, 1);
  assert.equal(result[0].media.length, 1);
  assert.equal(publicOrigin('https://winestore.onrender.com'), 'https://winestore.onrender.com');
  for (const value of ['http://127.0.0.1:5000', 'https://localhost', 'https://api.example.test', 'https://foo.onrender.com/api']) {
    assert.throws(() => publicOrigin(value), Error);
  }
});


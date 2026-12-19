const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { createServer } = require('node:http');
const { before, after } = require('node:test');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

function customerFixtures() {
  const database = 'winestore_test_db';
  const uri = `mongodb://127.0.0.1:27017/${database}`;
  const suffix = '_phase6_' + randomBytes(8).toString('hex');
  Object.assign(process.env, {
    NODE_ENV: 'test', FRONTEND_URL: 'http://localhost:4200', DEMO_CHECKOUT_ENABLED: 'true',
    JWT_ACCESS_SECRET: randomBytes(64).toString('hex'), JWT_REFRESH_SECRET: randomBytes(64).toString('hex'),
    ADMIN_EMAIL: 'phase6-admin@example.test', ADMIN_PASSWORD: 'Fixture1!' + randomBytes(12).toString('hex'),
  });
  mongoose.pluralize((name) => name.toLowerCase() + suffix);
  const { models } = require('../../database/indexes');
  const { User, StateRegulation } = mongoose.models;
  const { seedAll } = require('../seeders/seed');
  const { issueSession } = require('../utils/generateToken');
  const password = 'Customer1!' + randomBytes(12).toString('hex');
  const state = 'Fictional Test Territory';
  const fixture = { models: mongoose.models, password, state, database };
  let server;
  let base;

  async function connect() {
    await mongoose.connect(uri, { dbName: database, serverSelectionTimeoutMS: 5000 });
    assert.equal(mongoose.connection.name, database);
  }

  async function session(user) {
    const { accessToken: access, refreshToken: refresh, session: info } = issueSession(user._id);
    await User.updateOne({ _id: user._id }, { $push: { refreshSessions: info } });
    return { access, refresh };
  }

  before(async () => {
    await connect();
    await seedAll();
    fixture.admin = await User.findOne({ role: 'admin' });
    const passwordHash = await bcrypt.hash(password, 10);
    const fields = {
      fullName: 'Fictional Demo Customer', mobileNumber: '+919876543210', state, dateOfBirth: '1990-01-01',
      emailVerified: true, termsAcceptedAt: new Date(), passwordHash,
    };
    fixture.customer = await User.create({ ...fields, email: 'phase6-customer@example.test' });
    fixture.other = await User.create({ ...fields, email: 'phase6-other@example.test' });
    [fixture.login, fixture.otherLogin, fixture.adminLogin] = await Promise.all([
      session(fixture.customer), session(fixture.other), session(fixture.admin),
    ]);
    fixture.rule = await StateRegulation.create({ state, verified: true, allowed: true, minimumAge: 21, notes: 'Fictional test fixture only.' });
    await restartServer();
  });

  async function restartServer() {
    if (server?.listening) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    delete require.cache[require.resolve('../app')];
    server = createServer(require('../app')).listen(0, '127.0.0.1');
    await once(server, 'listening');
    base = `http://127.0.0.1:${server.address().port}/api`;
  }

  after(async () => {
    try {
      if (server?.listening) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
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

  async function request(path, { method = 'GET', access = fixture.login.access, key, body, headers = {}, details = false } = {}, expected = 200) {
    const form = body instanceof FormData;
    const response = await fetch(base + path, {
      method, headers: {
        ...(access ? { Authorization: `Bearer ${access}` } : {}), ...(key ? { 'Idempotency-Key': key } : {}),
        ...(body !== undefined && !form ? { 'Content-Type': 'application/json' } : {}), ...headers,
      },
      body: body === undefined || form ? body : JSON.stringify(body),
    });
    const result = await response.json();
    const statuses = Array.isArray(expected) ? expected : [expected];
    assert.ok(statuses.includes(response.status), `${method} ${path} returned ${response.status}: ${result.message}`);
    assert.equal(result.success, response.status < 400);
    return details ? { ...result, status: response.status, headers: response.headers } : result.data;
  }

  function address(changes = {}) {
    return { recipientName: 'Fictional Recipient', phoneNumber: '9876543210', line1: 'Sandbox Line One', line2: 'Test building',
      landmark: 'Fictional Landmark', city: 'Fixture City', state, postalCode: '123456', addressType: 'home', ...changes };
  }

  return Object.assign(fixture, { request, address, connect, session, restartServer, randomKey: randomUUID,
    url: (path) => `${base.slice(0, -4)}${path}` });
}

module.exports = customerFixtures;

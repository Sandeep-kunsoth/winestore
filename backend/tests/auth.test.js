const assert = require('node:assert/strict');
const { createHash, randomBytes, randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { mkdtemp, readdir, readFile, rmdir, unlink } = require('node:fs/promises');
const { createServer } = require('node:http');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { after, before, test } = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');

const DATABASE = 'winestore_test_db';
const ORIGIN = 'http://localhost:4200';
const suffix = '_phase2_' + randomBytes(8).toString('hex');
const email = 'customer-' + suffix.slice(-16) + '@example.test';
const adminEmail = 'admin-' + suffix.slice(-16) + '@example.test';
const newEmail = 'new-' + suffix.slice(-16) + '@example.test';
const missingEmail = 'missing-' + suffix.slice(-16) + '@example.test';
const testPassword = () => 'Test1!' + randomBytes(8).toString('hex');
const originalPassword = testPassword();
const adminPassword = testPassword();
const dateOfBirth = '1990-04-20';

Object.assign(process.env, {
  NODE_ENV: 'test',
  FRONTEND_URL: ORIGIN,
  JWT_ACCESS_SECRET: randomBytes(64).toString('hex'),
  JWT_REFRESH_SECRET: randomBytes(64).toString('hex'),
  ADMIN_EMAIL: adminEmail,
  ADMIN_PASSWORD: adminPassword,
});
delete process.env.SMTP_HOST;

// Every run gets its own collections inside the explicitly named test database.
mongoose.pluralize((name) => name.toLowerCase() + suffix);
const app = require('../app');
const User = require('../models/User');
const StateRegulation = require('../models/StateRegulation');
const { seedAdministrator } = require('../seeders/adminSeeder');
const { isEligible } = require('../services/ageVerificationService');

let server;
let baseUrl;
let outbox;

before(async () => {
  outbox = await mkdtemp(join(tmpdir(), 'winestore-test-mail-'));
  process.env.DEV_MAIL_DIRECTORY = outbox;
  await mongoose.connect('mongodb://127.0.0.1:27017/' + DATABASE, {
    dbName: DATABASE, serverSelectionTimeoutMS: 5000,
  });
  assert.equal(mongoose.connection.name, DATABASE);
  await Promise.all([User.init(), StateRegulation.init()]);
  server = createServer(app).listen(0, '127.0.0.1');
  await once(server, 'listening');
  baseUrl = 'http://127.0.0.1:' + server.address().port;
});

after(async () => {
  try {
    if (server?.listening) {
      await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    }
    if (mongoose.connection.readyState === mongoose.STATES.connected) {
      assert.equal(mongoose.connection.name, DATABASE);
      for (const model of Object.values(mongoose.models)) {
        const name = model.collection.collectionName;
        assert.ok(name.endsWith(suffix));
        await mongoose.connection.dropCollection(name).catch((error) => {
          if (error.codeName !== 'NamespaceNotFound') throw error;
        });
      }
    }
  } finally {
    await mongoose.disconnect();
    if (outbox) {
      for (const name of await readdir(outbox)) await unlink(join(outbox, name));
      await rmdir(outbox);
    }
  }
});

async function request(path, { method = 'GET', body, access, cookie, csrf = false, headers = {} } = {}) {
  const response = await fetch(baseUrl + '/api' + path, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(access ? { Authorization: 'Bearer ' + access } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...(csrf ? { Origin: ORIGIN, 'X-CSRF-Protection': '1' } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await response.json();
  const setCookie = response.headers.get('set-cookie');
  return { status: response.status, json, setCookie, cookie: setCookie?.split(';', 1)[0], headers: response.headers };
}

async function signIn(emailAddress, password) {
  return request('/auth/login', { method: 'POST', csrf: true, body: { email: emailAddress, password } });
}

async function emailCode(to, subject, previous = '') {
  for (let attempt = 0; attempt < 80; attempt++) {
    for (const name of await readdir(outbox)) {
      let message;
      try {
        message = JSON.parse(await readFile(join(outbox, name), 'utf8'));
      } catch (error) {
        if (error instanceof SyntaxError) continue;
        throw error;
      }
      if (message.to === to && message.subject === subject) {
        assert.equal(message.transport, 'local-development-only');
        const code = /Code: ([a-f0-9]{64})$/.exec(message.text)?.[1];
        assert.ok(code, 'local mail includes a valid single-use code');
        if (code !== previous) return code;
      }
    }
    await delay(50);
  }
  throw new Error('No matching local test email was delivered.');
}

function assertPrivateFieldsAbsent(user) {
  for (const field of ['passwordHash', 'emailVerification', 'passwordReset', 'refreshSessions']) {
    assert.equal(Object.hasOwn(user, field), false, field + ' should be private');
  }
}

test('Phase 1 health still reports the active MongoDB connection', async () => {
  const result = await request('/health');
  assert.equal(result.status, 200);
  assert.deepEqual(result.json.data, { server: 'up', mongodb: 'connected' });
});

test('Phase 2 authentication and profiles through Express and MongoDB', async (context) => {
  const registration = {
    fullName: 'Test Customer',
    email: email.toUpperCase(),
    mobileNumber: '9876543210',
    dateOfBirth,
    password: originalPassword,
    confirmPassword: originalPassword,
    termsAccepted: true,
  };
  let firstVerificationCode;
  let customer;
  let admin;
  let current;
  let currentPassword = originalPassword;

  await context.test('registers a customer without state, signs in immediately, hashes the password, and rejects duplicates', async () => {
    const result = await request('/auth/register', { method: 'POST', body: registration });
    assert.equal(result.status, 201, result.json.message);
    assert.ok(result.json.data.accessToken);
    assert.equal(result.json.data.role, 'customer');
    assert.equal(result.json.data.user.emailVerified, false);
    assert.match(result.setCookie, /;\s*HttpOnly/i);
    assert.equal((await request('/auth/me', { access: result.json.data.accessToken })).status, 200);
    customer = await User.findOne({ email }).select('+passwordHash +emailVerification');
    assert.ok(customer);
    assert.equal(customer.role, 'customer');
    assert.equal(customer.mobileNumber, '+919876543210');
    assert.equal(customer.emailVerified, false);
    assert.ok(customer.termsAcceptedAt instanceof Date);
    assert.ok(await bcrypt.compare(originalPassword, customer.passwordHash));
    assert.ok(customer.passwordHash !== originalPassword);
    assertPrivateFieldsAbsent(customer.toJSON());
    firstVerificationCode = await emailCode(email, 'Verify your Winestore email');
    assert.ok(customer.emailVerification.hash ===
      createHash('sha256').update(firstVerificationCode).digest('hex'));
    assert.ok(customer.emailVerification.expiresAt.getTime() > Date.now());
    const duplicate = await request('/auth/register', { method: 'POST', body: registration });
    assert.equal(duplicate.status, 409);
  });

  await context.test('rejects invalid, future, weak, mismatched, and privileged registration fields', async () => {
    const invalidRegistrations = [
      { dateOfBirth: '2000-02-30' }, { dateOfBirth: '2999-01-01' },
      { password: 'weak', confirmPassword: 'weak' }, { confirmPassword: 'wrong' },
      { role: 'admin' }, { termsAccepted: 'true' }, { mobileNumber: '123' },
    ];
    for (const invalid of invalidRegistrations) {
      const result = await request('/auth/register', { method: 'POST', body: { ...registration, ...invalid } });
      assert.equal(result.status, 400);
    }
    assert.equal(await User.countDocuments({ role: 'customer' }), 1);
  });

  await context.test('atomically enforces a single admin and keeps the original password on reseeding', async () => {
    const results = await Promise.all([seedAdministrator(), seedAdministrator()]);
    assert.deepEqual(results.sort(), [false, true]);
    const existing = await User.findOne({ role: 'admin' }).select('+passwordHash');
    assert.ok(await bcrypt.compare(adminPassword, existing.passwordHash));
    await assert.rejects(
      User.collection.insertOne({ role: 'admin', email: 'competing@example.test' }),
      (error) => error.code === 11000 && error.keyPattern?.role === 1,
    );
    try {
      process.env.ADMIN_PASSWORD = testPassword();
      assert.equal(await seedAdministrator(), false);
      process.env.NODE_ENV = 'production';
      process.env.ADMIN_PASSWORD = 'weak-demo';
      await assert.rejects(seedAdministrator(), /strong password/);
    } finally {
      process.env.NODE_ENV = 'test';
      process.env.ADMIN_PASSWORD = adminPassword;
    }
    const unchanged = await User.findById(existing._id).select('+passwordHash');
    assert.ok(unchanged.passwordHash === existing.passwordHash);
    assert.equal(await User.countDocuments({ role: 'admin' }), 1);

    const weakPassword = 'weak-demo';
    const localOnlyHash = await bcrypt.hash(weakPassword, 12);
    await User.updateOne({ _id: existing._id }, { $set: { passwordHash: localOnlyHash } });
    process.env.NODE_ENV = 'production';
    try {
      assert.equal((await signIn(adminEmail, weakPassword)).status, 403);
    } finally {
      process.env.NODE_ENV = 'test';
      await User.updateOne({ _id: existing._id }, { $set: { passwordHash: existing.passwordHash } });
    }
  });

  await context.test('allows unverified sign-in, issues replacement codes and consumes a code only once', async () => {
    assert.equal((await signIn(email, originalPassword)).status, 200);
    const resend = await request('/auth/resend-verification', { method: 'POST', body: { email } });
    const unknown = await request('/auth/resend-verification', { method: 'POST', body: { email: missingEmail } });
    assert.equal(resend.status, 200);
    assert.deepEqual(resend.json, unknown.json);
    const token = await emailCode(email, 'Verify your Winestore email', firstVerificationCode);
    const verify = (code) => request('/auth/verify-email', { method: 'POST', body: { token: code } });
    assert.equal((await verify(firstVerificationCode)).status, 400);
    const consumed = await Promise.all([verify(token), verify(token)]);
    assert.deepEqual(consumed.map((result) => result.status).sort(), [200, 400]);
  });

  await context.test('logs in both roles and rejects incorrect, missing and expired credentials', async () => {
    assert.equal((await signIn(email, testPassword())).status, 401);
    current = await signIn(email, originalPassword);
    assert.equal(current.status, 200, current.json.message);
    assert.equal(current.json.data.role, 'customer');
    assert.equal(current.json.data.redirectPath, '/');
    assert.equal(current.json.data.expiresIn, 900);
    assert.equal(current.headers.get('cache-control'), 'no-store');
    assert.match(current.setCookie, /;\s*HttpOnly/i);
    assert.match(current.setCookie, /;\s*SameSite=Lax/i);
    assert.match(current.setCookie, /;\s*Path=\/api\/auth/i);
    assert.equal(Object.hasOwn(current.json.data, 'refreshToken'), false);
    assertPrivateFieldsAbsent(current.json.data.user);
    const saved = await User.findById(customer._id).select('+refreshSessions');
    assert.ok(saved.refreshSessions.some((entry) => entry.tokenHash ===
      createHash('sha256').update(current.cookie.slice(current.cookie.indexOf('=') + 1)).digest('hex')));

    process.env.NODE_ENV = 'production';
    try {
      admin = await signIn(adminEmail, adminPassword);
    } finally {
      process.env.NODE_ENV = 'test';
    }
    assert.equal(admin.status, 200);
    assert.equal(admin.json.data.role, 'admin');
    assert.equal(admin.json.data.redirectPath, '/admin/dashboard');
    assert.match(admin.setCookie, /;\s*Secure/i);
    assert.equal((await request('/auth/me')).status, 401);

    const claims = jwt.decode(current.json.data.accessToken);
    const expired = jwt.sign({
      sub: claims.sub, sid: claims.sid, jti: randomUUID(), tokenUse: 'access',
      iss: 'winestore', aud: 'winestore-api',
    }, process.env.JWT_ACCESS_SECRET, { algorithm: 'HS256', expiresIn: -1 });
    const rejected = await request('/auth/me', { access: expired });
    assert.equal(rejected.status, 401);
    assert.match(rejected.json.message, /invalid or expired/);
    const me = await request('/auth/me', { access: current.json.data.accessToken });
    assert.equal(me.status, 200);
    assertPrivateFieldsAbsent(me.json.data);
  });

  await context.test('enforces CSRF and origin checks, rotates a refresh token, and revokes on replay', async () => {
    const refresh = (session, options = {}) => request('/auth/refresh', {
      method: 'POST', csrf: true, cookie: session.cookie, ...options,
    });
    assert.equal((await refresh(current, { csrf: false })).status, 403);
    assert.equal((await refresh(current, { headers: { Origin: 'http://localhost:4201' } })).status, 403);
    assert.equal((await refresh({ cookie: 'winestore_refresh=invalid' })).status, 401);
    const rotated = await refresh(current);
    assert.equal(rotated.status, 200, rotated.json.message);
    assert.ok(rotated.cookie !== current.cookie);
    assert.ok(rotated.json.data.accessToken !== current.json.data.accessToken);
    assert.equal((await refresh(current)).status, 401);
    assert.equal((await refresh(rotated)).status, 401);
    assert.equal((await request('/auth/me', { access: rotated.json.data.accessToken })).status, 401);
  });

  await context.test('logout revokes the active access and refresh credentials', async () => {
    current = await signIn(email, originalPassword);
    assert.equal(current.status, 200);
    const logout = await request('/auth/logout', { method: 'POST', cookie: current.cookie, csrf: true });
    assert.equal(logout.status, 200);
    assert.match(logout.setCookie, /^winestore_refresh=;/);
    assert.equal((await request('/auth/me', { access: current.json.data.accessToken })).status, 401);
    const revoked = await request('/auth/refresh', { method: 'POST', cookie: current.cookie, csrf: true });
    assert.equal(revoked.status, 401);
  });

  await context.test('blocks disabled accounts and restricts profile requests to the authenticated customer', async () => {
    current = await signIn(email, originalPassword);
    assert.equal(current.status, 200);
    const access = current.json.data.accessToken;
    await User.updateOne({ _id: customer._id }, { $set: { status: 'blocked' } });
    try {
      assert.equal((await signIn(email, originalPassword)).status, 403);
      assert.equal((await request('/auth/me', { access })).status, 403);
    } finally {
      await User.updateOne({ _id: customer._id }, { $set: { status: 'active' } });
    }
    assert.equal((await request('/users/profile')).status, 401);
    assert.equal((await request('/users/profile', { access: admin.json.data.accessToken })).status, 403);
    const profile = await request('/users/profile', { access });
    assert.equal(profile.json.data.email, email);
    assertPrivateFieldsAbsent(profile.json.data);

    const update = (body) => request('/users/profile', { method: 'PATCH', body, access });
    for (const body of [
      { role: 'admin' }, { status: 'blocked' }, { userId: admin.json.data.user._id },
      { passwordHash: 'fake' }, { emailVerified: false },
    ]) {
      assert.equal((await update(body)).status, 400);
    }
    assert.equal((await update({ mobileNumber: '9876543211' })).status, 400);
    assert.equal((await update({ state: 'Other Territory', currentPassword: testPassword() })).status, 401);
    const updated = await update({ fullName: 'Updated Customer', profileImage: 'https://example.test/profile.png' });
    assert.equal(updated.status, 200, updated.json.message);
    assert.equal(updated.json.data.fullName, 'Updated Customer');
    assert.equal(updated.json.data.role, 'customer');
  });

  await context.test('hides account existence, expires reset codes, consumes once and revokes all sessions', async () => {
    const second = await signIn(email, originalPassword);
    assert.equal(second.status, 200);
    const forgot = (emailAddress) => request('/auth/forgot-password', { method: 'POST', body: { email: emailAddress } });
    const known = await forgot(email);
    const unknown = await forgot(missingEmail);
    assert.equal(known.status, 200);
    assert.deepEqual(known.json, unknown.json);
    const oldCode = await emailCode(email, 'Reset your Winestore password');
    await User.updateOne({ _id: customer._id }, { $set: { 'passwordReset.expiresAt': new Date(Date.now() - 1000) } });
    const reset = (token, password) => request('/auth/reset-password', {
      method: 'POST', body: { token, password, confirmPassword: password },
    });
    assert.equal((await reset(oldCode, testPassword())).status, 400);
    assert.equal((await forgot(email)).status, 200);
    const code = await emailCode(email, 'Reset your Winestore password', oldCode);
    currentPassword = testPassword();
    const results = await Promise.all([reset(code, currentPassword), reset(code, currentPassword)]);
    assert.deepEqual(results.map((result) => result.status).sort(), [200, 400]);
    for (const session of [current, second]) {
      assert.equal((await request('/auth/me', { access: session.json.data.accessToken })).status, 401);
      assert.equal((await request('/auth/refresh', { method: 'POST', csrf: true, cookie: session.cookie })).status, 401);
    }
    assert.equal((await signIn(email, originalPassword)).status, 401);
    current = await signIn(email, currentPassword);
    assert.equal(current.status, 200);
  });

  await context.test('changes passwords with reauthentication and re-verifies a changed email', async () => {
    const newPassword = testPassword();
    const change = await request('/auth/change-password', {
      method: 'PATCH',
      access: current.json.data.accessToken,
      body: { currentPassword, newPassword, confirmPassword: newPassword },
    });
    assert.equal(change.status, 200);
    assert.equal((await request('/auth/me', { access: current.json.data.accessToken })).status, 401);
    current = await signIn(email, newPassword);
    assert.equal(current.status, 200);
    const updated = await request('/users/profile', {
      method: 'PATCH', access: current.json.data.accessToken,
      body: { email: newEmail, currentPassword: newPassword },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.json.data.emailVerified, false);
    assert.match(updated.setCookie, /^winestore_refresh=;/);
    assert.equal((await request('/auth/me', { access: current.json.data.accessToken })).status, 401);
    assert.equal((await signIn(newEmail, newPassword)).status, 200);
    const token = await emailCode(newEmail, 'Verify your Winestore email');
    assert.equal((await request('/auth/verify-email', { method: 'POST', body: { token } })).status, 200);
    assert.equal((await signIn(newEmail, newPassword)).status, 200);
  });

  await context.test('denies missing, unverified, prohibited, or under-age regional eligibility', async () => {
    const candidate = { state: 'Fixture Territory', dateOfBirth: new Date(dateOfBirth) };
    const asOf = new Date('2024-04-19T10:00:00Z');
    assert.equal(await isEligible(candidate, asOf), false);
    const rule = await StateRegulation.create({ state: candidate.state, minimumAge: 30, allowed: true });
    assert.equal(await isEligible(candidate, asOf), false);
    await StateRegulation.updateOne({ _id: rule._id }, { $set: { verified: true, minimumAge: 34 } });
    assert.equal(await isEligible(candidate, asOf), false);
    assert.equal(await isEligible(candidate, new Date('2024-04-20T10:00:00Z')), true);
    await StateRegulation.updateOne({ _id: rule._id }, { $set: { allowed: false } });
    assert.equal(await isEligible(candidate, asOf), false);
  });

  await context.test('applies an auth-specific request limit', async () => {
    const body = { ...registration, email: newEmail };
    const lastAllowed = await request('/auth/register', { method: 'POST', body });
    assert.equal(lastAllowed.status, 409);
    const limited = await request('/auth/register', { method: 'POST', body });
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get('retry-after')) > 0);
  });
});

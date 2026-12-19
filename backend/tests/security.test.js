const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { test } = require('node:test');
const jwt = require('jsonwebtoken');
const calculateAge = require('../utils/calculateAge');
const adminMiddleware = require('../middleware/adminMiddleware');
const customerMiddleware = require('../middleware/customerMiddleware');
const ownershipMiddleware = require('../middleware/ownershipMiddleware');
const csrfMiddleware = require('../middleware/csrfMiddleware');
const { assertTokenConfiguration, issueSession, verifyToken } = require('../utils/generateToken');

function accepted(middleware, request) {
  let nextCalls = 0;
  middleware(request, {}, () => { nextCalls += 1; });
  assert.equal(nextCalls, 1);
}

function rejected(middleware, request, statusCode) {
  assert.throws(() => middleware(request, {}, () => assert.fail('access should be denied')), { statusCode });
}

test('authorizes administrator and customer actions by server-side role', () => {
  const customer = { user: { role: 'customer' } };
  const admin = { user: { role: 'admin' } };
  rejected(adminMiddleware, {}, 401);
  rejected(adminMiddleware, customer, 403);
  accepted(adminMiddleware, admin);
  rejected(customerMiddleware, admin, 403);
  accepted(customerMiddleware, customer);
});

test('ownership checks the owner from a server-loaded record and denies other users', () => {
  const authorize = ownershipMiddleware((request) => request.record?.ownerId);
  const own = { user: { _id: 'owner' }, record: { ownerId: 'owner' } };
  accepted(authorize, own);
  rejected(authorize, { ...own, user: { _id: 'other' } }, 403);
  rejected(authorize, { user: own.user }, 403);
  rejected(authorize, { record: own.record }, 401);
  rejected(authorize, { ...own, user: { _id: 'admin', role: 'admin' } }, 403);
});

test('CSRF requires the configured origin and the custom header', () => {
  process.env.FRONTEND_URL = 'http://localhost:4200';
  const makeRequest = (values) => ({ get: (header) => values[header] });
  accepted(csrfMiddleware, makeRequest({ Origin: process.env.FRONTEND_URL, 'X-CSRF-Protection': '1' }));
  rejected(csrfMiddleware, makeRequest({ Origin: 'null', 'X-CSRF-Protection': '1' }), 403);
  rejected(csrfMiddleware, makeRequest({ Origin: process.env.FRONTEND_URL }), 403);
  rejected(csrfMiddleware, makeRequest({ 'X-CSRF-Protection': '1' }), 403);
});

test('enforces independent signing keys and verifies token purpose and lifetime', () => {
  process.env.JWT_ACCESS_SECRET = randomBytes(64).toString('hex');
  process.env.JWT_REFRESH_SECRET = process.env.JWT_ACCESS_SECRET;
  assert.throws(assertTokenConfiguration, /separate JWT/);
  process.env.JWT_REFRESH_SECRET = randomBytes(64).toString('hex');
  const { accessToken, refreshToken } = issueSession('123456789012345678901234', randomUUID());
  const access = verifyToken(accessToken, 'access');
  const refresh = verifyToken(refreshToken, 'refresh');
  assert.equal(access.exp - access.iat, 900);
  assert.equal(refresh.exp - refresh.iat, 604800);
  assert.notEqual(access.jti, refresh.jti);
  assert.throws(() => verifyToken(refreshToken, 'access'), { statusCode: 401 });
  assert.throws(() => verifyToken(accessToken, 'refresh'), { statusCode: 401 });
  const wrongSignature = jwt.sign(access, randomBytes(64).toString('hex'), { algorithm: 'HS256' });
  assert.throws(() => verifyToken(wrongSignature, 'access'), { statusCode: 401 });
  assert.throws(() => verifyToken('invalid', 'access'), { statusCode: 401 });
});

test('uses India calendar dates at birthdays and rejects invalid or future birth dates', () => {
  const birth = new Date('2000-08-15');
  assert.equal(calculateAge(birth, new Date('2024-08-14T18:29:59Z')), 23);
  assert.equal(calculateAge(birth, new Date('2024-08-14T18:30:00Z')), 24);
  assert.equal(calculateAge(new Date('2004-02-29'), new Date('2025-02-28T12:00:00Z')), 20);
  assert.equal(calculateAge(new Date('2004-02-29'), new Date('2025-03-01T12:00:00Z')), 21);
  assert.equal(calculateAge(new Date('2999-01-01')), null);
  assert.equal(calculateAge(new Date('bad value')), null);
});

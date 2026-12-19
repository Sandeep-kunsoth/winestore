const { join } = require('node:path');
const dotenv = require('dotenv');
const { mongo } = require('mongoose');
const { isStrongPassword } = require('../utils/passwordUtils');

const LOCAL_MONGODB = 'mongodb://127.0.0.1:27017/';
const TEST_DB = 'winestore_test_db';
const LOOPBACK = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;

function isLocalMongo(uri) {
  return typeof uri === 'string' && uri.startsWith('mongodb://') &&
    LOOPBACK.test(uri.slice('mongodb://'.length).split(/[/?]/, 1)[0].split('@').at(-1));
}

function databaseConfiguration(environment, projectFile = {}) {
  const mode = environment.NODE_ENV ?? 'development';
  if (mode === 'test') return { uri: LOCAL_MONGODB + TEST_DB, dbName: TEST_DB };
  const configured = environment.MONGODB_URI;
  if (mode === 'development' && (!configured || isLocalMongo(configured))) {
    const fileUri = projectFile.MONGODB_URI;
    if (fileUri && !isLocalMongo(fileUri)) return { uri: fileUri };
    // Keep the established local database even when a shell exports an older database name.
    const uri = fileUri || (configured && /\/winestore_db(?:\?|$)/.test(configured) ? configured : null);
    return { uri: uri || LOCAL_MONGODB + 'winestore_db', dbName: 'winestore_db' };
  }
  return { uri: configured, ...(environment.MONGODB_DB_NAME ? { dbName: environment.MONGODB_DB_NAME } : {}) };
}

function loadEnvironment() {
  const { parsed = {} } = dotenv.config({ path: join(__dirname, '..', '.env'), quiet: true });
  return databaseConfiguration(process.env, parsed);
}

function mongoOptions(database, { cloud = false } = {}) {
  let parsed;
  try { parsed = new mongo.MongoClient(database.uri).options; }
  catch { throw new Error('Configure a valid MONGODB_URI.'); }
  const dbName = database.dbName ?? parsed.dbName;
  if (!dbName || !/^[A-Za-z0-9_-]{1,63}$/.test(dbName)) throw new Error('Configure an explicit MongoDB database name.');
  const local = isLocalMongo(database.uri);
  if (parsed.tlsInsecure || parsed.rejectUnauthorized === false || parsed.checkServerIdentity || parsed.allowPartialTrustChain) {
    throw new Error('MongoDB TLS certificate and hostname validation must remain enabled.');
  }
  if ((cloud || !local) && (local || parsed.tls === false || !parsed.credentials || ['test', TEST_DB, 'admin', 'local', 'config'].includes(dbName))) {
    throw new Error('Use an authenticated remote MongoDB URI with TLS and an explicit application database.');
  }
  if (dbName === TEST_DB && !local) throw new Error('The automated test database must use loopback MongoDB.');
  return {
    dbName, appName: 'winestore', minPoolSize: 0, maxPoolSize: cloud ? 20 : 10, maxConnecting: 2,
    serverSelectionTimeoutMS: cloud ? 10_000 : 5_000, connectTimeoutMS: 10_000,
    socketTimeoutMS: 45_000, waitQueueTimeoutMS: 5_000,
    ...(!local ? { tls: true } : {}),
  };
}

function allowedOrigins(environment = process.env) {
  return [...new Set([environment.FRONTEND_URL, ...(environment.ALLOWED_ORIGINS ?? '').split(',').map(value => value.trim())].filter(Boolean))];
}

function validateOrigins(environment, production) {
  if (!environment.FRONTEND_URL) throw new Error('FRONTEND_URL is required.');
  for (const origin of allowedOrigins(environment)) {
    const url = URL.parse(origin);
    if (!url || url.origin !== origin || !['http:', 'https:'].includes(url.protocol) ||
        (production && (url.protocol !== 'https:' || /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(url.hostname)))) {
      throw new Error('Configure exact application origins without paths or trailing slashes. Production origins require HTTPS.');
    }
  }
}

function smtpConfiguration(environment = process.env) {
  const { SMTP_HOST: host, SMTP_PORT, SMTP_SECURE, SMTP_USER: user, SMTP_PASSWORD: pass, SMTP_FROM: from } = environment;
  const production = environment.NODE_ENV === 'production';
  if (SMTP_SECURE && !['true', 'false'].includes(SMTP_SECURE)) throw new Error('SMTP_SECURE must be true or false.');
  const secure = SMTP_SECURE === 'true';
  const port = Number(SMTP_PORT || (secure ? 465 : 587));
  if (!host || !from || /[\r\n]/.test(from) || !Number.isInteger(port) || port < 1 || port > 65535 ||
      Boolean(user) !== Boolean(pass) || (production && (!user || !pass))) {
    throw new Error('Configure SMTP_HOST, SMTP_FROM and matching SMTP credentials.');
  }
  return { host, port, secure, requireTLS: production && !secure, ...(user ? { auth: { user, pass } } : {}) };
}

function assertProductionAdmin(environment = process.env) {
  const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = environment;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email?.trim() ?? '') ||
      !isStrongPassword(password, 16) || /(password|changeme|winestore|demo.?admin|administrator)/i.test(password)) {
    throw new Error('Use a separate production administrator email and a random strong password of at least 16 characters.');
  }
}

function cloudinaryConfiguration(environment = process.env) {
  const { CLOUDINARY_CLOUD_NAME: cloud_name, CLOUDINARY_API_KEY: api_key, CLOUDINARY_API_SECRET: api_secret } = environment;
  if (!/^[a-z0-9][a-z0-9_-]{0,62}$/i.test(cloud_name ?? '') || !/^\d+$/.test(api_key ?? '') || !api_secret?.trim()) {
    throw new Error('Configure CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET.');
  }
  return { cloud_name, api_key, api_secret, secure: true };
}

function validateRuntime(environment, database) {
  require('./ai').aiConfiguration(environment);
  const mode = environment.NODE_ENV ?? 'development';
  if (!['development', 'test', 'production'].includes(mode)) throw new Error('NODE_ENV must be development, test or production.');
  const production = mode === 'production';
  const port = Number(environment.PORT || (production ? 10000 : 5000));
  const host = environment.HOST || (production ? '0.0.0.0' : '127.0.0.1');
  const proxyHops = Number(environment.TRUST_PROXY_HOPS ?? 0);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer from 1 to 65535.');
  if (!/^[A-Za-z0-9.:-]+$/.test(host)) throw new Error('HOST must be a hostname or IP address.');
  if (!Number.isInteger(proxyHops) || proxyHops < 0 || proxyHops > 5) throw new Error('TRUST_PROXY_HOPS must be an integer from 0 to 5.');
  validateOrigins(environment, production);
  const options = mongoOptions(database, { cloud: production });
  if (!production && !isLocalMongo(database.uri)) throw new Error('Use NODE_ENV=production for the configured remote MongoDB database.');
  const modeStorage = environment.IMAGE_STORAGE || 'local';
  if (!['local', 'cloudinary'].includes(modeStorage) || (production && modeStorage !== 'cloudinary')) {
    throw new Error('IMAGE_STORAGE must be local or cloudinary. Production requires cloudinary.');
  }
  if (modeStorage === 'cloudinary') cloudinaryConfiguration(environment);
  if (production) {
    if (environment.DEMO_CHECKOUT_ENABLED === 'true') throw new Error('Production requires DEMO_CHECKOUT_ENABLED=false.');
    smtpConfiguration(environment);
    if (environment.ADMIN_EMAIL || environment.ADMIN_PASSWORD) assertProductionAdmin(environment);
    for (const secret of [environment.JWT_ACCESS_SECRET, environment.JWT_REFRESH_SECRET]) {
      if (!(typeof secret === 'string' && Buffer.byteLength(secret) >= 32 && new Set(secret).size >= 12) ||
          /^\s*(?:change[-_ ]?me|replace[-_ ]?me|example[-_ ]|your[-_ ])/i.test(secret)) {
        throw new Error('Production JWT secrets must be independently generated random values.');
      }
    }
  }
  return { host, port, proxyHops, options };
}

module.exports = { databaseConfiguration, loadEnvironment, mongoOptions, validateRuntime, allowedOrigins,
  assertProductionAdmin, smtpConfiguration, cloudinaryConfiguration, isLocalMongo };


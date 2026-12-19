const bcrypt = require('bcryptjs');

const PASSWORD_COST = 12;
const MAX_PASSWORD_BYTES = 72;

function isStrongPassword(value, minimumLength = 8) {
  return typeof value === 'string' && value.length >= minimumLength &&
    Buffer.byteLength(value, 'utf8') <= MAX_PASSWORD_BYTES &&
    /[a-z]/.test(value) && /[A-Z]/.test(value) && /[0-9]/.test(value) &&
    /[^A-Za-z0-9\s]/.test(value);
}

function hashPassword(password) {
  if (typeof password !== 'string' || !password.length ||
      Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
    throw new TypeError('Password must be between 1 and 72 UTF-8 bytes.');
  }
  return bcrypt.hash(password, PASSWORD_COST);
}

function comparePassword(password, hash) {
  return bcrypt.compare(password, hash);
}

module.exports = { MAX_PASSWORD_BYTES, isStrongPassword, hashPassword, comparePassword };

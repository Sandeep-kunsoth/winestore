const User = require('../models/User');
const { hashPassword, isStrongPassword, MAX_PASSWORD_BYTES } = require('../utils/passwordUtils');
const { assertProductionAdmin } = require('../config/environment');

async function seedAdministrator() {
  if (process.env.NODE_ENV === 'production') assertProductionAdmin();
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  const local = process.env.NODE_ENV === 'development';

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password ||
      Buffer.byteLength(password) > MAX_PASSWORD_BYTES) {
    throw new Error('Configure a valid ADMIN_EMAIL and ADMIN_PASSWORD.');
  }
  if (!local && !isStrongPassword(password, 12)) {
    throw new Error('Administrator seeding outside development requires a strong password of at least 12 characters.');
  }

  await User.init();
  if (await User.exists({ role: 'admin' })) return false;

  const passwordHash = await hashPassword(password);
  try {
    await User.create({
      fullName: 'Store Administrator',
      email,
      passwordHash,
      role: 'admin',
      status: 'active',
      emailVerified: true,
    });
    return true;
  } catch (error) {
    if (error.code !== 11000) throw error;
    if (await User.exists({ role: 'admin' })) return false;
    throw new Error('ADMIN_EMAIL already belongs to a registered user.');
  }
}

module.exports = { seedAdministrator };

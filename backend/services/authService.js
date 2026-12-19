const { randomBytes } = require('node:crypto');
const User = require('../models/User');
const ApiError = require('../utils/apiError');
const { hashPassword, comparePassword, isStrongPassword } = require('../utils/passwordUtils');
const { createActionToken, digestToken, issueSession, verifyToken } = require('../utils/generateToken');
const { sendAccountEmail, sendSecurityNotice } = require('./emailService');
const { notifyAccount, notifyAdministrator } = require('./notificationService');

const VERIFICATION_MINUTES = 24 * 60;
const RESET_MINUTES = 30;
const ACTIVE_ACCOUNT = { status: 'active' };
const MAX_SESSIONS = 10;
let dummyPasswordHash;

function createVerification() {
  return createActionToken(VERIFICATION_MINUTES);
}

async function register({ fullName, email, mobileNumber, dateOfBirth, state, password }) {
  await User.init();
  const verification = createVerification();
  const passwordHash = await hashPassword(password);
  let user;
  try {
    user = await User.create({
      fullName, email, mobileNumber, dateOfBirth, state, passwordHash,
      role: 'customer',
      termsAcceptedAt: new Date(),
      emailVerification: verification.record,
    });
  } catch (error) {
    if (error.code === 11000) throw new ApiError(409, 'An account with this email already exists.');
    throw error;
  }
  await notifyAdministrator('customerRegistrations', { type: 'account', title: 'New customer registration', message: 'A customer account was registered.', eventKey: `admin-registration:${user._id}` });
  void sendAccountEmail('verification', email, verification.token);
  const tokens = issueSession(user._id);
  const updatedUser = await User.findOneAndUpdate({ _id: user._id, ...ACTIVE_ACCOUNT }, {
    $push: { refreshSessions: { $each: [tokens.session], $slice: -MAX_SESSIONS } },
  }, { returnDocument: 'after', runValidators: true });
  if (!updatedUser) throw new ApiError(401, 'Sign in again to continue.');
  return { ...tokens, user: updatedUser };
}

function requireActiveAccount(user) {
  if (user.status !== 'active') throw new ApiError(403, 'This account is unavailable.');
}

function requireProductionAdminPassword(role, password) {
  if (role === 'admin' && process.env.NODE_ENV === 'production' && !isStrongPassword(password, 12)) {
    throw new ApiError(403, 'Production administrators must set a strong password of at least 12 characters.');
  }
}

async function login({ email, password }) {
  // Start the dummy hash for both matching and non-matching accounts.
  dummyPasswordHash ??= hashPassword(randomBytes(32).toString('hex'));
  const user = await User.findOne({ email }).select('+passwordHash');
  const dummyHash = await dummyPasswordHash;
  const passwordMatches = await comparePassword(password, user?.passwordHash ?? dummyHash);
  if (!user || !passwordMatches) throw new ApiError(401, 'Invalid email or password.');
  requireActiveAccount(user);
  requireProductionAdminPassword(user.role, password);

  const tokens = issueSession(user._id);
  const updatedUser = await User.findOneAndUpdate({
    _id: user._id,
    email,
    passwordHash: user.passwordHash,
    ...ACTIVE_ACCOUNT,
  }, {
    $set: { lastLogin: new Date() },
    $push: { refreshSessions: { $each: [tokens.session], $slice: -MAX_SESSIONS } },
  }, { returnDocument: 'after', runValidators: true });
  if (!updatedUser) throw new ApiError(401, 'Sign in again to continue.');
  return { ...tokens, user: updatedUser };
}

async function refresh(refreshToken) {
  const claims = verifyToken(refreshToken, 'refresh');
  const tokenHash = digestToken(refreshToken);
  const tokens = issueSession(claims.sub, claims.sid);
  const user = await User.findOneAndUpdate({
    _id: claims.sub,
    ...ACTIVE_ACCOUNT,
    refreshSessions: { $elemMatch: { id: claims.sid, tokenHash, expiresAt: { $gt: new Date() } } },
  }, {
    $set: { 'refreshSessions.$': tokens.session },
  }, { returnDocument: 'after', runValidators: true });

  if (user) return { ...tokens, user };

  // A valid, older token for an active session revokes that session on reuse.
  await User.updateOne({ _id: claims.sub }, {
    $pull: { refreshSessions: { id: claims.sid, tokenHash: { $ne: tokenHash } } },
  });
  const account = await User.findById(claims.sub).select('status emailVerified');
  if (account) requireActiveAccount(account);
  throw new ApiError(401, 'The refresh session is no longer active. Sign in again.');
}

async function logout(refreshToken) {
  if (!refreshToken) return;
  let claims;
  try {
    claims = verifyToken(refreshToken, 'refresh');
  } catch (error) {
    if (error instanceof ApiError && error.statusCode === 401) return;
    throw error;
  }
  await User.updateOne({ _id: claims.sub }, {
    $pull: { refreshSessions: { id: claims.sid } },
  });
}

async function verifyEmail(token) {
  const user = await User.findOneAndUpdate({
    'emailVerification.hash': digestToken(token),
    'emailVerification.expiresAt': { $gt: new Date() },
    emailVerified: false,
    status: 'active',
  }, {
    $set: { emailVerified: true },
    $unset: { emailVerification: '' },
  });
  if (!user) throw new ApiError(400, 'The verification code is invalid or expired.');
  if (user.role === 'customer') await notifyAccount(user._id, 'Email verified', 'Your account email was verified.');
}

async function resendVerification(email) {
  const verification = createVerification();
  const user = await User.findOneAndUpdate({
    email, emailVerified: false, status: 'active',
  }, { $set: { emailVerification: verification.record } });
  if (user) void sendAccountEmail('verification', user.email, verification.token);
}

async function forgotPassword(email) {
  const reset = createActionToken(RESET_MINUTES);
  const user = await User.findOneAndUpdate({ email, ...ACTIVE_ACCOUNT }, {
    $set: { passwordReset: reset.record },
  });
  if (user) void sendAccountEmail('reset', user.email, reset.token);
}

function passwordUpdate(passwordHash) {
  return {
    $set: { passwordHash, refreshSessions: [] },
    $unset: { passwordReset: '' },
  };
}

async function resetPassword({ token, password }) {
  const filter = {
    ...ACTIVE_ACCOUNT,
    'passwordReset.hash': digestToken(token),
    'passwordReset.expiresAt': { $gt: new Date() },
  };
  const user = await User.findOne(filter).select('role email');
  if (!user) throw new ApiError(400, 'The reset code is invalid or expired.');
  requireProductionAdminPassword(user.role, password);
  const passwordHash = await hashPassword(password);
  const updated = await User.updateOne({
    ...filter, _id: user._id, role: user.role,
  }, passwordUpdate(passwordHash), { runValidators: true });
  if (!updated.matchedCount) throw new ApiError(400, 'The reset code is invalid or expired.');
  void sendSecurityNotice(user.email, 'Your password was reset and existing sessions were revoked');
  if (user.role === 'customer') await notifyAccount(user._id, 'Password reset', 'Your password was reset and existing sessions were revoked.');
  else await notifyAdministrator('security', { type: 'account', title: 'Administrator password reset', message: 'The administrator password was reset and active sessions were revoked.' });
}

async function requireCurrentPassword(userId, currentPassword) {
  if (!currentPassword) throw new ApiError(400, 'Current password is required for this change.');
  const user = await User.findOne({ _id: userId, ...ACTIVE_ACCOUNT }).select('+passwordHash');
  if (!user || !await comparePassword(currentPassword, user.passwordHash)) {
    throw new ApiError(401, 'Current password is incorrect.');
  }
  return user.passwordHash;
}

async function changePassword(user, sessionId, { currentPassword, newPassword }) {
  const oldHash = await requireCurrentPassword(user._id, currentPassword);
  if (currentPassword === newPassword) {
    throw new ApiError(400, 'Choose a password different from your current password.');
  }
  requireProductionAdminPassword(user.role, newPassword);
  const passwordHash = await hashPassword(newPassword);
  const updated = await User.updateOne({
    _id: user._id,
    role: user.role,
    passwordHash: oldHash,
    ...ACTIVE_ACCOUNT,
    refreshSessions: { $elemMatch: { id: sessionId, expiresAt: { $gt: new Date() } } },
  }, passwordUpdate(passwordHash), { runValidators: true });
  if (!updated.matchedCount) throw new ApiError(401, 'Sign in again to continue.');
  void sendSecurityNotice(user.email, 'Your password changed and existing sessions were revoked');
  if (user.role === 'customer') await notifyAccount(user._id, 'Password changed', 'Your password changed and existing sessions were revoked.');
  else await notifyAdministrator('security', { type: 'account', title: 'Administrator password changed', message: 'The administrator password changed and active sessions were revoked.' });
}

module.exports = {
  register, login, refresh, logout, verifyEmail, resendVerification, forgotPassword, resetPassword,
  changePassword, createVerification, requireCurrentPassword,
};

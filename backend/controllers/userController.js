const User = require('../models/User');
const ApiError = require('../utils/apiError');
const sendApiResponse = require('../utils/apiResponse');
const { createVerification, requireCurrentPassword } = require('../services/authService');
const { sendAccountEmail, sendSecurityNotice } = require('../services/emailService');
const { clearRefreshCookie } = require('./authController');
const Cart = require('../models/Cart');
const Wishlist = require('../models/Wishlist');
const Address = require('../models/Address');
const Order = require('../models/Order');
const SupportTicket = require('../models/SupportTicket');
const Notification = require('../models/Notification');
const { findCatalogProducts } = require('../services/searchService');
const { customerNotifications, notifyAccount } = require('../services/notificationService');
const { customerOrderFilter } = require('../services/orderService');

const sensitiveFields = ['email', 'mobileNumber', 'dateOfBirth', 'state'];

function getProfile(request, response) {
  return sendApiResponse(response, 200, { message: 'Customer profile.', data: request.user });
}

async function updateProfile(request, response) {
  const { currentPassword, ...changes } = request.input;
  if (Object.keys(changes).length === 0) throw new ApiError(400, 'Provide a profile field to update.');

  const filter = {
    _id: request.user._id,
    role: 'customer',
    status: 'active',
    emailVerified: true,
    refreshSessions: { $elemMatch: { id: request.authSessionId, expiresAt: { $gt: new Date() } } },
  };
  if (sensitiveFields.some((field) => Object.hasOwn(changes, field))) {
    filter.passwordHash = await requireCurrentPassword(request.user._id, currentPassword);
  }

  const emailChanged = Object.hasOwn(changes, 'email') && changes.email !== request.user.email;
  const verification = emailChanged ? createVerification() : null;
  const update = { $set: changes };

  if (emailChanged) {
    filter.email = request.user.email;
    Object.assign(update.$set, {
      emailVerified: false,
      emailVerification: verification.record,
      refreshSessions: [],
    });
    update.$unset = { passwordReset: '' };
  }

  let user;
  try {
    user = await User.findOneAndUpdate(filter, update, { returnDocument: 'after', runValidators: true });
  } catch (error) {
    if (error.code === 11000) throw new ApiError(409, 'An account with this email already exists.');
    throw error;
  }
  if (!user) throw new ApiError(401, 'Sign in again to continue.');

  if (emailChanged) {
    clearRefreshCookie(response);
    void sendSecurityNotice(request.user.email, 'Your account email address was changed');
    await sendAccountEmail('verification', user.email, verification.token);
  }
  await notifyAccount(user._id, 'Profile updated', emailChanged ? 'Your email address changed and requires verification.' : 'Your customer profile was updated.');
  return sendApiResponse(response, 200, {
    message: emailChanged ? 'Email updated. Verify the new email before signing in.' : 'Profile updated.',
    data: user,
  });
}

async function deactivateProfile(request, response) {
  const passwordHash = await requireCurrentPassword(request.user._id, request.input.currentPassword);
  const now = new Date();
  const changed = await User.updateOne({
    _id: request.user._id, role: 'customer', status: 'active', emailVerified: true, passwordHash,
    refreshSessions: { $elemMatch: { id: request.authSessionId, expiresAt: { $gt: now } } },
  }, {
    $set: { status: 'deactivated', deactivatedAt: now, refreshSessions: [] },
    $unset: { passwordReset: '', emailVerification: '' },
  }, { runValidators: true });
  if (!changed.matchedCount) throw new ApiError(401, 'Sign in again to continue.');
  clearRefreshCookie(response);
  await notifyAccount(request.user._id, 'Account deactivated', 'Your account was deactivated and existing sessions were revoked.');
  return sendApiResponse(response, 200, { message: 'Account deactivated.' });
}

async function recentProducts(userId) {
  const account = await User.findById(userId).select('+recentlyViewed').lean();
  const ids = account?.recentlyViewed ?? [];
  const products = await findCatalogProducts(ids);
  return ids.map((id) => products.get(String(id))).filter(Boolean);
}

async function recentlyViewed(request, response) {
  return sendApiResponse(response, 200, { message: 'Recently viewed products.', data: await recentProducts(request.user._id) });
}

async function recordView(request, response) {
  const id = request.catalogId;
  if (!(await findCatalogProducts([id])).size) throw new ApiError(404, 'Product is unavailable.');
  await User.collection.updateOne({ _id: request.user._id }, [{ $set: { recentlyViewed: { $slice: [
    { $concatArrays: [[id], { $filter: { input: { $ifNull: ['$recentlyViewed', []] }, as: 'product', cond: { $ne: ['$$product', id] } } }] }, 20,
  ] } } }]);
  return recentlyViewed(request, response);
}

async function clearViews(request, response) {
  await User.updateOne({ _id: request.user._id }, { $set: { recentlyViewed: [] } });
  return sendApiResponse(response, 200, { message: 'Recently viewed history cleared.', data: [] });
}

function counts(rows) {
  return Object.fromEntries(rows.map(({ _id, count }) => [_id, count]));
}

async function dashboard(request, response) {
  const customer = request.user._id;
  const orders = customerOrderFilter(customer);
  const notifications = { ...customerNotifications(customer), readAt: null };
  const group = [{ $group: { _id: '$status', count: { $sum: 1 } } }];
  const [cart, wishlist, recentOrders, orderSummary, addresses, unread, recent, supportSummary] = await Promise.all([
    Cart.findOne({ customer }).select('items.quantity').lean(), Wishlist.findOne({ customer }).select('products').lean(),
    Order.find(orders).select('orderId status paymentStatus totalPaise currency createdAt mode').sort({ createdAt: -1, _id: -1 }).limit(5).lean(),
    Order.aggregate([{ $match: orders }, ...group]), Address.find({ user: customer }).select('-__v').sort({ isDefault: -1, createdAt: -1 }).lean(),
    Notification.countDocuments(notifications), recentProducts(customer), SupportTicket.aggregate([{ $match: { customer } }, ...group]),
  ]);
  const { _id, fullName, email, mobileNumber, profileImage, state } = request.user;
  const data = {
    profile: { _id, fullName, email, mobileNumber, profileImage, state }, cartItemCount: cart?.items.length ?? 0,
    wishlistCount: wishlist?.products.length ?? 0, recentOrders, orderStatusSummary: counts(orderSummary),
    addresses, unreadNotifications: unread, recentlyViewed: recent, supportTicketSummary: counts(supportSummary),
  };
  return sendApiResponse(response, 200, { message: 'Customer dashboard.', data });
}

module.exports = { getProfile, updateProfile, deactivateProfile, recentlyViewed, recordView, clearViews, dashboard };

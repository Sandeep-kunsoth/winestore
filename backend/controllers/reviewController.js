const Review = require('../models/Review');
const Order = require('../models/Order');
const Settings = require('../models/Settings');
const { getProduct } = require('../services/productService');
const { paginated } = require('../utils/pagination');
const ApiError = require('../utils/apiError');
const send = require('../utils/apiResponse');
const { counts, getRecord, pageOf, dated, recordAudit } = require('../services/adminDataService');
const { range } = require('../validators/adminValidator');
const { notifyCustomer, notifyAdministrator } = require('../services/notificationService');
const { runTransaction } = require('../config/transactions');

function view(review, own = false) {
  const { _id, product, rating, title, comment, verifiedDemoOrder, moderationStatus, createdAt, updatedAt } = review;
  return {
    _id, product, rating, title, comment, verifiedDemoOrder, createdAt, updatedAt,
    ...(own ? { moderationStatus: moderationStatus ?? 'pending' } : {}),
  };
}

async function listReviews(response, filter, page, own) {
  const [reviews, total] = await Promise.all([
    Review.find(filter).sort({ createdAt: -1, _id: -1 }).skip(page.skip).limit(page.limit).lean(),
    Review.countDocuments(filter),
  ]);
  return send(response, 200, { message: 'Reviews retrieved.', data: paginated(reviews.map((row) => view(row, own)), page, total) });
}

async function publicList(request, response) {
  await getProduct(request.catalogId);
  return listReviews(response, { product: request.catalogId, moderationStatus: 'published', withdrawnAt: null }, request.pagination, false);
}

function ownList(request, response) {
  return listReviews(response, { user: request.user._id, withdrawnAt: null }, request.pagination, true);
}

async function moderationRequired() {
  const settings = await Settings.findOne({ key: 'store' }).select('featureFlags.reviewModerationRequired').lean();
  return Boolean(settings?.featureFlags?.reviewModerationRequired);
}

function notifyPending(review) {
  return notifyAdministrator('reviews', {
    type: 'general', title: 'Review awaiting moderation', message: 'A customer review is pending moderation.',
    eventKey: `admin-review:${review._id}:${review.__v}`,
  });
}

async function create(request, response) {
  await getProduct(request.catalogId);
  await Review.init();
  const identity = { user: request.user._id, product: request.catalogId };
  const verifiedDemoOrder = Boolean(await Order.exists({
    customer: identity.user, mode: 'simulated', workflow: 'ready', paymentStatus: { $in: ['paid', 'partially_refunded'] },
    status: { $in: ['confirmed', 'processing', 'shipped', 'delivered'] }, 'items.product': identity.product,
  }));
  const fields = { ...request.input, moderationStatus: await moderationRequired() ? 'pending' : 'published', verifiedDemoOrder };
  let review = await Review.findOne(identity);
  if (!review) review = await Review.create({ ...identity, ...fields });
  else {
    if (!review.withdrawnAt) throw new ApiError(409, 'You already reviewed this product.');
    review.set({ title: undefined, comment: undefined, ...fields, withdrawnAt: undefined, moderationStatus: review.moderationStatus ?? 'pending' });
    await review.save();
  }
  if (review.moderationStatus === 'pending') await notifyPending(review);
  return send(response, 201, { message: 'Review submitted.', data: view(review, true) });
}

async function owned(request) {
  const review = await Review.findOne({ _id: request.catalogId, user: request.user._id, withdrawnAt: null });
  if (!review) throw new ApiError(404, 'Review not found.');
  return review;
}

async function update(request, response) {
  const review = await owned(request);
  review.set(request.input);
  const requeue = review.moderationStatus === 'published' && review.isModified(['rating', 'title', 'comment']) && await moderationRequired();
  if (requeue) review.moderationStatus = 'pending';
  await review.save();
  if (requeue) await notifyPending(review);
  return send(response, 200, { message: 'Review updated.', data: view(review, true) });
}

async function remove(request, response) {
  const review = await owned(request);
  review.withdrawnAt = new Date();
  review.title = undefined;
  review.comment = undefined;
  await review.save();
  return send(response, 200, { message: 'Review removed.' });
}

function adminFilter(request) {
  const { status, rating, product } = request.adminQuery;
  return dated({ ...(status ? { moderationStatus: status } : {}), ...(rating ? { rating } : {}), ...(product ? { product } : {}) }, range(request.adminQuery));
}

async function adminList(request, response) {
  return send(response, 200, { message: 'Reviews retrieved.', data: await pageOf(Review, adminFilter(request), request.pagination, { fields: '-__v -moderationHistory' }) });
}

async function adminDetail(request, response) {
  return send(response, 200, { message: 'Review retrieved.', data: await getRecord(Review, { _id: request.catalogId }, 'Review not found.') });
}

async function adminSummary(request, response) {
  const totals = await counts(Review, { ...adminFilter(request), withdrawnAt: null }, 'moderationStatus');
  return send(response, 200, { message: 'Review summary retrieved.', data: { pending: 0, published: 0, rejected: 0, hidden: 0, ...totals } });
}

function moderate(status) {
  return async (request, response) => {
    const review = await runTransaction(async session => {
      const item = await Review.findOne({ _id: request.catalogId, withdrawnAt: null }).session(session);
      if (!item) throw new ApiError(404, 'Review not found.');
      const before = item.moderationStatus ?? 'pending';
      if (status === before || (status === 'hidden' && before !== 'published')) throw new ApiError(409, 'This review moderation transition is unavailable.');
      const reason = request.input.reason;
      item.moderationStatus = status;
      item.moderationHistory.push({ administrator: request.user._id, previousStatus: before, status, reason, changedAt: new Date() });
      await item.save({ session });
      await recordAudit(request, `review.${status}`, 'Review', item._id, { before: { status: before }, after: { status }, reason }, session);
      return item;
    });
    const event = review.moderationHistory.at(-1);
    await notifyCustomer(review.user, { type: 'general', title: 'Review moderation updated', message: `Your product review is ${status}.`, eventKey: `moderation:${event._id}` });
    return send(response, 200, { message: 'Review moderation updated.', data: review });
  };
}

module.exports = { publicList, ownList, create, update, remove, adminList, adminDetail, adminSummary, moderate };

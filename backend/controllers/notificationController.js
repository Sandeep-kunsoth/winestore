const Notification = require('../models/Notification');
const { customerNotifications, administratorNotifications } = require('../services/notificationService');
const { paginated } = require('../utils/pagination');
const send = require('../utils/apiResponse');
const ApiError = require('../utils/apiError');

function visible(request) {
  return request.user.role === 'admin' ? administratorNotifications(request.user._id) : customerNotifications(request.user._id);
}

const fields = { type: 1, title: 1, message: 1, readAt: 1, createdAt: 1, stockAlertProduct: 1, stockStatus: 1, resolvedAt: 1 };

async function list(request, response) {
  const filter = visible(request);
  const page = request.pagination;
  const [rows, total] = await Promise.all([
    Notification.find(filter).select(fields).sort({ createdAt: -1, _id: -1 }).skip(page.skip).limit(page.limit).lean(),
    Notification.countDocuments(filter),
  ]);
  return send(response, 200, { message: 'Notifications retrieved.', data: paginated(rows, page, total) });
}

async function unreadCount(request, response) {
  const count = await Notification.countDocuments({ ...visible(request), readAt: null });
  return send(response, 200, { message: 'Unread notifications counted.', data: { count } });
}

async function readAll(request, response) {
  const now = new Date();
  const result = await Notification.collection.updateMany({ ...visible(request), readAt: null }, {
    $set: { readAt: now, updatedAt: now },
  });
  return send(response, 200, { message: 'Notifications marked read.', data: { updated: result.modifiedCount } });
}

function change(field, message) {
  return async (request, response) => {
    const now = new Date();
    const row = await Notification.collection.findOneAndUpdate({ ...visible(request), _id: request.catalogId }, [
      { $set: { [field]: { $ifNull: [`$${field}`, now] }, updatedAt: now } },
    ], { returnDocument: 'after', projection: fields });
    if (!row) throw new ApiError(404, 'Notification not found.');
    return send(response, 200, { message, data: field === 'readAt' ? row : null });
  };
}

module.exports = { list, unreadCount, readAll, change };

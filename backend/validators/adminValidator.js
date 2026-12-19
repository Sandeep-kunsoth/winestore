const ApiError = require('../utils/apiError');
const { parsePage } = require('../utils/pagination');
const { text, number, oneOf, objectId } = require('./catalogFields');
const { plainText } = require('./customerFields');
const { validateInput } = require('../middleware/validationMiddleware');

const DAY = 86400000;
const searches = text(100, { pattern: /^[^\u0000-\u001f\u007f]+$/u });
const reason = plainText(500);
const reasonBody = validateInput({ reason }, { required: ['reason'] });
function optionalReason(request, response, next) {
  if ((!request.body && !Number(request.get('Content-Length')) && !request.get('Transfer-Encoding')) ||
      (request.is('application/json') && request.body && !Array.isArray(request.body) && !Object.keys(request.body).length)) {
    request.input = {};
    return next();
  }
  return reasonBody(request, response, next);
}
const accountStatuses = ['active', 'blocked', 'deactivated'];
const orderStatuses = ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'];
const paymentStatuses = ['pending', 'paid', 'failed', 'voided', 'partially_refunded', 'refunded'];
const reviewStatuses = ['pending', 'published', 'rejected', 'hidden'];
const ticketStatuses = ['open', 'in_progress', 'resolved', 'closed'];
const ticketCategories = ['account', 'order', 'product', 'technical', 'other'];

function day(value, field) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new ApiError(400, `${field} must use YYYY-MM-DD.`);
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new ApiError(400, `${field} is not a valid date.`);
  return date;
}

function timestamp(value, field) {
  if (value === null) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)) {
    throw new ApiError(400, `${field} must be a UTC timestamp or null.`);
  }
  day(value.slice(0, 10), field);
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 19) !== value.slice(0, 19)) {
    throw new ApiError(400, `${field} is not a valid UTC timestamp.`);
  }
  return date;
}

function query(fields = {}, paginated = true) {
  const schema = { ...fields, from: day, to: day };
  return (request, _response, next) => {
    const filter = {};
    for (const [key, value] of Object.entries(request.query)) {
      if (paginated && ['page', 'limit'].includes(key)) continue;
      if (typeof value !== 'string' || !Object.hasOwn(schema, key)) throw new ApiError(400, 'Unsupported administrator query field.');
      filter[key] = schema[key](value, key, true);
    }
    if (filter.from && filter.to && filter.from > filter.to) throw new ApiError(400, 'The start date must be on or before the end date.');
    request.adminQuery = filter;
    if (paginated) request.pagination = parsePage(request.query);
    next();
  };
}

function range({ from, to }) {
  return { ...(from ? { $gte: from } : {}), ...(to ? { $lt: new Date(to.getTime() + DAY) } : {}) };
}

function literal(value) {
  return new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
}

const userQuery = query({ q: searches, status: oneOf(accountStatuses), sort: oneOf(['newest', 'oldest', 'name-asc', 'name-desc']) });
const orderQuery = query({ q: searches, orderId: text(64), customer: objectId, status: oneOf(orderStatuses), paymentStatus: oneOf(paymentStatuses) });
const paymentQuery = query({ q: searches, paymentId: text(64), order: objectId, status: oneOf(paymentStatuses) });
const reviewQuery = query({ status: oneOf(reviewStatuses), rating: number(1, 5), product: objectId });
const supportQuery = query({ status: oneOf(ticketStatuses), category: oneOf(ticketCategories) });
const auditFields = { action: searches, targetType: searches, operationId: objectId };
const reportQuery = query({
  period: oneOf(['daily', 'weekly', 'monthly', 'custom']), type: oneOf(['overview', 'products', 'inventory', 'customers', 'orders', 'revenue']),
}, false);

function httpsUrl(value, field) {
  if (value === null) return null;
  const url = URL.parse(text(2048)(value, field));
  if (url?.protocol !== 'https:' || url.username || url.password) throw new ApiError(400, `${field} must be an HTTPS URL.`);
  if (url.href.length > 2048) throw new ApiError(400, `${field} is too long.`);
  return url.href;
}

module.exports = {
  DAY, day, timestamp, query, range, literal, reason, reasonBody, optionalReason, userQuery, orderQuery, paymentQuery, reviewQuery,
  supportQuery, auditFields, reportQuery, orderStatuses, paymentStatuses, reviewStatuses, ticketStatuses, httpsUrl,
};

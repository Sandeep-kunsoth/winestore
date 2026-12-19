const { orderOwner, administer } = require('../services/orderService');
const { readPayment } = require('../services/paymentSimulationService');
const Payment = require('../models/Payment');
const { paymentStages, money } = require('../services/analyticsService');
const { dated } = require('../services/adminDataService');
const { range, literal } = require('../validators/adminValidator');
const { paginated } = require('../utils/pagination');
const ApiError = require('../utils/apiError');
const send = require('../utils/apiResponse');

async function loadOrderOwner(request, _response, next) {
  request.paymentOrder = await orderOwner(request.catalogId);
  next();
}

async function detail(request, response) {
  const data = await readPayment(request.paymentOrder._id);
  if (!data) throw new ApiError(404, 'Demonstration payment not found.');
  return send(response, 200, { message: 'Demonstration payment history.', data });
}

function adminFilter(request) {
  const { q, paymentId, order, status } = request.adminQuery;
  return dated({ ...(q ? { paymentId: literal(q) } : {}), ...(paymentId ? { paymentId } : {}),
    ...(order ? { order } : {}), ...(status ? { status } : {}) }, range(request.adminQuery));
}

async function adminList(request, response) {
  const page = request.pagination;
  const [{ rows, total }] = await Payment.aggregate([...paymentStages(adminFilter(request)), { $facet: {
    rows: [{ $sort: { createdAt: -1, _id: -1 } }, { $skip: page.skip }, { $limit: page.limit },
      { $project: { paymentId: 1, status: 1, amountPaise: 1, currency: 1, mode: 1, createdAt: 1, demoOrder: 1 } }],
    total: [{ $count: 'count' }],
  } }]);
  return send(response, 200, { message: 'Simulated payments retrieved.', data: paginated(rows, page, total[0]?.count ?? 0) });
}

async function adminSummary(request, response) {
  const filter = adminFilter(request);
  const [groups, { series, ...finances }] = await Promise.all([
    Payment.aggregate([...paymentStages(filter), { $group: { _id: '$status', count: { $sum: 1 } } }]), money({}, 'day', filter),
  ]);
  const statuses = { pending: 0, paid: 0, failed: 0, voided: 0, partially_refunded: 0, refunded: 0,
    ...Object.fromEntries(groups.map(({ _id, count }) => [_id, count])) };
  return send(response, 200, { message: 'Simulated payment summary retrieved.', data: { ...finances, statuses } });
}

async function findPayment(id) {
  const [data] = await Payment.aggregate([...paymentStages({ _id: id }), { $project: { __v: 0 } }]);
  if (!data) throw new ApiError(404, 'Demonstration payment not found.');
  return { ...data, demonstration: true };
}

async function adminDetail(request, response) {
  return send(response, 200, { message: 'Demonstration payment retrieved.', data: await findPayment(request.catalogId) });
}

function changePayment(action) {
  return async (request, response) => {
    const payment = await findPayment(request.catalogId);
    await administer(request.user, payment.order, action, { ...request.input, paymentId: payment._id }, request.operationKey);
    return send(response, 200, { message: 'Simulated payment updated.', data: await findPayment(payment._id) });
  };
}

module.exports = { loadOrderOwner, detail, adminList, adminSummary, adminDetail, changePayment };

const orders = require('../services/orderService');
const Order = require('../models/Order');
const { pageOf, dated } = require('../services/adminDataService');
const { range, literal } = require('../validators/adminValidator');
const { orderTotals } = require('../services/analyticsService');
const demonstrationInvoice = require('../services/invoiceService');
const send = require('../utils/apiResponse');

async function preview(request, response) {
  return send(response, 200, { message: 'Demonstration checkout preview.', data: await orders.preview(request.user, request.input.addressId) });
}

async function create(request, response) {
  const data = await orders.create(request.user, request.input, request.operationKey);
  return send(response, 201, { message: 'Demonstration order recorded.', data });
}

async function list(request, response) {
  return send(response, 200, { message: 'Demonstration orders retrieved.', data: await orders.list(request.user._id, request.pagination) });
}

async function detail(request, response) {
  return send(response, 200, { message: 'Demonstration order retrieved.', data: await orders.ownedOrder(request.user._id, request.catalogId) });
}

async function tracking(request, response) {
  const { orderId, status, paymentStatus, statusHistory, cancellation, demonstration, mode } = await orders.ownedOrder(request.user._id, request.catalogId);
  return send(response, 200, { message: 'Simulated order history.', data: { orderId, status, paymentStatus, statusHistory, cancellation, demonstration, mode } });
}

async function cancel(request, response) {
  const data = await orders.cancel(request.user, request.catalogId, request.input.reason, request.operationKey);
  return send(response, 200, { message: 'Demonstration order cancelled.', data });
}

async function invoice(request, response) {
  const order = await orders.ownedOrder(request.user._id, request.catalogId);
  return send(response, 200, { message: 'Demonstration invoice.', data: demonstrationInvoice(order) });
}

function adminFilter(request) {
  const { q, orderId, customer, status, paymentStatus } = request.adminQuery;
  return dated({ ...orders.visibleDemoOrder, ...(q ? { orderId: literal(q) } : {}), ...(orderId ? { orderId: orderId.toUpperCase() } : {}),
    ...(customer ? { customer } : {}), ...(status ? { status } : {}), ...(paymentStatus ? { paymentStatus } : {}) }, range(request.adminQuery));
}

async function adminList(request, response) {
  const data = await pageOf(Order, adminFilter(request), request.pagination, { fields: 'orderId customer status paymentStatus totalPaise currency mode createdAt updatedAt' });
  return send(response, 200, { message: 'Simulated orders retrieved.', data });
}

async function adminSummary(request, response) {
  return send(response, 200, { message: 'Simulated order summary retrieved.', data: { mode: 'simulated', ...await orderTotals(adminFilter(request)) } });
}

async function adminDetail(request, response) {
  return send(response, 200, { message: 'Demonstration order retrieved.', data: await orders.administrativeOrder(request.catalogId) });
}

function administer(action) {
  return async (request, response) => {
    const data = await orders.administer(request.user, request.catalogId, action, {
      reason: 'Simulated order status update.', ...request.input,
    }, request.operationKey);
    return send(response, 200, { message: 'Simulated order updated.', data });
  };
}

module.exports = { preview, create, list, detail, tracking, cancel, invoice, adminList, adminSummary, adminDetail, administer };

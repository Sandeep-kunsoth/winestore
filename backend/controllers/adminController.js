const User = require('../models/User');
const Order = require('../models/Order');
const Review = require('../models/Review');
const SupportTicket = require('../models/SupportTicket');
const AuditLog = require('../models/AuditLog');
const ApiError = require('../utils/apiError');
const send = require('../utils/apiResponse');
const { requireCurrentPassword } = require('../services/authService');
const { changeCustomerAccess } = require('../services/customerAccessService');
const { visibleDemoOrder } = require('../services/orderService');
const { pageOf, getRecord, dated, recordAudit, sendCsv } = require('../services/adminDataService');
const { range, literal } = require('../validators/adminValidator');

const customerFields = 'fullName email mobileNumber state status emailVerified profileImage lastLogin createdAt deactivatedAt';
const profileFields = 'fullName email profileImage role status emailVerified createdAt lastLogin';
const customerId = (request) => ({ _id: request.catalogId, role: 'customer' });

async function customers(request, response) {
  const { q, status, sort } = request.adminQuery;
  const filter = dated({ role: 'customer', ...(status ? { status } : {}) }, range(request.adminQuery));
  if (q) filter.$or = ['fullName', 'email', 'mobileNumber', 'state'].map((field) => ({ [field]: literal(q) }));
  const sorts = { newest: { createdAt: -1, _id: -1 }, oldest: { createdAt: 1, _id: 1 }, 'name-asc': { fullName: 1, _id: 1 }, 'name-desc': { fullName: -1, _id: -1 } };
  const data = await pageOf(User, filter, request.pagination, { fields: customerFields, sort: sorts[sort ?? 'newest'] });
  return send(response, 200, { message: 'Customers retrieved.', data });
}

async function customer(request, response) {
  const data = await getRecord(User, customerId(request), 'Customer not found.', customerFields);
  return send(response, 200, { message: 'Customer retrieved.', data });
}

function customerHistory(Model, ownerField, fields, filter = {}) {
  return async (request, response) => {
    await getRecord(User, customerId(request), 'Customer not found.', '_id');
    const data = await pageOf(Model, dated({ ...filter, [ownerField]: request.catalogId }, range(request.adminQuery)), request.pagination, { fields });
    return send(response, 200, { message: 'Customer history retrieved.', data });
  };
}

function setCustomerStatus(blocking) {
  return async (request, response) => {
    if (request.catalogId.equals(request.user._id)) throw new ApiError(403, 'The administrator account is excluded from customer management.');
    const rawKey = request.get('Idempotency-Key');
    if (rawKey !== undefined && !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(rawKey)) throw new ApiError(400, 'Invalid Idempotency-Key.');
    await changeCustomerAccess({ userId: request.catalogId, administrator: request.user._id, blocking, rawKey, reason: request.input?.reason });
    const data = await getRecord(User, customerId(request), 'Customer not found.', customerFields);
    return send(response, 200, { message: 'Customer status updated.', data });
  };
}

async function profile(request, response) {
  const data = await getRecord(User, { _id: request.user._id, role: 'admin' }, 'Administrator not found.', profileFields);
  return send(response, 200, { message: 'Administrator profile.', data });
}

async function updateProfile(request, response) {
  const { currentPassword, ...changes } = request.input;
  if (!Object.keys(changes).length) throw new ApiError(400, 'Provide a profile field to update.');
  const passwordHash = await requireCurrentPassword(request.user._id, currentPassword);
  const before = Object.fromEntries(Object.keys(changes).map((key) => [key, request.user[key]]));
  const data = await User.findOneAndUpdate({
    _id: request.user._id, role: 'admin', status: 'active', passwordHash,
    refreshSessions: { $elemMatch: { id: request.authSessionId, expiresAt: { $gt: new Date() } } },
  }, { $set: changes }, { returnDocument: 'after', runValidators: true }).select(profileFields).lean();
  if (!data) throw new ApiError(401, 'Sign in again to continue.');
  await recordAudit(request, 'admin.profile.update', 'User', data._id, { before, after: changes });
  return send(response, 200, { message: 'Administrator profile updated.', data });
}

function auditFilter(request) {
  const { action, targetType, operationId } = request.adminQuery;
  return dated({ ...(action ? { action } : {}), ...(targetType ? { targetType } : {}), ...(operationId ? { operationId } : {}) }, range(request.adminQuery));
}

const auditFields = 'administrator action targetType targetId before after operationId batchOperationId reason outcome createdAt details';

async function auditList(request, response) {
  const data = await pageOf(AuditLog, auditFilter(request), request.pagination, { fields: auditFields });
  return send(response, 200, { message: 'Audit entries retrieved.', data });
}

async function auditDetail(request, response) {
  const data = await getRecord(AuditLog, { _id: request.catalogId }, 'Audit entry not found.', auditFields);
  return send(response, 200, { message: 'Audit entry retrieved.', data });
}

async function exportAudit(request, response) {
  const rows = await AuditLog.find(auditFilter(request)).select('administrator action targetType targetId operationId reason outcome createdAt')
    .sort({ createdAt: -1, _id: -1 }).limit(5001).lean();
  if (rows.length > 5000) throw new ApiError(400, 'Narrow the filters to export at most 5000 audit entries.');
  return sendCsv(response, 'winestore-audit.csv', ['timestamp', 'administrator', 'action', 'targetType', 'targetId', 'operationId', 'outcome', 'reason'],
    rows.map((row) => [row.createdAt, row.administrator, row.action, row.targetType, row.targetId, row.operationId, row.outcome, row.reason]));
}

module.exports = {
  customers, customer, setCustomerStatus, profile, updateProfile, auditList, auditDetail, exportAudit,
  customerOrders: customerHistory(Order, 'customer', 'orderId status paymentStatus totalPaise currency mode createdAt', visibleDemoOrder),
  customerReviews: customerHistory(Review, 'user', 'product rating title comment moderationStatus verifiedDemoOrder withdrawnAt createdAt'),
  customerSupport: customerHistory(SupportTicket, 'customer', 'ticketNumber category subject status createdAt updatedAt'),
};

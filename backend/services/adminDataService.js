const AuditLog = require('../models/AuditLog');
const ApiError = require('../utils/apiError');
const { paginated } = require('../utils/pagination');

async function pageOf(Model, filter, page, { fields = '-__v', sort = { createdAt: -1, _id: -1 } } = {}) {
  const [items, total] = await Promise.all([
    Model.find(filter).select(fields).sort(sort).skip(page.skip).limit(page.limit).lean(), Model.countDocuments(filter),
  ]);
  return paginated(items, page, total);
}

async function getRecord(Model, filter, message, fields = '-__v') {
  const data = await Model.findOne(filter).select(fields).lean();
  if (!data) throw new ApiError(404, message);
  return data;
}

async function counts(Model, filter, field) {
  const rows = await Model.aggregate([{ $match: filter }, { $group: { _id: `$${field}`, count: { $sum: 1 } } }]);
  return Object.fromEntries(rows.map(({ _id, count }) => [_id, count]));
}

function dated(filter, dateRange) {
  return Object.keys(dateRange).length ? { ...filter, createdAt: dateRange } : filter;
}

function recordAudit(request, action, targetType, targetId, { before, after, reason } = {}, session = null) {
  const log = new AuditLog({ administrator: request.user._id, action, targetType, targetId, before, after, reason, outcome: 'success' });
  log.operationId = log._id;
  return log.save({ session });
}

function cell(value) {
  let text = value instanceof Date ? value.toISOString() : String(value ?? '');
  if (/^[\s\p{Cf}\u0000-\u001f\u007f-\u009f]*[=+\-@＝＋－＠]|^[\t\r\n]/u.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function sendCsv(response, filename, columns, records) {
  const rows = [columns, ...records].map((row) => row.map(cell).join(',')).join('\r\n');
  return response.attachment(filename).type('text/csv').send(`${rows}\r\n`);
}

module.exports = { pageOf, getRecord, counts, dated, recordAudit, sendCsv };

const StateRegulation = require('../models/StateRegulation');
const { validateInput } = require('../middleware/validationMiddleware');
const { text, number, boolean } = require('../validators/catalogFields');
const { plainText } = require('../validators/customerFields');
const { httpsUrl, timestamp } = require('../validators/adminValidator');
const { pageOf, getRecord, recordAudit } = require('../services/adminDataService');
const ApiError = require('../utils/apiError');
const send = require('../utils/apiResponse');

const draft = { allowed: boolean, minimumAge: (value, field) => value === null ? null : number(0, 120)(value, field),
  source: httpsUrl, notes: plainText(1000, 0), effectiveFrom: timestamp, effectiveUntil: timestamp };
const createInput = validateInput({ ...draft, state: text(80, { pattern: /^[\p{L}][\p{L} .&'-]+$/u }) }, { required: ['state'] });
const updateInput = validateInput(draft);

async function list(request, response) {
  return send(response, 200, { message: 'Regional rules retrieved.', data: await pageOf(StateRegulation, {}, request.pagination, { sort: { state: 1, _id: 1 } }) });
}

async function detail(request, response) {
  const data = await getRecord(StateRegulation, { _id: request.catalogId }, 'Regional rule not found.');
  return send(response, 200, { message: 'Regional rule retrieved.', data });
}

async function create(request, response) {
  await StateRegulation.init();
  const rule = await StateRegulation.create({ ...request.input, verified: false });
  await recordAudit(request, 'regulation.create', 'StateRegulation', rule._id, { after: { ...request.input, verified: false } });
  return send(response, 201, { message: 'Draft regional rule created.', data: rule });
}

async function update(request, response) {
  const rule = await StateRegulation.findById(request.catalogId);
  if (!rule) throw new ApiError(404, 'Regional rule not found.');
  const before = Object.fromEntries(Object.keys(request.input).map((key) => [key, rule.get(key)]));
  before.verified = rule.verified;
  rule.set(request.input);
  if (rule.isModified(['allowed', 'minimumAge', 'source', 'effectiveFrom', 'effectiveUntil'])) rule.verified = false;
  await rule.save();
  await recordAudit(request, 'regulation.update', 'StateRegulation', rule._id, { before, after: { ...request.input, verified: rule.verified } });
  return send(response, 200, { message: 'Regional rule updated.', data: rule });
}

module.exports = { list, detail, create, update, createInput, updateInput };

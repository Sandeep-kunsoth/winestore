const { randomUUID } = require('node:crypto');
const SupportTicket = require('../models/SupportTicket');
const { notifyCustomer, notifyAdministrator } = require('../services/notificationService');
const { paginated } = require('../utils/pagination');
const ApiError = require('../utils/apiError');
const send = require('../utils/apiResponse');
const { counts, getRecord, pageOf, dated, recordAudit } = require('../services/adminDataService');
const { range } = require('../validators/adminValidator');

function ticketFilter(request) {
  return { _id: request.catalogId, customer: request.user._id };
}

async function list(request, response) {
  const filter = { customer: request.user._id };
  const page = request.pagination;
  const [items, total] = await Promise.all([
    SupportTicket.find(filter).select('ticketNumber subject category status createdAt updatedAt').sort({ updatedAt: -1, _id: -1 })
      .skip(page.skip).limit(page.limit).lean(),
    SupportTicket.countDocuments(filter),
  ]);
  return send(response, 200, { message: 'Support tickets retrieved.', data: paginated(items, page, total) });
}

async function detail(request, response) {
  const data = await SupportTicket.findOne(ticketFilter(request)).select('-__v -assignedTo').lean();
  if (!data) throw new ApiError(404, 'Support ticket not found.');
  return send(response, 200, { message: 'Support ticket retrieved.', data });
}

async function create(request, response) {
  await SupportTicket.init();
  const data = await SupportTicket.create({ ...request.input, customer: request.user._id, ticketNumber: `SUP-${randomUUID().toUpperCase()}` });
  await notifyAdministrator('support', { type: 'support', title: 'New customer support ticket', message: `Ticket ${data.ticketNumber} was opened.`, eventKey: `admin-ticket:${data._id}` });
  return send(response, 201, { message: 'Support ticket opened.', data });
}

async function updateConversation(request, action, administrator = false) {
  for (let attempt = 0; attempt < 12; attempt++) {
    const query = SupportTicket.findOne(administrator ? { _id: request.catalogId } : ticketFilter(request));
    const ticket = await (administrator ? query : query.select('-assignedTo'));
    if (!ticket) throw new ApiError(404, 'Support ticket not found.');
    action(ticket);
    try {
      return await ticket.save();
    } catch (error) {
      if (error.name !== 'VersionError') throw error;
    }
  }
  throw new ApiError(409, 'The conversation is busy. Refresh and retry.');
}

function replyToTicket(administrator = false) {
  return async (request, response) => {
    const ticket = await updateConversation(request, (document) => {
      if (document.status === 'closed') throw new ApiError(409, 'This ticket is closed.');
      document.replies.push({ author: request.user._id, message: request.input.message });
    }, administrator);
    const entry = ticket.replies.at(-1);
    const event = { type: 'support', title: 'Support reply added', message: `A reply was added to ticket ${ticket.ticketNumber ?? ticket._id}.`, eventKey: `support:${entry._id}` };
    if (administrator) await recordAudit(request, 'support.reply', 'SupportTicket', ticket._id, { after: { replyId: entry._id } });
    try {
      await notifyCustomer(ticket.customer, event);
      if (!administrator) await notifyAdministrator('support', { ...event, eventKey: `admin-${event.eventKey}` });
    } catch (error) {
      console.error('Support notification could not be recorded:', error.name);
    }
    return send(response, 201, { message: 'Reply added.', data: ticket });
  };
}

async function close(request, response) {
  const data = await updateConversation(request, (ticket) => { ticket.status = 'closed'; });
  return send(response, 200, { message: 'Support ticket closed.', data });
}

function supportFilter(request) {
  const { status, category } = request.adminQuery;
  return dated({ ...(status ? { status } : {}), ...(category ? { category } : {}) }, range(request.adminQuery));
}

async function adminList(request, response) {
  const data = await pageOf(SupportTicket, supportFilter(request), request.pagination, { fields: '-__v -replies', sort: { updatedAt: -1, _id: -1 } });
  return send(response, 200, { message: 'Support tickets retrieved.', data });
}

async function adminDetail(request, response) {
  const data = await getRecord(SupportTicket, { _id: request.catalogId }, 'Support ticket not found.');
  return send(response, 200, { message: 'Support ticket retrieved.', data });
}

async function adminSummary(request, response) {
  const totals = await counts(SupportTicket, supportFilter(request), 'status');
  return send(response, 200, { message: 'Support summary retrieved.', data: { open: 0, in_progress: 0, resolved: 0, closed: 0, ...totals } });
}

const transitions = { open: ['in_progress', 'resolved', 'closed'], in_progress: ['resolved', 'closed'], resolved: ['in_progress', 'closed'] };

async function adminStatus(request, response) {
  const { status, reason } = request.input;
  let before;
  const ticket = await updateConversation(request, (document) => {
    before = document.status;
    if (!transitions[before]?.includes(status)) throw new ApiError(409, 'This support status transition is unavailable.');
    document.status = status;
  }, true);
  const event = await recordAudit(request, 'support.status', 'SupportTicket', ticket._id, { before: { status: before }, after: { status }, reason });
  await notifyCustomer(ticket.customer, { type: 'support', title: 'Support ticket status updated', message: `Ticket ${ticket.ticketNumber ?? ticket._id} is ${status}.`, eventKey: `support-status:${event._id}` });
  return send(response, 200, { message: 'Support ticket status updated.', data: ticket });
}

module.exports = { list, detail, create, reply: replyToTicket(), close, adminList, adminDetail, adminSummary, adminReply: replyToTicket(true), adminStatus };

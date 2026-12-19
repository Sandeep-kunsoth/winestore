const Payment = require('../models/Payment');
const { durable } = require('./managementOperationService');
const ApiError = require('../utils/apiError');

const statuses = { success: 'paid', failure: 'failed', pending: 'pending' };

async function createPayment(order, outcome, operationId, session = null) {
  if (!session) await Payment.init();
  const filter = { order: order._id };
  const existing = await Payment.findOne(filter).session(session);
  if (existing) return existing;
  const payment = new Payment({
    ...filter, paymentId: `DEMO-PAY-${order._id}`, amountPaise: order.totalPaise, status: statuses[outcome],
    events: [{ type: `simulated-${outcome}`, operationId, amountPaise: order.totalPaise, occurredAt: order.createdAt }],
  });
  try {
    return await payment.save(session ? { session } : durable.writeConcern);
  } catch (error) {
    if (session || error.code !== 11000) throw error;
    return Payment.findOne(filter).orFail();
  }
}

async function adjustPayment(orderId, operationId, reason, { amountPaise, cancellation = false, session = null } = {}) {
  const options = session ? { session } : durable;
  for (let attempt = 0; attempt < 10; attempt++) {
    const record = await Payment.collection.findOne({ order: orderId, mode: 'simulated' }, options);
    if (!record) throw new Error('Simulated payment is missing.');
    const prior = record.events?.find((event) => event.operationId.equals(operationId));
    if (prior) return { status: record.status, amountPaise: prior.amountPaise };
    if (cancellation && ['refunded', 'voided'].includes(record.status)) return { status: record.status, amountPaise: 0 };

    const remaining = BigInt(record.amountPaise) - (record.refunds ?? []).reduce((sum, item) => sum + BigInt(item.amountPaise), 0n);
    const voiding = cancellation && (record.status === 'pending' || (record.status === 'paid' && remaining === 0n));
    if (!voiding && !['paid', 'partially_refunded'].includes(record.status)) throw new ApiError(409, 'This simulated payment cannot be refunded.');
    const refund = voiding ? 0n : cancellation ? remaining : BigInt(amountPaise);
    if (!voiding && (refund <= 0n || refund > remaining)) throw new ApiError(409, 'Refund exceeds the remaining simulated payment.');
    const status = voiding ? 'voided' : refund === remaining ? 'refunded' : 'partially_refunded';
    const at = new Date();
    const amount = Number(refund);
    const push = { events: { type: voiding ? 'simulated-void' : 'simulated-refund', operationId, amountPaise: amount, occurredAt: at, reason } };
    if (!voiding) push.refunds = { refundId: `DEMO-REF-${operationId}`, amountPaise: amount, reason, refundedAt: at };
    const result = await Payment.collection.updateOne({ _id: record._id, __v: record.__v, 'events.operationId': { $ne: operationId } }, {
      $set: { status, updatedAt: at }, $push: push, $inc: { __v: 1 },
    }, options);
    if (result.matchedCount) return { status, amountPaise: amount };
  }
  throw new Error('Simulated payment transition could not be completed.');
}

async function cancelPayment(order, operationId, reason, session = null) {
  return (await adjustPayment(order._id, operationId, reason, { cancellation: true, session })).status;
}

async function readPayment(orderId) {
  const payment = await Payment.findOne({ order: orderId }).select('-__v').lean();
  return payment ? { ...payment, demonstration: true } : null;
}

module.exports = { statuses, createPayment, adjustPayment, cancelPayment, readPayment, initialize: () => Payment.init() };

const { randomUUID } = require('node:crypto');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const ManagementOperation = require('../models/ManagementOperation');
const { claimOperation, insertEvent, durable } = require('./managementOperationService');
const { notifyAdministrator } = require('./notificationService');
const ApiError = require('../utils/apiError');
const { supportsTransactions, runTransaction } = require('../config/transactions');

function auditAccess(userId, event, session = null) {
  const { operationId, administrator, before, after, action, reason, createdAt } = event;
  return insertEvent(AuditLog, operationId, { administrator, action, targetType: 'User', targetId: userId,
    before: { status: before }, after: { status: after }, reason, outcome: 'success', createdAt }, session);
}

async function finishAccessChange(userId, event) {
  const { operationId, invalid, after } = event;
  let outcome;
  if (invalid) {
    outcome = { state: 'rejected', failureStatus: 409, failureMessage: 'This customer status change is unavailable.' };
  } else {
    await auditAccess(userId, event);
    await notifyAdministrator('security', { type: 'account', title: 'Customer account status changed',
      message: `A customer account was ${after === 'blocked' ? 'blocked' : 'unblocked'}.`, eventKey: `admin-security:${operationId}` });
    outcome = { state: 'succeeded', result: { userId, status: after } };
  }
  await ManagementOperation.collection.updateOne({ _id: operationId, state: 'pending' }, { $set: { ...outcome, updatedAt: new Date() } }, durable);
  await User.collection.updateOne({ _id: userId, 'pendingAccessChange.operationId': operationId }, { $unset: { pendingAccessChange: '' } }, durable);
}

async function changeCustomerAccess({ userId, administrator, blocking, rawKey, reason }) {
  const action = blocking ? 'customer.block' : 'customer.unblock';
  const before = blocking ? 'active' : 'blocked';
  const after = blocking ? 'blocked' : 'active';
  const key = rawKey ? `request:${rawKey}` : `access:${randomUUID()}`;
  try {
    const transactional = await supportsTransactions();
    if (transactional) await AuditLog.init();
    let operation = await claimOperation({ administrator }, key, { scope: 'customer-access', userId, action, reason });
    for (let attempt = 0; attempt < 20; attempt++) {
      if (operation.state === 'succeeded') return;
      if (operation.state === 'rejected') throw new ApiError(operation.failureStatus, operation.failureMessage);
      const current = await User.collection.findOne({ _id: userId, role: 'customer' }, { projection: { status: 1, accessVersion: 1, pendingAccessChange: 1 } });
      if (!current) throw new ApiError(404, 'Customer not found.');
      if (current.pendingAccessChange) {
        await finishAccessChange(userId, current.pendingAccessChange);
        operation = await ManagementOperation.collection.findOne({ _id: operation._id });
        continue;
      }
      operation = await ManagementOperation.collection.findOne({ _id: operation._id });
      if (operation.state !== 'pending') continue;
      const invalid = current.status !== before;
      const createdAt = new Date();
      const pendingAccessChange = { operationId: operation._id, administrator, invalid, before, after, action, reason, createdAt };
      const changes = invalid ? { pendingAccessChange } : { pendingAccessChange, status: after, refreshSessions: [], updatedAt: createdAt };
      const update = { $set: changes, $inc: { accessVersion: 1 } };
      if (!invalid && blocking) update.$unset = { passwordReset: '' };
      const filter = { _id: userId, role: 'customer', status: current.status,
        accessVersion: current.accessVersion ?? { $exists: false }, pendingAccessChange: null };
      const result = await runTransaction(async session => {
        const changed = await User.collection.updateOne(filter, update, session ? { session } : durable);
        if (session && changed.matchedCount && !invalid) await auditAccess(userId, pendingAccessChange, session);
        return changed;
      });
      if (!result.matchedCount) continue;
      await finishAccessChange(userId, pendingAccessChange);
      operation = await ManagementOperation.collection.findOne({ _id: operation._id });
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    console.error('Customer access change could not finish:', error.name);
  }
  throw new ApiError(503, 'The customer access change could not finish. Retry with the same Idempotency-Key.');
}

async function recoverCustomerAccess() {
  const records = User.collection.find({ 'pendingAccessChange.operationId': { $exists: true } }, { projection: { pendingAccessChange: 1 } });
  for await (const record of records) {
    try {
      await finishAccessChange(record._id, record.pendingAccessChange);
    } catch (error) {
      console.error('Customer access recovery could not finish:', error.name);
    }
  }
}

module.exports = { changeCustomerAccess, recoverCustomerAccess };

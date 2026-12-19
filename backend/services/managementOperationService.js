const { createHash } = require('node:crypto');
const ManagementOperation = require('../models/ManagementOperation');
const Inventory = require('../models/Inventory');
const Product = require('../models/Product');
const InventoryLog = require('../models/InventoryLog');
const AuditLog = require('../models/AuditLog');
const ApiError = require('../utils/apiError');
const { runTransaction } = require('../config/transactions');

const durable = { writeConcern: { w: 'majority', j: true } };
const recoveryError = () => new ApiError(503, 'The operation could not finish. Retry using the same Idempotency-Key.');

async function claimOperation(actor, key, signature) {
  await ManagementOperation.init();
  const canonical = JSON.stringify(signature, (_key, value) => (
    value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]))
      : value
  ));
  const requestHash = createHash('sha256').update(canonical).digest('hex');
  const filter = { ...actor, key: actor.customer ? `customer:${actor.customer}:${key}` : key };
  const createdAt = new Date();
  const insert = { ...filter, requestHash, state: 'pending', createdAt, updatedAt: createdAt };
  let operation;
  try {
    operation = await ManagementOperation.collection.findOneAndUpdate(filter, { $setOnInsert: insert }, {
      ...durable, upsert: true, returnDocument: 'after',
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    operation = await ManagementOperation.collection.findOne(filter);
  }
  if (operation.requestHash !== requestHash) throw new ApiError(409, 'Idempotency-Key was already used with a different request.');
  return operation;
}

async function insertEvent(Model, operationId, event, session = null) {
  if (!session) await Model.init();
  const filter = { _id: operationId };
  try {
    await Model.collection.updateOne(filter, { $setOnInsert: { ...event, operationId } }, { ...(session ? { session } : durable), upsert: true });
  } catch (error) {
    if (session || error.code !== 11000 || !await Model.exists(filter)) throw error;
  }
}

async function finishChange(Model, id, event, session = null) {
  const options = session ? { session } : durable;
  const {
    operationId, batchOperationId, administrator, customer, order, product, sku, action, adjustmentType,
    previousValue, updatedValue, previousReservedStock, updatedReservedStock, lowStockThreshold, reason, occurredAt, failureStatus, failureMessage,
  } = event;
  let terminal;
  if (failureStatus) {
    terminal = { state: 'rejected', failureStatus, failureMessage };
  } else {
    const batch = batchOperationId ? { batchOperationId } : {};
    const actor = customer ? { customer, order } : { administrator };
    const metadata = { ...actor, reason, createdAt: occurredAt, ...batch };
    if (adjustmentType) {
      await insertEvent(InventoryLog, operationId, {
        ...metadata, product, sku, adjustmentType, previousStock: previousValue, updatedStock: updatedValue,
        adjustmentQuantity: updatedValue - previousValue,
        ...(customer ? { previousReservedStock, updatedReservedStock } : {}),
        ...(lowStockThreshold === undefined ? {} : { lowStockThreshold }),
      }, session);
    }
    const result = { operationId, product, sku, action, ...metadata, previousValue, updatedValue };
    if (adjustmentType) {
      result.adjustmentType = adjustmentType;
      result.adjustmentQuantity = updatedValue - previousValue;
    }
    if (administrator) {
      await insertEvent(AuditLog, operationId, {
        ...metadata, action, targetType: action === 'product.price' ? 'Product' : 'Inventory', targetId: product,
        outcome: 'success', before: previousValue, after: updatedValue,
      }, session);
    }
    terminal = { state: 'succeeded', result };
  }
  await ManagementOperation.collection.updateOne({ _id: operationId, state: 'pending' }, {
    $set: { ...terminal, updatedAt: new Date() },
  }, options);
  // Clear the outbox only after both history and the replay result are durable.
  await Model.collection.updateOne({ _id: id, 'pendingChange.operationId': operationId }, { $unset: { pendingChange: '' } }, options);
}

function settled(operation) {
  if (operation.state === 'rejected') throw new ApiError(operation.failureStatus, operation.failureMessage);
  return operation.state === 'succeeded' ? operation.result : undefined;
}

async function applyChange({ Model, selector, product, actor, customer, order, input, action, adjust, batchOperationId }, id, session) {
  const options = session ? { session } : {};
  const current = await Model.collection.findOne(selector, { ...options, projection: {
    __v: 1, pendingChange: 1, availableStock: 1, reservedStock: 1, lowStockThreshold: 1, pricePaise: 1,
  } });
  if (!current) throw new ApiError(404, 'The product inventory or price record is unavailable.');
  if (current.pendingChange) {
    await finishChange(Model, current._id, current.pendingChange, session);
    return ManagementOperation.collection.findOne({ _id: id }, options);
  }
  // A competing completion either appears in the replay lookup or changes the target version.
  const operation = await ManagementOperation.collection.findOne({ _id: id }, options);
  if (operation.state !== 'pending') return operation;
  const occurredAt = new Date();
  const pending = { operationId: id, ...actor, ...(order ? { order } : {}), product: product._id, sku: product.sku, action,
    reason: input.reason, occurredAt, ...(batchOperationId ? { batchOperationId } : {}) };
  let fields = {};
  try {
    const { previousValue, updatedValue, adjustmentType, changes } = adjust(current, occurredAt);
    Object.assign(pending, { previousValue, updatedValue }, adjustmentType ? { adjustmentType } : {});
    if (adjustmentType) pending.lowStockThreshold = current.lowStockThreshold;
    if (customer) Object.assign(pending, { previousReservedStock: current.reservedStock, updatedReservedStock: changes.reservedStock });
    fields = { ...changes, updatedAt: occurredAt };
  } catch (error) {
    if (!(error instanceof ApiError) || error.statusCode >= 500) throw error;
    pending.failureStatus = error.statusCode;
    pending.failureMessage = error.message;
  }
  const updated = await Model.collection.updateOne({
    _id: current._id, __v: current.__v ?? { $exists: false }, pendingChange: null,
  }, { $set: { ...fields, pendingChange: pending }, $inc: { __v: 1 } }, session ? options : durable);
  if (!updated.modifiedCount) return operation;
  await finishChange(Model, current._id, pending, session);
  return ManagementOperation.collection.findOne({ _id: id }, options);
}

async function executeChange({ administrator, customer, key, ...change }) {
  try {
    const actor = customer ? { customer } : { administrator };
    const { action, product, input } = change;
    const operation = await claimOperation(actor, key, { scope: 'change', action, product: String(product._id), input });
    const replay = settled(operation);
    if (replay) return replay;
    await Promise.all([InventoryLog.init(), AuditLog.init()]);
    for (let attempt = 0; attempt < 100; attempt++) {
      const updated = await runTransaction(session => applyChange({ ...change, actor, customer }, operation._id, session));
      const result = settled(updated);
      if (result) return result;
    }
    throw recoveryError();
  } catch (error) {
    if (error instanceof ApiError) throw error;
    console.error('Inventory or price operation is pending:', error.name);
    throw recoveryError();
  }
}

async function recoverPendingChanges() {
  let completed = 0;
  let errors = 0;
  for (const Model of [Inventory, Product]) {
    const pending = Model.collection.find({ 'pendingChange.operationId': { $exists: true } }, { projection: { pendingChange: 1 } });
    for await (const item of pending) {
      try {
        await finishChange(Model, item._id, item.pendingChange);
        completed++;
      } catch (error) {
        errors++;
        console.error('Unable to recover a pending catalog change:', error.name);
      }
    }
  }
  return { completed, errors };
}

async function finishBatch(operation, apply) {
  const { _id: operationId, administrator, batchAction: action } = operation;
  const results = [];
  for (const [index, row] of operation.batchRows.entries()) {
    const { product } = row;
    const identity = { row: index + 1, sku: product.sku, product: product._id };
    try {
      const result = await apply(row, { administrator, key: `row:${operationId}:${index}`, batchOperationId: operationId });
      results.push({ ...identity, status: 'applied', result });
    } catch (error) {
      const retryable = !(error instanceof ApiError) || error.statusCode >= 500;
      results.push({
        ...identity, status: retryable ? 'retryable' : 'failed',
        code: retryable ? 503 : error.statusCode, message: retryable ? recoveryError().message : error.message,
      });
    }
  }
  const succeeded = results.filter(({ status }) => status === 'applied').length;
  const retryable = results.filter(({ status }) => status === 'retryable').length;
  const failed = results.length - succeeded - retryable;
  const result = {
    operationId, status: succeeded === results.length ? 'completed' : 'partial-failure',
    total: results.length, succeeded, failed, retryable, rows: results,
  };
  if (retryable) return result;

  const targetType = action === 'product.bulk-price' ? 'ProductBatch' : 'InventoryBatch';
  await insertEvent(AuditLog, operationId, {
    administrator, targetType, targetId: operationId, action,
    outcome: failed ? 'failure' : 'success', reason: `Applied ${succeeded} of ${results.length} submitted rows.`,
    before: { submitted: results.length }, after: { succeeded, failed }, createdAt: new Date(),
  });
  await ManagementOperation.collection.updateOne({ _id: operationId, state: 'pending' }, {
    $set: { state: 'succeeded', result, updatedAt: new Date() },
  }, durable);
  return result;
}

async function executeBatch({ action, administrator, key, rows, inspect, apply }) {
  try {
    let operation = await claimOperation({ administrator }, key, { scope: 'batch', action, rows });
    if (operation.result) return operation.result;
    if (operation.batchRows) return await finishBatch(operation, apply);

    const review = await inspect(rows);
    const decision = review.valid
      ? { batchAction: action, batchRows: review.manifest }
      : { state: 'succeeded', result: { status: 'validation-failed', operationId: operation._id, rows: review.rows } };
    await ManagementOperation.collection.updateOne({
      _id: operation._id, state: 'pending', batchRows: { $exists: false },
    }, { $set: { ...decision, updatedAt: new Date() } }, durable);
    operation = await ManagementOperation.collection.findOne({ _id: operation._id });
    return operation.result ?? await finishBatch(operation, apply);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    console.error('Batch catalog operation is pending:', error.name);
    throw recoveryError();
  }
}

async function recoverPendingBatches(applyBatchRow) {
  const operations = ManagementOperation.collection.find({ state: 'pending', batchAction: { $exists: true } });
  for await (const operation of operations) {
    try {
      await finishBatch(operation, (row, options) => applyBatchRow(operation.batchAction, row, options));
    } catch (error) {
      console.error('Unable to recover a pending batch:', error.name);
    }
  }
}

module.exports = { claimOperation, insertEvent, executeChange, executeBatch, recoverPendingChanges, recoverPendingBatches, durable };

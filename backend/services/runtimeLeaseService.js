const { randomUUID } = require('node:crypto');
const RuntimeLease = require('../models/RuntimeLease');
const ApiError = require('../utils/apiError');

const majority = { writeConcern: { w: 'majority', j: true } };
const expired = { $lte: [{ $ifNull: ['$expiresAt', new Date(0)] }, '$$NOW'] };
const expiration = ttl => ({ $dateAdd: { startDate: '$$NOW', unit: 'millisecond', amount: ttl } });

async function withLease(key, ttl, work) {
  const owner = randomUUID();
  const acquired = await RuntimeLease.collection.findOneAndUpdate({ _id: key }, [{
    $set: {
      owner: { $cond: [expired, owner, '$owner'] },
      expiresAt: { $cond: [expired, expiration(ttl), '$expiresAt'] },
    },
  }], { ...majority, returnDocument: 'after', upsert: true }).catch(error => {
    if (error.code === 11000) return null;
    throw error;
  });
  if (acquired?.owner !== owner) return null;

  let lost = false;
  let renewal;
  const filter = { _id: key, owner };
  const liveFilter = { ...filter, $expr: { $gt: ['$expiresAt', '$$NOW'] } };
  const timer = setInterval(() => {
    if (renewal || lost) return;
    renewal = RuntimeLease.collection.updateOne(liveFilter, [{ $set: { expiresAt: expiration(ttl) } }], majority)
      .then(result => { lost = result.matchedCount !== 1; })
      .catch(() => { lost = true; })
      .finally(() => { renewal = undefined; });
  }, Math.floor(ttl / 3)).unref();
  async function assertHeld() {
    if (lost || !await RuntimeLease.collection.findOne(liveFilter, { projection: { _id: 1 } })) {
      throw new ApiError(503, 'The database lease expired. Retry the operation.');
    }
  }

  try {
    return { value: await work(assertHeld) };
  } finally {
    clearInterval(timer);
    await renewal;
    await RuntimeLease.collection.deleteOne(filter, majority).catch(() => {
      console.error('Database lease release did not complete. It will expire.');
    });
  }
}

async function ensureTransactionFence(key) {
  try {
    await RuntimeLease.collection.updateOne({ _id: key }, { $setOnInsert: { revision: 0 } }, { ...majority, upsert: true });
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
}

async function lockTransactionFence(key, session) {
  const result = await RuntimeLease.collection.updateOne({ _id: key }, { $inc: { revision: 1 } }, { session });
  if (result.matchedCount !== 1) throw new Error('Database transaction fence is unavailable.');
}

module.exports = { withLease, ensureTransactionFence, lockTransactionFence };


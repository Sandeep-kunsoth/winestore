const { setTimeout: delay } = require('node:timers/promises');
const { supportsTransactions, runTransaction } = require('../config/transactions');
const { withLease, ensureTransactionFence, lockTransactionFence } = require('./runtimeLeaseService');
const ApiError = require('../utils/apiError');

async function withSubcategoryWrite(id, write) {
  const key = 'subcategory:' + id;
  if (await supportsTransactions()) {
    // All product assignments and parent edits write the same fence first.
    await ensureTransactionFence(key);
    return runTransaction(async session => {
      await lockTransactionFence(key, session);
      return write(session);
    });
  }
  for (let attempt = 0; attempt < 40; attempt++) {
    const result = await withLease('standalone:' + key, 60_000, async assertHeld => {
      await assertHeld();
      return write(null, assertHeld);
    });
    if (result) return result.value;
    await delay(25);
  }
  throw new ApiError(503, 'The subcategory is busy. Retry the update.');
}

module.exports = withSubcategoryWrite;


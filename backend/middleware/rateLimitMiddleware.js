const { createHash } = require('node:crypto');
const { rateLimit } = require('express-rate-limit');
const RuntimeQuota = require('../models/RuntimeQuota');
const ApiError = require('../utils/apiError');

class MongoQuotaStore {
  constructor(prefix) {
    this.prefix = prefix;
    this.localKeys = false;
  }
  init(options) { this.windowMs = options.windowMs; }
  id(key) { return this.prefix + ':' + createHash('sha256').update(key).digest('hex'); }
  async increment(key) {
    const id = this.id(key);
    const expired = { $lte: [{ $ifNull: ['$expiresAt', new Date(0)] }, '$$NOW'] };
    const patch = [{ $set: {
      totalHits: { $cond: [expired, 1, { $add: ['$totalHits', 1] }] },
      expiresAt: { $cond: [expired, { $dateAdd: { startDate: '$$NOW', unit: 'millisecond', amount: this.windowMs } }, '$expiresAt'] },
    } }];
    try {
      let entry;
      try {
        entry = await RuntimeQuota.collection.findOneAndUpdate({ _id: id }, patch, { upsert: true, returnDocument: 'after' });
      } catch (error) {
        if (error.code !== 11000) throw error;
        entry = await RuntimeQuota.collection.findOneAndUpdate({ _id: id }, patch, { returnDocument: 'after' });
      }
      return { totalHits: entry.totalHits, resetTime: entry.expiresAt };
    } catch {
      throw new ApiError(503, 'Rate limiting is temporarily unavailable.');
    }
  }
  async decrement(key) {
    await RuntimeQuota.collection.updateOne({ _id: this.id(key), totalHits: { $gt: 0 } }, { $inc: { totalHits: -1 } });
  }
  async resetKey(key) { await RuntimeQuota.collection.deleteOne({ _id: this.id(key) }); }
}

function limiter(scope, limit, windowMs, message = 'Too many authentication requests. Try again later.', options = {}) {
  const production = process.env.NODE_ENV === 'production';
  return rateLimit({
    windowMs, limit, standardHeaders: 'draft-8', legacyHeaders: false, identifier: scope,
    ...(production ? { store: new MongoQuotaStore(scope) } : {}),
    ...options,
    handler(_request, _response, next) { next(new ApiError(429, message)); },
  });
}

module.exports = limiter;
module.exports.MongoQuotaStore = MongoQuotaStore;


const { Schema, model } = require('mongoose');
const Product = require('./Product');
const User = require('./User');
const { integer, reference, requireDocumentWrites } = require('../utils/modelFields');

const reviewSchema = new Schema({
  user: reference(User, { role: 'customer', immutable: true }),
  product: reference(Product, { immutable: true }),
  rating: integer(1, 5),
  title: { type: String, trim: true, maxlength: 120 },
  comment: { type: String, trim: true, maxlength: 2000 },
  moderationStatus: { type: String, enum: ['published', 'pending', 'rejected', 'hidden'], default: 'pending' },
  moderationHistory: [{
    administrator: { type: Schema.Types.ObjectId, ref: 'User' }, previousStatus: String, status: String,
    reason: String, changedAt: Date,
  }],
  verifiedDemoOrder: { type: Boolean, default: false },
  withdrawnAt: Date,
}, { bufferCommands: false, timestamps: true, optimisticConcurrency: true });

reviewSchema.index({ user: 1, product: 1 }, { unique: true });
reviewSchema.index({ product: 1, createdAt: -1 });
reviewSchema.index({ product: 1, moderationStatus: 1, createdAt: -1 });
requireDocumentWrites(reviewSchema);

module.exports = model('Review', reviewSchema);

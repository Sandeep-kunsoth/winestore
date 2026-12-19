const { Schema, model } = require('mongoose');
const User = require('./User');
const { reference, requireDocumentWrites } = require('../utils/modelFields');

const notificationSchema = new Schema({
  user: reference(User, { immutable: true }),
  type: { type: String, enum: ['account', 'order', 'inventory', 'support', 'general'], default: 'general', required: true },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  message: { type: String, required: true, trim: true, maxlength: 1000 },
  readAt: { type: Date, default: null },
  dismissedAt: Date,
  eventKey: { type: String, select: false },
  stockAlertProduct: { type: Schema.Types.ObjectId, ref: 'Product' },
  stockStatus: { type: String, enum: ['in-stock', 'low-stock', 'out-of-stock'] },
  stockVersion: Number,
  resolvedAt: Date,
}, { bufferCommands: false, timestamps: true });

notificationSchema.index({ user: 1, readAt: 1, createdAt: -1 });
notificationSchema.index({ user: 1, eventKey: 1 }, {
  unique: true, partialFilterExpression: { eventKey: { $type: 'string' } },
});
notificationSchema.index({ user: 1, stockAlertProduct: 1 }, {
  unique: true, partialFilterExpression: { stockAlertProduct: { $type: 'objectId' } },
});
requireDocumentWrites(notificationSchema);

module.exports = model('Notification', notificationSchema);

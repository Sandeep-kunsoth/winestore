const { Schema, model } = require('mongoose');
const User = require('./User');
const { reference } = require('../utils/modelFields');

const operationSchema = new Schema({
  administrator: reference(User, { role: 'admin', immutable: true, required() { return !this.customer; } }),
  customer: reference(User, { role: 'customer', immutable: true, required() { return !this.administrator; } }),
  key: { type: String, required: true, immutable: true },
  requestHash: { type: String, required: true, immutable: true },
  state: { type: String, enum: ['pending', 'succeeded', 'rejected'], required: true },
  result: Schema.Types.Mixed,
  failureStatus: Number,
  failureMessage: String,
  batchAction: { type: String, enum: ['inventory.bulk-adjust', 'inventory.import', 'product.bulk-price'] },
  batchRows: { type: [Schema.Types.Mixed], default: undefined },
  orderAction: { type: String, enum: ['create', 'cancel', 'admin-cancel', 'admin-void', 'admin-status', 'admin-refund'] },
  orderPlan: Schema.Types.Mixed,
}, { bufferCommands: false, timestamps: true });

operationSchema.index({ administrator: 1, key: 1 }, { unique: true });
operationSchema.index({ state: 1, batchAction: 1 }, { partialFilterExpression: { batchAction: { $exists: true } } });
operationSchema.index({ state: 1, orderAction: 1 }, { partialFilterExpression: { orderAction: { $exists: true } } });

module.exports = model('ManagementOperation', operationSchema);

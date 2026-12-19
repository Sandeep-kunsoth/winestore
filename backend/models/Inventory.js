const { Schema, model } = require('mongoose');
const Product = require('./Product');
const { integer, pendingChange, reference, requireDocumentWrites } = require('../utils/modelFields');

const inventorySchema = new Schema({
  product: reference(Product, { unique: true, immutable: true }),
  availableStock: { ...integer(), default: 0 },
  reservedStock: { ...integer(), default: 0 },
  lowStockThreshold: { ...integer(), default: 5 },
  lastRestockedAt: { type: Date, default: null },
  pendingChange: { type: pendingChange, select: false },
}, { bufferCommands: false, timestamps: true, optimisticConcurrency: true });

inventorySchema.index({ 'pendingChange.operationId': 1 }, { sparse: true });
inventorySchema.statics.stockStatus = function (available, threshold) {
  if (available === 0) return 'out-of-stock';
  return available <= threshold ? 'low-stock' : 'in-stock';
};
inventorySchema.statics.stockStatusExpression = function (available, threshold) {
  return { $switch: {
    branches: [
      { case: { $eq: [available, 0] }, then: 'out-of-stock' },
      { case: { $lte: [available, threshold] }, then: 'low-stock' },
    ],
    default: 'in-stock',
  } };
};
requireDocumentWrites(inventorySchema);

module.exports = model('Inventory', inventorySchema);

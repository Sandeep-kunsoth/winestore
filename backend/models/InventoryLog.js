const { Schema, model } = require('mongoose');
const Product = require('./Product');
const User = require('./User');
const { integer, reference, requireDocumentWrites } = require('../utils/modelFields');

const inventoryLogSchema = new Schema({
  product: reference(Product),
  administrator: reference(User, { role: 'admin', required() { return !this.customer; } }),
  customer: reference(User, { role: 'customer', required: false }),
  order: { type: Schema.Types.ObjectId, ref: 'Order' },
  sku: { type: String, trim: true, uppercase: true, match: /^[A-Z0-9-]{2,64}$/ },
  adjustmentType: { type: String, enum: ['restock', 'reduction', 'correction', 'damaged', 'returned', 'demo-reserve', 'demo-release', 'demo-complete'] },
  operationId: { type: Schema.Types.ObjectId, ref: 'ManagementOperation' },
  batchOperationId: { type: Schema.Types.ObjectId, ref: 'ManagementOperation' },
  adjustmentQuantity: integer(-Number.MAX_SAFE_INTEGER),
  previousStock: integer(),
  updatedStock: integer(),
  previousReservedStock: { ...integer(), required: false },
  updatedReservedStock: { ...integer(), required: false },
  lowStockThreshold: { ...integer(), required: false },
  reason: { type: String, required: true, trim: true, maxlength: 500 },
}, { bufferCommands: false, timestamps: { createdAt: true, updatedAt: false } });

inventoryLogSchema.pre('validate', function () {
  const { adjustmentQuantity, previousStock, updatedStock } = this;
  if ([adjustmentQuantity, previousStock, updatedStock].every(Number.isSafeInteger) &&
      (updatedStock - previousStock !== adjustmentQuantity || (adjustmentQuantity === 0 &&
        !(this.adjustmentType === 'demo-complete' && this.previousReservedStock > this.updatedReservedStock)))) {
    this.invalidate('adjustmentQuantity', 'Adjustment must match the change in stock.');
  }
});
inventoryLogSchema.pre('save', function () {
  if (!this.isNew && this.isModified()) throw new Error('Inventory logs are append-only.');
});
inventoryLogSchema.index({ product: 1, createdAt: -1 });
inventoryLogSchema.index({ administrator: 1, createdAt: -1 });
inventoryLogSchema.index({ operationId: 1 }, { unique: true, sparse: true });
requireDocumentWrites(inventoryLogSchema);

module.exports = model('InventoryLog', inventoryLogSchema);

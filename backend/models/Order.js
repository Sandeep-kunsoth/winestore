const { Schema, model } = require('mongoose');
const Product = require('./Product');
const User = require('./User');
const { addressFields, integer, reference, requireDocumentWrites } = require('../utils/modelFields');

const orderStatuses = ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'];
const paymentStatuses = ['pending', 'paid', 'failed', 'voided', 'partially_refunded', 'refunded'];
const orderItemSchema = new Schema({
  product: reference(Product),
  name: { type: String, required: true, trim: true, maxlength: 160 },
  sku: { type: String, required: true, trim: true, uppercase: true, match: /^[A-Z0-9-]{2,64}$/ },
  volumeMl: integer(1),
  quantity: integer(1),
  unitPricePaise: integer(),
}, { _id: false });

const statusEntrySchema = new Schema({
  status: { type: String, required: true, enum: orderStatuses },
  changedAt: { type: Date, required: true, default: Date.now },
  changedBy: reference(User, { required: false }),
}, { _id: false });

const cancellationSchema = new Schema({
  reason: { type: String, required: true, trim: true, maxlength: 500 },
  cancelledAt: { type: Date, required: true, default: Date.now },
  cancelledBy: reference(User, { required: false }),
}, { _id: false });

const orderSchema = new Schema({
  orderId: { type: String, required: true, trim: true, uppercase: true, maxlength: 64, unique: true, immutable: true },
  customer: reference(User, { role: 'customer', immutable: true }),
  items: {
    type: [orderItemSchema],
    validate: { validator: (items) => items.length > 0 && items.every(Boolean), message: 'An order requires at least one item.' },
  },
  deliveryAddress: { type: new Schema(addressFields, { _id: false }), required: true },
  currency: { type: String, enum: ['INR'], required: true, default: 'INR' },
  subtotalPaise: integer(),
  discountPaise: { ...integer(), default: 0 },
  deliveryChargePaise: { ...integer(), default: 0 },
  totalPaise: integer(),
  status: { type: String, enum: orderStatuses, default: 'pending', required: true },
  paymentStatus: { type: String, enum: paymentStatuses, default: 'pending', required: true },
  mode: { type: String, enum: ['simulated'], default: 'simulated', required: true },
  workflow: { type: String, enum: ['creating', 'ready', 'cancelling', 'managing'], select: false },
  cancellationOperation: { type: Schema.Types.ObjectId, select: false },
  adminOperation: { type: Schema.Types.Mixed, select: false },
  statusHistory: { type: [statusEntrySchema], required: true },
  cancellation: { type: cancellationSchema, default: null },
}, { bufferCommands: false, timestamps: true, optimisticConcurrency: true });

orderSchema.pre('validate', function () {
  const { items, subtotalPaise, discountPaise, deliveryChargePaise, totalPaise, status } = this;
  if (items?.every((line) => line && [line.quantity, line.unitPricePaise].every(Number.isSafeInteger)) &&
      [subtotalPaise, discountPaise, deliveryChargePaise, totalPaise].every(Number.isSafeInteger)) {
    const subtotal = items.reduce((sum, line) => sum + BigInt(line.quantity) * BigInt(line.unitPricePaise), 0n);
    if (subtotal !== BigInt(subtotalPaise)) this.invalidate('subtotalPaise', 'Subtotal must equal the sum of the order lines.');
    if (discountPaise > subtotalPaise) this.invalidate('discountPaise', 'Discount cannot exceed the subtotal.');
    if (subtotal - BigInt(discountPaise) + BigInt(deliveryChargePaise) !== BigInt(totalPaise)) {
      this.invalidate('totalPaise', 'Total must equal subtotal minus discount plus delivery charges.');
    }
  }
  if (this.statusHistory && (this.isNew || this.isModified('status')) && this.statusHistory.at(-1)?.status !== status) {
    this.statusHistory.push({ status });
  }
  if (this.statusHistory?.at(-1)?.status !== status || this.statusHistory?.some((entry) => !entry)) {
    this.invalidate('statusHistory', 'Status history must end at the current order status.');
  }
  if ((status === 'cancelled') !== Boolean(this.cancellation)) {
    this.invalidate('cancellation', 'Cancellation details are required only for cancelled orders.');
  }
});

orderSchema.pre('save', function () {
  const snapshotPaths = ['items', 'deliveryAddress', 'currency', 'subtotalPaise', 'discountPaise', 'deliveryChargePaise', 'totalPaise'];
  if (!this.isNew && this.isModified(snapshotPaths)) throw new Error('Order snapshots are immutable.');
});
orderSchema.index({ customer: 1, createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index({ workflow: 1 });
requireDocumentWrites(orderSchema);

module.exports = model('Order', orderSchema);

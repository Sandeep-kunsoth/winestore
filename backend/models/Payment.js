const { Schema, model } = require('mongoose');
const Order = require('./Order');
const { integer, reference, requireDocumentWrites } = require('../utils/modelFields');

const refundSchema = new Schema({
  refundId: { type: String, required: true, trim: true, maxlength: 64 },
  amountPaise: integer(1),
  reason: { type: String, required: true, trim: true, maxlength: 500 },
  refundedAt: { type: Date, required: true, default: Date.now },
}, { _id: false });

const eventSchema = new Schema({
  type: { type: String, required: true, enum: ['simulated-success', 'simulated-failure', 'simulated-pending', 'simulated-refund', 'simulated-void'] },
  operationId: { type: Schema.Types.ObjectId, required: true },
  amountPaise: integer(),
  reason: { type: String, maxlength: 500 },
  occurredAt: { type: Date, required: true },
}, { _id: false });

const paymentSchema = new Schema({
  paymentId: { type: String, required: true, trim: true, maxlength: 64, unique: true, immutable: true },
  order: reference(Order, { unique: true, immutable: true }),
  amountPaise: { ...integer(), immutable: true },
  currency: { type: String, enum: ['INR'], required: true, default: 'INR' },
  mode: { type: String, enum: ['simulated'], required: true, default: 'simulated' },
  status: { type: String, enum: Order.schema.path('paymentStatus').enumValues, default: 'pending', required: true },
  refunds: { type: [refundSchema], required: true },
  events: { type: [eventSchema], default: [] },
}, { bufferCommands: false, timestamps: true, optimisticConcurrency: true });

paymentSchema.pre('validate', async function () {
  if (this.isNew && this.order && Number.isSafeInteger(this.amountPaise)) {
    const order = await Order.findById(this.order).select('totalPaise').session(this.$session()).lean();
    if (order && order.totalPaise !== this.amountPaise) this.invalidate('amountPaise', 'Payment must match the order total.');
  }
  if (this.refunds?.some((refund) => !refund) ||
      this.refunds && new Set(this.refunds.map((refund) => refund.refundId)).size !== this.refunds.length) {
    this.invalidate('refunds', 'Refund identifiers must be unique within the payment.');
  }
  if (!Number.isSafeInteger(this.amountPaise) || !this.refunds?.every((refund) => Number.isSafeInteger(refund?.amountPaise))) return;
  const total = this.refunds.reduce((sum, refund) => sum + BigInt(refund.amountPaise), 0n);
  const amount = BigInt(this.amountPaise);
  if (total > amount) this.invalidate('refunds', 'Refunds cannot exceed the payment amount.');
  if ((this.status === 'refunded' && (total === 0n || total !== amount)) ||
      (this.status === 'partially_refunded' && (total === 0n || total >= amount)) ||
      (!['refunded', 'partially_refunded'].includes(this.status) && total !== 0n)) {
    this.invalidate('status', 'Payment status must agree with the simulated refunds.');
  }
});

paymentSchema.index({ status: 1, createdAt: -1 });
paymentSchema.pre('save', function () {
  if (!this.isNew && (this.isModified('events') || (this.events?.length && this.isModified(['status', 'refunds'])))) {
    throw new Error('Simulated payment events are immutable.');
  }
});
requireDocumentWrites(paymentSchema);

module.exports = model('Payment', paymentSchema);

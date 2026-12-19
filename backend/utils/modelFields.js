const { Schema } = require('mongoose');

const slug = { type: String, required: true, trim: true, lowercase: true, match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/, maxlength: 120 };
const addressFields = {
  recipientName: { type: String, required: true, trim: true, maxlength: 100 },
  phoneNumber: { type: String, required: true, trim: true, match: /^\+[1-9]\d{7,14}$/ },
  line1: { type: String, required: true, trim: true, maxlength: 200 },
  line2: { type: String, trim: true, maxlength: 200 },
  city: { type: String, required: true, trim: true, maxlength: 100 },
  state: { type: String, required: true, trim: true, maxlength: 100 },
  postalCode: { type: String, required: true, trim: true, match: /^[A-Za-z0-9][A-Za-z0-9 -]{1,15}$/ },
  country: { type: String, required: true, trim: true, uppercase: true, match: /^[A-Z]{2}$/, default: 'IN' },
};

function integer(min = 0, max = Number.MAX_SAFE_INTEGER) {
  return { type: Number, required: true, min, max, validate: Number.isSafeInteger };
}

const pendingChange = new Schema({
  operationId: { type: Schema.Types.ObjectId, required: true },
  batchOperationId: Schema.Types.ObjectId,
  administrator: { type: Schema.Types.ObjectId, ref: 'User' },
  customer: { type: Schema.Types.ObjectId, ref: 'User' },
  order: { type: Schema.Types.ObjectId, ref: 'Order' },
  product: { type: Schema.Types.ObjectId, required: true, ref: 'Product' },
  sku: { type: String, required: true },
  action: { type: String, required: true },
  adjustmentType: String,
  reason: { type: String, required: true },
  previousValue: Number,
  updatedValue: Number,
  previousReservedStock: Number,
  updatedReservedStock: Number,
  lowStockThreshold: Number,
  failureStatus: Number,
  failureMessage: String,
  occurredAt: { type: Date, required: true },
}, { _id: false });

function reference(Model, options = {}) {
  const { role, ...pathOptions } = options;
  return {
    type: Schema.Types.ObjectId,
    ref: Model.modelName,
    required: true,
    ...pathOptions,
    validate: {
      async validator(value) {
        if (value == null) return true;
        const owner = this.ownerDocument?.() ?? this;
        const session = owner.$session?.() ?? owner.getOptions?.().session;
        const filter = { _id: value._id ?? value };
        if (role) filter.role = role;
        return Boolean(await Model.exists(filter).session(session ?? null));
      },
      message: `Referenced ${role ?? Model.modelName} does not exist.`,
    },
  };
}

function requireDocumentWrites(schema) {
  function rejectQueryWrite() {
    throw new Error('Load the document and use save() to enforce model invariants.');
  }
  schema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace'], rejectQueryWrite);
  schema.pre('bulkWrite', rejectQueryWrite);
}

module.exports = { slug, addressFields, integer, pendingChange, reference, requireDocumentWrites };

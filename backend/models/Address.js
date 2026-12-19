const { Schema, model } = require('mongoose');
const User = require('./User');
const { addressFields, reference, requireDocumentWrites } = require('../utils/modelFields');

const addressSchema = new Schema({
  user: reference(User, { role: 'customer', immutable: true }),
  label: { type: String, trim: true, maxlength: 40 },
  ...addressFields,
  landmark: { type: String, trim: true, maxlength: 120 },
  addressType: { type: String, enum: ['home', 'work', 'other'], default: 'other' },
  isDefault: { type: Boolean, default: false },
}, { bufferCommands: false, timestamps: true, optimisticConcurrency: true });

addressSchema.index({ user: 1, updatedAt: -1 });
addressSchema.index({ user: 1, isDefault: 1 }, { unique: true, partialFilterExpression: { isDefault: true } });
requireDocumentWrites(addressSchema);

module.exports = model('Address', addressSchema);

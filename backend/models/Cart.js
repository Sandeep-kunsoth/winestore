const { Schema, model } = require('mongoose');
const Product = require('./Product');
const User = require('./User');
const { integer, reference, requireDocumentWrites } = require('../utils/modelFields');

const itemSchema = new Schema({
  product: reference(Product),
  quantity: integer(1),
}, { _id: false });

const cartSchema = new Schema({
  customer: reference(User, { role: 'customer', unique: true, immutable: true }),
  checkoutOperation: { type: Schema.Types.ObjectId, select: false },
  items: {
    type: [itemSchema],
    required: true,
    validate: {
      validator: (items) => new Set(items.map((item) => String(item?.product?._id))).size === items.length &&
        items.every((item) => item != null),
      message: 'Each cart product must appear on a single line.',
    },
  },
}, { bufferCommands: false, timestamps: true, optimisticConcurrency: true });

requireDocumentWrites(cartSchema);
module.exports = model('Cart', cartSchema);

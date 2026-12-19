const { Schema, model } = require('mongoose');
const Product = require('./Product');
const User = require('./User');
const { reference, requireDocumentWrites } = require('../utils/modelFields');

const wishlistSchema = new Schema({
  customer: reference(User, { role: 'customer', unique: true, immutable: true }),
  products: {
    type: [reference(Product)],
    required: true,
    validate: {
      validator: (products) => new Set(products.map((product) => String(product?._id))).size === products.length,
      message: 'Each product may appear only once in a wishlist.',
    },
  },
}, { bufferCommands: false, timestamps: true, optimisticConcurrency: true });

requireDocumentWrites(wishlistSchema);
module.exports = model('Wishlist', wishlistSchema);

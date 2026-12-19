const { Schema, model } = require('mongoose');
const Category = require('./Category');
const { slug, reference, requireDocumentWrites } = require('../utils/modelFields');

const subcategorySchema = new Schema({
  category: reference(Category),
  name: { type: String, required: true, trim: true, maxlength: 100 },
  slug,
  displayOrder: { type: Number, default: 100 },
  isActive: { type: Boolean, default: true },
}, { bufferCommands: false, timestamps: true, optimisticConcurrency: true });

subcategorySchema.index({ category: 1, slug: 1 }, { unique: true });
requireDocumentWrites(subcategorySchema);

module.exports = model('Subcategory', subcategorySchema);

const { Schema, model } = require('mongoose');
const { slug } = require('../utils/modelFields');

const categorySchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  slug: { ...slug, unique: true },
  icon: { type: String, trim: true, maxlength: 40 },
  navLabel: { type: String, trim: true, maxlength: 50 },
  displayOrder: { type: Number, default: 100 },
  description: { type: String, trim: true, maxlength: 1000 },
  isActive: { type: Boolean, default: true },
}, { bufferCommands: false, timestamps: true, optimisticConcurrency: true });

module.exports = model('Category', categorySchema);

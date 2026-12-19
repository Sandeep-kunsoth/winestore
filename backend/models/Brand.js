const { Schema, model } = require('mongoose');
const { slug } = require('../utils/modelFields');

const brandSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  slug: { ...slug, unique: true },
  normalizedName: { type: String, unique: true, sparse: true },
  description: { type: String, trim: true, maxlength: 1000 },
  logo: { type: String, trim: true, maxlength: 2048, default: null },
  originSource: { type: String, trim: true, maxlength: 2048 },
  countryOfOrigin: { type: String, trim: true, uppercase: true, match: /^[A-Z]{2}$/ },
  isActive: { type: Boolean, default: true },
}, { bufferCommands: false, timestamps: true, optimisticConcurrency: true });

brandSchema.pre('validate', function () {
  if (this.name) this.normalizedName = this.name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
});

module.exports = model('Brand', brandSchema);

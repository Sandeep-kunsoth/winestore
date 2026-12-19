const { Schema, model } = require('mongoose');
const { integer, slug } = require('../utils/modelFields');

const bannerSchema = new Schema({
  slug: { ...slug, unique: true },
  title: { type: String, required: true, trim: true, maxlength: 120 },
  body: { type: String, trim: true, maxlength: 500 },
  subtitle: { type: String, trim: true, maxlength: 500 },
  imagePath: { type: String, required: true, trim: true, maxlength: 2048 },
  imageAlt: { type: String, required: true, trim: true, maxlength: 160 },
  linkPath: { type: String, trim: true, maxlength: 500, match: /^\/(?![\/\\])[^\\\s]*$/ },
  displayOrder: { ...integer(), default: 0 },
  displayPosition: { type: String, enum: ['hero', 'featured', 'announcement'], default: 'hero' },
  isActive: { type: Boolean, default: true },
  startsAt: Date,
  endsAt: Date,
  archivedAt: Date,
}, { bufferCommands: false, timestamps: true, optimisticConcurrency: true });

bannerSchema.pre('validate', function () {
  if (this.startsAt && this.endsAt && this.endsAt <= this.startsAt) this.invalidate('endsAt', 'The end must follow the start.');
});

bannerSchema.index({ isActive: 1, displayOrder: 1 });
module.exports = model('Banner', bannerSchema);

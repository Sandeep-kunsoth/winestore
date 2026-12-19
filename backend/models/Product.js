const { Schema, model } = require('mongoose');
const Brand = require('./Brand');
const Category = require('./Category');
const Subcategory = require('./Subcategory');
const { slug, integer, pendingChange, reference, requireDocumentWrites } = require('../utils/modelFields');
const { PRODUCT_PLACEHOLDER } = require('../utils/constants');

const productSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 160 },
  sku: { type: String, required: true, trim: true, uppercase: true, match: /^[A-Z0-9-]{2,64}$/, unique: true },
  slug: { ...slug, unique: true },
  brand: reference(Brand),
  category: reference(Category),
  subcategory: reference(Subcategory),
  countryOfOrigin: { type: String, required() { return this.isPublished; }, trim: true, uppercase: true, match: /^[A-Z]{2}$/ },
  stateOfOrigin: { type: String, trim: true, maxlength: 100 },
  originSource: { type: String, maxlength: 2048 },
  originCollection: { type: String, required() { return this.isPublished; }, enum: ['indian', 'international'] },
  volumeMl: integer(1),
  alcoholSource: { type: String, maxlength: 2048 },
  alcoholPercentage: { type: Number, min: 0, max: 100 },
  classification: { type: String, required: true, enum: ['alcoholic', 'non-alcoholic'] },
  description: { type: String, required: true, trim: true, maxlength: 3000 },
  imageStatus: { type: String, enum: ['pending', 'verified', 'omitted'], default() { return this.isNew ? 'pending' : undefined; } },
  imageHashes: { type: [String], default: undefined },
  catalogSource: { type: String, enum: ['supplied', 'demo'], immutable: true },
  archivedAt: Date,
  images: {
    type: [{ type: String, required: true, trim: true, maxlength: 2048 }],
    required: true,
    validate: { validator: (images) => images.length <= 5, message: 'Use no more than five product images.' },
  },
  pricePaise: integer(),
  pendingChange: { type: pendingChange, select: false },
  averageRating: { type: Number, default: 0, min: 0, max: 5 },
  reviewCount: { ...integer(), default: 0 },
  isFeatured: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true },
  isPublished: { type: Boolean, required() { return this.isNew || this.isModified('isPublished'); }, default() { return this.isNew ? false : undefined; } },
}, { bufferCommands: false, timestamps: true, optimisticConcurrency: true });

productSchema.pre('validate', async function () {
  if (this.countryOfOrigin) {
    this.originCollection = this.countryOfOrigin === 'IN' ? 'indian' : 'international';
  } else this.originCollection = undefined;
  if (this.isPublished && (this.isNew || this.isModified(['category','subcategory','brand','isPublished']))) {
    for (const [key, Model] of Object.entries({category:Category,subcategory:Subcategory,brand:Brand})) {
      if (this[key] && !await Model.exists({_id:this[key],isActive:true}).session(this.$session())) {
        this.invalidate(key, 'Publishing requires active catalog references.');
      }
    }
  }
  const omitted = this.imageStatus === 'omitted' && this.catalogSource === 'demo' && this.images?.length === 0;
  if (this.imageStatus === 'omitted' && !omitted) {
    this.invalidate('imageStatus', 'Only fictional demo products with no uploads can omit photos.');
  }
  const hasPhoto = (this.images ?? []).some(path => path !== PRODUCT_PLACEHOLDER);
  if (this.isPublished && hasPhoto && this.imageStatus !== 'verified') {
    this.invalidate('imageStatus', 'Verify packaging and reuse permission before publishing with photos.');
  }
  if (this.imageStatus === 'verified' && (this.isNew || this.isModified(['images', 'imageStatus', 'isPublished']))) {
    try {
      this.imageHashes = await require('../services/imageService').verifyProductImages(this.images);
      const collision = await this.constructor.exists({ _id: { $ne: this._id }, imageHashes: { $in: this.imageHashes } }).session(this.$session());
      if (collision) this.invalidate('images', 'A different product already uses this image.');
    } catch (error) {
      this.invalidate('images', error.message);
    }
  }
  if (this.alcoholPercentage != null && this.classification &&
      (this.alcoholPercentage > 0) !== (this.classification === 'alcoholic')) {
    this.invalidate('classification', 'Classification must agree with the alcohol percentage.');
  }
  if (this.category && this.subcategory && (this.isNew || this.isModified(['category', 'subcategory', 'isPublished']))) {
    const match = await Subcategory.exists({ _id: this.subcategory, category: this.category }).session(this.$session());
    if (!match) this.invalidate('subcategory', 'Subcategory must belong to the selected category.');
  }
});

productSchema.index({ imageHashes: 1 }, { unique: true, sparse: true });
productSchema.index({ isActive: 1, category: 1, pricePaise: 1 });
productSchema.index({ isActive: 1, subcategory: 1, pricePaise: 1 });
productSchema.index({ isActive: 1, originCollection: 1, pricePaise: 1 });
productSchema.index({ isActive: 1, countryOfOrigin: 1, stateOfOrigin: 1 });
productSchema.index({ isActive: 1, brand: 1, pricePaise: 1 });
productSchema.index({ isActive: 1, pricePaise: 1 });
productSchema.index({ isActive: 1, isFeatured: 1, createdAt: -1 });
productSchema.index({ name: 'text', description: 'text' }, { weights: { name: 5, description: 1 } });
productSchema.index({ 'pendingChange.operationId': 1 }, { sparse: true });
requireDocumentWrites(productSchema);

module.exports = model('Product', productSchema);

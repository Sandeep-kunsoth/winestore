const { Schema, model } = require('mongoose');
const User = require('./User');
const { integer, reference, requireDocumentWrites } = require('../utils/modelFields');

const settingsSchema = new Schema({
  key: { type: String, enum: ['store'], default: 'store', required: true, unique: true, immutable: true },
  storeName: { type: String, required: true, trim: true, maxlength: 120 },
  storeDescription: { type: String, default: '', maxlength: 1000 },
  supportEmail: { type: String, default: null },
  contactInformation: { type: String, default: '', maxlength: 500 },
  storeLogo: { type: String, default: null, maxlength: 2048 },
  publicAnnouncement: { type: String, default: '', maxlength: 500 },
  maintenanceMode: { type: Boolean, default: false },
  homepage: {
    showBanners: { type: Boolean, default: true }, showFeatured: { type: Boolean, default: true },
    showNewArrivals: { type: Boolean, default: true },
  },
  lowStock: { defaultThreshold: { ...integer(), default: 5 }, alertsEnabled: { type: Boolean, default: true } },
  notificationPreferences: {
    stock: { type: Boolean, default: true }, customerRegistrations: { type: Boolean, default: true },
    orders: { type: Boolean, default: true }, reviews: { type: Boolean, default: true },
    support: { type: Boolean, default: true }, security: { type: Boolean, default: true },
  },
  currency: { type: String, enum: ['INR'], default: 'INR', required: true },
  defaultDeliveryChargePaise: { ...integer(), default: 0 },
  featureFlags: {
    catalogEnabled: { type: Boolean, default: true },
    checkoutSimulationEnabled: { type: Boolean, default: false },
    reviewsEnabled: { type: Boolean, default: true },
    reviewModerationRequired: { type: Boolean, default: false },
    supportEnabled: { type: Boolean, default: true },
  },
  updatedBy: reference(User, { role: 'admin', required: false }),
}, { bufferCommands: false, timestamps: true, optimisticConcurrency: true });

requireDocumentWrites(settingsSchema);
module.exports = model('Settings', settingsSchema);

const { Schema, model } = require('mongoose');
const User = require('./User');
const { reference } = require('../utils/modelFields');

const stateRegulationSchema = new Schema({
  state: { type: String, required: true, trim: true, lowercase: true, unique: true },
  verified: { type: Boolean, required: true, default: false },
  allowed: { type: Boolean, required: true, default: false },
  minimumAge: { type: Number, min: 0, max: 120, validate: Number.isInteger },
  source: { type: String, trim: true, maxlength: 2048 },
  verifiedAt: { type: Date, default: null },
  effectiveFrom: Date,
  effectiveUntil: Date,
  verifiedBy: reference(User, { role: 'admin', required: false }),
  notes: { type: String, trim: true, maxlength: 1000 },
}, { bufferCommands: false, timestamps: true, optimisticConcurrency: true });

stateRegulationSchema.pre('validate', function () {
  if (this.effectiveFrom && this.effectiveUntil && this.effectiveUntil <= this.effectiveFrom) {
    this.invalidate('effectiveUntil', 'The end must follow the start.');
  }
});

module.exports = model('StateRegulation', stateRegulationSchema);

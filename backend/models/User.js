const mongoose = require('mongoose');
const calculateAge = require('../utils/calculateAge');

const { Schema } = mongoose;
const TOKEN_HASH = /^[a-f0-9]{64}$/;
const privateFields = ['passwordHash', 'emailVerification', 'passwordReset', 'refreshSessions', 'recentlyViewed', 'accessVersion', 'pendingAccessChange'];

const actionTokenSchema = new Schema({
  hash: { type: String, required: true, match: TOKEN_HASH },
  expiresAt: { type: Date, required: true },
}, { _id: false });

const refreshSessionSchema = new Schema({
  id: { type: String, required: true },
  tokenHash: { type: String, required: true, match: TOKEN_HASH },
  expiresAt: { type: Date, required: true },
}, { _id: false });

function isCustomer() {
  return this.role === 'customer';
}

const userSchema = new Schema({
  fullName: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  email: {
    type: String, required: true, trim: true, lowercase: true, maxlength: 254,
    match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, unique: true,
  },
  mobileNumber: { type: String, required: isCustomer, match: /^\+91[6-9]\d{9}$/ },
  passwordHash: {
    type: String, required: true, select: false,
    match: /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/,
  },
  dateOfBirth: {
    type: Date, required: isCustomer,
    validate: { validator: (value) => calculateAge(value) !== null, message: 'Invalid birth date.' },
  },
  state: {
    type: String, trim: true, maxlength: 80,
    match: /^[\p{L}][\p{L} .&'-]{1,79}$/u,
  },
  role: { type: String, enum: ['customer', 'admin'], default: 'customer', required: true },
  profileImage: {
    type: String, default: null, maxlength: 2048,
    validate: {
      validator(value) {
        if (value === null) return true;
        const url = URL.parse(value);
        return url?.protocol === 'https:' && !url.username && !url.password;
      },
      message: 'Profile image must be an HTTPS URL.',
    },
  },
  status: { type: String, enum: ['active', 'blocked', 'deactivated'], default: 'active', required: true },
  deactivatedAt: Date,
  accessVersion: { type: Number, default: 0, select: false },
  pendingAccessChange: { type: Schema.Types.Mixed, select: false },
  recentlyViewed: { type: [{ type: Schema.Types.ObjectId, ref: 'Product' }], select: false },
  emailVerified: { type: Boolean, default: false, required: true },
  emailVerification: { type: actionTokenSchema, select: false },
  passwordReset: { type: actionTokenSchema, select: false },
  refreshSessions: { type: [refreshSessionSchema], select: false },
  lastLogin: { type: Date, default: null },
  termsAcceptedAt: { type: Date, required: isCustomer },
}, {
  bufferCommands: false,
  timestamps: true,
  toJSON: {
    transform(_document, data) {
      for (const field of privateFields) delete data[field];
      delete data.__v;
      return data;
    },
  },
});

userSchema.index({ role: 1 }, {
  name: 'single_administrator',
  unique: true,
  partialFilterExpression: { role: 'admin' },
});
userSchema.index({ 'emailVerification.hash': 1 }, { sparse: true });
userSchema.index({ 'passwordReset.hash': 1 }, { sparse: true });
userSchema.index({ 'pendingAccessChange.operationId': 1 }, { sparse: true });

module.exports = mongoose.model('User', userSchema);

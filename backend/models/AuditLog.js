const { Schema, model } = require('mongoose');
const User = require('./User');
const { reference, requireDocumentWrites } = require('../utils/modelFields');

const auditLogSchema = new Schema({
  administrator: reference(User, { role: 'admin' }),
  action: { type: String, required: true, trim: true, maxlength: 120 },
  targetType: { type: String, required: true, trim: true, maxlength: 80 },
  targetId: { type: Schema.Types.ObjectId },
  outcome: { type: String, enum: ['success', 'failure'], required: true },
  details: { type: String, trim: true, maxlength: 1000 },
  operationId: { type: Schema.Types.ObjectId, ref: 'ManagementOperation' },
  batchOperationId: { type: Schema.Types.ObjectId, ref: 'ManagementOperation' },
  reason: { type: String, trim: true, maxlength: 500 },
  before: Schema.Types.Mixed,
  after: Schema.Types.Mixed,
}, { bufferCommands: false, timestamps: { createdAt: true, updatedAt: false } });

auditLogSchema.pre('save', function () {
  if (!this.isNew && this.isModified()) throw new Error('Audit logs are append-only.');
});
auditLogSchema.index({ administrator: 1, createdAt: -1 });
auditLogSchema.index({ targetType: 1, targetId: 1, createdAt: -1 });
auditLogSchema.index({ operationId: 1 }, { unique: true, sparse: true });
auditLogSchema.index({ action: 1, targetId: 1, createdAt: -1 });
requireDocumentWrites(auditLogSchema);

module.exports = model('AuditLog', auditLogSchema);

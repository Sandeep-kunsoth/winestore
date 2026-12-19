const { Schema, model } = require('mongoose');
const User = require('./User');
const { reference, requireDocumentWrites } = require('../utils/modelFields');

const replySchema = new Schema({
  author: reference(User),
  message: { type: String, required: true, trim: true, maxlength: 4000 },
  createdAt: { type: Date, required: true, default: Date.now },
});

const supportTicketSchema = new Schema({
  customer: reference(User, { role: 'customer', immutable: true }),
  assignedTo: reference(User, { role: 'admin', required: false }),
  subject: { type: String, required: true, trim: true, maxlength: 160 },
  category: { type: String, enum: ['account', 'order', 'product', 'technical', 'other'], default: 'other' },
  ticketNumber: { type: String, unique: true, sparse: true, immutable: true },
  message: { type: String, required: true, trim: true, maxlength: 4000 },
  status: { type: String, enum: ['open', 'in_progress', 'resolved', 'closed'], default: 'open', required: true },
  replies: { type: [replySchema], validate: (replies) => replies.every(Boolean) },
}, { bufferCommands: false, timestamps: true, optimisticConcurrency: true });

supportTicketSchema.index({ customer: 1, updatedAt: -1 });
supportTicketSchema.index({ status: 1, updatedAt: -1 });
requireDocumentWrites(supportTicketSchema);

module.exports = model('SupportTicket', supportTicketSchema);

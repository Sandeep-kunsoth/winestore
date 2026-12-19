const { Schema, model } = require('mongoose');

const schema = new Schema({
  _id: String,
  totalHits: Number,
  expiresAt: Date,
}, { versionKey: false, bufferCommands: false });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = model('RuntimeQuota', schema);


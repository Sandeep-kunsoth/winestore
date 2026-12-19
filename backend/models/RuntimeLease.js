const { Schema, model } = require('mongoose');

const schema = new Schema({
  _id: String,
  owner: String,
  expiresAt: Date,
  revision: Number,
}, { versionKey: false, bufferCommands: false });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

module.exports = model('RuntimeLease', schema);


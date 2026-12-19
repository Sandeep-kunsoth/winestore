const { Schema, model } = require('mongoose');

const schema = new Schema({
  _id: String,
  kind: String,
  retryAt: Date,
}, { versionKey: false, bufferCommands: false });
schema.index({ retryAt: 1 });

module.exports = model('ImageCleanup', schema);


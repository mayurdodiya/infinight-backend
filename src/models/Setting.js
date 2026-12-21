const { mongoose } = require('../config/db');
// Small key/value store for admin-editable app content (ticker messages, benefits, categories, interests...)
const schema = new mongoose.Schema(
  { key: { type: String, required: true, unique: true }, value: mongoose.Schema.Types.Mixed },
  { timestamps: true },
);
module.exports = mongoose.model('Setting', schema);

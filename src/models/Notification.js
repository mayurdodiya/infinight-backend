const { mongoose } = require('../config/db');
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, default: 'general' }, // follow | like | comment | subscription | event | broadcast
    title: { type: String, required: true },
    message: { type: String, default: '' },
    image: String,
    isRead: { type: Boolean, default: false },
    data: mongoose.Schema.Types.Mixed,
  },
  { timestamps: true },
);
schema.index({ user: 1, createdAt: -1 });
module.exports = mongoose.model('Notification', schema);

const { mongoose } = require('../config/db');
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ['venue', 'event', 'post'], required: true },
    target: { type: mongoose.Schema.Types.ObjectId, required: true },
  },
  { timestamps: true },
);
schema.index({ user: 1, type: 1, target: 1 }, { unique: true });
module.exports = mongoose.model('Wishlist', schema);

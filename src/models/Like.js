const { mongoose } = require('../config/db');
const schema = new mongoose.Schema(
  {
    post: { type: mongoose.Schema.Types.ObjectId, ref: 'Post', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
schema.index({ post: 1, user: 1 }, { unique: true });
module.exports = mongoose.model('Like', schema);

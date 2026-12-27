const { mongoose } = require('../config/db');

const STORY_TTL_HOURS = 24;

// A short-lived photo/video status (Instagram-style). Disappears 24 hours after it is added.
const schema = new mongoose.Schema(
  {
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, enum: ['image', 'video'], default: 'image' },
    url: { type: String, required: true },
    caption: { type: String, default: '', maxlength: 200 },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);
// MongoDB removes the document itself once expiresAt has passed.
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
schema.statics.TTL_MS = STORY_TTL_HOURS * 60 * 60 * 1000;
module.exports = mongoose.model('Story', schema);

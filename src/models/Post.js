const { mongoose } = require('../config/db');

const mediaSchema = new mongoose.Schema(
  { type: { type: String, enum: ['image', 'video'], default: 'image' }, url: { type: String, required: true }, thumbnail: String },
  { _id: false },
);

const schema = new mongoose.Schema(
  {
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    captionHighlight: { type: String, default: '' }, // bold headline in front of the caption
    description: { type: String, default: '' },
    media: { type: [mediaSchema], default: [] },
    venue: { type: mongoose.Schema.Types.ObjectId, ref: 'Venue' },
    venueName: String,
    likesCount: { type: Number, default: 0 },
    commentsCount: { type: Number, default: 0 },
    viewsCount: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
schema.index({ createdAt: -1 });
module.exports = mongoose.model('Post', schema);

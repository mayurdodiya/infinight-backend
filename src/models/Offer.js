const { mongoose } = require('../config/db');

// Hero banner shown in the carousel on the Home screen.
const schema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    subtitle: { type: String, default: '' },
    code: { type: String, default: '' },
    venueLabel: { type: String, default: '' },
    venue: { type: mongoose.Schema.Types.ObjectId, ref: 'Venue' },
    dateLabel: { type: String, default: '' },
    image: { type: String, default: '' },
    tag: { type: String, default: '' }, // LIMITED / TONIGHT / HOT ...
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true },
);
module.exports = mongoose.model('Offer', schema);

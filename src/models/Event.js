const { mongoose } = require('../config/db');

const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    organizer: { type: String, default: '' },
    venue: { type: mongoose.Schema.Types.ObjectId, ref: 'Venue' },
    venueName: { type: String, default: '' },
    location: { type: String, default: '' },
    address: { type: String, default: '' },
    latitude: Number,
    longitude: Number,
    description: { type: String, default: '' },
    eventType: { type: String, default: '' }, // Music Festival / Club Night ...

    startsAt: Date,
    endsAt: Date,
    dateLabel: { type: String, default: '' }, // optional override, else derived from startsAt
    timingLabel: { type: String, default: '' },

    imageUrls: { type: [String], default: [] },
    videoUrls: { type: [String], default: [] },
    menuUrls: { type: [String], default: [] },
    amenities: { type: [String], default: [] },
    offers: { type: [String], default: [] },

    price: { type: Number, default: 0 },
    priceLabel: { type: String, default: '' }, // "₹1,500 onwards"
    interestedCount: { type: Number, default: 0 },

    isFeatured: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
schema.index({ startsAt: 1 });
schema.index({ name: 'text', venueName: 'text', location: 'text' });

module.exports = mongoose.model('Event', schema);

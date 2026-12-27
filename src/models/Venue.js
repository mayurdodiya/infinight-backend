const { mongoose } = require('../config/db');

const menuPageSchema = new mongoose.Schema(
  {
    title: { type: String, required: true },
    chipTitle: String,
    image: String,
    tag: String, // BEVERAGES | APPETIZERS | MAINS | SPECIALS ...
    description: String,
    priceRange: String,
  },
  { _id: true },
);

const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    tagline: { type: String, default: '' },
    location: { type: String, default: '' }, // short, e.g. "1 MG Mall, MG Road"
    address: { type: String, default: '' }, // full address
    latitude: Number,
    longitude: Number,
    description: { type: String, default: '' },

    imageUrls: { type: [String], default: [] }, // first image is the cover
    videoUrl: { type: String, default: '' },
    menuUrls: { type: [String], default: [] }, // plain menu images/pdfs
    menus: { type: [menuPageSchema], default: [] }, // rich menu pages shown in the app

    categories: { type: [String], default: ['All'] }, // All | Popular | Trending | Rooftop | Techno | Lounge ...
    amenities: { type: [String], default: [] },
    offers: { type: [String], default: [] },

    rating: { type: Number, default: 0, min: 0, max: 5 },
    reviewsCount: { type: Number, default: 0 },
    goingCount: { type: Number, default: 0 },
    priceForTwo: { type: Number, default: 0 },
    priceLabel: { type: String, default: '' }, // e.g. "₹3,000 for two" — generated if empty
    distanceLabel: { type: String, default: '' }, // fallback when the client sends no coordinates
    venueType: { type: String, default: '' }, // Night Club / Global Dining ...
    music: { type: String, default: '' },
    timing: { type: String, default: '' },
    ageLimit: { type: String, default: '' },
    statusLabel: { type: String, default: 'OPEN NOW' },
    slotsLeft: { type: Number, default: 0 },

    isFeatured: { type: Boolean, default: false },
    // Admin switch: shown in the Home "Trending tonight" row.
    isTrending: { type: Boolean, default: false },
    // Admin switch: shown in the Home "Near you" list.
    isNearYou: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true },
);
schema.index({ name: 'text', address: 'text', location: 'text' });
schema.index({ isActive: 1, isFeatured: -1, sortOrder: 1 });

module.exports = mongoose.model('Venue', schema);

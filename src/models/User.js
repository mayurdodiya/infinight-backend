const { mongoose } = require('../config/db');

const highlightSchema = new mongoose.Schema(
  { title: String, coverImage: String, storyImages: [String] },
  { _id: true },
);

const schema = new mongoose.Schema(
  {
    countryCode: { type: String, required: true, trim: true, default: '+91' },
    phone: { type: String, required: true, trim: true },
    isVerified: { type: Boolean, default: false },
    status: { type: String, enum: ['active', 'blocked'], default: 'active' },

    name: { type: String, trim: true, default: '' },
    email: { type: String, trim: true, lowercase: true, default: '' },
    dob: { type: String, default: '' }, // kept as the string the app sends (yyyy-mm-dd or dd-mm-yyyy)
    username: { type: String, trim: true, lowercase: true, unique: true, sparse: true },
    avatar: { type: String, default: '' },
    bio: { type: String, default: '' },
    website: { type: String, default: '' },
    coverImage: { type: String, default: '' }, // profile banner photo (empty = app default banner)
    location: { type: String, default: '', trim: true, maxlength: 60 }, // optional "City, Country" shown on the Home header
    category: { type: String, default: '' },

    occupation: { type: String, default: '' },
    companyName: { type: String, default: '' },
    jobRole: { type: String, default: '' },
    designation: { type: String, default: '' },
    annualIncome: { type: String, default: '' },
    interests: { type: [String], default: [] },

    // Profile stats shown on the Profile tab
    stats: {
      nightsCount: { type: Number, default: 0 },
      monthlyNights: { type: Number, default: 0 },
      monthlyVenues: { type: Number, default: 0 },
      favouriteDj: { type: String, default: '' },
      weeklyActivity: { type: [Number], default: [0.3, 0.5, 0.4, 0.7, 0.6, 0.9, 1.0] },
    },
    highlights: { type: [highlightSchema], default: [] },

    // Denormalised from the active subscription so lists stay cheap
    tier: { type: String, default: 'Member' },
    activeSubscription: { type: mongoose.Schema.Types.ObjectId, ref: 'UserSubscription' },

    lastLoginAt: Date,
  },
  { timestamps: true },
);

schema.index({ countryCode: 1, phone: 1 }, { unique: true });
schema.virtual('userType').get(function () {
  return this.tier && this.tier !== 'Member' ? `${this.tier} Member` : 'Member';
});
schema.virtual('fullPhone').get(function () {
  return `${this.countryCode}${this.phone}`;
});

module.exports = mongoose.model('User', schema);

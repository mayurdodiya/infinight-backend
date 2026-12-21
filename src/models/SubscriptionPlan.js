const { mongoose } = require('../config/db');

const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true }, // Silver / Gold / Diamond
    amount: { type: Number, required: true, min: 0 },
    duration: { type: String, default: 'month' }, // label shown as "/ month"
    durationDays: { type: Number, default: 30 },
    blurb: { type: String, default: '' },
    tone: { type: String, default: '' }, // silver | gold | platinum  (UI colour theme)
    popular: { type: Boolean, default: false },
    perks: { type: [String], default: [] },
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true },
);
module.exports = mongoose.model('SubscriptionPlan', schema);

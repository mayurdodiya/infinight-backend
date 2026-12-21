const { mongoose } = require('../config/db');

const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    plan: { type: mongoose.Schema.Types.ObjectId, ref: 'SubscriptionPlan', required: true },
    planName: String,
    amount: Number,
    status: { type: String, enum: ['active', 'expired', 'cancelled'], default: 'active' },
    startsAt: { type: Date, default: Date.now },
    endsAt: { type: Date, required: true },
    payment: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment' },
  },
  { timestamps: true },
);
module.exports = mongoose.model('UserSubscription', schema);

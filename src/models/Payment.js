const { mongoose } = require('../config/db');

const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    plan: { type: mongoose.Schema.Types.ObjectId, ref: 'SubscriptionPlan', required: true },
    planName: String,
    amount: { type: Number, required: true },
    currency: { type: String, default: 'INR' },
    status: { type: String, enum: ['created', 'paid', 'failed'], default: 'created' },
    provider: { type: String, default: 'stub' },
    providerOrderId: String,
    providerPaymentId: String,
    providerSignature: String,
    paidAt: Date,
  },
  { timestamps: true },
);
module.exports = mongoose.model('Payment', schema);

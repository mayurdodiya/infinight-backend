const { mongoose } = require('../config/db');
const schema = new mongoose.Schema(
  {
    countryCode: { type: String, required: true },
    phone: { type: String, required: true },
    code: { type: String, required: true },
    purpose: { type: String, enum: ['login', 'register'], default: 'login' },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);
schema.index({ countryCode: 1, phone: 1 });
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 }); // TTL cleanup
module.exports = mongoose.model('Otp', schema);

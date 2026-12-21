const { mongoose } = require('../config/db');
const schema = new mongoose.Schema(
  {
    name: { type: String, default: 'Admin', trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    lastLoginAt: Date,
  },
  { timestamps: true },
);
module.exports = mongoose.model('Admin', schema);

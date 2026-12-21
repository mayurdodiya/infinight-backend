const { mongoose } = require('../config/db');

// Submissions from the venue "Offers / Book" form.
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    venue: { type: mongoose.Schema.Types.ObjectId, ref: 'Venue' },
    venueName: String,
    offerType: String, // Corporate / Group / Birthday
    name: { type: String, required: true },
    guests: Number,
    date: String,
    contact: String,
    requirements: String,
    status: { type: String, enum: ['new', 'contacted', 'confirmed', 'cancelled'], default: 'new' },
  },
  { timestamps: true },
);
module.exports = mongoose.model('Enquiry', schema);

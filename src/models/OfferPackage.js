const { mongoose } = require('../config/db');

// Corporate / Group / Birthday cards on the venue "Offers" screen.
const schema = new mongoose.Schema(
  {
    tabTitle: { type: String, required: true },
    cardTitle: { type: String, required: true },
    cardSubtitle: { type: String, default: '' },
    image: { type: String, default: '' },
    venue: { type: mongoose.Schema.Types.ObjectId, ref: 'Venue' }, // optional: venue specific
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true },
);
module.exports = mongoose.model('OfferPackage', schema);

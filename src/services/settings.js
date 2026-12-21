const Setting = require('../models/Setting');

const DEFAULTS = {
  tickerMessages: [
    'DJ Kyra @ Juliet tonight',
    '1.4k inside Sunburn Union',
    'Tables filling · Pangeo',
    'Cavore · open skies now',
    'Gold members skip the queue',
    'Bastian Garden City · live music',
    'Happy hours till midnight',
  ],
  venueCategories: ['All', 'Popular', 'Trending', 'Rooftop', 'Techno', 'Lounge'],
  interests: ['Techno', 'House', 'Bollywood', 'Cocktails'],
  benefits: [
    { title: 'Live DJ Sets', body: 'Top international & local DJs every single weekend.', icon: 'music' },
    { title: 'VIP Lounges', body: 'Premium seating with dedicated bottle service.', icon: 'crown' },
    { title: 'Themed Nights', body: 'Spectacular themed nights from retro to neon.', icon: 'sparkle' },
    { title: 'Private Bookings', body: 'Reserve an entire venue for your own party.', icon: 'lock' },
  ],
  planBenefits: [
    'Priority Access to Exclusive Events',
    'VIP Table Reservations',
    '24/7 Concierge Support',
    'Complimentary Drinks at Partner Venues',
    'Networking with Elite Members',
  ],
};

async function get(key) {
  const row = await Setting.findOne({ key }).lean();
  return row ? row.value : DEFAULTS[key];
}
async function getAll() {
  const rows = await Setting.find().lean();
  const out = { ...DEFAULTS };
  rows.forEach((r) => { out[r.key] = r.value; });
  return out;
}
async function set(key, value) {
  await Setting.findOneAndUpdate({ key }, { value }, { upsert: true, returnDocument: 'after' });
  return value;
}

module.exports = { DEFAULTS, get, getAll, set };

const ApiError = require('../utils/ApiError');
const { asyncHandler, paginate, listResponse, assertObjectId, pick, escapeRegex, toBool, toArray } = require('../utils/helpers');
const { venueView } = require('../utils/serializers');
const Venue = require('../models/Venue');
const Event = require('../models/Event');
const Wishlist = require('../models/Wishlist');
const Post = require('../models/Post');

const FIELDS = ['name', 'tagline', 'location', 'address', 'latitude', 'longitude', 'description', 'imageUrls', 'videoUrl', 'menuUrls', 'menus', 'categories', 'amenities', 'offers',
  'rating', 'reviewsCount', 'goingCount', 'priceForTwo', 'priceLabel', 'distanceLabel', 'venueType', 'music', 'timing', 'ageLimit', 'statusLabel', 'slotsLeft', 'isFeatured', 'isTrending', 'isNearYou', 'isActive', 'sortOrder'];

function clean(body) {
  const d = pick(body, FIELDS);
  ['imageUrls', 'menuUrls', 'categories', 'amenities', 'offers'].forEach((k) => { if (d[k] !== undefined) d[k] = toArray(d[k]); });
  if (d.menus !== undefined) d.menus = toArray(d.menus).filter((m) => m && typeof m === 'object');
  ['latitude', 'longitude', 'rating', 'reviewsCount', 'goingCount', 'priceForTwo', 'slotsLeft', 'sortOrder'].forEach((k) => {
    if (d[k] === '' || d[k] === null) delete d[k]; else if (d[k] !== undefined) d[k] = Number(d[k]);
  });
  ['isFeatured', 'isTrending', 'isNearYou', 'isActive'].forEach((k) => { if (d[k] !== undefined) d[k] = toBool(d[k]); });
  if (d.categories && !d.categories.includes('All')) d.categories.unshift('All');
  return d;
}

async function wishlistSet(req, ids) {
  if (!req.user) return new Set();
  const rows = await Wishlist.find({ user: req.user._id, type: 'venue', target: { $in: ids } }).lean();
  return new Set(rows.map((r) => String(r.target)));
}

// GET /venue  ?page&limit&category&search&sort=trending|rating|price|distance&lat&lng
exports.list = asyncHandler(async (req, res) => {
  const p = paginate(req, { defaultLimit: 20 });
  const filter = { isActive: true };
  if (req.query.category && req.query.category !== 'All') filter.categories = req.query.category;
  if (toBool(req.query.featured)) filter.isFeatured = true;
  if (req.query.search) { const rx = new RegExp(escapeRegex(req.query.search), 'i'); filter.$or = [{ name: rx }, { location: rx }, { address: rx }, { tagline: rx }]; }
  // "Trending tonight": once the admin has switched at least one venue on, only those venues are returned
  // (still ordered by going count). Until then it behaves as before (top venues by going count).
  if (req.query.sort === 'trending' && (await Venue.exists({ ...filter, isTrending: true }))) filter.isTrending = true;
  // "Near you": same idea. Once the admin has switched at least one venue on, only those are returned;
  // until then it behaves as before (all active venues).
  if (req.query.sort === 'distance' && (await Venue.exists({ ...filter, isNearYou: true }))) filter.isNearYou = true;
  const sorts = { rating: { rating: -1 }, trending: { goingCount: -1 }, price: { priceForTwo: 1 }, newest: { createdAt: -1 } };
  const sort = sorts[req.query.sort] || { isFeatured: -1, sortOrder: 1, createdAt: 1 };

  let [rows, total] = await Promise.all([Venue.find(filter).sort(sort).skip(p.skip).limit(p.limit), Venue.countDocuments(filter)]);
  const wl = await wishlistSet(req, rows.map((r) => r._id));
  let data = rows.map((v) => venueView(v, { lat: req.query.lat, lng: req.query.lng, wishlisted: wl.has(String(v._id)) }));
  if (req.query.sort === 'distance') data = data.sort((a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9));
  res.json(listResponse(data, total, p));
});

// GET /venue/featured
exports.featured = asyncHandler(async (req, res) => {
  const rows = await Venue.find({ isActive: true, isFeatured: true }).sort({ sortOrder: 1, createdAt: 1 });
  const wl = await wishlistSet(req, rows.map((r) => r._id));
  res.json({ success: true, data: rows.map((v) => venueView(v, { lat: req.query.lat, lng: req.query.lng, wishlisted: wl.has(String(v._id)) })) });
});

// GET /venue/:id  (includes upcoming events + latest posts tagged at this venue)
exports.getById = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  const venue = await Venue.findById(req.params.id);
  if (!venue || (!venue.isActive && req.role !== 'admin')) throw ApiError.notFound('Venue not found');
  const wl = await wishlistSet(req, [venue._id]);
  // Upcoming (or undated) events only, same rule as GET /event.
  const events = await Event.find({
    isActive: true,
    $and: [
      { $or: [{ venue: venue._id }, { venueName: venue.name }] },
      { $or: [{ startsAt: { $gte: new Date(Date.now() - 6 * 3600 * 1000) } }, { startsAt: null }, { startsAt: { $exists: false } }] },
    ],
  }).sort({ startsAt: 1 }).limit(10);
  const { eventView } = require('../utils/serializers');
  res.json({
    success: true,
    data: { ...venueView(venue, { lat: req.query.lat, lng: req.query.lng, wishlisted: wl.has(String(venue._id)) }), events: events.map((e) => eventView(e)) },
  });
});

// ---- Admin ----
exports.adminList = asyncHandler(async (req, res) => {
  const p = paginate(req);
  const filter = {};
  if (req.query.search) { const rx = new RegExp(escapeRegex(req.query.search), 'i'); filter.$or = [{ name: rx }, { address: rx }, { location: rx }]; }
  const [rows, total] = await Promise.all([Venue.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit), Venue.countDocuments(filter)]);
  res.json(listResponse(rows.map((v) => venueView(v)), total, p));
});

const INACTIVE_MSG = 'An inactive venue cannot be Featured, Trending or Near you. Make it Active first.';

exports.create = asyncHandler(async (req, res) => {
  const data = clean(req.body);
  if (!data.name || !String(data.name).trim()) throw ApiError.badRequest('Name is required');
  if (data.isActive === false && (data.isFeatured || data.isTrending || data.isNearYou)) throw ApiError.badRequest(INACTIVE_MSG);
  const venue = await Venue.create(data);
  res.status(201).json({ success: true, message: 'Venue created', data: venueView(venue) });
});

exports.update = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  const data = clean(req.body);
  if (data.name !== undefined && !String(data.name).trim()) throw ApiError.badRequest('Name cannot be empty');
  // Only an Active venue can be Featured / Trending.
  const existing = await Venue.findById(req.params.id).select('isActive isFeatured isTrending isNearYou').lean();
  if (!existing) throw ApiError.notFound('Venue not found');
  const willBeActive = data.isActive !== undefined ? data.isActive : existing.isActive !== false;
  if (!willBeActive) {
    // Switching a flag ON for an inactive venue is refused; if the venue is (or is being made) inactive its flags are cleared.
    if ((data.isFeatured === true && !existing.isFeatured) || (data.isTrending === true && !existing.isTrending) || (data.isNearYou === true && !existing.isNearYou)) throw ApiError.badRequest(INACTIVE_MSG);
    data.isFeatured = false;
    data.isTrending = false;
    data.isNearYou = false;
  }
  const venue = await Venue.findByIdAndUpdate(req.params.id, { $set: data }, { returnDocument: 'after', runValidators: true });
  if (!venue) throw ApiError.notFound('Venue not found');
  res.json({ success: true, message: 'Venue updated', data: venueView(venue) });
});

exports.setFeatured = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  const want = toBool(req.body.isFeatured);
  if (want) {
    const cur = await Venue.findById(req.params.id).select('isActive').lean();
    if (cur && cur.isActive === false) throw ApiError.badRequest(INACTIVE_MSG);
  }
  const venue = await Venue.findByIdAndUpdate(req.params.id, { isFeatured: want }, { returnDocument: 'after' });
  if (!venue) throw ApiError.notFound('Venue not found');
  res.json({ success: true, data: venueView(venue) });
});

exports.remove = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  const venue = await Venue.findByIdAndDelete(req.params.id);
  if (!venue) throw ApiError.notFound('Venue not found');
  await Wishlist.deleteMany({ type: 'venue', target: venue._id });
  await Post.updateMany({ venue: venue._id }, { $unset: { venue: 1 } });
  res.json({ success: true, message: 'Venue deleted' });
});

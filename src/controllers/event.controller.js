const ApiError = require('../utils/ApiError');
const { asyncHandler, paginate, listResponse, assertObjectId, pick, escapeRegex, toBool, toArray } = require('../utils/helpers');
const { eventView } = require('../utils/serializers');
const Event = require('../models/Event');
const Venue = require('../models/Venue');
const Wishlist = require('../models/Wishlist');

const FIELDS = ['name', 'organizer', 'venue', 'venueName', 'location', 'address', 'latitude', 'longitude', 'description', 'eventType', 'startsAt', 'endsAt', 'dateLabel', 'timingLabel',
  'imageUrls', 'videoUrls', 'menuUrls', 'amenities', 'offers', 'price', 'priceLabel', 'interestedCount', 'isFeatured', 'isActive'];

async function clean(body) {
  const d = pick(body, FIELDS);
  ['imageUrls', 'videoUrls', 'menuUrls', 'amenities', 'offers'].forEach((k) => { if (d[k] !== undefined) d[k] = toArray(d[k]); });
  ['latitude', 'longitude', 'price', 'interestedCount'].forEach((k) => { if (d[k] === '' || d[k] === null) delete d[k]; else if (d[k] !== undefined) d[k] = Number(d[k]); });
  ['isFeatured', 'isActive'].forEach((k) => { if (d[k] !== undefined) d[k] = toBool(d[k]); });
  ['startsAt', 'endsAt'].forEach((k) => {
    if (d[k] === '' || d[k] === null) { delete d[k]; return; }
    if (d[k] !== undefined) { const dt = new Date(d[k]); if (Number.isNaN(dt.getTime())) throw ApiError.badRequest(`Invalid ${k}`); d[k] = dt; }
  });
  if (d.venue === '' || d.venue === null) delete d.venue;
  if (d.venue) {
    assertObjectId(d.venue, 'venue');
    const v = await Venue.findById(d.venue).lean();
    if (!v) throw ApiError.badRequest('Venue not found');
    if (!d.venueName) d.venueName = v.name;
    if (!d.location) d.location = `${v.name} · ${v.location || v.address || ''}`.replace(/ · $/, '');
    if (!d.address) d.address = v.address;
    if (d.latitude === undefined && v.latitude != null) d.latitude = v.latitude;
    if (d.longitude === undefined && v.longitude != null) d.longitude = v.longitude;
  }
  return d;
}

async function wishlistSet(req, ids) {
  if (!req.user) return new Set();
  const rows = await Wishlist.find({ user: req.user._id, type: 'event', target: { $in: ids } }).lean();
  return new Set(rows.map((r) => String(r.target)));
}

// GET /event  ?page&limit&search&upcoming=true|false&venueId&featured
exports.list = asyncHandler(async (req, res) => {
  const p = paginate(req, { defaultLimit: 20 });
  const filter = { isActive: true };
  if (req.query.venueId) { assertObjectId(req.query.venueId, 'venueId'); filter.venue = req.query.venueId; }
  if (toBool(req.query.featured)) filter.isFeatured = true;
  // Past events are hidden by default; undated events always show.
  if (req.query.upcoming !== 'false') filter.$and = [{ $or: [{ startsAt: { $gte: new Date(Date.now() - 6 * 3600 * 1000) } }, { startsAt: null }, { startsAt: { $exists: false } }] }];
  if (req.query.search) { const rx = new RegExp(escapeRegex(req.query.search), 'i'); filter.$or = [{ name: rx }, { venueName: rx }, { location: rx }, { organizer: rx }]; }
  const [rows, total] = await Promise.all([Event.find(filter).sort({ startsAt: 1, createdAt: -1 }).skip(p.skip).limit(p.limit), Event.countDocuments(filter)]);
  const wl = await wishlistSet(req, rows.map((r) => r._id));
  res.json(listResponse(rows.map((e) => eventView(e, { wishlisted: wl.has(String(e._id)) })), total, p));
});

exports.getById = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  const event = await Event.findById(req.params.id);
  if (!event || (!event.isActive && req.role !== 'admin')) throw ApiError.notFound('Event not found');
  const wl = await wishlistSet(req, [event._id]);
  res.json({ success: true, data: eventView(event, { wishlisted: wl.has(String(event._id)) }) });
});

// ---- Admin ----
exports.adminList = asyncHandler(async (req, res) => {
  const p = paginate(req);
  const filter = {};
  if (req.query.search) { const rx = new RegExp(escapeRegex(req.query.search), 'i'); filter.$or = [{ name: rx }, { venueName: rx }, { location: rx }]; }
  const [rows, total] = await Promise.all([Event.find(filter).sort({ startsAt: -1, createdAt: -1 }).skip(p.skip).limit(p.limit), Event.countDocuments(filter)]);
  res.json(listResponse(rows.map((e) => eventView(e)), total, p));
});

const INACTIVE_MSG = 'An inactive event cannot be Featured. Make it Active first.';

exports.create = asyncHandler(async (req, res) => {
  const data = await clean(req.body);
  if (!data.name || !String(data.name).trim()) throw ApiError.badRequest('Name is required');
  if (data.isActive === false && data.isFeatured) throw ApiError.badRequest(INACTIVE_MSG);
  const event = await Event.create(data);
  res.status(201).json({ success: true, message: 'Event created', data: eventView(event) });
});

exports.update = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  const data = await clean(req.body);
  if (data.name !== undefined && !String(data.name).trim()) throw ApiError.badRequest('Name cannot be empty');
  // Only an Active event can be Featured.
  const existing = await Event.findById(req.params.id).select('isActive isFeatured').lean();
  if (!existing) throw ApiError.notFound('Event not found');
  const willBeActive = data.isActive !== undefined ? data.isActive : existing.isActive !== false;
  if (!willBeActive) {
    if (data.isFeatured === true && !existing.isFeatured) throw ApiError.badRequest(INACTIVE_MSG);
    data.isFeatured = false;
  }
  const event = await Event.findByIdAndUpdate(req.params.id, { $set: data }, { returnDocument: 'after', runValidators: true });
  if (!event) throw ApiError.notFound('Event not found');
  res.json({ success: true, message: 'Event updated', data: eventView(event) });
});

exports.setFeatured = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  const want = toBool(req.body.isFeatured);
  if (want) {
    const cur = await Event.findById(req.params.id).select('isActive').lean();
    if (cur && cur.isActive === false) throw ApiError.badRequest(INACTIVE_MSG);
  }
  const event = await Event.findByIdAndUpdate(req.params.id, { isFeatured: want }, { returnDocument: 'after' });
  if (!event) throw ApiError.notFound('Event not found');
  res.json({ success: true, data: eventView(event) });
});

exports.remove = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  const event = await Event.findByIdAndDelete(req.params.id);
  if (!event) throw ApiError.notFound('Event not found');
  await Wishlist.deleteMany({ type: 'event', target: event._id });
  res.json({ success: true, message: 'Event deleted' });
});

const ApiError = require('../utils/ApiError');
const { asyncHandler, assertObjectId } = require('../utils/helpers');
const { venueView, eventView } = require('../utils/serializers');
const Wishlist = require('../models/Wishlist');
const Venue = require('../models/Venue');
const Event = require('../models/Event');

const TYPES = ['venue', 'event'];
const Model = { venue: Venue, event: Event };

// GET /wishlist?type=venue|event   -> { venues: [...], events: [...] } (filtered by type when given)
exports.list = asyncHandler(async (req, res) => {
  const rows = await Wishlist.find({ user: req.user._id }).sort({ createdAt: -1 }).lean();
  const out = { venues: [], events: [] };
  if (!req.query.type || req.query.type === 'venue') {
    const ids = rows.filter((r) => r.type === 'venue').map((r) => r.target);
    const docs = await Venue.find({ _id: { $in: ids } });
    out.venues = ids.map((id) => docs.find((d) => String(d._id) === String(id))).filter(Boolean).map((v) => venueView(v, { wishlisted: true }));
  }
  if (!req.query.type || req.query.type === 'event') {
    const ids = rows.filter((r) => r.type === 'event').map((r) => r.target);
    const docs = await Event.find({ _id: { $in: ids } });
    out.events = ids.map((id) => docs.find((d) => String(d._id) === String(id))).filter(Boolean).map((e) => eventView(e, { wishlisted: true }));
  }
  res.json({ success: true, data: out, ...out });
});

// POST /wishlist/toggle   { type: 'venue'|'event', id }
exports.toggle = asyncHandler(async (req, res) => {
  const type = req.body.type;
  const id = req.body.id || req.body.targetId;
  if (!TYPES.includes(type)) throw ApiError.badRequest("type must be 'venue' or 'event'");
  assertObjectId(id);
  if (!(await Model[type].exists({ _id: id }))) throw ApiError.notFound(`${type} not found`);
  const existing = await Wishlist.findOne({ user: req.user._id, type, target: id });
  if (existing) { await existing.deleteOne(); return res.json({ success: true, wishlisted: false, message: 'Removed from wishlist' }); }
  await Wishlist.create({ user: req.user._id, type, target: id });
  res.json({ success: true, wishlisted: true, message: 'Added to wishlist' });
});

// DELETE /wishlist/:type/:id
exports.remove = asyncHandler(async (req, res) => {
  if (!TYPES.includes(req.params.type)) throw ApiError.badRequest("type must be 'venue' or 'event'");
  assertObjectId(req.params.id);
  await Wishlist.deleteOne({ user: req.user._id, type: req.params.type, target: req.params.id });
  res.json({ success: true, wishlisted: false });
});

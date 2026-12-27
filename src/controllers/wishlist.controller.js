const ApiError = require('../utils/ApiError');
const { asyncHandler, assertObjectId } = require('../utils/helpers');
const { venueView, eventView, postView } = require('../utils/serializers');
const Wishlist = require('../models/Wishlist');
const Venue = require('../models/Venue');
const Event = require('../models/Event');
const Post = require('../models/Post');
const Like = require('../models/Like');

const TYPES = ['venue', 'event', 'post'];
const Model = { venue: Venue, event: Event, post: Post };
const AUTHOR_FIELDS = 'name username avatar tier';

// GET /wishlist?type=venue|event   -> { venues: [...], events: [...] } (filtered by type when given)
exports.list = asyncHandler(async (req, res) => {
  const rows = await Wishlist.find({ user: req.user._id }).sort({ createdAt: -1 }).lean();
  const out = { venues: [], events: [], posts: [] };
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
  // Saved posts (only posts that still exist and are visible), newest saved first.
  if (!req.query.type || req.query.type === 'post') {
    const ids = rows.filter((r) => r.type === 'post').map((r) => r.target);
    if (ids.length) {
      const docs = await Post.find({ _id: { $in: ids }, isActive: true }).populate('author', AUTHOR_FIELDS);
      const liked = new Set((await Like.find({ user: req.user._id, post: { $in: ids } }).lean()).map((l) => String(l.post)));
      out.posts = ids
        .map((id) => docs.find((d) => String(d._id) === String(id)))
        .filter(Boolean)
        .map((p) => postView(p, { likedByMe: liked.has(String(p._id)), wishlisted: true }));
    }
  }
  res.json({ success: true, data: out, ...out });
});

// POST /wishlist/toggle   { type: 'venue'|'event'|'post', id, wishlisted?: true|false }
// Without "wishlisted" it flips the current state (as before); with it, it sets that exact state (safe for double taps).
exports.toggle = asyncHandler(async (req, res) => {
  const type = req.body.type;
  const id = req.body.id || req.body.targetId;
  if (!TYPES.includes(type)) throw ApiError.badRequest("type must be 'venue', 'event' or 'post'");
  assertObjectId(id);
  const want = typeof req.body.wishlisted === 'boolean' ? req.body.wishlisted : undefined;
  const existing = await Wishlist.findOne({ user: req.user._id, type, target: id });
  if (existing) {
    if (want === true) return res.json({ success: true, wishlisted: true, message: 'Added to wishlist' });
    await existing.deleteOne();
    return res.json({ success: true, wishlisted: false, message: 'Removed from wishlist' });
  }
  if (want === false) return res.json({ success: true, wishlisted: false, message: 'Removed from wishlist' });
  const filter = type === 'post' ? { _id: id, isActive: true } : { _id: id };
  if (!(await Model[type].exists(filter))) throw ApiError.notFound(`${type} not found`);
  try { await Wishlist.create({ user: req.user._id, type, target: id }); } catch (e) { if (e.code !== 11000) throw e; }
  res.json({ success: true, wishlisted: true, message: 'Added to wishlist' });
});

// DELETE /wishlist/:type/:id
exports.remove = asyncHandler(async (req, res) => {
  if (!TYPES.includes(req.params.type)) throw ApiError.badRequest("type must be 'venue', 'event' or 'post'");
  assertObjectId(req.params.id);
  await Wishlist.deleteOne({ user: req.user._id, type: req.params.type, target: req.params.id });
  res.json({ success: true, wishlisted: false });
});

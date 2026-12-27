const ApiError = require('../utils/ApiError');
const { asyncHandler, paginate, listResponse, assertObjectId, pick, escapeRegex, compactNumber, toArray } = require('../utils/helpers');
const { venueView, eventView, postGridItem, reelItem, userMini } = require('../utils/serializers');
const User = require('../models/User');
const Follow = require('../models/Follow');
const Post = require('../models/Post');
const Like = require('../models/Like');
const Venue = require('../models/Venue');
const Event = require('../models/Event');
const Wishlist = require('../models/Wishlist');
const Story = require('../models/Story');
const UserSubscription = require('../models/UserSubscription');
const Payment = require('../models/Payment');
const { getActiveSubscription } = require('../services/subscription');
const { notify } = require('../services/notify');

const EDITABLE = ['name', 'email', 'dob', 'username', 'avatar', 'bio', 'website', 'location', 'coverImage', 'category', 'occupation', 'companyName', 'jobRole', 'designation', 'annualIncome'];

/**
 * Profile payload. Keys mirror the Flutter `UserProfileModel` (username, fullName, userType, userAvatar, postsCount,
 * followersCount, posts, reels, savedVenues ...) plus the editable account fields.
 */
async function profileView(user, { self = false, viewerId } = {}) {
  const u = user.toJSON();
  const [followers, following, postsCount] = await Promise.all([
    Follow.countDocuments({ following: user._id }),
    Follow.countDocuments({ follower: user._id }),
    Post.countDocuments({ author: user._id, isActive: true }),
  ]);
  const posts = await Post.find({ author: user._id, isActive: true }).sort({ createdAt: -1 }).limit(60).populate('author');
  const reels = posts.map(reelItem).filter(Boolean);
  // Which of these posts the person looking at the profile has already liked (so hearts start in the right state).
  const likeViewer = viewerId || (self ? user._id : null);
  const likedSet = likeViewer && posts.length
    ? new Set((await Like.find({ user: likeViewer, post: { $in: posts.map((p) => p._id) } }).select('post').lean()).map((l) => String(l.post)))
    : new Set();

  let isFollowing = false;
  let mutualFollowers = [];
  if (viewerId && String(viewerId) !== String(user._id)) {
    isFollowing = !!(await Follow.exists({ follower: viewerId, following: user._id }));
    const mine = (await Follow.find({ follower: viewerId }).select('following').lean()).map((f) => f.following);
    const mutual = await Follow.find({ follower: { $in: mine }, following: user._id }).limit(3).populate('follower', 'username');
    mutualFollowers = mutual.map((m) => m.follower?.username).filter(Boolean);
  }

  const out = {
    id: u.id,
    username: u.username || '',
    name: u.name,
    fullName: u.name,
    userType: user.userType,
    tier: u.tier,
    avatar: u.avatar || '',
    userAvatar: u.avatar || '',
    category: u.category || '',
    bio: u.bio || '',
    website: u.website || '',
    coverImage: u.coverImage || '',
    ...(self ? { location: u.location || '' } : {}), // private: only the owner's own payload carries it
    postsCount: String(postsCount),
    followersCount: compactNumber(followers),
    rawFollowersCount: followers,
    followingCount: compactNumber(following),
    rawFollowingCount: following,
    mutualFollowers,
    isFollowing,
    highlights: (u.highlights || []).map((h) => ({ id: h.id || String(h._id), title: h.title, coverImage: h.coverImage, storyImages: h.storyImages || [] })),
    posts: posts.map((p) => ({ ...postGridItem(p), likedByMe: likedSet.has(String(p._id)) })),
    reels,
    nightsCount: String(u.stats?.nightsCount ?? 0),
    monthlyNights: String(u.stats?.monthlyNights ?? 0),
    monthlyVenues: String(u.stats?.monthlyVenues ?? 0),
    favouriteDj: u.stats?.favouriteDj || '',
    weeklyActivity: u.stats?.weeklyActivity || [],
    savedVenues: [],
    savedEvents: [],
  };

  if (self) {
    Object.assign(out, {
      email: u.email,
      phone: u.phone,
      countryCode: u.countryCode,
      fullPhone: `${u.countryCode}${u.phone}`,
      dob: u.dob,
      occupation: u.occupation,
      companyName: u.companyName,
      jobRole: u.jobRole,
      designation: u.designation,
      annualIncome: u.annualIncome,
      interests: u.interests || [],
      status: u.status,
      isVerified: u.isVerified,
      createdAt: u.createdAt,
    });
    const saved = await Wishlist.find({ user: user._id }).sort({ createdAt: -1 }).lean();
    const [venues, events] = await Promise.all([
      Venue.find({ _id: { $in: saved.filter((s) => s.type === 'venue').map((s) => s.target) } }),
      Event.find({ _id: { $in: saved.filter((s) => s.type === 'event').map((s) => s.target) } }),
    ]);
    out.savedVenues = venues.map((v) => venueView(v, { wishlisted: true }));
    out.savedEvents = events.map((e) => eventView(e, { wishlisted: true }));
  }
  return out;
}

// GET /user/profile
exports.getProfile = asyncHandler(async (req, res) => {
  const profile = await profileView(req.user, { self: true });
  const sub = await getActiveSubscription(req.user._id);
  profile.subscription = sub ? { id: String(sub._id), planId: String(sub.plan?._id || sub.plan), planName: sub.planName, startsAt: sub.startsAt, endsAt: sub.endsAt, status: sub.status } : null;
  res.json({ success: true, data: profile });
});

// PUT /user/profile
exports.updateProfile = asyncHandler(async (req, res) => {
  const body = { ...req.body };
  if (body.fullName && !body.name) body.name = body.fullName;
  const updates = pick(body, EDITABLE);
  if (updates.name !== undefined && !String(updates.name).trim()) throw ApiError.badRequest('Name cannot be empty');
  if (updates.email !== undefined && !String(updates.email || '').trim()) throw ApiError.badRequest('Email address is required');
  if (updates.email) {
    updates.email = String(updates.email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(updates.email)) throw ApiError.badRequest('Enter a valid email address');
    if (await User.exists({ email: updates.email, _id: { $ne: req.user._id } })) throw ApiError.conflict('This email is already in use', 'EMAIL_EXISTS');
  }
  if (updates.location !== undefined) {
    updates.location = String(updates.location || '').trim();
    if (updates.location.length > 60) throw ApiError.badRequest('Location is too long (max 60 characters)');
  }
  if (updates.username) {
    updates.username = String(updates.username).trim().toLowerCase();
    if (!/^[a-z0-9._]{3,30}$/.test(updates.username)) throw ApiError.badRequest('Username must be 3-30 chars (letters, numbers, . and _)');
    if (await User.exists({ username: updates.username, _id: { $ne: req.user._id } })) throw ApiError.conflict('Username already taken', 'USERNAME_EXISTS');
  }
  if (body.interests !== undefined || body.interest !== undefined) updates.interests = toArray(body.interests ?? body.interest);
  if (body.favouriteDj !== undefined) updates['stats.favouriteDj'] = body.favouriteDj;
  if (Array.isArray(body.highlights)) updates.highlights = body.highlights;

  const user = await User.findByIdAndUpdate(req.user._id, { $set: updates }, { returnDocument: 'after', runValidators: true });
  res.json({ success: true, message: 'Profile updated', data: await profileView(user, { self: true }) });
});

// GET /user/my-subscriptions
exports.mySubscriptions = asyncHandler(async (req, res) => {
  await getActiveSubscription(req.user._id); // expires stale rows
  const rows = await UserSubscription.find({ user: req.user._id }).sort({ createdAt: -1 }).populate('plan');
  res.json({ success: true, data: rows, active: rows.find((r) => r.status === 'active') || null });
});

// GET /user/:id/profile   (another member's public profile)
exports.publicProfile = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  const user = await User.findById(req.params.id);
  if (!user || user.status === 'blocked') throw ApiError.notFound('User not found');
  const self = req.role === 'user' && String(req.user._id) === String(user._id);
  res.json({ success: true, data: await profileView(user, { self, viewerId: req.user?._id }) });
});

// GET /user/by-username/:username
exports.byUsername = asyncHandler(async (req, res) => {
  const user = await User.findOne({ username: String(req.params.username).toLowerCase() });
  if (!user || user.status === 'blocked') throw ApiError.notFound('User not found');
  const self = req.role === 'user' && String(req.user._id) === String(user._id);
  res.json({ success: true, data: await profileView(user, { self, viewerId: req.user?._id }) });
});

// POST /user/:id/follow  (toggle)
exports.toggleFollow = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  if (String(req.params.id) === String(req.user._id)) throw ApiError.badRequest("You can't follow yourself");
  const target = await User.findById(req.params.id);
  if (!target) throw ApiError.notFound('User not found');
  const existing = await Follow.findOne({ follower: req.user._id, following: target._id });
  let following;
  if (existing) { await existing.deleteOne(); following = false; } else {
    await Follow.create({ follower: req.user._id, following: target._id }); following = true;
    await notify(target._id, { type: 'follow', title: 'New Follower', message: `${req.user.name || req.user.username} started following you.`, data: { userId: String(req.user._id) } });
  }
  const followers = await Follow.countDocuments({ following: target._id });
  res.json({ success: true, following, followersCount: followers, followersLabel: compactNumber(followers) });
});

async function followList(req, res, direction) {
  assertObjectId(req.params.id);
  const p = paginate(req, { defaultLimit: 30 });
  const q = direction === 'followers' ? { following: req.params.id } : { follower: req.params.id };
  const field = direction === 'followers' ? 'follower' : 'following';
  const [rows, total] = await Promise.all([
    Follow.find(q).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit).populate(field),
    Follow.countDocuments(q),
  ]);
  const ids = rows.map((r) => r[field]?._id).filter(Boolean);
  const mine = req.user ? new Set((await Follow.find({ follower: req.user._id, following: { $in: ids } }).lean()).map((f) => String(f.following))) : new Set();
  const data = rows.filter((r) => r[field]).map((r) => ({ ...userMini(r[field]), isFollowing: mine.has(String(r[field]._id)) }));
  res.json(listResponse(data, total, p));
}
exports.followers = asyncHandler((req, res) => followList(req, res, 'followers'));
exports.following = asyncHandler((req, res) => followList(req, res, 'following'));

// GET /user/search?q=
exports.search = asyncHandler(async (req, res) => {
  const q = String(req.query.q || '').trim();
  const p = paginate(req, { defaultLimit: 20 });
  const filter = { isVerified: true, status: 'active', _id: { $ne: req.user._id } };
  if (q) { const rx = new RegExp(escapeRegex(q), 'i'); filter.$or = [{ name: rx }, { username: rx }]; }
  const [rows, total] = await Promise.all([User.find(filter).skip(p.skip).limit(p.limit), User.countDocuments(filter)]);
  res.json(listResponse(rows.map(userMini), total, p));
});

// ---------------- Admin ----------------
// GET /user?page=&limit=&search=&status=
exports.adminList = asyncHandler(async (req, res) => {
  const p = paginate(req);
  // Same population as the dashboard count: people who finished OTP verification. Abandoned sign-ups
  // (no name/email) are hidden unless ?verified=all.
  const filter = req.query.verified === 'all' ? {} : { isVerified: true };
  if (req.query.status) filter.status = req.query.status;
  if (req.query.search) {
    const rx = new RegExp(escapeRegex(req.query.search), 'i');
    filter.$or = [{ name: rx }, { email: rx }, { phone: rx }, { username: rx }];
  }
  const [rows, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit),
    User.countDocuments(filter),
  ]);
  const data = rows.map((u) => ({ ...u.toJSON(), userType: u.userType, fullPhone: u.fullPhone, subscription: u.tier }));
  res.json(listResponse(data, total, p));
});

// GET /user/:id  (admin)
exports.adminGet = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  const user = await User.findById(req.params.id);
  if (!user) throw ApiError.notFound('User not found');
  const [subs, payments] = await Promise.all([
    UserSubscription.find({ user: user._id }).sort({ createdAt: -1 }),
    Payment.find({ user: user._id }).sort({ createdAt: -1 }),
  ]);
  res.json({ success: true, data: { ...(await profileView(user, { self: true })), subscriptions: subs, payments } });
});

// PUT /user/:id/status  { status: 'active' | 'blocked' }
exports.adminSetStatus = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  if (!['active', 'blocked'].includes(req.body.status)) throw ApiError.badRequest("status must be 'active' or 'blocked'");
  const user = await User.findByIdAndUpdate(req.params.id, { status: req.body.status }, { returnDocument: 'after' });
  if (!user) throw ApiError.notFound('User not found');
  res.json({ success: true, message: `User ${req.body.status === 'blocked' ? 'blocked' : 'unblocked'}`, data: user });
});

// DELETE /user/:id  (admin)
exports.adminDelete = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  const user = await User.findById(req.params.id);
  if (!user) throw ApiError.notFound('User not found');
  await Promise.all([
    Follow.deleteMany({ $or: [{ follower: user._id }, { following: user._id }] }),
    Wishlist.deleteMany({ user: user._id }),
    Story.deleteMany({ author: user._id }),
    Post.updateMany({ author: user._id }, { isActive: false }),
    user.deleteOne(),
  ]);
  res.json({ success: true, message: 'User deleted' });
});

// DELETE /user/profile  (user deletes own account)
exports.deleteMe = asyncHandler(async (req, res) => {
  const user = req.user;
  await Promise.all([
    Follow.deleteMany({ $or: [{ follower: user._id }, { following: user._id }] }),
    Wishlist.deleteMany({ user: user._id }),
    Story.deleteMany({ author: user._id }),
    Post.updateMany({ author: user._id }, { isActive: false }),
    user.deleteOne(),
  ]);
  res.json({ success: true, message: 'Account deleted' });
});

exports.profileView = profileView;

const ApiError = require('../utils/ApiError');
const { asyncHandler } = require('../utils/helpers');
const settings = require('../services/settings');
const User = require('../models/User');
const Venue = require('../models/Venue');
const Event = require('../models/Event');
const Post = require('../models/Post');
const Payment = require('../models/Payment');
const UserSubscription = require('../models/UserSubscription');
const Enquiry = require('../models/Enquiry');
const SubscriptionPlan = require('../models/SubscriptionPlan');
const storage = require('../services/storage');
const env = require('../config/env');

// GET /app/config  (public)  ticker, benefits, categories, interests...
exports.config = asyncHandler(async (_req, res) => {
  res.json({ success: true, data: { ...(await settings.getAll()), subscriptionGating: env.subscriptionGating, otpLength: env.otp.length } });
});

// PUT /app/settings/:key (admin)
exports.setSetting = asyncHandler(async (req, res) => {
  const key = req.params.key;
  if (!Object.keys(settings.DEFAULTS).includes(key)) throw ApiError.badRequest(`Unknown setting. Allowed: ${Object.keys(settings.DEFAULTS).join(', ')}`);
  if (req.body.value === undefined) throw ApiError.badRequest('value is required');
  res.json({ success: true, data: { key, value: await settings.set(key, req.body.value) } });
});

// GET /admin/stats (admin) -> dashboard numbers
exports.stats = asyncHandler(async (_req, res) => {
  const now = new Date();
  const since = new Date(Date.now() - 30 * 86400000);
  const [users, newUsers, blocked, venues, events, upcomingEvents, posts, subs, enquiriesNew, revenueAgg, bySignup, byPlan, recentUsers, recentPayments] = await Promise.all([
    User.countDocuments({ isVerified: true }),
    User.countDocuments({ isVerified: true, createdAt: { $gte: since } }),
    User.countDocuments({ status: 'blocked' }),
    Venue.countDocuments({ isActive: true }),
    Event.countDocuments({ isActive: true }),
    Event.countDocuments({ isActive: true, startsAt: { $gte: now } }),
    Post.countDocuments({ isActive: true }),
    UserSubscription.countDocuments({ status: 'active', endsAt: { $gt: now } }),
    Enquiry.countDocuments({ status: 'new' }),
    Payment.aggregate([{ $match: { status: 'paid' } }, { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } }]),
    User.aggregate([
      { $match: { isVerified: true, createdAt: { $gte: since } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'Asia/Kolkata' } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    UserSubscription.aggregate([{ $match: { status: 'active', endsAt: { $gt: now } } }, { $group: { _id: '$planName', count: { $sum: 1 } } }]),
    User.find({ isVerified: true }).sort({ createdAt: -1 }).limit(5),
    Payment.find({ status: 'paid' }).sort({ paidAt: -1 }).limit(5).populate('user', 'name phone'),
  ]);
  res.json({
    success: true,
    data: {
      totals: { users, newUsers30d: newUsers, blockedUsers: blocked, venues, events, upcomingEvents, posts, activeSubscriptions: subs, newEnquiries: enquiriesNew, revenue: revenueAgg[0]?.total || 0, payments: revenueAgg[0]?.count || 0 },
      signupsByDay: bySignup.map((r) => ({ date: r._id, count: r.count })),
      subscribersByPlan: byPlan.map((r) => ({ plan: r._id, count: r.count })),
      plans: await SubscriptionPlan.find().sort({ sortOrder: 1 }),
      recentUsers,
      recentPayments,
    },
  });
});

// GET /health
exports.health = (_req, res) => res.json({ success: true, status: 'ok', uptime: process.uptime(), storage: storage.status(), time: new Date().toISOString() });

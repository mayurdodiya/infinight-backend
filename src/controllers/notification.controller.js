const ApiError = require('../utils/ApiError');
const { asyncHandler, paginate, listResponse, assertObjectId } = require('../utils/helpers');
const Notification = require('../models/Notification');
const User = require('../models/User');

// GET /notification
exports.list = asyncHandler(async (req, res) => {
  const p = paginate(req, { defaultLimit: 30 });
  const filter = { user: req.user._id };
  const [rows, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit),
    Notification.countDocuments(filter),
    Notification.countDocuments({ ...filter, isRead: false }),
  ]);
  res.json({ ...listResponse(rows, total, p), unreadCount });
});

exports.unreadCount = asyncHandler(async (req, res) => {
  res.json({ success: true, unreadCount: await Notification.countDocuments({ user: req.user._id, isRead: false }) });
});

// PUT /notification/read-all
exports.readAll = asyncHandler(async (req, res) => {
  await Notification.updateMany({ user: req.user._id, isRead: false }, { isRead: true });
  res.json({ success: true, message: 'All notifications marked as read' });
});

// PUT /notification/:id/read
exports.read = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  const n = await Notification.findOneAndUpdate({ _id: req.params.id, user: req.user._id }, { isRead: true }, { returnDocument: 'after' });
  if (!n) throw ApiError.notFound('Notification not found');
  res.json({ success: true, data: n });
});

// DELETE /notification/:id
exports.remove = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  await Notification.deleteOne({ _id: req.params.id, user: req.user._id });
  res.json({ success: true });
});

// POST /notification/broadcast  (admin)  { title, message, image?, userIds?[] }  -> all active users when userIds omitted
exports.broadcast = asyncHandler(async (req, res) => {
  const { title, message, image, userIds } = req.body;
  if (!title || !String(title).trim()) throw ApiError.badRequest('Title is required');
  const filter = { isVerified: true, status: 'active' };
  if (Array.isArray(userIds) && userIds.length) { userIds.forEach((i) => assertObjectId(i, 'userId')); filter._id = { $in: userIds }; }
  const users = await User.find(filter).select('_id').lean();
  if (!users.length) throw ApiError.badRequest('No recipients found');
  await Notification.insertMany(users.map((u) => ({ user: u._id, type: 'broadcast', title: String(title).trim(), message: message || '', image })));
  res.status(201).json({ success: true, message: `Notification sent to ${users.length} user(s)`, recipients: users.length });
});

// GET /notification/admin/list (admin) latest broadcasts, grouped
exports.adminList = asyncHandler(async (req, res) => {
  const p = paginate(req);
  const rows = await Notification.aggregate([
    { $match: { type: 'broadcast' } },
    { $group: { _id: { title: '$title', message: '$message', t: { $dateTrunc: { date: '$createdAt', unit: 'minute' } } }, recipients: { $sum: 1 }, createdAt: { $max: '$createdAt' }, image: { $first: '$image' } } },
    { $sort: { createdAt: -1 } },
    { $facet: { data: [{ $skip: p.skip }, { $limit: p.limit }], total: [{ $count: 'n' }] } },
  ]);
  const data = (rows[0]?.data || []).map((r) => ({ title: r._id.title, message: r._id.message, recipients: r.recipients, createdAt: r.createdAt, image: r.image }));
  res.json(listResponse(data, rows[0]?.total?.[0]?.n || 0, p));
});

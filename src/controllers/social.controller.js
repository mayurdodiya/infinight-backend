const ApiError = require('../utils/ApiError');
const { asyncHandler, paginate, listResponse, assertObjectId, timeAgo, toArray } = require('../utils/helpers');
const { postView, userMini } = require('../utils/serializers');
const Post = require('../models/Post');
const Like = require('../models/Like');
const Comment = require('../models/Comment');
const Venue = require('../models/Venue');
const User = require('../models/User');
const Follow = require('../models/Follow');
const Wishlist = require('../models/Wishlist');
const { notify } = require('../services/notify');

const AUTHOR_FIELDS = 'name username avatar tier';

async function decorate(req, posts) {
  const likedSet = req.user
    ? new Set((await Like.find({ user: req.user._id, post: { $in: posts.map((p) => p._id) } }).lean()).map((l) => String(l.post)))
    : new Set();
  // Which of these posts the signed-in user has bookmarked (so the bookmark icon starts in the right state).
  const savedSet = req.user
    ? new Set((await Wishlist.find({ user: req.user._id, type: 'post', target: { $in: posts.map((p) => p._id) } }).lean()).map((w) => String(w.target)))
    : null;
  return posts.map((p) => postView(p, { likedByMe: likedSet.has(String(p._id)), ...(savedSet ? { wishlisted: savedSet.has(String(p._id)) } : {}) }));
}

function normaliseMedia(body) {
  let media = [];
  if (Array.isArray(body.media)) {
    media = body.media.filter((m) => m && m.url).map((m) => ({ type: m.type === 'video' ? 'video' : 'image', url: m.url, thumbnail: m.thumbnail }));
  } else if (Array.isArray(body.mediaList)) {
    media = body.mediaList.filter((m) => m && m.url).map((m) => ({ type: m.type === 'video' ? 'video' : 'image', url: m.url, thumbnail: m.thumbnail }));
  }
  const images = toArray(body.imageUrls).map((url) => ({ type: 'image', url }));
  const videos = toArray(body.videoUrls).map((url) => ({ type: 'video', url }));
  return [...media, ...images, ...videos];
}

// POST /social-feed   { description, captionHighlight?, imageUrls[] | media[], venueId? }
exports.create = asyncHandler(async (req, res) => {
  const media = normaliseMedia(req.body);
  const description = String(req.body.description ?? req.body.caption ?? '').trim();
  if (!media.length && !description) throw ApiError.badRequest('Add a photo, video or caption to post');
  let venue;
  const venueId = req.body.venueId || req.body.venue;
  if (venueId) { assertObjectId(venueId, 'venueId'); venue = await Venue.findById(venueId).lean(); }
  const post = await Post.create({
    author: req.user._id, description, captionHighlight: String(req.body.captionHighlight || '').trim(), media,
    venue: venue?._id, venueName: venue?.name || req.body.venueName,
  });
  await post.populate('author', AUTHOR_FIELDS);
  res.status(201).json({ success: true, message: 'Post created', data: postView(post) });
});

// GET /social-feed  ?page&limit&following=true&venueId
exports.feed = asyncHandler(async (req, res) => {
  const p = paginate(req);
  const filter = { isActive: true };
  if (req.query.venueId) { assertObjectId(req.query.venueId, 'venueId'); filter.venue = req.query.venueId; }
  if (req.query.following === 'true' && req.user) {
    const ids = (await Follow.find({ follower: req.user._id }).lean()).map((f) => f.following);
    filter.author = { $in: [...ids, req.user._id] };
  }
  const [rows, total] = await Promise.all([
    Post.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit).populate('author', AUTHOR_FIELDS),
    Post.countDocuments(filter),
  ]);
  res.json(listResponse(await decorate(req, rows), total, p));
});

// GET /social-feed/my-posts
exports.myPosts = asyncHandler(async (req, res) => {
  const p = paginate(req, { defaultLimit: 30 });
  const filter = { author: req.user._id, isActive: true };
  const [rows, total] = await Promise.all([
    Post.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit).populate('author', AUTHOR_FIELDS),
    Post.countDocuments(filter),
  ]);
  res.json(listResponse(await decorate(req, rows), total, p));
});

// GET /social-feed/user/:userId
exports.userPosts = asyncHandler(async (req, res) => {
  assertObjectId(req.params.userId, 'userId');
  const p = paginate(req, { defaultLimit: 30 });
  const filter = { author: req.params.userId, isActive: true };
  const [rows, total] = await Promise.all([
    Post.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit).populate('author', AUTHOR_FIELDS),
    Post.countDocuments(filter),
  ]);
  res.json(listResponse(await decorate(req, rows), total, p));
});

// GET /social-feed/:id   (also counts a view)
exports.getById = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  const post = await Post.findOneAndUpdate({ _id: req.params.id, isActive: true }, { $inc: { viewsCount: req.role === 'user' ? 1 : 0 } }, { returnDocument: 'after' }).populate('author', AUTHOR_FIELDS);
  if (!post) throw ApiError.notFound('Post not found');
  res.json({ success: true, data: (await decorate(req, [post]))[0] });
});

// PUT /social-feed/:id   { description }   (owner or admin) - edits the caption; photos/videos stay as they are
exports.update = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  const post = await Post.findById(req.params.id);
  if (!post || !post.isActive) throw ApiError.notFound('Post not found');
  if (req.role !== 'admin' && String(post.author) !== String(req.user._id)) throw ApiError.forbidden('You can only edit your own posts');
  const raw = req.body.description ?? req.body.caption;
  if (raw === undefined || raw === null) throw ApiError.badRequest('Nothing to update');
  const description = String(raw).trim();
  if (description.length > 2200) throw ApiError.badRequest('Caption is too long (max 2200 characters)');
  if (!description && !(post.media || []).length) throw ApiError.badRequest('A post needs a photo, video or caption');
  post.description = description;
  await post.save();
  await post.populate('author', AUTHOR_FIELDS);
  res.json({ success: true, message: 'Post updated', data: (await decorate(req, [post]))[0] });
});

// DELETE /social-feed/:id   (owner or admin)
exports.remove = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  const post = await Post.findById(req.params.id);
  if (!post || !post.isActive) throw ApiError.notFound('Post not found');
  if (req.role !== 'admin' && String(post.author) !== String(req.user._id)) throw ApiError.forbidden('You can only delete your own posts');
  await Promise.all([post.deleteOne(), Like.deleteMany({ post: post._id }), Comment.deleteMany({ post: post._id })]);
  res.json({ success: true, message: 'Post deleted' });
});

// POST /social-feed/:id/like  (toggle)
exports.toggleLike = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  const post = await Post.findOne({ _id: req.params.id, isActive: true });
  if (!post) throw ApiError.notFound('Post not found');
  // Body { liked: true|false } sets the state explicitly (safe against stale screens / double taps / retries).
  // Without it the call is a plain toggle, exactly as before.
  const want = typeof req.body?.liked === 'boolean' ? req.body.liked : undefined;
  const existing = await Like.findOne({ post: post._id, user: req.user._id });
  let liked;
  let created = false;
  if (existing) {
    if (want === true) liked = true;
    else { await existing.deleteOne(); liked = false; }
  } else if (want === false) {
    liked = false;
  } else {
    try { await Like.create({ post: post._id, user: req.user._id }); liked = true; created = true; } catch (e) { if (e.code !== 11000) throw e; liked = true; }
  }
  const likesCount = await Like.countDocuments({ post: post._id });
  await Post.updateOne({ _id: post._id }, { likesCount });
  if (created && String(post.author) !== String(req.user._id)) {
    await notify(post.author, { type: 'like', title: 'New Like', message: `${req.user.name || req.user.username} liked your post.`, data: { postId: String(post._id) } });
  }
  res.json({ success: true, liked, likesCount });
});

// GET /social-feed/:id/likes
exports.likes = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  const p = paginate(req, { defaultLimit: 50 });
  const [rows, total] = await Promise.all([
    Like.find({ post: req.params.id }).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit).populate('user', AUTHOR_FIELDS),
    Like.countDocuments({ post: req.params.id }),
  ]);
  const users = rows.filter((r) => r.user).map((r) => r.user);
  const following = req.user ? new Set((await Follow.find({ follower: req.user._id, following: { $in: users.map((u) => u._id) } }).lean()).map((f) => String(f.following))) : new Set();
  res.json(listResponse(users.map((u) => ({ ...userMini(u), isFollowing: following.has(String(u._id)), isSelf: req.user ? String(u._id) === String(req.user._id) : false })), total, p));
});

function commentView(c, uid) {
  const j = c.toJSON();
  return {
    id: j.id,
    postId: String(j.post),
    parentId: j.parent ? String(j.parent) : null,
    description: j.description,
    text: j.description,
    user: userMini(c.user && c.user._id ? c.user : null),
    username: c.user?.username || '',
    userAvatar: c.user?.avatar || '',
    likesCount: (j.likedBy || []).length,
    isLiked: uid ? (j.likedBy || []).some((x) => String(x) === String(uid)) : false,
    timeAgo: timeAgo(j.createdAt),
    createdAt: j.createdAt,
    replies: [],
  };
}

// POST /social-feed/:id/comment   { description, parentId? }
exports.addComment = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  const description = String(req.body.description ?? req.body.text ?? '').trim();
  if (!description) throw ApiError.badRequest('Comment cannot be empty');
  if (description.length > 1000) throw ApiError.badRequest('Comment is too long (max 1000 characters)');
  const post = await Post.findOne({ _id: req.params.id, isActive: true });
  if (!post) throw ApiError.notFound('Post not found');
  let parent = null;
  if (req.body.parentId) {
    assertObjectId(req.body.parentId, 'parentId');
    const pc = await Comment.findOne({ _id: req.body.parentId, post: post._id });
    if (!pc) throw ApiError.notFound('Parent comment not found');
    parent = pc.parent || pc._id; // replies are one level deep
  }
  const comment = await Comment.create({ post: post._id, user: req.user._id, parent, description });
  await Post.updateOne({ _id: post._id }, { $inc: { commentsCount: 1 } });
  await comment.populate('user', AUTHOR_FIELDS);
  if (String(post.author) !== String(req.user._id)) {
    await notify(post.author, { type: 'comment', title: 'New Comment', message: `${req.user.name || req.user.username}: ${description.slice(0, 80)}`, data: { postId: String(post._id) } });
  }
  res.status(201).json({ success: true, message: 'Comment added', data: commentView(comment, req.user._id), commentsCount: post.commentsCount + 1 });
});

// GET /social-feed/:id/comments   -> top level comments each with `replies`
exports.comments = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  const all = await Comment.find({ post: req.params.id }).sort({ createdAt: 1 }).populate('user', AUTHOR_FIELDS);
  const uid = req.user?._id;
  const views = all.map((c) => commentView(c, uid));
  const byId = new Map(views.map((v) => [v.id, v]));
  const roots = [];
  views.forEach((v) => { if (v.parentId && byId.has(v.parentId)) byId.get(v.parentId).replies.push(v); else roots.push(v); });
  roots.reverse(); // newest first
  res.json({ success: true, data: roots, total: all.length });
});

// POST /social-feed/comment/:commentId/like  (toggle)
exports.toggleCommentLike = asyncHandler(async (req, res) => {
  assertObjectId(req.params.commentId, 'commentId');
  const c = await Comment.findById(req.params.commentId);
  if (!c) throw ApiError.notFound('Comment not found');
  const has = c.likedBy.some((x) => String(x) === String(req.user._id));
  await Comment.updateOne({ _id: c._id }, has ? { $pull: { likedBy: req.user._id } } : { $addToSet: { likedBy: req.user._id } });
  res.json({ success: true, liked: !has, likesCount: c.likedBy.length + (has ? -1 : 1) });
});

// DELETE /social-feed/comment/:commentId   (comment owner, post owner or admin)
exports.removeComment = asyncHandler(async (req, res) => {
  assertObjectId(req.params.commentId, 'commentId');
  const c = await Comment.findById(req.params.commentId);
  if (!c) throw ApiError.notFound('Comment not found');
  const post = await Post.findById(c.post);
  const allowed = req.role === 'admin' || String(c.user) === String(req.user._id) || (post && String(post.author) === String(req.user._id));
  if (!allowed) throw ApiError.forbidden('Not allowed to delete this comment');
  const replies = await Comment.countDocuments({ parent: c._id });
  await Comment.deleteMany({ $or: [{ _id: c._id }, { parent: c._id }] });
  if (post) await Post.updateOne({ _id: post._id }, { $inc: { commentsCount: -(1 + replies) } });
  res.json({ success: true, message: 'Comment deleted' });
});

exports.userExists = (id) => User.exists({ _id: id });

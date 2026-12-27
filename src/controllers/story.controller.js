const ApiError = require('../utils/ApiError');
const { asyncHandler, assertObjectId } = require('../utils/helpers');
const { userMini } = require('../utils/serializers');
const Story = require('../models/Story');

const AUTHOR_FIELDS = 'name username avatar tier';

const storyView = (s) => ({
  id: String(s._id),
  type: s.type,
  url: s.url,
  caption: s.caption || '',
  createdAt: s.createdAt,
  expiresAt: s.expiresAt,
});

// POST /stories   { url, type?: 'image'|'video', caption? }   (upload the file first with /upload/media)
exports.create = asyncHandler(async (req, res) => {
  const url = String(req.body.url || req.body.media?.url || '').trim();
  if (!url) throw ApiError.badRequest('Add a photo or video for your story');
  const type = (req.body.type || req.body.media?.type) === 'video' ? 'video' : 'image';
  const story = await Story.create({
    author: req.user._id,
    type,
    url,
    caption: String(req.body.caption || '').trim().slice(0, 200),
    expiresAt: new Date(Date.now() + Story.TTL_MS),
  });
  res.status(201).json({ success: true, message: 'Story added', data: storyView(story) });
});

// GET /stories  -> { data: [{ user, stories: [...oldest first], latestAt, isMine }] }
// Everyone's live stories grouped by person; the signed-in user's own group (if any) comes first.
exports.list = asyncHandler(async (req, res) => {
  const rows = await Story.find({ expiresAt: { $gt: new Date() } }).sort({ createdAt: 1 }).populate('author', AUTHOR_FIELDS);
  const groups = new Map();
  for (const s of rows) {
    if (!s.author) continue;
    const id = String(s.author._id);
    if (!groups.has(id)) groups.set(id, { user: userMini(s.author), stories: [], latestAt: s.createdAt, isMine: !!req.user && id === String(req.user._id) });
    const g = groups.get(id);
    g.stories.push(storyView(s));
    g.latestAt = s.createdAt;
  }
  const data = [...groups.values()].sort((a, b) => Number(b.isMine) - Number(a.isMine) || new Date(b.latestAt) - new Date(a.latestAt));
  res.json({ success: true, data });
});

// DELETE /stories/:id   (owner or admin)
exports.remove = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  const story = await Story.findById(req.params.id);
  if (!story) throw ApiError.notFound('Story not found');
  if (req.role !== 'admin' && String(story.author) !== String(req.user._id)) throw ApiError.forbidden('You can only delete your own story');
  await story.deleteOne();
  res.json({ success: true, message: 'Story deleted' });
});

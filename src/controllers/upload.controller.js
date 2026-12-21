const ApiError = require('../utils/ApiError');
const { asyncHandler } = require('../utils/helpers');
const storage = require('../services/storage');

const folderFor = (req) => (req.role === 'admin' ? 'admin' : `users/${req.user._id}`);

async function saveFiles(req, res, sub) {
  const files = req.files?.length ? req.files : req.file ? [req.file] : [];
  if (!files.length) throw ApiError.badRequest('No file uploaded. Send it as multipart/form-data in the "file" field.');
  const saved = [];
  for (const f of files) {
    // eslint-disable-next-line no-await-in-loop
    const r = await storage.save({ buffer: f.buffer, mimetype: f.mimetype, originalname: f.originalname, folder: `${folderFor(req)}/${sub}` });
    saved.push({ url: r.url, key: r.key, type: f.mimetype.startsWith('video/') ? 'video' : f.mimetype.startsWith('image/') ? 'image' : 'file', mimetype: f.mimetype, size: f.size, originalName: f.originalname });
  }
  const first = saved[0];
  res.status(201).json({ success: true, message: 'Uploaded', url: first.url, type: first.type, data: saved.length > 1 ? saved : first, files: saved });
}

exports.image = asyncHandler((req, res) => saveFiles(req, res, 'images'));
exports.logo = asyncHandler((req, res) => saveFiles(req, res, 'logos'));
exports.media = asyncHandler((req, res) => saveFiles(req, res, 'media'));

// GET /media/*  streams an object from R2 when no public bucket URL is configured
exports.serveMedia = asyncHandler(async (req, res) => {
  const key = [].concat(req.params.key || []).join('/');
  if (!key || key.includes('..')) throw ApiError.badRequest('Invalid key');
  let obj;
  try { obj = await storage.stream(key); } catch (e) { throw ApiError.notFound('File not found'); }
  if (!obj) throw ApiError.notFound('File not found');
  if (obj.ContentType) res.setHeader('Content-Type', obj.ContentType);
  if (obj.ContentLength) res.setHeader('Content-Length', obj.ContentLength);
  res.setHeader('Cache-Control', 'public, max-age=604800');
  obj.Body.pipe(res);
});

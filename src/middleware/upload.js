const multer = require('multer');
const ApiError = require('../utils/ApiError');
const env = require('../config/env');

const IMAGE = /^image\/(jpe?g|png|webp|gif|heic|heif|avif|svg\+xml)$/i;
const VIDEO = /^video\/(mp4|quicktime|webm|x-matroska|3gpp|mpeg)$/i;
const DOC = /^application\/pdf$/i;

const EXT = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif', avif: 'image/avif', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', '3gp': 'video/3gpp', pdf: 'application/pdf' };
// Some clients (e.g. Dart's http) send application/octet-stream; trust the file extension instead.
function inferMime(file) {
  if (file.mimetype && file.mimetype !== 'application/octet-stream') return;
  const ext = (file.originalname.split('.').pop() || '').toLowerCase();
  if (EXT[ext]) file.mimetype = EXT[ext];
}

const make = (accept, maxMb) =>
  multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxMb * 1024 * 1024, files: 10 },
    fileFilter: (_req, file, cb) => {
      inferMime(file);
      if (accept.some((r) => r.test(file.mimetype))) return cb(null, true);
      return cb(ApiError.badRequest(`Unsupported file type: ${file.mimetype}`, 'UNSUPPORTED_FILE'));
    },
  });

module.exports = {
  image: make([IMAGE], 15),
  media: make([IMAGE, VIDEO], env.storage.maxUploadMb),
  any: make([IMAGE, VIDEO, DOC], env.storage.maxUploadMb),
};

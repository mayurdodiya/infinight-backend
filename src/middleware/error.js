const env = require('../config/env');

const notFound = (req, _res, next) => {
  const ApiError = require('../utils/ApiError');
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
};

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, _next) => {
  let status = err.status || 500;
  let message = err.message || 'Internal server error';
  let code = err.code;

  if (err.name === 'ValidationError') {
    status = 400; code = 'VALIDATION_ERROR';
    message = Object.values(err.errors).map((e) => e.message).join(', ');
  } else if (err.name === 'CastError') {
    status = 400; code = 'INVALID_ID'; message = `Invalid ${err.path}`;
  } else if (err.code === 11000) {
    status = 409; code = 'DUPLICATE'; message = `Duplicate value for ${Object.keys(err.keyPattern || {}).join(', ')}`;
  } else if (err.name === 'MulterError') {
    status = 400; code = 'UPLOAD_ERROR';
    message = err.code === 'LIMIT_FILE_SIZE' ? `File too large (max ${env.storage.maxUploadMb} MB)` : err.message;
  } else if (err.type === 'entity.parse.failed') {
    status = 400; code = 'INVALID_JSON'; message = 'Malformed JSON body';
  }

  if (status >= 500) console.error(`[error] ${req.method} ${req.originalUrl}`, err);
  res.status(status).json({
    success: false,
    message: status >= 500 && env.isProd ? 'Internal server error' : message,
    code: typeof code === 'string' ? code : undefined,
    details: err.details,
  });
};

module.exports = { notFound, errorHandler };

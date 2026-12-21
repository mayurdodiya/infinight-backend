class ApiError extends Error {
  constructor(status, message, code, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
  static badRequest(m = 'Bad request', code, details) { return new ApiError(400, m, code, details); }
  static unauthorized(m = 'Unauthorized', code) { return new ApiError(401, m, code || 'UNAUTHORIZED'); }
  static forbidden(m = 'Forbidden', code) { return new ApiError(403, m, code || 'FORBIDDEN'); }
  static notFound(m = 'Not found') { return new ApiError(404, m, 'NOT_FOUND'); }
  static conflict(m = 'Conflict', code) { return new ApiError(409, m, code || 'CONFLICT'); }
}
module.exports = ApiError;

const ApiError = require('../utils/ApiError');
const { verify } = require('../services/token');
const User = require('../models/User');
const Admin = require('../models/Admin');
const env = require('../config/env');
const { getActiveSubscription } = require('../services/subscription');

function readToken(req) {
  const h = req.headers.authorization;
  if (h && /^bearer /i.test(h)) return h.slice(7).trim();
  return req.headers['x-auth-token'] || null; // admin panel uses x-auth-token
}

async function resolve(req) {
  const token = readToken(req);
  if (!token) throw ApiError.unauthorized('Authentication token missing');
  let payload;
  try { payload = verify(token); } catch (e) {
    throw ApiError.unauthorized(e.name === 'TokenExpiredError' ? 'Session expired, please login again' : 'Invalid token', 'INVALID_TOKEN');
  }
  if (payload.role === 'admin') {
    const admin = await Admin.findById(payload.sub);
    if (!admin) throw ApiError.unauthorized('Admin not found');
    req.admin = admin; req.role = 'admin';
  } else {
    const user = await User.findById(payload.sub);
    if (!user) throw ApiError.unauthorized('Account not found');
    if (user.status === 'blocked') throw ApiError.forbidden('Your account has been blocked', 'ACCOUNT_BLOCKED');
    req.user = user; req.role = 'user';
  }
}

/** Mobile app user only. */
const requireUser = async (req, _res, next) => {
  try { await resolve(req); if (req.role !== 'user') throw ApiError.forbidden('User access only'); next(); } catch (e) { next(e); }
};
/** Admin panel only. */
const requireAdmin = async (req, _res, next) => {
  try { await resolve(req); if (req.role !== 'admin') throw ApiError.forbidden('Admin access only'); next(); } catch (e) { next(e); }
};
/** Either (admin panel and app share a few read endpoints, e.g. social feed). */
const requireAny = async (req, _res, next) => { try { await resolve(req); next(); } catch (e) { next(e); } };
/** Optional auth: attaches user/admin when a valid token is present but never fails. */
const optionalAuth = async (req, _res, next) => { try { await resolve(req); } catch (_) { /* anonymous */ } next(); };

/** Enforces an active subscription for app users when SUBSCRIPTION_GATING=true. Admins always pass. */
const requireSubscription = async (req, _res, next) => {
  try {
    if (!env.subscriptionGating || req.role === 'admin') return next();
    const sub = req.user && (await getActiveSubscription(req.user._id));
    if (!sub) throw ApiError.forbidden('An active subscription is required', 'SUBSCRIPTION_REQUIRED');
    next();
  } catch (e) { next(e); }
};

module.exports = { requireUser, requireAdmin, requireAny, optionalAuth, requireSubscription };

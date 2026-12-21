const bcrypt = require('bcryptjs');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const { asyncHandler } = require('../utils/helpers');
const User = require('../models/User');
const Admin = require('../models/Admin');
const Otp = require('../models/Otp');
const { signUser, signAdmin } = require('../services/token');
const { notify } = require('../services/notify');
const { profileView } = require('./user.controller');

const PHONE_RE = /^\d{6,15}$/;
const CC_RE = /^\+\d{1,4}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readPhone(body) {
  let countryCode = String(body.countryCode || '+91').trim();
  if (!countryCode.startsWith('+')) countryCode = `+${countryCode}`;
  const phone = String(body.phone || '').replace(/\D/g, '');
  if (!CC_RE.test(countryCode)) throw ApiError.badRequest('Invalid country code');
  if (!PHONE_RE.test(phone)) throw ApiError.badRequest('Enter a valid phone number');
  return { countryCode, phone };
}

async function issueOtp({ countryCode, phone }, purpose) {
  const code = env.otp.bypass ? env.otp.devCode : String(Math.floor(10 ** (env.otp.length - 1) + Math.random() * 9 * 10 ** (env.otp.length - 1)));
  await Otp.deleteMany({ countryCode, phone });
  await Otp.create({ countryCode, phone, code, purpose, expiresAt: new Date(Date.now() + env.otp.expiryMinutes * 60000) });
  // TODO(3rd-party OTP): send `code` through the SMS provider here.
  return code;
}

const otpResponse = (code) => ({
  success: true,
  message: 'OTP sent successfully',
  otpLength: env.otp.length,
  expiresInMinutes: env.otp.expiryMinutes,
  // Only exposed outside production while the SMS provider is not integrated yet.
  ...(env.isProd ? {} : { otp: code, note: env.otp.bypass ? 'OTP bypass is ON: any OTP is accepted' : undefined }),
});

async function uniqueUsername(base) {
  const root = (base || 'member').toLowerCase().replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '').slice(0, 20) || 'member';
  for (let i = 0; i < 8; i += 1) {
    const candidate = i === 0 ? root : `${root}${Math.floor(100 + Math.random() * 9000)}`;
    // eslint-disable-next-line no-await-in-loop
    if (!(await User.exists({ username: candidate }))) return candidate;
  }
  return `${root}${Date.now()}`;
}

// POST /auth/send-otp  (login)
exports.sendOtp = asyncHandler(async (req, res) => {
  const id = readPhone(req.body);
  const user = await User.findOne(id);
  if (!user) throw new ApiError(404, 'No account found for this number. Please register first.', 'USER_NOT_FOUND');
  if (user.status === 'blocked') throw ApiError.forbidden('Your account has been blocked', 'ACCOUNT_BLOCKED');
  res.json(otpResponse(await issueOtp(id, 'login')));
});

// POST /auth/register  (creates/updates the pending account, then sends OTP)
exports.register = asyncHandler(async (req, res) => {
  const id = readPhone(req.body);
  const { name, email, dob } = req.body;
  if (!name || !String(name).trim()) throw ApiError.badRequest('Name is required');
  if (!email || !EMAIL_RE.test(String(email).trim())) throw ApiError.badRequest('Enter a valid email address');
  if (!dob || !String(dob).trim()) throw ApiError.badRequest('Date of birth is required');

  let user = await User.findOne(id);
  if (user && user.isVerified) throw ApiError.conflict('An account with this number already exists. Please login.', 'USER_EXISTS');
  const emailOwner = await User.findOne({ email: String(email).trim().toLowerCase(), _id: { $ne: user?._id } });
  if (emailOwner) throw ApiError.conflict('This email is already registered', 'EMAIL_EXISTS');

  const fields = {
    name: String(name).trim(),
    email: String(email).trim().toLowerCase(),
    dob: String(dob).trim(),
    occupation: req.body.occupation || '',
    companyName: req.body.companyName || '',
    designation: req.body.designation || '',
    annualIncome: req.body.annualIncome || '',
    interests: req.body.interest ? [].concat(req.body.interest) : req.body.interests || [],
  };
  if (user) Object.assign(user, fields);
  else user = new User({ ...id, ...fields });
  if (!user.username) user.username = await uniqueUsername(fields.name);
  await user.save();

  res.status(201).json(otpResponse(await issueOtp(id, 'register')));
});

// POST /auth/verify-otp
exports.verifyOtp = asyncHandler(async (req, res) => {
  const id = readPhone(req.body);
  const otp = String(req.body.otp ?? '').trim();
  if (!/^\d+$/.test(otp) || otp.length !== env.otp.length) throw ApiError.badRequest(`Enter the ${env.otp.length}-digit OTP`, 'INVALID_OTP');

  const record = await Otp.findOne(id);
  if (!env.otp.bypass) {
    if (!record) throw ApiError.badRequest('OTP expired or not requested. Please request a new one.', 'OTP_EXPIRED');
    if (record.attempts >= 5) throw ApiError.badRequest('Too many attempts. Please request a new OTP.', 'OTP_ATTEMPTS');
    if (record.code !== otp) {
      record.attempts += 1; await record.save();
      throw ApiError.badRequest('Invalid OTP', 'INVALID_OTP');
    }
  }

  const user = await User.findOne(id);
  if (!user) throw new ApiError(404, 'No account found for this number. Please register first.', 'USER_NOT_FOUND');
  if (user.status === 'blocked') throw ApiError.forbidden('Your account has been blocked', 'ACCOUNT_BLOCKED');

  const isNewUser = !user.isVerified;
  user.isVerified = true;
  user.lastLoginAt = new Date();
  if (!user.username) user.username = await uniqueUsername(user.name);
  await user.save();
  await Otp.deleteMany(id);

  if (isNewUser) await notify(user._id, { type: 'general', title: 'Welcome to Infinight', message: `Hi ${user.name || 'there'}, your account is ready. Explore the best venues and events.` });

  res.json({ success: true, message: 'Login successful', isNewUser, token: signUser(user), user: await profileView(user, { self: true }) });
});

// POST /auth/admin/login
exports.adminLogin = asyncHandler(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!email || !password) throw ApiError.badRequest('Email and password are required');
  const admin = await Admin.findOne({ email }).select('+passwordHash');
  if (!admin || !(await bcrypt.compare(password, admin.passwordHash))) throw ApiError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  admin.lastLoginAt = new Date();
  await admin.save();
  res.json({ success: true, message: 'Login successful', token: signAdmin(admin), admin: { id: String(admin._id), name: admin.name, email: admin.email } });
});

// GET /auth/me  (user or admin)
exports.me = asyncHandler(async (req, res) => {
  if (req.role === 'admin') return res.json({ success: true, role: 'admin', admin: { id: String(req.admin._id), name: req.admin.name, email: req.admin.email } });
  res.json({ success: true, role: 'user', user: await profileView(req.user, { self: true }) });
});

// Create the default admin on boot if none exists.
exports.ensureAdmin = async () => {
  const existing = await Admin.findOne({ email: env.admin.email });
  if (existing) return;
  await Admin.create({ email: env.admin.email, name: env.admin.name, passwordHash: await bcrypt.hash(env.admin.password, 10) });
  console.log(`[auth] default admin created: ${env.admin.email}`);
};

const ApiError = require('../utils/ApiError');
const env = require('../config/env');
const crypto = require('crypto');
const { asyncHandler, paginate, listResponse, assertObjectId, pick, toBool, toArray } = require('../utils/helpers');
const SubscriptionPlan = require('../models/SubscriptionPlan');
const UserSubscription = require('../models/UserSubscription');
const Payment = require('../models/Payment');
const User = require('../models/User');
const { syncUserTier } = require('../services/subscription');
const { notify } = require('../services/notify');
const { inr } = require('../utils/serializers');

const FIELDS = ['name', 'amount', 'duration', 'durationDays', 'blurb', 'tone', 'popular', 'perks', 'isActive', 'sortOrder'];

function planView(p) {
  const j = p.toJSON ? p.toJSON() : p;
  return { ...j, price: inr(j.amount), period: `/ ${j.duration}` };
}
function clean(b) {
  const d = pick(b, FIELDS);
  if (d.amount !== undefined) { d.amount = Number(d.amount); if (Number.isNaN(d.amount) || d.amount < 0) throw ApiError.badRequest('Amount must be a positive number'); }
  if (d.durationDays !== undefined) d.durationDays = Number(d.durationDays) || 30;
  if (d.sortOrder !== undefined) d.sortOrder = Number(d.sortOrder) || 0;
  ['popular', 'isActive'].forEach((k) => { if (d[k] !== undefined) d[k] = toBool(d[k]); });
  if (d.perks !== undefined) d.perks = toArray(d.perks);
  return d;
}

// GET /subscription  (public to logged-in users; admin sees inactive plans too)
exports.list = asyncHandler(async (req, res) => {
  const filter = req.role === 'admin' ? {} : { isActive: true };
  const plans = await SubscriptionPlan.find(filter).sort({ sortOrder: 1, amount: 1 });
  res.json({ success: true, data: plans.map(planView) });
});

exports.getById = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  const plan = await SubscriptionPlan.findById(req.params.id);
  if (!plan) throw ApiError.notFound('Plan not found');
  res.json({ success: true, data: planView(plan) });
});

// ---- Admin ----
exports.create = asyncHandler(async (req, res) => {
  const d = clean(req.body);
  if (!d.name || d.amount === undefined) throw ApiError.badRequest('name and amount are required');
  res.status(201).json({ success: true, message: 'Plan created', data: planView(await SubscriptionPlan.create(d)) });
});
exports.update = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  const plan = await SubscriptionPlan.findByIdAndUpdate(req.params.id, { $set: clean(req.body) }, { returnDocument: 'after', runValidators: true });
  if (!plan) throw ApiError.notFound('Plan not found');
  res.json({ success: true, message: 'Plan updated', data: planView(plan) });
});
exports.remove = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id);
  if (await UserSubscription.exists({ plan: req.params.id, status: 'active' })) throw ApiError.conflict('Plan has active subscribers. Disable it instead of deleting.');
  const plan = await SubscriptionPlan.findByIdAndDelete(req.params.id);
  if (!plan) throw ApiError.notFound('Plan not found');
  res.json({ success: true, message: 'Plan deleted' });
});

// ---------------- Payments (stubbed provider) ----------------
// POST /payment/create-order  { subscriptionId }   (planId accepted as alias)
exports.createOrder = asyncHandler(async (req, res) => {
  const planId = req.body.subscriptionId || req.body.planId;
  if (!planId) throw ApiError.badRequest('subscriptionId is required');
  assertObjectId(planId, 'subscriptionId');
  const plan = await SubscriptionPlan.findById(planId);
  if (!plan || !plan.isActive) throw ApiError.notFound('Plan not found');
  const payment = await Payment.create({
    user: req.user._id, plan: plan._id, planName: plan.name, amount: plan.amount, provider: env.paymentProvider,
    providerOrderId: `order_${env.paymentProvider}_${crypto.randomBytes(6).toString('hex')}`,
  });
  res.status(201).json({
    success: true,
    message: 'Order created',
    data: { paymentId: String(payment._id), orderId: payment.providerOrderId, amount: payment.amount, currency: payment.currency, provider: payment.provider, plan: planView(plan) },
  });
});

// POST /payment/verify  { paymentId, razorpayOrderId, razorpayPaymentId, razorpaySignature }
// Stub mode marks the payment as paid. A real gateway should verify the HMAC signature here instead.
exports.verify = asyncHandler(async (req, res) => {
  const { paymentId } = req.body;
  if (!paymentId) throw ApiError.badRequest('paymentId is required');
  assertObjectId(paymentId, 'paymentId');
  const payment = await Payment.findOne({ _id: paymentId, user: req.user._id });
  if (!payment) throw ApiError.notFound('Payment not found');
  const plan = await SubscriptionPlan.findById(payment.plan);
  if (!plan) throw ApiError.notFound('Plan not found');

  if (payment.status === 'paid') {
    const existing = await UserSubscription.findOne({ payment: payment._id }).populate('plan');
    return res.json({ success: true, message: 'Payment already verified', data: { payment, subscription: existing } });
  }
  if (env.paymentProvider !== 'stub') throw ApiError.badRequest('Payment provider verification is not configured');

  payment.status = 'paid';
  payment.paidAt = new Date();
  payment.providerPaymentId = req.body.razorpayPaymentId || `pay_stub_${crypto.randomBytes(6).toString('hex')}`;
  payment.providerSignature = req.body.razorpaySignature || '';
  await payment.save();

  // Stack on top of an existing active plan so members never lose paid days.
  const current = await UserSubscription.findOne({ user: req.user._id, status: 'active', endsAt: { $gt: new Date() } }).sort({ endsAt: -1 });
  const startsAt = new Date();
  const base = current && String(current.plan) === String(plan._id) ? current.endsAt : startsAt;
  const endsAt = new Date(base.getTime() + plan.durationDays * 86400000);
  await UserSubscription.updateMany({ user: req.user._id, status: 'active' }, { status: 'cancelled' });
  const subscription = await UserSubscription.create({ user: req.user._id, plan: plan._id, planName: plan.name, amount: plan.amount, startsAt, endsAt, payment: payment._id });
  await syncUserTier(req.user._id);
  await notify(req.user._id, { type: 'subscription', title: `${plan.name} membership active`, message: `You're now a ${plan.name} member until ${endsAt.toDateString()}.` });

  res.json({ success: true, message: 'Payment verified. Subscription activated.', data: { payment, subscription: await subscription.populate('plan') } });
});

// GET /payment/history
exports.history = asyncHandler(async (req, res) => {
  const rows = await Payment.find({ user: req.user._id }).sort({ createdAt: -1 });
  res.json({ success: true, data: rows });
});

// GET /payment/admin/list
exports.adminList = asyncHandler(async (req, res) => {
  const p = paginate(req);
  const filter = req.query.status ? { status: req.query.status } : {};
  const [rows, total] = await Promise.all([
    Payment.find(filter).sort({ createdAt: -1 }).skip(p.skip).limit(p.limit).populate('user', 'name phone countryCode email'),
    Payment.countDocuments(filter),
  ]);
  res.json(listResponse(rows, total, p));
});

// Admin: manually grant a plan to a user (support tooling)
exports.adminGrant = asyncHandler(async (req, res) => {
  const { userId, planId } = req.body;
  assertObjectId(userId, 'userId'); assertObjectId(planId, 'planId');
  const [user, plan] = await Promise.all([User.findById(userId), SubscriptionPlan.findById(planId)]);
  if (!user || !plan) throw ApiError.notFound('User or plan not found');
  await UserSubscription.updateMany({ user: user._id, status: 'active' }, { status: 'cancelled' });
  const sub = await UserSubscription.create({ user: user._id, plan: plan._id, planName: plan.name, amount: 0, endsAt: new Date(Date.now() + plan.durationDays * 86400000) });
  await syncUserTier(user._id);
  res.status(201).json({ success: true, data: sub });
});

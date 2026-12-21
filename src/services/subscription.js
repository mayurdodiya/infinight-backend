const User = require('../models/User');
const UserSubscription = require('../models/UserSubscription');

/** Returns the user's currently active subscription (expiring stale ones on the way). */
async function getActiveSubscription(userId) {
  const now = new Date();
  await UserSubscription.updateMany({ user: userId, status: 'active', endsAt: { $lte: now } }, { status: 'expired' });
  return UserSubscription.findOne({ user: userId, status: 'active', endsAt: { $gt: now } })
    .sort({ endsAt: -1 })
    .populate('plan');
}

/** Re-computes the denormalised tier on the user document. */
async function syncUserTier(userId) {
  const sub = await getActiveSubscription(userId);
  await User.findByIdAndUpdate(userId, { tier: sub ? sub.planName || sub.plan?.name || 'Member' : 'Member', activeSubscription: sub ? sub._id : null });
  return sub;
}

module.exports = { getActiveSubscription, syncUserTier };

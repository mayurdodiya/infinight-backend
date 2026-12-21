const Notification = require('../models/Notification');

/** Fire-and-forget in-app notification. Never throws into the calling request. */
async function notify(userId, { type = 'general', title, message = '', image, data } = {}) {
  try {
    if (!userId || !title) return null;
    return await Notification.create({ user: userId, type, title, message, image, data });
  } catch (e) {
    console.warn('[notify] failed', e.message);
    return null;
  }
}
module.exports = { notify };

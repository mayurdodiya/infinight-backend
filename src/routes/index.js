const router = require('express').Router();
const { requireUser, requireAdmin, requireAny, optionalAuth, requireSubscription } = require('../middleware/auth');
const upload = require('../middleware/upload');
const { rateLimit } = require('express-rate-limit');

const auth = require('../controllers/auth.controller');
const user = require('../controllers/user.controller');
const venue = require('../controllers/venue.controller');
const event = require('../controllers/event.controller');
const offer = require('../controllers/offer.controller');
const sub = require('../controllers/subscription.controller');
const social = require('../controllers/social.controller');
const stories = require('../controllers/story.controller');
const wishlist = require('../controllers/wishlist.controller');
const notification = require('../controllers/notification.controller');
const app = require('../controllers/app.controller');
const uploads = require('../controllers/upload.controller');

const otpLimiter = rateLimit({ windowMs: 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false, message: { success: false, message: 'Too many requests, try again in a minute', code: 'RATE_LIMITED' } });
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { success: false, message: 'Too many login attempts, try again later', code: 'RATE_LIMITED' } });

// ---------- Public ----------
router.get('/health', app.health);
router.get('/app/config', app.config);

// ---------- Auth ----------
router.post('/auth/send-otp', otpLimiter, auth.sendOtp);
router.post('/auth/resend-otp', otpLimiter, auth.sendOtp);
router.post('/auth/register', otpLimiter, auth.register);
router.post('/auth/verify-otp', otpLimiter, auth.verifyOtp);
router.post('/auth/admin/login', loginLimiter, auth.adminLogin);
router.get('/auth/me', requireAny, auth.me);
router.post('/auth/logout', requireAny, (_req, res) => res.json({ success: true, message: 'Logged out' }));

// ---------- User ----------
router.get('/user/profile', requireUser, user.getProfile);
router.put('/user/profile', requireUser, user.updateProfile);
router.delete('/user/profile', requireUser, user.deleteMe);
router.get('/user/my-subscriptions', requireUser, user.mySubscriptions);
router.get('/user/search', requireUser, user.search);
router.get('/user/by-username/:username', requireAny, user.byUsername);
router.get('/user', requireAdmin, user.adminList); // admin list
router.get('/user/:id/profile', requireAny, user.publicProfile);
router.post('/user/:id/follow', requireUser, user.toggleFollow);
router.get('/user/:id/followers', requireAny, user.followers);
router.get('/user/:id/following', requireAny, user.following);
router.get('/user/:id', requireAdmin, user.adminGet);
router.put('/user/:id/status', requireAdmin, user.adminSetStatus);
router.delete('/user/:id', requireAdmin, user.adminDelete);

// ---------- Venue ----------
router.get('/venue/admin/list', requireAdmin, venue.adminList);
router.get('/venue/featured', requireAny, requireSubscription, venue.featured);
router.get('/venue', requireAny, requireSubscription, venue.list);
router.post('/venue', requireAdmin, venue.create);
router.get('/venue/:id', requireAny, venue.getById);
router.put('/venue/:id/feature', requireAdmin, venue.setFeatured);
router.put('/venue/:id', requireAdmin, venue.update);
router.delete('/venue/:id', requireAdmin, venue.remove);

// ---------- Event ----------
router.get('/event/admin/list', requireAdmin, event.adminList);
router.get('/event', requireAny, requireSubscription, event.list);
router.post('/event', requireAdmin, event.create);
router.get('/event/:id', requireAny, event.getById);
router.put('/event/:id/feature', requireAdmin, event.setFeatured);
router.put('/event/:id', requireAdmin, event.update);
router.delete('/event/:id', requireAdmin, event.remove);

// ---------- Offers (home banners, venue offer packages, enquiries) ----------
router.get('/offer', requireAny, offer.offers.list);
router.get('/offer/admin/list', requireAdmin, offer.offers.adminList);
router.post('/offer', requireAdmin, offer.offers.create);
router.get('/offer/packages', requireAny, offer.packages.list);
router.get('/offer/packages/admin/list', requireAdmin, offer.packages.adminList);
router.post('/offer/packages', requireAdmin, offer.packages.create);
router.put('/offer/packages/:id', requireAdmin, offer.packages.update);
router.delete('/offer/packages/:id', requireAdmin, offer.packages.remove);
router.post('/offer/enquiry', requireUser, offer.createEnquiry);
router.get('/offer/enquiry/admin/list', requireAdmin, offer.adminEnquiries);
router.put('/offer/enquiry/:id/status', requireAdmin, offer.updateEnquiryStatus);
router.put('/offer/:id', requireAdmin, offer.offers.update);
router.delete('/offer/:id', requireAdmin, offer.offers.remove);

// ---------- Subscription & payment ----------
router.get('/subscription', requireAny, sub.list);
router.post('/subscription', requireAdmin, sub.create);
router.get('/subscription/:id', requireAny, sub.getById);
router.put('/subscription/:id', requireAdmin, sub.update);
router.delete('/subscription/:id', requireAdmin, sub.remove);
router.post('/payment/create-order', requireUser, sub.createOrder);
router.post('/payment/verify', requireUser, sub.verify);
router.get('/payment/history', requireUser, sub.history);
router.get('/payment/admin/list', requireAdmin, sub.adminList);
router.post('/payment/admin/grant', requireAdmin, sub.adminGrant);

// ---------- Social feed ----------
router.post('/social-feed', requireUser, social.create);
router.get('/social-feed', requireAny, social.feed);
router.get('/social-feed/my-posts', requireUser, social.myPosts);
router.get('/social-feed/user/:userId', requireAny, social.userPosts);
router.post('/social-feed/comment/:commentId/like', requireUser, social.toggleCommentLike);
router.delete('/social-feed/comment/:commentId', requireAny, social.removeComment);
router.get('/social-feed/:id', requireAny, social.getById);
router.put('/social-feed/:id', requireAny, social.update);
router.delete('/social-feed/:id', requireAny, social.remove);
router.post('/social-feed/:id/like', requireUser, social.toggleLike);
router.get('/social-feed/:id/likes', requireAny, social.likes);

// ---------- Stories (24h status) ----------
router.post('/stories', requireUser, stories.create);
router.get('/stories', requireAny, stories.list);
router.delete('/stories/:id', requireAny, stories.remove);
router.post('/social-feed/:id/comment', requireUser, social.addComment);
router.get('/social-feed/:id/comments', requireAny, social.comments);

// ---------- Wishlist ----------
router.get('/wishlist', requireUser, wishlist.list);
router.post('/wishlist/toggle', requireUser, wishlist.toggle);
router.delete('/wishlist/:type/:id', requireUser, wishlist.remove);

// ---------- Notifications ----------
router.get('/notification', requireUser, notification.list);
router.get('/notification/unread-count', requireUser, notification.unreadCount);
router.put('/notification/read-all', requireUser, notification.readAll);
router.get('/notification/admin/list', requireAdmin, notification.adminList);
router.post('/notification/broadcast', requireAdmin, notification.broadcast);
router.put('/notification/:id/read', requireUser, notification.read);
router.delete('/notification/:id', requireUser, notification.remove);

// ---------- Uploads (admin panel + app users) ----------
router.post('/upload/image', requireAny, upload.image.any(), uploads.image);
router.post('/upload/logo', requireAny, upload.image.any(), uploads.logo);
router.post('/upload/media', requireAny, upload.media.any(), uploads.media);

// ---------- Admin ----------
router.get('/admin/stats', requireAdmin, app.stats);
router.put('/app/settings/:key', requireAdmin, app.setSetting);

module.exports = router;

/**
 * Generates Infinight.postman_collection.json + Infinight.postman_environment.json
 *   node scripts/build-postman.js
 * Variables are filled automatically by the test scripts (login -> tokens, create -> ids).
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const json = (o) => JSON.stringify(o, null, 2);

const USER = { type: 'bearer', bearer: [{ key: 'token', value: '{{userToken}}', type: 'string' }] };
const ADMIN_HDR = [{ key: 'x-auth-token', value: '{{adminToken}}', type: 'text', description: 'Admin JWT from "Admin login"' }];
const NOAUTH = { type: 'noauth' };

function req(name, method, url, { auth = 'user', body, query, desc, test, form, headers = [] } = {}) {
  const [p, qs] = url.split('?');
  const rawQuery = qs ? qs.split('&').map((s) => { const [key, value] = s.split('='); return { key, value: value ?? '' }; }) : [];
  const q = (query || rawQuery);
  const item = {
    name,
    request: {
      method,
      header: [...(auth === 'admin' ? ADMIN_HDR : []), ...(body ? [{ key: 'Content-Type', value: 'application/json' }] : []), ...headers],
      url: {
        raw: `{{baseUrl}}${p}${q.length ? `?${q.map((x) => `${x.key}=${x.value}`).join('&')}` : ''}`,
        host: ['{{baseUrl}}'],
        path: p.split('/').filter(Boolean),
        ...(q.length ? { query: q } : {}),
      },
      ...(auth === 'user' ? { auth: USER } : { auth: NOAUTH }),
      ...(desc ? { description: desc } : {}),
    },
    response: [],
  };
  if (body) item.request.body = { mode: 'raw', raw: json(body), options: { raw: { language: 'json' } } };
  if (form) item.request.body = { mode: 'formdata', formdata: form };
  if (test) item.event = [{ listen: 'test', script: { type: 'text/javascript', exec: test.split('\n') } }];
  return item;
}
const folder = (name, item, description) => ({ name, item, ...(description ? { description } : {}) });
const setVar = (varName, expr) => `if (pm.response.code < 300) { const v = ${expr}; if (v) pm.collectionVariables.set('${varName}', v); }`;
const status = (code) => `pm.test('status ${code}', () => pm.response.to.have.status(${code}));`;

const fileForm = [{ key: 'file', type: 'file', src: [] }];

const collection = {
  info: {
    name: 'Infinight API',
    description:
      'Backend for the Infinight Flutter app and React admin panel.\n\n' +
      '**Quick start**\n1. Run `Admin > Admin login` (stores `adminToken`).\n' +
      '2. Run `Auth > Register` -> `Auth > Verify OTP` (stores `userToken`; any 4-digit OTP is accepted until an SMS provider is integrated) — or `Auth > Send OTP` + `Verify OTP` for an existing member.\n' +
      '3. Everything under "App" uses `{{userToken}}` (Bearer). Everything under "Admin" uses `{{adminToken}}` (`x-auth-token` header).\n\n' +
      'Create requests save ids (venueId, eventId, planId, postId, ...) into collection variables so later requests work out of the box.',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  variable: [
    { key: 'baseUrl', value: 'http://localhost:3005/api' },
    { key: 'countryCode', value: '+91' },
    { key: 'phone', value: '9876543210' },
    { key: 'otp', value: '0000' },
    ...['userToken', 'adminToken', 'userId', 'venueId', 'eventId', 'planId', 'paymentId', 'postId', 'commentId', 'offerId', 'packageId', 'enquiryId', 'notificationId', 'targetUserId'].map((key) => ({ key, value: '' })),
  ],
  item: [
    folder('Health & Config', [
      req('Health', 'GET', '/health', { auth: 'none', test: status(200) }),
      req('App config (ticker, categories, benefits, interests)', 'GET', '/app/config', { auth: 'none', desc: 'Public. Powers the live ticker, venue category pills, membership benefits and profile interests.' }),
    ]),

    folder('Auth (mobile app)', [
      req('Register (new user)', 'POST', '/auth/register', {
        auth: 'none',
        body: { countryCode: '{{countryCode}}', phone: '{{phone}}', name: 'John Doe', email: 'john@example.com', dob: '1997-01-01' },
        desc: 'Creates the pending account and sends an OTP (response includes `otp` outside production). 409 if the number is already registered.',
      }),
      req('Send OTP (login)', 'POST', '/auth/send-otp', { auth: 'none', body: { countryCode: '{{countryCode}}', phone: '{{phone}}' }, desc: '404 `USER_NOT_FOUND` when the number has no account.' }),
      req('Verify OTP (login + register)', 'POST', '/auth/verify-otp', {
        auth: 'none',
        body: { countryCode: '{{countryCode}}', phone: '{{phone}}', otp: '{{otp}}' },
        desc: 'OTP_BYPASS=true: any 4-digit OTP is accepted. Returns `token`, `user`, `isNewUser`.',
        test: `${status(200)}\n${setVar('userToken', 'pm.response.json().token')}\n${setVar('userId', 'pm.response.json().user && pm.response.json().user.id')}`,
      }),
      req('Me', 'GET', '/auth/me'),
      req('Logout', 'POST', '/auth/logout'),
    ]),

    folder('User / Profile', [
      req('Get my profile', 'GET', '/user/profile', { desc: 'UserProfileModel-shaped payload: posts grid, reels, saved venues/events, follower counts, active subscription.' }),
      req('Edit profile', 'PUT', '/user/profile', {
        body: { name: 'John Doe', email: 'john@example.com', dob: '1997-01-01', occupation: 'Engineer', companyName: 'Acme Inc', jobRole: 'Backend', designation: 'Manager', annualIncome: '10L-15L', interests: ['Techno', 'House'], bio: 'Night owl', avatar: '' },
      }),
      req('My subscriptions', 'GET', '/user/my-subscriptions'),
      req('Public profile by user id', 'GET', '/user/{{targetUserId}}/profile'),
      req('Public profile by username', 'GET', '/user/by-username/bianca.arora'),
      req('Follow / unfollow (toggle)', 'POST', '/user/{{targetUserId}}/follow'),
      req('Followers', 'GET', '/user/{{targetUserId}}/followers'),
      req('Following', 'GET', '/user/{{targetUserId}}/following'),
      req('Search members', 'GET', '/user/search?q=bianca'),
    ]),

    folder('Venues (app)', [
      req('List venues', 'GET', '/venue?page=1&limit=20&category=All&sort=trending&lat=12.9716&lng=77.5946', { test: setVar('venueId', 'pm.response.json().data && pm.response.json().data[0] && pm.response.json().data[0].id'), desc: 'query: category, search, sort=trending|rating|price|distance|newest, featured=true, lat/lng (adds distance). Set SUBSCRIPTION_GATING=true to require an active plan.' }),
      req('Featured venues', 'GET', '/venue/featured'),
      req('Venue by id (with upcoming events)', 'GET', '/venue/{{venueId}}'),
    ]),
    folder('Events (app)', [
      req('List events', 'GET', '/event?page=1&limit=20', { test: setVar('eventId', 'pm.response.json().data && pm.response.json().data[0] && pm.response.json().data[0].id'), desc: 'query: search, venueId, featured, upcoming=false (include past).' }),
      req('Event by id', 'GET', '/event/{{eventId}}'),
    ]),
    folder('Offers (app)', [
      req('Home banners', 'GET', '/offer'),
      req('Offer packages (Corporate / Group / Birthday)', 'GET', '/offer/packages'),
      req('Submit booking enquiry', 'POST', '/offer/enquiry', { body: { name: 'John Doe', guests: 12, date: '2026-12-31', contact: '9876543210', requirements: 'Birthday cake', offerType: 'Birthday', venueId: '{{venueId}}' } }),
    ]),
    folder('Wishlist (app)', [
      req('List wishlist', 'GET', '/wishlist', { desc: 'Returns { venues: [], events: [] }. Optional ?type=venue|event.' }),
      req('Toggle venue', 'POST', '/wishlist/toggle', { body: { type: 'venue', id: '{{venueId}}' } }),
      req('Toggle event', 'POST', '/wishlist/toggle', { body: { type: 'event', id: '{{eventId}}' } }),
      req('Remove', 'DELETE', '/wishlist/venue/{{venueId}}'),
    ]),
    folder('Subscription & Payment (app)', [
      req('Get all plans', 'GET', '/subscription', { test: setVar('planId', 'pm.response.json().data && pm.response.json().data[0] && pm.response.json().data[0].id') }),
      req('Create order', 'POST', '/payment/create-order', { body: { subscriptionId: '{{planId}}' }, test: setVar('paymentId', 'pm.response.json().data && pm.response.json().data.paymentId'), desc: 'Payments are simulated (PAYMENT_PROVIDER=stub) until a gateway is integrated.' }),
      req('Verify payment (activates plan)', 'POST', '/payment/verify', { body: { paymentId: '{{paymentId}}', razorpayOrderId: 'order_stub', razorpayPaymentId: 'pay_stub', razorpaySignature: '' } }),
      req('Payment history', 'GET', '/payment/history'),
    ]),
    folder('Social feed (app)', [
      req('Create post', 'POST', '/social-feed', {
        body: { description: 'Great night out!', captionHighlight: 'Saturday Night', media: [{ type: 'image', url: 'https://example.com/post1.jpg' }], venueId: '{{venueId}}' },
        test: setVar('postId', 'pm.response.json().data && pm.response.json().data.id'),
        desc: 'Upload media first via Upload > Upload media, then pass the returned url in `media`.',
      }),
      req('Feed', 'GET', '/social-feed?page=1&limit=10', { test: setVar('postId', 'pm.collectionVariables.get(\'postId\') || (pm.response.json().data && pm.response.json().data[0] && pm.response.json().data[0].id)') }),
      req('My posts', 'GET', '/social-feed/my-posts'),
      req('Posts of a user', 'GET', '/social-feed/user/{{targetUserId}}'),
      req('Post by id', 'GET', '/social-feed/{{postId}}'),
      req('Toggle like', 'POST', '/social-feed/{{postId}}/like'),
      req('Likes list', 'GET', '/social-feed/{{postId}}/likes'),
      req('Add comment', 'POST', '/social-feed/{{postId}}/comment', { body: { description: 'Looks amazing!' }, test: setVar('commentId', 'pm.response.json().data && pm.response.json().data.id') }),
      req('Reply to comment', 'POST', '/social-feed/{{postId}}/comment', { body: { description: 'Thanks!', parentId: '{{commentId}}' } }),
      req('Comments list (nested replies)', 'GET', '/social-feed/{{postId}}/comments'),
      req('Toggle comment like', 'POST', '/social-feed/comment/{{commentId}}/like'),
      req('Delete comment', 'DELETE', '/social-feed/comment/{{commentId}}'),
      req('Delete post', 'DELETE', '/social-feed/{{postId}}'),
    ]),
    folder('Notifications (app)', [
      req('List notifications', 'GET', '/notification', { test: setVar('notificationId', 'pm.response.json().data && pm.response.json().data[0] && pm.response.json().data[0].id') }),
      req('Unread count', 'GET', '/notification/unread-count'),
      req('Mark read', 'PUT', '/notification/{{notificationId}}/read'),
      req('Mark all read', 'PUT', '/notification/read-all'),
      req('Delete', 'DELETE', '/notification/{{notificationId}}'),
    ]),
    folder('Upload', [
      req('Upload image (admin token header or user bearer)', 'POST', '/upload/image', { auth: 'admin', form: fileForm, desc: 'multipart/form-data, field `file`. Returns absolute `url`. Switch the auth header to `Authorization: Bearer {{userToken}}` to upload as a member.' }),
      req('Upload logo', 'POST', '/upload/logo', { auth: 'admin', form: fileForm }),
      req('Upload media (image or video)', 'POST', '/upload/media', { auth: 'admin', form: fileForm, desc: 'Images up to 15MB, video up to MAX_UPLOAD_MB (100). Stored in Cloudflare R2 (falls back to local disk when R2 is unreachable).' }),
    ]),

    folder('Danger zone', [
      req('Delete my account (irreversible)', 'DELETE', '/user/profile', { desc: 'Deletes the logged-in member and detaches their posts.' }),
    ]),

    // ----------------------------------------------------------------- admin
    folder('Admin', [
      folder('Auth', [
        req('Admin login', 'POST', '/auth/admin/login', { auth: 'none', body: { email: 'admin@infinight.com', password: 'Admin@123' }, test: `${status(200)}\n${setVar('adminToken', 'pm.response.json().token')}` }),
      ]),
      folder('Dashboard', [req('Stats', 'GET', '/admin/stats', { auth: 'admin' })]),
      folder('Users', [
        req('List users', 'GET', '/user?page=1&limit=10&search=&status=', { auth: 'admin', test: setVar('targetUserId', 'pm.response.json().data && pm.response.json().data[0] && pm.response.json().data[0].id') }),
        req('User details', 'GET', '/user/{{targetUserId}}', { auth: 'admin' }),
        req('Block / unblock', 'PUT', '/user/{{targetUserId}}/status', { auth: 'admin', body: { status: 'blocked' } }),
        req('Delete user', 'DELETE', '/user/{{targetUserId}}', { auth: 'admin' }),
      ]),
      folder('Venues', [
        req('List venues', 'GET', '/venue/admin/list?page=1&limit=10', { auth: 'admin', test: setVar('venueId', 'pm.response.json().data && pm.response.json().data[0] && pm.response.json().data[0].id') }),
        req('Create venue', 'POST', '/venue', {
          auth: 'admin',
          body: {
            name: 'Skyline Lounge', tagline: '2026 · Rooftop / Cocktails', location: 'SG Highway', address: 'SG Highway, Ahmedabad', latitude: 23.0225, longitude: 72.5714, description: 'Rooftop lounge with live DJ',
            imageUrls: ['https://example.com/img1.jpg'], videoUrl: '', categories: ['All', 'Rooftop'], amenities: ['Parking', 'AC'], offers: ['2+1 on cocktails'], menuUrls: [],
            menus: [{ title: 'Cocktails & Bar', chipTitle: 'Cocktails', image: 'https://example.com/menu1.png', tag: 'BEVERAGES', description: 'Signature cocktails', priceRange: '₹595 - ₹695' }],
            rating: 4.4, reviewsCount: 120, goingCount: 300, priceForTwo: 3000, venueType: 'Night Club', music: 'House', timing: '8 PM - 2 AM', ageLimit: '21+', statusLabel: 'OPEN NOW', slotsLeft: 8, isFeatured: false, isActive: true, sortOrder: 10,
          },
          test: setVar('venueId', 'pm.response.json().data && pm.response.json().data.id'),
        }),
        req('Update venue', 'PUT', '/venue/{{venueId}}', { auth: 'admin', body: { name: 'Skyline Lounge (Updated)' } }),
        req('Set featured', 'PUT', '/venue/{{venueId}}/feature', { auth: 'admin', body: { isFeatured: true } }),
        req('Delete venue', 'DELETE', '/venue/{{venueId}}', { auth: 'admin' }),
      ]),
      folder('Events', [
        req('List events', 'GET', '/event/admin/list?page=1&limit=10', { auth: 'admin', test: setVar('eventId', 'pm.response.json().data && pm.response.json().data[0] && pm.response.json().data[0].id') }),
        req('Create event', 'POST', '/event', {
          auth: 'admin',
          body: { name: 'New Year Bash', organizer: 'Infinight Presents', venue: '{{venueId}}', description: 'Countdown party', eventType: 'Club Night', startsAt: '2026-12-31T20:00:00+05:30', endsAt: '2027-01-01T02:00:00+05:30', price: 1500, priceLabel: '₹1,500 onwards', interestedCount: 0, imageUrls: ['https://example.com/ev1.jpg'], videoUrls: [], amenities: ['Parking'], offers: ['Early bird discount'], isFeatured: false, isActive: true },
          desc: 'If `venue` is set, venueName/location/address/lat/lng are copied from the venue unless provided.',
          test: setVar('eventId', 'pm.response.json().data && pm.response.json().data.id'),
        }),
        req('Update event', 'PUT', '/event/{{eventId}}', { auth: 'admin', body: { name: 'New Year Bash 2027' } }),
        req('Set featured', 'PUT', '/event/{{eventId}}/feature', { auth: 'admin', body: { isFeatured: true } }),
        req('Delete event', 'DELETE', '/event/{{eventId}}', { auth: 'admin' }),
      ]),
      folder('Offers & packages', [
        req('List banners', 'GET', '/offer/admin/list', { auth: 'admin', test: setVar('offerId', 'pm.response.json().data && pm.response.json().data[0] && pm.response.json().data[0].id') }),
        req('Create banner', 'POST', '/offer', { auth: 'admin', body: { title: 'Friday Special', subtitle: '2+1 on cocktails', code: 'FRI21', venueLabel: 'All venues', dateLabel: 'EVERY FRI', image: 'https://example.com/b.jpg', tag: 'HOT', sortOrder: 10, isActive: true }, test: setVar('offerId', 'pm.response.json().data && pm.response.json().data.id') }),
        req('Update banner', 'PUT', '/offer/{{offerId}}', { auth: 'admin', body: { title: 'Friday Special (updated)' } }),
        req('Delete banner', 'DELETE', '/offer/{{offerId}}', { auth: 'admin' }),
        req('List packages', 'GET', '/offer/packages/admin/list', { auth: 'admin' }),
        req('Create package', 'POST', '/offer/packages', { auth: 'admin', body: { tabTitle: 'Wedding', cardTitle: 'Wedding receptions', cardSubtitle: 'Private hall for 100+ guests', image: 'https://example.com/p.jpg', sortOrder: 10 }, test: setVar('packageId', 'pm.response.json().data && pm.response.json().data.id') }),
        req('Update package', 'PUT', '/offer/packages/{{packageId}}', { auth: 'admin', body: { cardTitle: 'Wedding receptions & more' } }),
        req('Delete package', 'DELETE', '/offer/packages/{{packageId}}', { auth: 'admin' }),
      ]),
      folder('Enquiries', [
        req('List enquiries', 'GET', '/offer/enquiry/admin/list?status=', { auth: 'admin', test: setVar('enquiryId', 'pm.response.json().data && pm.response.json().data[0] && pm.response.json().data[0].id') }),
        req('Update status', 'PUT', '/offer/enquiry/{{enquiryId}}/status', { auth: 'admin', body: { status: 'contacted' } }),
      ]),
      folder('Subscriptions & payments', [
        req('List plans', 'GET', '/subscription', { auth: 'admin', test: setVar('planId', 'pm.response.json().data && pm.response.json().data[0] && pm.response.json().data[0].id') }),
        req('Create plan', 'POST', '/subscription', { auth: 'admin', body: { name: 'Platinum', amount: 9999, duration: 'month', durationDays: 30, blurb: 'Top tier', tone: 'platinum', popular: false, perks: ['Everything in Diamond'], sortOrder: 4, isActive: true } }),
        req('Update plan (price)', 'PUT', '/subscription/{{planId}}', { auth: 'admin', body: { amount: 599 } }),
        req('Delete plan', 'DELETE', '/subscription/{{planId}}', { auth: 'admin' }),
        req('List payments', 'GET', '/payment/admin/list?page=1&limit=10', { auth: 'admin' }),
        req('Grant plan to user (support)', 'POST', '/payment/admin/grant', { auth: 'admin', body: { userId: '{{targetUserId}}', planId: '{{planId}}' } }),
      ]),
      folder('Social feed moderation', [
        req('Feed (admin)', 'GET', '/social-feed?page=1&limit=10', { auth: 'admin', test: setVar('postId', 'pm.response.json().data && pm.response.json().data[0] && pm.response.json().data[0].id') }),
        req('Likes of a post', 'GET', '/social-feed/{{postId}}/likes', { auth: 'admin' }),
        req('Comments of a post', 'GET', '/social-feed/{{postId}}/comments', { auth: 'admin' }),
        req('Delete post', 'DELETE', '/social-feed/{{postId}}', { auth: 'admin' }),
        req('Delete comment', 'DELETE', '/social-feed/comment/{{commentId}}', { auth: 'admin' }),
      ]),
      folder('Notifications & content', [
        req('Broadcast notification', 'POST', '/notification/broadcast', { auth: 'admin', body: { title: 'New venue added', message: 'Check out Skyline Lounge this weekend.' }, desc: 'Omit `userIds` to send to every active member.' }),
        req('Broadcast history', 'GET', '/notification/admin/list', { auth: 'admin' }),
        req('Update app setting', 'PUT', '/app/settings/tickerMessages', { auth: 'admin', body: { value: ['DJ Kyra @ Juliet tonight', 'Happy hours till midnight'] }, desc: 'Keys: tickerMessages, venueCategories, interests, benefits, planBenefits.' }),
      ]),
    ], 'Requires the `x-auth-token` header (collection variable adminToken). Run "Admin > Auth > Admin login" first.'),
  ],
};

const environment = {
  id: 'infinight-local', name: 'Infinight - Local', _postman_variable_scope: 'environment',
  values: [
    { key: 'baseUrl', value: 'http://localhost:3005/api', enabled: true },
    { key: 'countryCode', value: '+91', enabled: true },
    { key: 'phone', value: '9876543210', enabled: true },
  ],
};

fs.writeFileSync(path.join(root, 'Infinight.postman_collection.json'), json(collection));
fs.writeFileSync(path.join(root, 'Infinight.postman_environment.json'), json(environment));
const count = (items) => items.reduce((n, i) => n + (i.item ? count(i.item) : 1), 0);
console.log(`Wrote Infinight.postman_collection.json (${count(collection.item)} requests)`);

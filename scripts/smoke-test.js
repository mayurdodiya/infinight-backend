/**
 * End-to-end smoke test against a running API.   BASE_URL=http://localhost:3005/api npm run test:smoke
 * Walks the real flows: admin login -> CRUD -> user register/login (OTP) -> app reads -> social -> subscription.
 */
const BASE = process.env.BASE_URL || 'http://localhost:3005/api';
let pass = 0; let fail = 0;
const ok = (c, name, extra = '') => { if (c) { pass += 1; console.log(`  ✓ ${name}`); } else { fail += 1; console.log(`  ✗ ${name} ${extra}`); } };

async function call(method, url, { token, body, admin, form } = {}) {
  const headers = {};
  if (token) headers[admin ? 'x-auth-token' : 'Authorization'] = admin ? token : `Bearer ${token}`;
  let payload;
  if (form) payload = form; else if (body) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const r = await fetch(BASE + url, { method, headers, body: payload });
  let json = {}; try { json = await r.json(); } catch (_) { /* empty */ }
  return { status: r.status, json };
}

(async () => {
  const phone = `98${Date.now().toString().slice(-8)}`;
  console.log(`Smoke test -> ${BASE}  (test phone ${phone})`);

  console.log('\n[health]');
  let r = await call('GET', '/health'); ok(r.status === 200, 'GET /health');
  r = await call('GET', '/app/config'); ok(r.json.data?.tickerMessages?.length > 0, 'GET /app/config has ticker');

  console.log('\n[admin auth]');
  r = await call('POST', '/auth/admin/login', { body: { email: 'admin@infinight.com', password: 'wrong' } }); ok(r.status === 401, 'wrong password -> 401');
  r = await call('POST', '/auth/admin/login', { body: { email: process.env.ADMIN_EMAIL || 'admin@infinight.com', password: process.env.ADMIN_PASSWORD || 'Admin@123' } });
  ok(r.status === 200 && r.json.token, 'admin login returns token');
  const A = r.json.token;
  r = await call('GET', '/venue/admin/list'); ok(r.status === 401, 'admin route without token -> 401');

  console.log('\n[admin venue/event CRUD]');
  r = await call('POST', '/venue', { token: A, admin: true, body: { name: 'Smoke Lounge', address: 'Test St', latitude: 12.97, longitude: 77.59, description: 'x', imageUrls: ['https://example.com/a.jpg'], categories: ['Rooftop'], priceForTwo: 2500, rating: 4.1 } });
  ok(r.status === 201 && r.json.data?.id, 'create venue'); const venueId = r.json.data?.id;
  r = await call('PUT', `/venue/${venueId}`, { token: A, admin: true, body: { name: 'Smoke Lounge 2' } }); ok(r.json.data?.name === 'Smoke Lounge 2', 'update venue');
  r = await call('PUT', `/venue/${venueId}/feature`, { token: A, admin: true, body: { isFeatured: true } }); ok(r.json.data?.isFeatured === true, 'feature venue');
  r = await call('GET', '/venue/admin/list?page=1&limit=5', { token: A, admin: true }); ok(Array.isArray(r.json.data) && typeof r.json.total === 'number', 'admin venue list shape');
  r = await call('POST', '/event', { token: A, admin: true, body: { name: 'Smoke Event', venue: venueId, startsAt: new Date(Date.now() + 5 * 86400000).toISOString(), price: 999, imageUrls: [] } });
  ok(r.status === 201 && r.json.data?.dateLabel, 'create event (dateLabel derived)'); const eventId = r.json.data?.id;
  r = await call('POST', '/upload/image', { token: A, admin: true, form: (() => { const f = new FormData(); f.append('file', new Blob([Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')], { type: 'image/gif' }), 't.gif'); return f; })() });
  ok(r.status === 201 && /^https?:\/\//.test(r.json.url || ''), 'admin upload image -> absolute url', JSON.stringify(r.json));

  console.log('\n[user register + OTP login]');
  r = await call('POST', '/auth/send-otp', { body: { countryCode: '+91', phone } }); ok(r.status === 404 && r.json.code === 'USER_NOT_FOUND', 'login before register -> 404');
  r = await call('POST', '/auth/register', { body: { countryCode: '+91', phone, name: 'Smoke Tester', email: `smoke${phone}@example.com`, dob: '1995-05-05' } }); ok(r.status === 201, 'register sends OTP', JSON.stringify(r.json));
  r = await call('POST', '/auth/verify-otp', { body: { countryCode: '+91', phone, otp: '12' } }); ok(r.status === 400, 'short OTP rejected');
  r = await call('POST', '/auth/verify-otp', { body: { countryCode: '+91', phone, otp: '4821' } }); ok(r.status === 200 && r.json.token && r.json.isNewUser === true, 'verify-otp accepts any 4-digit OTP');
  const U = r.json.token; const userId = r.json.user?.id;
  r = await call('POST', '/auth/register', { body: { countryCode: '+91', phone, name: 'Dup', email: 'dup@example.com', dob: '1990-01-01' } }); ok(r.status === 409, 'register duplicate -> 409');
  r = await call('POST', '/auth/send-otp', { body: { countryCode: '+91', phone } }); ok(r.status === 200, 'login send-otp');
  r = await call('POST', '/auth/verify-otp', { body: { countryCode: '+91', phone, otp: '0000' } }); ok(r.status === 200 && r.json.isNewUser === false, 'login verify-otp');
  r = await call('GET', '/user/profile', { token: U }); ok(r.json.data?.name === 'Smoke Tester' && r.json.data?.username, 'GET /user/profile');
  r = await call('PUT', '/user/profile', { token: U, body: { occupation: 'Engineer', companyName: 'Acme', designation: 'Mgr', annualIncome: '10L', interests: ['Techno'], bio: 'hi' } });
  ok(r.json.data?.occupation === 'Engineer' && r.json.data?.interests?.[0] === 'Techno', 'PUT /user/profile');
  r = await call('GET', '/user/profile', { token: A, admin: true }); ok(r.status === 403, 'admin token cannot use user-only route');

  console.log('\n[app reads]');
  r = await call('GET', '/venue?limit=50&lat=12.97&lng=77.6', { token: U }); ok(r.json.data?.length >= 1 && 'distance' in r.json.data[0] && 'image' in r.json.data[0], 'GET /venue (user) with distance/image');
  r = await call('GET', '/venue/featured', { token: U }); ok(Array.isArray(r.json.data), 'GET /venue/featured');
  r = await call('GET', `/venue/${venueId}`, { token: U }); ok(r.json.data?.id === venueId && Array.isArray(r.json.data.events), 'GET /venue/:id with events');
  r = await call('GET', '/event?limit=20', { token: U }); ok(r.json.data?.some((e) => e.id === eventId), 'GET /event includes new event');
  r = await call('GET', '/offer', { token: U }); ok(Array.isArray(r.json.data), 'GET /offer');
  r = await call('GET', '/offer/packages', { token: U }); ok(Array.isArray(r.json.data), 'GET /offer/packages');
  r = await call('POST', '/offer/enquiry', { token: U, body: { name: 'Smoke', guests: 10, date: '2026-12-31', contact: '9999999999', requirements: 'cake', venueId, offerType: 'Birthday' } }); ok(r.status === 201, 'POST /offer/enquiry');

  console.log('\n[wishlist]');
  r = await call('POST', '/wishlist/toggle', { token: U, body: { type: 'venue', id: venueId } }); ok(r.json.wishlisted === true, 'wishlist add venue');
  r = await call('POST', '/wishlist/toggle', { token: U, body: { type: 'event', id: eventId } }); ok(r.json.wishlisted === true, 'wishlist add event');
  r = await call('GET', '/wishlist', { token: U }); ok(r.json.venues?.length === 1 && r.json.events?.length === 1, 'GET /wishlist');
  r = await call('POST', '/wishlist/toggle', { token: U, body: { type: 'venue', id: venueId } }); ok(r.json.wishlisted === false, 'wishlist remove');

  console.log('\n[social]');
  r = await call('POST', '/social-feed', { token: U, body: { description: 'Great night!', captionHighlight: 'Smoke', imageUrls: ['https://example.com/p.jpg'], venueId } }); ok(r.status === 201, 'create post');
  const postId = r.json.data?.id;
  r = await call('POST', `/social-feed/${postId}/like`, { token: U }); ok(r.json.liked === true && r.json.likesCount === 1, 'like');
  r = await call('POST', `/social-feed/${postId}/comment`, { token: U, body: { description: 'Looks amazing!' } }); ok(r.status === 201, 'comment');
  const cId = r.json.data?.id;
  r = await call('POST', `/social-feed/${postId}/comment`, { token: U, body: { description: 'reply', parentId: cId } }); ok(r.status === 201, 'reply');
  r = await call('GET', `/social-feed/${postId}/comments`, { token: U }); ok(r.json.data?.[0]?.replies?.length === 1 && r.json.total === 2, 'comments nested');
  r = await call('GET', '/social-feed?page=1&limit=5', { token: U }); ok(r.json.data?.[0]?.likedByMe !== undefined && r.json.total >= 1, 'feed (user)');
  r = await call('GET', '/social-feed?page=1&limit=5', { token: A, admin: true }); ok(r.status === 200 && r.json.data?.length >= 1, 'feed (admin token)');
  r = await call('GET', `/social-feed/${postId}/likes`, { token: A, admin: true }); ok(r.json.data?.length === 1, 'likes list (admin)');
  r = await call('GET', '/social-feed/my-posts', { token: U }); ok(r.json.data?.length === 1, 'my-posts');
  r = await call('GET', `/user/${userId}/profile`, { token: U }); ok(r.json.data?.posts?.length === 1, 'public profile has posts grid');

  console.log('\n[subscription + payment]');
  r = await call('GET', '/subscription', { token: U }); ok(r.json.data?.length >= 1, 'GET /subscription');
  const plan = r.json.data?.[0];
  r = await call('PUT', `/subscription/${plan.id}`, { token: A, admin: true, body: { amount: 1099 } }); ok(r.json.data?.amount === 1099, 'admin updates plan price');
  r = await call('PUT', `/subscription/${plan.id}`, { token: U, body: { amount: 1 } }); ok(r.status === 403, 'user cannot update plan');
  r = await call('POST', '/payment/create-order', { token: U, body: { subscriptionId: plan.id } }); ok(r.status === 201 && r.json.data?.paymentId, 'create order');
  const paymentId = r.json.data?.paymentId;
  r = await call('POST', '/payment/verify', { token: U, body: { paymentId, razorpayOrderId: 'o', razorpayPaymentId: 'p', razorpaySignature: '' } }); ok(r.json.data?.subscription?.status === 'active', 'verify activates subscription');
  r = await call('GET', '/user/my-subscriptions', { token: U }); ok(r.json.active?.planName === plan.name, 'my-subscriptions shows active');
  r = await call('GET', '/user/profile', { token: U }); ok(r.json.data?.tier === plan.name, 'profile tier reflects plan');
  r = await call('PUT', `/subscription/${plan.id}`, { token: A, admin: true, body: { amount: plan.amount } });

  console.log('\n[notifications]');
  r = await call('POST', '/notification/broadcast', { token: A, admin: true, body: { title: 'Smoke broadcast', message: 'hello' } }); ok(r.status === 201 && r.json.recipients >= 1, 'admin broadcast');
  r = await call('GET', '/notification', { token: U }); ok(r.json.data?.length >= 1 && r.json.unreadCount >= 1, 'user sees notifications');
  r = await call('PUT', `/notification/${r.json.data[0].id}/read`, { token: U }); ok(r.json.data?.isRead === true, 'mark read');
  r = await call('PUT', '/notification/read-all', { token: U }); ok(r.json.success, 'read all');

  console.log('\n[admin lists]');
  r = await call('GET', '/user?page=1&limit=5', { token: A, admin: true }); ok(r.json.data?.length >= 1 && typeof r.json.total === 'number', 'admin user list');
  r = await call('PUT', `/user/${userId}/status`, { token: A, admin: true, body: { status: 'blocked' } }); ok(r.json.data?.status === 'blocked', 'block user');
  r = await call('GET', '/user/profile', { token: U }); ok(r.status === 403 && r.json.code === 'ACCOUNT_BLOCKED', 'blocked user is rejected');
  r = await call('PUT', `/user/${userId}/status`, { token: A, admin: true, body: { status: 'active' } }); ok(r.json.data?.status === 'active', 'unblock user');
  r = await call('GET', '/admin/stats', { token: A, admin: true }); ok(r.json.data?.totals?.users >= 1, 'admin stats');
  r = await call('GET', '/payment/admin/list', { token: A, admin: true }); ok(r.json.data?.length >= 1, 'admin payments');

  console.log('\n[cleanup]');
  r = await call('DELETE', `/social-feed/${postId}`, { token: A, admin: true }); ok(r.json.success, 'admin deletes post');
  r = await call('DELETE', `/event/${eventId}`, { token: A, admin: true }); ok(r.json.success, 'delete event');
  r = await call('DELETE', `/venue/${venueId}`, { token: A, admin: true }); ok(r.json.success, 'delete venue');
  r = await call('DELETE', `/user/${userId}`, { token: A, admin: true }); ok(r.json.success, 'delete test user');
  r = await call('GET', '/nope', { token: A, admin: true }); ok(r.status === 404, 'unknown route -> 404 json');

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

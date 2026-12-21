# Infinight Backend

Node.js + Express API that powers **both** the Flutter app (`../infinight-flutter-apk`) and the React admin panel (`../infinight-admin-panel`). Anything an admin changes (venues, events, offers, plans, content, moderation) is served to the app from the same database.

## Stack
- Express 5, **Mongoose / MongoDB Atlas** (see note below), JWT auth, bcrypt (admin password)
- Cloudflare R2 (S3 API) for uploads, with automatic local-disk fallback (`./uploads`)
- Seed script, smoke test, Postman collection

> **ORM note:** the request mentioned Sequelize, but Sequelize only supports SQL databases (MySQL/Postgres/SQLite/MSSQL). The database supplied is MongoDB, so the equivalent ODM, **Mongoose**, is used.

## Run
```bash
cp .env.example .env     # already created with the supplied credentials
npm install
npm run seed             # demo venues/events/plans/offers/members/posts (uploads images to storage)
npm run dev              # http://localhost:3005/api
npm run test:smoke       # 64 end-to-end checks against the running API
```
Default admin (auto-created on boot): `admin@infinight.com` / `Admin@123` — change in `.env`.

## Required actions on your side
1. **MongoDB Atlas network access** — Atlas rejected the connection from the dev machine's IP. In Atlas → *Network Access* add your IP (or `0.0.0.0/0` for testing/hosting).
2. **R2 credentials** — the supplied `R2_ACCESS_KEY_ID` equals the account id and `R2_SECRET_ACCESS_KEY` is the endpoint URL, so R2 answers *Unauthorized*. Create an R2 API token (R2 → Manage API tokens) and put the real Access Key ID / Secret in `.env`. Until then uploads are stored in `./uploads` and served from `/uploads`. For public R2 URLs set `R2_PUBLIC_URL` (r2.dev or custom domain); otherwise files stream through `/media/<key>`.
3. Rotate the DB password and R2 keys that were pasted in chat.

## Auth
| Who | Header |
|---|---|
| Mobile app user | `Authorization: Bearer <token>` (from `POST /auth/verify-otp`) |
| Admin panel | `x-auth-token: <token>` (from `POST /auth/admin/login`) |

**OTP:** no SMS provider yet. With `OTP_BYPASS=true` any 4-digit OTP is accepted; `send-otp` also echoes the dev OTP outside production. To integrate a provider later, send `code` in `issueOtp()` (`src/controllers/auth.controller.js`, marked TODO) and set `OTP_BYPASS=false`.

Flow: `register` (creates pending account + OTP) → `verify-otp` → token. Login: `send-otp` (404 `USER_NOT_FOUND` if unknown) → `verify-otp`.

## Modules
Auth · Users/Profiles/Follow · Venues (menus, media, categories) · Events · Offers (home banners, venue packages, booking enquiries) · Subscription plans & simulated payments · Social feed (posts, likes, comments + replies) · Wishlist · Notifications (+ admin broadcast) · Uploads · App content (ticker, categories, interests, benefits) · Admin stats.

All routes are in `src/routes/index.js`; import **`Infinight.postman_collection.json`** (+ `Infinight.postman_environment.json`) into Postman for every endpoint with examples. Regenerate it with `node scripts/build-postman.js`.

## Config switches (`.env`)
- `SUBSCRIPTION_GATING=true` → venue/event lists require an active plan (403 `SUBSCRIPTION_REQUIRED`).
- `PAYMENT_PROVIDER=stub` → create-order/verify are simulated and activate the plan.
- `STORAGE_DRIVER=auto|r2|local`.
- `PUBLIC_BASE_URL` → force the host used in media URLs (otherwise taken from the request, so the Android emulator at `10.0.2.2` gets reachable URLs).

## Conventions
Lists: `{ success, data: [], total, page, limit, totalPages }`. Single: `{ success, data }`. Errors: `{ success:false, message, code }`. Documents carry `id` and `_id`.

## Connecting the clients
- Admin panel: `VITE_API_BASE_URL=http://localhost:3005/api`, `VITE_USE_MOCK=false`.
- Flutter: defaults to `http://10.0.2.2:3005/api` on Android emulator; for a real phone run `flutter run --dart-define=API_BASE_URL=http://<PC-LAN-IP>:3005/api`. Run `flutter pub get` first (added `http`, `shared_preferences`).

require('dotenv').config();

const bool = (v, d = false) => (v === undefined || v === '' ? d : ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase()));

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT) || 3005,
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || '').replace(/\/$/, ''),
  corsOrigins: (process.env.CORS_ORIGINS || '*').split(',').map((s) => s.trim()).filter(Boolean),
  mongoUri: process.env.MONGODB_URI,
  jwtSecret: process.env.JWT_SECRET || 'dev-secret',
  userTokenExpiresIn: process.env.USER_TOKEN_EXPIRES_IN || '60d',
  adminTokenExpiresIn: process.env.ADMIN_TOKEN_EXPIRES_IN || '7d',
  admin: {
    email: (process.env.ADMIN_EMAIL || 'admin@infinight.com').toLowerCase(),
    password: process.env.ADMIN_PASSWORD || 'Admin@123',
    name: process.env.ADMIN_NAME || 'Infinight Admin',
  },
  otp: {
    bypass: bool(process.env.OTP_BYPASS, true),
    length: Number(process.env.OTP_LENGTH) || 4,
    expiryMinutes: Number(process.env.OTP_EXPIRY_MINUTES) || 10,
    devCode: process.env.OTP_DEV_CODE || '0000',
  },
  storage: {
    driver: (process.env.STORAGE_DRIVER || 'auto').toLowerCase(),
    r2: {
      accountId: process.env.R2_ACCOUNT_ID,
      bucket: process.env.R2_BUCKET,
      accessKeyId: process.env.R2_ACCESS_KEY_ID,
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
      endpoint:
        process.env.R2_ENDPOINT ||
        (process.env.R2_ACCOUNT_ID ? `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : undefined),
      publicUrl: (process.env.R2_PUBLIC_URL || '').replace(/\/$/, ''),
    },
    maxUploadMb: Number(process.env.MAX_UPLOAD_MB) || 100,
  },
  subscriptionGating: bool(process.env.SUBSCRIPTION_GATING, false),
  paymentProvider: process.env.PAYMENT_PROVIDER || 'stub',
  seedAssetsDir: process.env.SEED_ASSETS_DIR || '../infinight-flutter-apk/assets',
};

if (!env.mongoUri) {
  console.error('MONGODB_URI is missing. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

module.exports = env;

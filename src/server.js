const env = require('./config/env');
const { connectDb } = require('./config/db');
const storage = require('./services/storage');
const { ensureAdmin } = require('./controllers/auth.controller');
const Venue = require('./models/Venue');

async function main() {
  await connectDb();
  const st = await storage.init();
  console.log(`[storage] driver=${st.active} (requested=${st.requested})${st.lastError ? ` reason: ${st.lastError}` : ''}`);
  await ensureAdmin();
  if (!(await Venue.estimatedDocumentCount())) console.log('[hint] Database is empty. Run `npm run seed` to load demo venues, events, plans and posts.');

  const app = require('./app');
  const server = app.listen(env.port, () => console.log(`[server] Infinight API listening on http://localhost:${env.port}/api (${env.nodeEnv})`));
  const shutdown = () => server.close(() => process.exit(0));
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

process.on('unhandledRejection', (e) => console.error('[unhandledRejection]', e));
main().catch((e) => { console.error('[fatal] failed to start:', e.message); process.exit(1); });

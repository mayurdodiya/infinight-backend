/**
 * Starts a throw-away in-memory MongoDB and prints its URI. Used only for local testing when Atlas is unreachable:
 *   node scripts/dev-memory-db.js            (keeps running; copy the URI into MONGODB_URI for a shell)
 */
const { MongoMemoryServer } = require('mongodb-memory-server');
(async () => {
  const m = await MongoMemoryServer.create({ instance: { port: 27555 } });
  console.log(`MEMORY_DB_URI=${m.getUri()}infinight`);
  process.on('SIGINT', async () => { await m.stop(); process.exit(0); });
})();

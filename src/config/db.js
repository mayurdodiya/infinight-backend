const mongoose = require('mongoose');
const env = require('./env');

mongoose.set('strictQuery', true);

// Every document gets an `id` string next to `_id` (the admin panel reads `row.id || row._id`).
mongoose.plugin((schema) => {
  schema.set('toJSON', {
    virtuals: true,
    versionKey: false,
    transform: (_doc, ret) => {
      if (ret._id !== undefined) ret.id = String(ret._id);
      delete ret.__v;
      return ret;
    },
  });
  schema.set('toObject', { virtuals: true });
});

async function connectDb() {
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 20000 });
  console.log(`[db] connected to MongoDB (${mongoose.connection.name})`);
}

module.exports = { connectDb, mongoose };

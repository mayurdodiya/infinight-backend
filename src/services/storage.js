const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { S3Client, PutObjectCommand, GetObjectCommand, ListObjectsV2Command, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const env = require('../config/env');

const UPLOAD_DIR = path.resolve(__dirname, '../../uploads');
const r2cfg = env.storage.r2;

let s3 = null;
let active = 'local'; // resolved at init()
let lastError = null;

function buildClient() {
  return new S3Client({
    region: 'auto',
    endpoint: r2cfg.endpoint,
    credentials: { accessKeyId: r2cfg.accessKeyId, secretAccessKey: r2cfg.secretAccessKey },
    forcePathStyle: true,
  });
}

/** Decide between R2 and local disk by probing the bucket once at boot. */
async function init() {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const wantR2 = env.storage.driver === 'r2' || env.storage.driver === 'auto';
  const haveCreds = r2cfg.bucket && r2cfg.accessKeyId && r2cfg.secretAccessKey && r2cfg.endpoint;
  if (!wantR2) { active = 'local'; return status(); }
  if (!haveCreds) {
    lastError = 'R2 credentials missing';
  } else {
    try {
      s3 = buildClient();
      await s3.send(new ListObjectsV2Command({ Bucket: r2cfg.bucket, MaxKeys: 1 }));
      active = 'r2';
      lastError = null;
    } catch (e) {
      lastError = `${e.name || 'Error'}: ${e.message}`;
      s3 = null;
    }
  }
  if (active !== 'r2') {
    if (env.storage.driver === 'r2') console.error(`[storage] R2 requested but unusable -> ${lastError}`);
    else console.warn(`[storage] R2 unavailable (${lastError}). Falling back to local disk ./uploads`);
  }
  return status();
}

function status() {
  return { active, requested: env.storage.driver, bucket: r2cfg.bucket, lastError };
}

const safeName = (n = 'file') => n.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(-60) || 'file';

/** Stores a buffer and returns { url, key, driver }. `url` is relative for local/proxied files. */
async function save({ buffer, mimetype, originalname, folder = 'misc', key }) {
  const finalKey = key || `${folder}/${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${safeName(originalname)}`;
  if (active === 'r2') {
    try {
      await s3.send(new PutObjectCommand({ Bucket: r2cfg.bucket, Key: finalKey, Body: buffer, ContentType: mimetype || 'application/octet-stream' }));
      const url = r2cfg.publicUrl ? `${r2cfg.publicUrl}/${finalKey}` : `/media/${finalKey}`;
      return { url, key: finalKey, driver: 'r2' };
    } catch (e) {
      if (env.storage.driver === 'r2') throw e;
      console.warn(`[storage] R2 upload failed (${e.message}); stored locally instead`);
    }
  }
  const target = path.join(UPLOAD_DIR, finalKey);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, buffer);
  return { url: `/uploads/${finalKey}`, key: finalKey, driver: 'local' };
}

async function stream(key) {
  if (!s3) return null;
  const out = await s3.send(new GetObjectCommand({ Bucket: r2cfg.bucket, Key: key }));
  return out;
}

async function remove(url = '') {
  try {
    if (url.startsWith('/uploads/')) {
      const p = path.join(UPLOAD_DIR, url.replace('/uploads/', ''));
      if (p.startsWith(UPLOAD_DIR) && fs.existsSync(p)) fs.unlinkSync(p);
    } else if (s3 && url.startsWith('/media/')) {
      await s3.send(new DeleteObjectCommand({ Bucket: r2cfg.bucket, Key: url.replace('/media/', '') }));
    }
  } catch (e) { console.warn('[storage] delete failed', e.message); }
}

module.exports = { init, save, stream, remove, status, UPLOAD_DIR };

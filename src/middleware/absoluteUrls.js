const env = require('../config/env');

const PREFIXES = ['/uploads/', '/media/'];

// Hosts that can never be reached by a phone / another machine.
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/i;
const ABSOLUTE_MEDIA = /^https?:\/\/([^/\s:]+)(?::\d+)?(\/(?:uploads|media)\/\S+)$/i;

function walk(v, base) {
  if (typeof v === 'string') return PREFIXES.some((p) => v.startsWith(p)) ? base + v : v;
  if (Array.isArray(v)) return v.map((x) => walk(x, base));
  if (v && typeof v === 'object') {
    if (v instanceof Date || typeof v.toHexString === 'function') return v;
    const out = {};
    for (const k of Object.keys(v)) out[k] = walk(v[k], base);
    return out;
  }
  return v;
}

/**
 * Turns `http://localhost:3005/media/x.jpg` (or the current server's own origin) back into `/media/x.jpg`
 * before it reaches the database. Media is stored host-independent and made absolute again on every
 * response, so a post/venue saved while the API was reached through localhost / a tunnel never ends up
 * with a link that other devices cannot open. External URLs (e.g. a public r2.dev bucket) are untouched.
 */
function relativize(v, ownHosts) {
  if (typeof v === 'string') {
    const m = ABSOLUTE_MEDIA.exec(v);
    return m && (LOCAL_HOST.test(m[1]) || ownHosts.has(m[1].toLowerCase())) ? m[2] : v;
  }
  if (Array.isArray(v)) return v.map((x) => relativize(x, ownHosts));
  if (v && typeof v === 'object' && !(v instanceof Date) && typeof v.toHexString !== 'function' && !Buffer.isBuffer(v)) {
    const out = {};
    for (const k of Object.keys(v)) out[k] = relativize(v[k], ownHosts);
    return out;
  }
  return v;
}

function hostOf(url) {
  try { return new URL(url).hostname.toLowerCase(); } catch (_) { return null; }
}

/** Origin the client used to reach us: honours reverse proxies / dev tunnels that forward the original host. */
function requestBase(req) {
  if (env.publicBaseUrl) return env.publicBaseUrl.replace(/\/+$/, '');
  const fwdHost = String(req.get('x-forwarded-host') || '').split(',')[0].trim();
  const proto = String(req.get('x-forwarded-proto') || req.protocol).split(',')[0].trim();
  return `${proto}://${fwdHost || req.get('host')}`;
}

/** Makes media paths absolute in every JSON response, and host-independent in every request body. */
module.exports = (req, res, next) => {
  const base = requestBase(req);

  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body) && Object.keys(req.body).length) {
    const own = new Set([hostOf(base), String(req.hostname || '').toLowerCase()].filter(Boolean));
    req.body = relativize(req.body, own);
  }

  const original = res.json.bind(res);
  res.json = (body) => original(walk(JSON.parse(JSON.stringify(body)), base));
  next();
};

const env = require('../config/env');

const PREFIXES = ['/uploads/', '/media/'];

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

/** Rewrites relative media paths (/uploads/.., /media/..) in every JSON response to absolute URLs. */
module.exports = (req, res, next) => {
  const base = env.publicBaseUrl || `${req.protocol}://${req.get('host')}`;
  const original = res.json.bind(res);
  res.json = (body) => original(walk(JSON.parse(JSON.stringify(body)), base));
  next();
};

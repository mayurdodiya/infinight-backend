const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const env = require('./config/env');
const absoluteUrls = require('./middleware/absoluteUrls');
const { notFound, errorHandler } = require('./middleware/error');
const { UPLOAD_DIR } = require('./services/storage');
const uploads = require('./controllers/upload.controller');
const routes = require('./routes');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({
  origin: env.corsOrigins.includes('*') ? true : env.corsOrigins,
  allowedHeaders: ['Content-Type', 'Authorization', 'x-auth-token'],
  exposedHeaders: ['x-auth-token'],
}));
if (!env.isProd) app.use(morgan('dev'));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

// Static media (local storage driver) and R2 proxy
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d', fallthrough: true }));
app.get('/media/*key', uploads.serveMedia);

app.get('/', (_req, res) => res.json({ name: 'Infinight API', status: 'ok', docs: 'See README.md and the Postman collection', base: '/api' }));
app.use('/api', absoluteUrls, routes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;

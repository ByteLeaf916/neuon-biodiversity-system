const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const { readEnv } = require('./config/env');
const { createRoutes } = require('./routes');
const { notFound } = require('./middleware/notFound');
const { errorHandler } = require('./middleware/errorHandler');

function createApp(config = readEnv(), dependencies = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy || false);
  app.use(helmet());
  if (config.nodeEnv === 'production') {
    app.use((req, res, next) => {
      if (!req.secure) {
        return res.status(426).json({
          error: { code: 'HTTPS_REQUIRED', message: 'HTTPS is required' },
        });
      }
      return next();
    });
  }
  app.use(cors({ origin: config.corsOrigins }));
  app.use('/api', rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: config.rateLimit.apiLimit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: (req) => (req.method === 'GET' && req.path === '/health')
      || (req.method === 'POST' && req.path === '/login'),
    message: { error: { code: 'RATE_LIMITED', message: 'Too many requests' } },
  }));
  app.use(express.json({ limit: '100kb' }));
  app.use('/api', createRoutes({
    ...dependencies,
    authConfig: dependencies.authConfig || config.auth,
    mailConfig: dependencies.mailConfig || config.mail,
    aiConfig: dependencies.aiConfig || config.ai,
    imageStorageConfig: dependencies.imageStorageConfig || config.imageStorage,
  }));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };

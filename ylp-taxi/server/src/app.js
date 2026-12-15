import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { config } from './config.js';
import { identify, originGuard } from './auth.js';
import { HttpError } from './util.js';
import { publicRouter } from './routes/public.js';
import { customerRouter } from './routes/customer.js';
import { requireAccess } from './lock.js';
import { authRouter } from './routes/auth.js';
import { driverRouter } from './routes/driver.js';
import { adminRouter } from './routes/admin.js';

export function createApp() {
  const app = express();
  if (config.trustProxy) app.set('trust proxy', config.trustProxy === 'true' ? true : Number(config.trustProxy) || config.trustProxy);
  app.disable('x-powered-by');

  // Map tiles come from OpenStreetMap's tile server; everything else is this site.
  const tileHost = (() => { try { return new URL(config.tileUrl.replace('{s}', 'a')).origin.replace('://a.', '://*.'); } catch { return 'https://tile.openstreetmap.org'; } })();
  app.use(helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'img-src': ["'self'", 'data:', 'blob:', tileHost, 'https://*.tile.openstreetmap.org'],
        'style-src': ["'self'", "'unsafe-inline'"],
        'connect-src': ["'self'", 'ws:', 'wss:'],
        'script-src': ["'self'"],
        'upgrade-insecure-requests': config.isProd ? [] : null,
      },
    },
    crossOriginEmbedderPolicy: false,
    // OpenStreetMap's tile servers require a Referer; helmet's default (no-referrer) gets tiles blocked.
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  }));

  app.use(express.json({ limit: '20kb' }));
  app.use(identify);
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 600, standardHeaders: true, legacyHeaders: false }));
  app.use('/api', originGuard);

  app.use('/api', publicRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/customer', requireAccess, customerRouter);
  app.use('/api/driver', driverRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found.')));

  // The built web app (customer at /, driver at /driver, admin at /admin).
  const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'web', 'dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist, { index: false, maxAge: '1h', setHeaders: (res, p) => { if (p.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache'); } }));
    app.get(/^\/(?!api\/|socket\.io\/).*/, (_req, res) => { res.setHeader('Cache-Control', 'no-cache'); res.sendFile(path.join(dist, 'index.html')); });
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Bad request.' });
    if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large.' });
    console.error('[error]', err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });
  return app;
}

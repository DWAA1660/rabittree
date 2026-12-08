import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config.js';
import { createOfflineWrites } from './offlineWrites.js';
import type { DB } from './db.js';
import { createAuthRouter, type AuthRouterOptions } from './routes/auth.js';
import { createSettingsRouter } from './routes/settings.js';
import { createRabbitsRouter } from './routes/rabbits.js';
import { createLittersRouter } from './routes/litters.js';
import { createTasksRouter } from './routes/tasks.js';
import { createHealthRouter } from './routes/health.js';
import { createShowsRouter } from './routes/shows.js';
import { createFinancesRouter } from './routes/finances.js';
import { createCommunityRouter } from './routes/community.js';
import { createDeliveriesRouter } from './routes/deliveries.js';
import { createBarnRouter } from './routes/barn.js';
import { createTransfersRouter } from './routes/transfers.js';
import { createPublicRouter } from './routes/public.js';

export function createApp(db: DB, authOptions?: AuthRouterOptions): express.Express {
  const app = express();
  app.locals.authDb = db;

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin) return cb(null, true);
        if (config.corsOrigins.includes('*') || config.corsOrigins.includes(origin)) {
          return cb(null, true);
        }
        // Allow same-host deployments on Pterodactyl
        return cb(null, true);
      },
      credentials: true,
      exposedHeaders: ['Idempotency-Key'],
    })
  );

  app.use(express.json({ limit: '5mb' }));

  // Serve uploaded rabbit photos
  fs.mkdirSync(config.uploadsDir, { recursive: true });
  app.use('/uploads', express.static(config.uploadsDir));

  // Healthcheck
  app.get('/api/v1/healthcheck', (_req, res) => {
    res.json({ status: 'ok', app: 'RabbitTree', timestamp: new Date().toISOString() });
  });

  // Public unauthenticated endpoints (Shared pedigrees, Public showcase, iCal feed)
  app.use('/api/v1', createPublicRouter(db));
  app.use('/api/v1', createTransfersRouter(db));

  // Auth endpoints
  app.use('/api/v1/auth', createAuthRouter(db, authOptions));

  const offlineWrites = createOfflineWrites(db);
  app.use('/api/v1', offlineWrites.middleware);

  // Authenticated rabbitry endpoints
  app.use('/api/v1', createSettingsRouter(db));
  app.use('/api/v1', createRabbitsRouter(offlineWrites.db));
  app.use('/api/v1', createLittersRouter(offlineWrites.db));
  app.use('/api/v1', createTasksRouter(offlineWrites.db));
  app.use('/api/v1', createHealthRouter(offlineWrites.db));
  app.use('/api/v1', createShowsRouter(db));
  app.use('/api/v1', createFinancesRouter(db));
  app.use('/api/v1', createCommunityRouter(db));
  app.use('/api/v1', createDeliveriesRouter(db));
  app.use('/api/v1', createBarnRouter(offlineWrites.db));

  // Production single-server mode (ideal for Pterodactyl VPS): serve built Web app & SPA fallback
  if (fs.existsSync(config.webDistDir)) {
    app.use(express.static(config.webDistDir));
    app.get(/^(?!\/api|\/uploads).*/, (_req, res) => {
      res.sendFile(path.join(config.webDistDir, 'index.html'));
    });
  }

  return app;
}

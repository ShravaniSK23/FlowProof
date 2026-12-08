import cors from 'cors';
import express, { type Express, type Request, type Response } from 'express';
import helmet from 'helmet';
import type { HealthCheckResponse } from '@flowproof/shared';
import { checkDatabaseConnection } from './config/database';
import { errorHandler, notFoundHandler } from './middleware/error-handler';

export interface CreateAppOptions {
  corsOrigin?: string;
  checkDb?: () => Promise<boolean>;
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();
  const checkDb = options.checkDb ?? checkDatabaseConnection;
  const corsOrigin =
    options.corsOrigin ?? process.env.CORS_ORIGIN ?? 'http://localhost:3000';

  app.use(helmet());
  app.use(
    cors({
      origin: corsOrigin,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', async (_req: Request, res: Response, next) => {
    try {
      const dbConnected = await checkDb();
      const payload: HealthCheckResponse = {
        status: dbConnected ? 'ok' : 'degraded',
        service: 'flowproof-backend',
        timestamp: new Date().toISOString(),
        database: dbConnected ? 'connected' : 'disconnected',
      };
      res.status(dbConnected ? 200 : 503).json(payload);
    } catch (err) {
      next(err);
    }
  });

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

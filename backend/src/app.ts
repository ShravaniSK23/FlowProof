import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type Request, type Response } from 'express';
import helmet from 'helmet';
import type { HealthCheckResponse } from '@flowproof/shared';
import { checkDatabaseConnection } from './config/database';
import { errorHandler, notFoundHandler } from './middleware/error-handler';
import { analysisRouter } from './modules/analysis/analysis.routes';
import { authRouter } from './modules/auth/auth.routes';
import { datasetsRouter } from './modules/datasets/datasets.routes';
import { issuesRouter } from './modules/issues/issues.routes';
import { membershipsRouter } from './modules/memberships/memberships.routes';
import { projectsRouter } from './modules/projects/projects.routes';
import { reportsRouter } from './modules/reports/reports.routes';
import { rulesRouter } from './modules/rules/rules.routes';
import { simulationsRouter } from './modules/simulations/simulations.routes';
import { transactionsRouter } from './modules/transactions/transactions.routes';
import { usersRouter } from './modules/users/users.routes';
import { versionsRouter } from './modules/versions/versions.routes';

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
  app.use(cookieParser());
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

  app.use('/api/auth', authRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/projects', projectsRouter);
  app.use('/api/projects/:projectId/members', membershipsRouter);
  app.use('/api/projects/:projectId/datasets', datasetsRouter);
  app.use('/api/projects/:projectId/rules', rulesRouter);
  app.use('/api/projects/:projectId/analysis', analysisRouter);
  app.use('/api/projects/:projectId/simulations', simulationsRouter);
  app.use('/api/projects/:projectId/transactions', transactionsRouter);
  app.use('/api/projects/:projectId/issues', issuesRouter);
  app.use('/api/projects/:projectId/reports', reportsRouter);
  app.use('/api/projects/:projectId/versions', versionsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

import { Router, type Request, type Response } from 'express';
import { paginationQuerySchema, uuidParamSchema } from '@flowproof/shared';
import { authenticate } from '../../middleware/authenticate';
import { requireProjectPermission } from '../../middleware/authorize';
import { ValidationError } from '../../middleware/error-handler';
import {
  listCorrelatedTransactions,
  listNormalisedTransactions,
} from './transactions.service';

export const transactionsRouter = Router({ mergeParams: true });

transactionsRouter.use(authenticate);

transactionsRouter.get(
  '/',
  requireProjectPermission('PROJECT_READ'),
  async (req: Request, res: Response, next) => {
    try {
      const { page, limit } = paginationQuerySchema.parse(req.query);
      const rawDatasetId =
        typeof req.query.datasetId === 'string' && req.query.datasetId.trim()
          ? req.query.datasetId.trim()
          : undefined;
      if (rawDatasetId && !uuidParamSchema.safeParse(rawDatasetId).success) {
        throw new ValidationError('Invalid datasetId query parameter.');
      }

      const serviceName =
        typeof req.query.serviceName === 'string' && req.query.serviceName.trim()
          ? req.query.serviceName.trim()
          : undefined;
      const transactionId =
        typeof req.query.transactionId === 'string' &&
        req.query.transactionId.trim()
          ? req.query.transactionId.trim()
          : undefined;

      const result = await listNormalisedTransactions({
        projectId: req.projectMembership!.projectId,
        datasetId: rawDatasetId,
        serviceName,
        transactionId,
        page,
        limit,
      });

      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  },
);

transactionsRouter.get(
  '/correlated',
  requireProjectPermission('PROJECT_READ'),
  async (req: Request, res: Response, next) => {
    try {
      const { page, limit } = paginationQuerySchema.parse(req.query);
      const rawDatasetId =
        typeof req.query.datasetId === 'string' && req.query.datasetId.trim()
          ? req.query.datasetId.trim()
          : undefined;
      if (rawDatasetId && !uuidParamSchema.safeParse(rawDatasetId).success) {
        throw new ValidationError('Invalid datasetId query parameter.');
      }

      const result = await listCorrelatedTransactions(
        req.projectMembership!.projectId,
        rawDatasetId,
        page,
        limit,
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  },
);

import { Router, type Request, type Response } from 'express';
import { reportDownloadQuerySchema, uuidParamSchema } from '@flowproof/shared';
import { authenticate } from '../../middleware/authenticate';
import { requireProjectPermission } from '../../middleware/authorize';
import { ValidationError } from '../../middleware/error-handler';
import {
  generateAndStoreReportDownload,
  getReportPreview,
  listProjectReportRuns,
} from './reports.service';

export const reportsRouter = Router({ mergeParams: true });

reportsRouter.use(authenticate);

reportsRouter.get(
  '/',
  requireProjectPermission('PROJECT_READ'),
  async (req: Request, res: Response, next) => {
    try {
      const runs = await listProjectReportRuns(req.projectMembership!.projectId);
      res.status(200).json({ runs });
    } catch (err) {
      next(err);
    }
  },
);

reportsRouter.get(
  '/:runId',
  requireProjectPermission('PROJECT_READ'),
  async (req: Request, res: Response, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.runId);
      if (!parsedId.success) {
        throw new ValidationError('Invalid run identifier.');
      }

      const query = reportDownloadQuerySchema
        .pick({ type: true })
        .parse(req.query);
      const rawType = query.type === 'simulation' ? 'SIMULATION' : 'ANALYSIS';
      const preview = await getReportPreview(
        req.projectMembership!.projectId,
        parsedId.data,
        rawType,
      );
      res.status(200).json(preview);
    } catch (err) {
      next(err);
    }
  },
);

reportsRouter.get(
  '/:runId/download',
  requireProjectPermission('PROJECT_READ'),
  async (req: Request, res: Response, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.runId);
      if (!parsedId.success) {
        throw new ValidationError('Invalid run identifier.');
      }

      const query = reportDownloadQuerySchema.parse(req.query);
      const result = await generateAndStoreReportDownload({
        projectId: req.projectMembership!.projectId,
        runId: parsedId.data,
        runType: query.type === 'simulation' ? 'SIMULATION' : 'ANALYSIS',
        format: query.format === 'csv' ? 'CSV' : 'PDF',
        actorId: req.authUser!.id,
      });

      res.setHeader('Content-Type', result.contentType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${result.filename}"`,
      );
      res.status(200).send(result.buffer);
    } catch (err) {
      next(err);
    }
  },
);

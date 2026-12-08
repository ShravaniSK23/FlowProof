import { Router, type Request, type Response } from 'express';
import { runAnalysisRequestSchema, uuidParamSchema } from '@flowproof/shared';
import { authenticate } from '../../middleware/authenticate';
import { requireProjectPermission } from '../../middleware/authorize';
import { ValidationError } from '../../middleware/error-handler';
import { validateBody } from '../../middleware/validate';
import {
  getAnalysisRunById,
  getProjectOverviewStats,
  listAnalysisRuns,
  runIntegrityAnalysis,
} from './analysis.service';

export const analysisRouter = Router({ mergeParams: true });

analysisRouter.use(authenticate);

analysisRouter.get(
  '/overview',
  requireProjectPermission('PROJECT_READ'),
  async (req: Request, res: Response, next) => {
    try {
      const overview = await getProjectOverviewStats(
        req.projectMembership!.projectId,
      );
      res.status(200).json(overview);
    } catch (err) {
      next(err);
    }
  },
);

analysisRouter.get(
  '/',
  requireProjectPermission('PROJECT_READ'),
  async (req: Request, res: Response, next) => {
    try {
      const runs = await listAnalysisRuns(req.projectMembership!.projectId);
      res.status(200).json({ runs });
    } catch (err) {
      next(err);
    }
  },
);

analysisRouter.get(
  '/:runId',
  requireProjectPermission('PROJECT_READ'),
  async (req: Request, res: Response, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.runId);
      if (!parsedId.success) {
        throw new ValidationError('Invalid run identifier.', [
          { field: 'runId', message: 'Must be a valid UUID' },
        ]);
      }

      const run = await getAnalysisRunById(
        req.projectMembership!.projectId,
        parsedId.data,
      );
      res.status(200).json({ run });
    } catch (err) {
      next(err);
    }
  },
);

analysisRouter.post(
  '/',
  requireProjectPermission('ANALYSIS_RUN'),
  validateBody(runAnalysisRequestSchema),
  async (req: Request, res: Response, next) => {
    try {
      const run = await runIntegrityAnalysis({
        projectId: req.projectMembership!.projectId,
        datasetId: req.body.datasetId,
        actorId: req.authUser!.id,
        ruleIds: req.body.ruleIds,
      });
      res.status(201).json({ run });
    } catch (err) {
      next(err);
    }
  },
);

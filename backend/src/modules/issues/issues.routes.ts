import { Router, type Request, type Response } from 'express';
import { issuesListQuerySchema, uuidParamSchema } from '@flowproof/shared';
import { authenticate } from '../../middleware/authenticate';
import { requireProjectPermission } from '../../middleware/authorize';
import { ValidationError } from '../../middleware/error-handler';
import { getIssueDetail, listProjectIssues } from './issues.service';

export const issuesRouter = Router({ mergeParams: true });

issuesRouter.use(authenticate);

issuesRouter.get(
  '/',
  requireProjectPermission('PROJECT_READ'),
  async (req: Request, res: Response, next) => {
    try {
      const query = issuesListQuerySchema.parse(req.query);
      const result = await listProjectIssues({
        projectId: req.projectMembership!.projectId,
        severity: query.severity,
        status: query.status,
        category: query.category,
        analysisRunId: query.analysisRunId,
        transactionId: query.transactionId,
        page: query.page,
        limit: query.limit,
      });
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  },
);

issuesRouter.get(
  '/:issueId',
  requireProjectPermission('PROJECT_READ'),
  async (req: Request, res: Response, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.issueId);
      if (!parsedId.success) {
        throw new ValidationError('Invalid issue identifier.', [
          { field: 'issueId', message: 'Must be a valid UUID' },
        ]);
      }

      const detail = await getIssueDetail(
        req.projectMembership!.projectId,
        parsedId.data,
      );
      res.status(200).json(detail);
    } catch (err) {
      next(err);
    }
  },
);

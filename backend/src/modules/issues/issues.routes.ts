import { Router, type Request, type Response } from 'express';
import {
  createInvestigationNoteSchema,
  issuesListQuerySchema,
  updateInvestigationNoteSchema,
  updateIssueStatusSchema,
  uuidParamSchema,
} from '@flowproof/shared';
import { authenticate } from '../../middleware/authenticate';
import { requireProjectPermission } from '../../middleware/authorize';
import { ValidationError } from '../../middleware/error-handler';
import { validateBody } from '../../middleware/validate';
import {
  createIssueNote,
  deleteIssueNote,
  getIssueDetail,
  listIssueNotes,
  listProjectIssues,
  updateIssueNote,
  updateIssueStatus,
} from './issues.service';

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
        datasetId: query.datasetId,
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

issuesRouter.patch(
  '/:issueId/status',
  requireProjectPermission('ISSUE_INVESTIGATE'),
  validateBody(updateIssueStatusSchema),
  async (req: Request, res: Response, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.issueId);
      if (!parsedId.success) {
        throw new ValidationError('Invalid issue identifier.', [
          { field: 'issueId', message: 'Must be a valid UUID' },
        ]);
      }

      const issue = await updateIssueStatus({
        projectId: req.projectMembership!.projectId,
        issueId: parsedId.data,
        actorId: req.authUser!.id,
        status: req.body.status,
        comment: req.body.comment,
      });
      res.status(200).json({ issue });
    } catch (err) {
      next(err);
    }
  },
);

issuesRouter.get(
  '/:issueId/notes',
  requireProjectPermission('PROJECT_READ'),
  async (req: Request, res: Response, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.issueId);
      if (!parsedId.success) {
        throw new ValidationError('Invalid issue identifier.', [
          { field: 'issueId', message: 'Must be a valid UUID' },
        ]);
      }

      const notes = await listIssueNotes(
        req.projectMembership!.projectId,
        parsedId.data,
      );
      res.status(200).json({ notes });
    } catch (err) {
      next(err);
    }
  },
);

issuesRouter.post(
  '/:issueId/notes',
  requireProjectPermission('ISSUE_INVESTIGATE'),
  validateBody(createInvestigationNoteSchema),
  async (req: Request, res: Response, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.issueId);
      if (!parsedId.success) {
        throw new ValidationError('Invalid issue identifier.', [
          { field: 'issueId', message: 'Must be a valid UUID' },
        ]);
      }

      const note = await createIssueNote({
        projectId: req.projectMembership!.projectId,
        issueId: parsedId.data,
        actorId: req.authUser!.id,
        content: req.body.content,
      });
      res.status(201).json({ note });
    } catch (err) {
      next(err);
    }
  },
);

issuesRouter.patch(
  '/:issueId/notes/:noteId',
  requireProjectPermission('ISSUE_INVESTIGATE'),
  validateBody(updateInvestigationNoteSchema),
  async (req: Request, res: Response, next) => {
    try {
      const parsedIssueId = uuidParamSchema.safeParse(req.params.issueId);
      const parsedNoteId = uuidParamSchema.safeParse(req.params.noteId);
      if (!parsedIssueId.success || !parsedNoteId.success) {
        throw new ValidationError('Invalid issue or note identifier.');
      }

      const note = await updateIssueNote({
        projectId: req.projectMembership!.projectId,
        issueId: parsedIssueId.data,
        noteId: parsedNoteId.data,
        actorId: req.authUser!.id,
        content: req.body.content,
      });
      res.status(200).json({ note });
    } catch (err) {
      next(err);
    }
  },
);

issuesRouter.delete(
  '/:issueId/notes/:noteId',
  requireProjectPermission('ISSUE_INVESTIGATE'),
  async (req: Request, res: Response, next) => {
    try {
      const parsedIssueId = uuidParamSchema.safeParse(req.params.issueId);
      const parsedNoteId = uuidParamSchema.safeParse(req.params.noteId);
      if (!parsedIssueId.success || !parsedNoteId.success) {
        throw new ValidationError('Invalid issue or note identifier.');
      }

      await deleteIssueNote({
        projectId: req.projectMembership!.projectId,
        issueId: parsedIssueId.data,
        noteId: parsedNoteId.data,
        actorId: req.authUser!.id,
      });
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  },
);

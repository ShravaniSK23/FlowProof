import { Router, type Request, type Response } from 'express';
import {
  auditLogQuerySchema,
  createProjectSchema,
  updateProjectSchema,
} from '@flowproof/shared';
import { authenticate } from '../../middleware/authenticate';
import { requireProjectPermission } from '../../middleware/authorize';
import { validateBody } from '../../middleware/validate';
import {
  createProject,
  deleteProject,
  exportProjectData,
  getProjectForMember,
  listProjectAuditEvents,
  listProjectsForUser,
  runProjectRetentionCleanup,
  updateProject,
} from './projects.service';

export const projectsRouter = Router();

projectsRouter.use(authenticate);

projectsRouter.get('/', async (req: Request, res: Response, next) => {
  try {
    const projects = await listProjectsForUser(req.authUser!.id);
    res.status(200).json({ projects });
  } catch (err) {
    next(err);
  }
});

projectsRouter.post(
  '/',
  validateBody(createProjectSchema),
  async (req: Request, res: Response, next) => {
    try {
      const project = await createProject(req.authUser!.id, req.body);
      res.status(201).json({ project });
    } catch (err) {
      next(err);
    }
  },
);

projectsRouter.get(
  '/:projectId',
  requireProjectPermission('PROJECT_READ'),
  async (req: Request, res: Response, next) => {
    try {
      const project = await getProjectForMember(
        req.projectMembership!.projectId,
        req.projectMembership!.role,
      );
      res.status(200).json({ project });
    } catch (err) {
      next(err);
    }
  },
);

projectsRouter.patch(
  '/:projectId',
  requireProjectPermission('PROJECT_MANAGE'),
  validateBody(updateProjectSchema),
  async (req: Request, res: Response, next) => {
    try {
      const project = await updateProject(
        req.projectMembership!.projectId,
        req.authUser!.id,
        req.projectMembership!.role,
        req.body,
      );
      res.status(200).json({ project });
    } catch (err) {
      next(err);
    }
  },
);

projectsRouter.delete(
  '/:projectId',
  requireProjectPermission('PROJECT_DELETE'),
  async (req: Request, res: Response, next) => {
    try {
      await deleteProject(req.projectMembership!.projectId);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  },
);

projectsRouter.get(
  '/:projectId/audit',
  requireProjectPermission('PROJECT_READ'),
  async (req: Request, res: Response, next) => {
    try {
      const { page, limit, action, targetType } = auditLogQuerySchema.parse(
        req.query,
      );
      const result = await listProjectAuditEvents(
        req.projectMembership!.projectId,
        page,
        limit,
        { action, targetType },
      );
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  },
);

projectsRouter.get(
  '/:projectId/export',
  requireProjectPermission('PROJECT_EXPORT'),
  async (req: Request, res: Response, next) => {
    try {
      const payload = await exportProjectData(
        req.projectMembership!.projectId,
        req.projectMembership!.role,
        req.authUser!.id,
      );
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="flowproof-project-${req.projectMembership!.projectId}.json"`,
      );
      res.status(200).json(payload);
    } catch (err) {
      next(err);
    }
  },
);

projectsRouter.post(
  '/:projectId/retention/cleanup',
  requireProjectPermission('PROJECT_MANAGE'),
  async (req: Request, res: Response, next) => {
    try {
      const summary = await runProjectRetentionCleanup(
        req.projectMembership!.projectId,
        req.authUser!.id,
      );
      res.status(200).json({ cleanup: summary });
    } catch (err) {
      next(err);
    }
  },
);

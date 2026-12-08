import { Router, type Request, type Response } from 'express';
import {
  createIntegrityRuleSchema,
  updateIntegrityRuleSchema,
  uuidParamSchema,
} from '@flowproof/shared';
import { authenticate } from '../../middleware/authenticate';
import { requireProjectPermission } from '../../middleware/authorize';
import { ValidationError } from '../../middleware/error-handler';
import { validateBody } from '../../middleware/validate';
import {
  createCustomRule,
  deleteProjectRule,
  listProjectRules,
  updateProjectRule,
} from './rules.service';

export const rulesRouter = Router({ mergeParams: true });

rulesRouter.use(authenticate);

rulesRouter.get(
  '/',
  requireProjectPermission('PROJECT_READ'),
  async (req: Request, res: Response, next) => {
    try {
      const rules = await listProjectRules(req.projectMembership!.projectId);
      res.status(200).json({ rules });
    } catch (err) {
      next(err);
    }
  },
);

rulesRouter.post(
  '/',
  requireProjectPermission('RULES_MANAGE'),
  validateBody(createIntegrityRuleSchema),
  async (req: Request, res: Response, next) => {
    try {
      const rule = await createCustomRule(
        req.projectMembership!.projectId,
        req.authUser!.id,
        req.body,
      );
      res.status(201).json({ rule });
    } catch (err) {
      next(err);
    }
  },
);

rulesRouter.patch(
  '/:ruleId',
  requireProjectPermission('RULES_MANAGE'),
  validateBody(updateIntegrityRuleSchema),
  async (req: Request, res: Response, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.ruleId);
      if (!parsedId.success) {
        throw new ValidationError('Invalid rule identifier.', [
          { field: 'ruleId', message: 'Must be a valid UUID' },
        ]);
      }

      const rule = await updateProjectRule(
        req.projectMembership!.projectId,
        parsedId.data,
        req.authUser!.id,
        req.body,
      );
      res.status(200).json({ rule });
    } catch (err) {
      next(err);
    }
  },
);

rulesRouter.delete(
  '/:ruleId',
  requireProjectPermission('RULES_MANAGE'),
  async (req: Request, res: Response, next) => {
    try {
      const parsedId = uuidParamSchema.safeParse(req.params.ruleId);
      if (!parsedId.success) {
        throw new ValidationError('Invalid rule identifier.', [
          { field: 'ruleId', message: 'Must be a valid UUID' },
        ]);
      }

      await deleteProjectRule(
        req.projectMembership!.projectId,
        parsedId.data,
        req.authUser!.id,
      );
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  },
);

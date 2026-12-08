import { Router, type Request, type Response } from 'express';
import {
  inviteMemberSchema,
  updateMemberRoleSchema,
  uuidParamSchema,
} from '@flowproof/shared';
import { authenticate } from '../../middleware/authenticate';
import { requireProjectPermission } from '../../middleware/authorize';
import { ValidationError } from '../../middleware/error-handler';
import { validateBody } from '../../middleware/validate';
import {
  addMember,
  listMembers,
  removeMember,
  updateMemberRole,
} from './memberships.service';

export const membershipsRouter = Router({ mergeParams: true });

membershipsRouter.use(authenticate);

membershipsRouter.get(
  '/',
  requireProjectPermission('PROJECT_READ'),
  async (req: Request, res: Response, next) => {
    try {
      const members = await listMembers(req.projectMembership!.projectId);
      res.status(200).json({ members });
    } catch (err) {
      next(err);
    }
  },
);

membershipsRouter.post(
  '/',
  requireProjectPermission('MEMBERS_MANAGE'),
  validateBody(inviteMemberSchema),
  async (req: Request, res: Response, next) => {
    try {
      const member = await addMember(
        req.projectMembership!.projectId,
        req.authUser!.id,
        req.projectMembership!.role,
        req.body,
      );
      res.status(201).json({ member });
    } catch (err) {
      next(err);
    }
  },
);

membershipsRouter.patch(
  '/:memberId',
  requireProjectPermission('MEMBERS_MANAGE'),
  validateBody(updateMemberRoleSchema),
  async (req: Request, res: Response, next) => {
    try {
      const parsedMemberId = uuidParamSchema.safeParse(req.params.memberId);
      if (!parsedMemberId.success) {
        throw new ValidationError('Invalid member identifier.', [
          { field: 'memberId', message: 'Must be a valid UUID' },
        ]);
      }

      const member = await updateMemberRole(
        req.projectMembership!.projectId,
        parsedMemberId.data,
        req.authUser!.id,
        req.projectMembership!.role,
        req.body.role,
      );
      res.status(200).json({ member });
    } catch (err) {
      next(err);
    }
  },
);

membershipsRouter.delete(
  '/:memberId',
  requireProjectPermission('MEMBERS_MANAGE'),
  async (req: Request, res: Response, next) => {
    try {
      const parsedMemberId = uuidParamSchema.safeParse(req.params.memberId);
      if (!parsedMemberId.success) {
        throw new ValidationError('Invalid member identifier.', [
          { field: 'memberId', message: 'Must be a valid UUID' },
        ]);
      }

      await removeMember(
        req.projectMembership!.projectId,
        parsedMemberId.data,
        req.authUser!.id,
        req.projectMembership!.role,
      );
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  },
);

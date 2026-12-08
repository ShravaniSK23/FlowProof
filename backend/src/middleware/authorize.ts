import type { NextFunction, Request, Response } from 'express';
import {
  hasProjectPermission,
  uuidParamSchema,
  type ProjectPermission,
  type UserRole,
} from '@flowproof/shared';
import { prisma } from '../config/database';
import {
  ForbiddenError,
  UnauthorizedError,
  ValidationError,
} from './error-handler';

export function requireProjectPermission(permission: ProjectPermission) {
  return async (
    req: Request,
    _res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      if (!req.authUser) {
        throw new UnauthorizedError('Authentication is required.');
      }

      const rawProjectId = req.params.projectId;
      const parsedId = uuidParamSchema.safeParse(rawProjectId);
      if (!parsedId.success) {
        throw new ValidationError('Invalid project identifier.', [
          { field: 'projectId', message: 'Must be a valid UUID' },
        ]);
      }

      const projectId = parsedId.data;
      const membership = await prisma.projectMembership.findUnique({
        where: {
          userId_projectId: {
            userId: req.authUser.id,
            projectId,
          },
        },
        select: {
          id: true,
          projectId: true,
          userId: true,
          role: true,
        },
      });

      if (!membership) {
        throw new ForbiddenError('You do not have access to this project.');
      }

      const role = membership.role as UserRole;
      if (!hasProjectPermission(role, permission)) {
        throw new ForbiddenError(
          'Your project role does not allow this action.',
        );
      }

      req.projectMembership = {
        id: membership.id,
        projectId: membership.projectId,
        userId: membership.userId,
        role,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}

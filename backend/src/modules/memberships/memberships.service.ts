import type { ProjectMember, UserRole } from '@flowproof/shared';
import { prisma } from '../../config/database';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../middleware/error-handler';

function mapMember(row: {
  id: string;
  userId: string;
  projectId: string;
  role: string;
  createdAt: Date;
  user: {
    email: string;
    name: string;
  };
}): ProjectMember {
  return {
    id: row.id,
    userId: row.userId,
    projectId: row.projectId,
    role: row.role as UserRole,
    email: row.user.email,
    name: row.user.name,
    joinedAt: row.createdAt.toISOString(),
  };
}

export async function listMembers(projectId: string): Promise<ProjectMember[]> {
  const rows = await prisma.projectMembership.findMany({
    where: { projectId },
    include: {
      user: {
        select: {
          email: true,
          name: true,
        },
      },
    },
    orderBy: { createdAt: 'asc' },
  });

  return rows.map(mapMember);
}

export async function addMember(
  projectId: string,
  actorId: string,
  actorRole: UserRole,
  input: { email: string; role: UserRole },
): Promise<ProjectMember> {
  if (actorRole !== 'PROJECT_OWNER' && input.role === 'PROJECT_OWNER') {
    throw new ForbiddenError(
      'Only a Project Owner can assign the Project Owner role.',
    );
  }

  const targetUser = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true, email: true, name: true },
  });

  if (!targetUser) {
    throw new NotFoundError('No registered user found with that email address.');
  }

  const existing = await prisma.projectMembership.findUnique({
    where: {
      userId_projectId: {
        userId: targetUser.id,
        projectId,
      },
    },
    select: { id: true },
  });

  if (existing) {
    throw new ConflictError('User is already a member of this project.');
  }

  const created = await prisma.$transaction(async (tx) => {
    const membership = await tx.projectMembership.create({
      data: {
        userId: targetUser.id,
        projectId,
        role: input.role,
      },
      include: {
        user: {
          select: {
            email: true,
            name: true,
          },
        },
      },
    });

    await tx.auditEvent.create({
      data: {
        projectId,
        actorId,
        action: 'MEMBER_ADDED',
        targetType: 'PROJECT_MEMBERSHIP',
        targetId: membership.id,
        metadata: {
          memberUserId: targetUser.id,
          role: input.role,
        },
      },
    });

    return membership;
  });

  return mapMember(created);
}

export async function updateMemberRole(
  projectId: string,
  memberId: string,
  actorId: string,
  actorRole: UserRole,
  newRole: UserRole,
): Promise<ProjectMember> {
  const target = await prisma.projectMembership.findFirst({
    where: { id: memberId, projectId },
    include: {
      user: {
        select: { email: true, name: true },
      },
    },
  });

  if (!target) {
    throw new NotFoundError('Project member not found.');
  }

  if (
    actorRole !== 'PROJECT_OWNER' &&
    (target.role === 'PROJECT_OWNER' || newRole === 'PROJECT_OWNER')
  ) {
    throw new ForbiddenError(
      'Only a Project Owner can modify or assign the Project Owner role.',
    );
  }

  if (target.role === 'PROJECT_OWNER' && newRole !== 'PROJECT_OWNER') {
    const ownerCount = await prisma.projectMembership.count({
      where: { projectId, role: 'PROJECT_OWNER' },
    });
    if (ownerCount <= 1) {
      throw new ValidationError(
        'Cannot demote the sole remaining Project Owner.',
      );
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    const membership = await tx.projectMembership.update({
      where: { id: target.id },
      data: { role: newRole },
      include: {
        user: {
          select: { email: true, name: true },
        },
      },
    });

    await tx.auditEvent.create({
      data: {
        projectId,
        actorId,
        action: 'MEMBER_ROLE_UPDATED',
        targetType: 'PROJECT_MEMBERSHIP',
        targetId: membership.id,
        metadata: {
          memberUserId: target.userId,
          previousRole: target.role,
          newRole,
        },
      },
    });

    return membership;
  });

  return mapMember(updated);
}

export async function removeMember(
  projectId: string,
  memberId: string,
  actorId: string,
  actorRole: UserRole,
): Promise<void> {
  const target = await prisma.projectMembership.findFirst({
    where: { id: memberId, projectId },
  });

  if (!target) {
    throw new NotFoundError('Project member not found.');
  }

  if (actorRole !== 'PROJECT_OWNER' && target.role === 'PROJECT_OWNER') {
    throw new ForbiddenError(
      'Only a Project Owner can remove a Project Owner.',
    );
  }

  if (target.role === 'PROJECT_OWNER') {
    const ownerCount = await prisma.projectMembership.count({
      where: { projectId, role: 'PROJECT_OWNER' },
    });
    if (ownerCount <= 1) {
      throw new ValidationError(
        'Cannot remove the sole remaining Project Owner.',
      );
    }
  }

  await prisma.$transaction(async (tx) => {
    await tx.projectMembership.delete({
      where: { id: target.id },
    });

    await tx.auditEvent.create({
      data: {
        projectId,
        actorId,
        action: 'MEMBER_REMOVED',
        targetType: 'PROJECT_MEMBERSHIP',
        targetId: target.id,
        metadata: {
          memberUserId: target.userId,
          removedRole: target.role,
        },
      },
    });
  });
}

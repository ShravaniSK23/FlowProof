import type {
  AuditEventItem,
  ProjectEnvironment,
  ProjectSummary,
  ServiceRoleMappings,
  UserRole,
} from '@flowproof/shared';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import { parseServiceMappings } from '../../engines/correlation/service-role-resolver';
import { NotFoundError } from '../../middleware/error-handler';

export interface CreateProjectInput {
  name: string;
  description?: string;
  environment: ProjectEnvironment;
  workflow: string[];
  serviceMappings?: ServiceRoleMappings;
  currency: string;
  zipRetentionDays: number;
  recordRetentionDays: number;
}

export type UpdateProjectInput = Partial<CreateProjectInput>;

function mapProjectSummary(
  project: {
    id: string;
    name: string;
    description: string | null;
    environment: string;
    workflow: string[];
    serviceMappings?: unknown;
    currency: string;
    zipRetentionDays: number;
    recordRetentionDays: number;
    createdAt: Date;
    updatedAt: Date;
  },
  role: UserRole,
  openIssuesCount = 0,
  lastRunAt: Date | null = null,
): ProjectSummary {
  const serviceMappings = parseServiceMappings(project.serviceMappings);
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    environment: project.environment as ProjectEnvironment,
    workflow: project.workflow,
    ...(Object.keys(serviceMappings).length > 0 ? { serviceMappings } : {}),
    currency: project.currency,
    zipRetentionDays: project.zipRetentionDays,
    recordRetentionDays: project.recordRetentionDays,
    role,
    openIssuesCount,
    lastRunAt: lastRunAt ? lastRunAt.toISOString() : null,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  };
}

export async function listProjectsForUser(
  userId: string,
): Promise<ProjectSummary[]> {
  const memberships = await prisma.projectMembership.findMany({
    where: { userId },
    include: { project: true },
    orderBy: { project: { updatedAt: 'desc' } },
  });

  if (memberships.length === 0) return [];

  const projectIds = memberships.map((m) => m.projectId);
  const [issueCounts, latestRuns] = await Promise.all([
    prisma.issue.groupBy({
      by: ['projectId'],
      where: {
        projectId: { in: projectIds },
        status: { in: ['OPEN', 'UNDER_INVESTIGATION', 'REOPENED'] },
      },
      _count: { _all: true },
    }),
    prisma.analysisRun.groupBy({
      by: ['projectId'],
      where: { projectId: { in: projectIds } },
      _max: { createdAt: true },
    }),
  ]);

  const countMap = new Map(
    issueCounts.map((c) => [c.projectId, c._count._all]),
  );
  const lastRunMap = new Map(
    latestRuns.map((r) => [r.projectId, r._max.createdAt]),
  );

  return memberships.map((membership) =>
    mapProjectSummary(
      membership.project,
      membership.role as UserRole,
      countMap.get(membership.projectId) ?? 0,
      lastRunMap.get(membership.projectId) ?? null,
    ),
  );
}

export async function createProject(
  userId: string,
  input: CreateProjectInput,
): Promise<ProjectSummary> {
  const created = await prisma.$transaction(async (tx) => {
    const project = await tx.project.create({
      data: {
        name: input.name,
        description: input.description ?? null,
        environment: input.environment,
        workflow: input.workflow,
        serviceMappings: (input.serviceMappings ??
          {}) as unknown as Prisma.InputJsonValue,
        currency: input.currency,
        zipRetentionDays: input.zipRetentionDays,
        recordRetentionDays: input.recordRetentionDays,
        createdById: userId,
      },
    });

    await tx.projectMembership.create({
      data: {
        userId,
        projectId: project.id,
        role: 'PROJECT_OWNER',
      },
    });

    await tx.auditEvent.create({
      data: {
        projectId: project.id,
        actorId: userId,
        action: 'PROJECT_CREATED',
        targetType: 'PROJECT',
        targetId: project.id,
        metadata: {
          name: project.name,
          environment: project.environment,
        },
      },
    });

    return project;
  });

  return mapProjectSummary(created, 'PROJECT_OWNER');
}

export async function getProjectForMember(
  projectId: string,
  role: UserRole,
): Promise<ProjectSummary> {
  const [project, openIssuesCount, latestRun] = await Promise.all([
    prisma.project.findUnique({ where: { id: projectId } }),
    prisma.issue.count({
      where: {
        projectId,
        status: { in: ['OPEN', 'UNDER_INVESTIGATION', 'REOPENED'] },
      },
    }),
    prisma.analysisRun.findFirst({
      where: { projectId },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    }),
  ]);

  if (!project) {
    throw new NotFoundError('Project not found.');
  }

  return mapProjectSummary(
    project,
    role,
    openIssuesCount,
    latestRun?.createdAt ?? null,
  );
}

export async function updateProject(
  projectId: string,
  actorId: string,
  role: UserRole,
  input: UpdateProjectInput,
): Promise<ProjectSummary> {
  const updated = await prisma.$transaction(async (tx) => {
    const project = await tx.project.update({
      where: { id: projectId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.environment !== undefined
          ? { environment: input.environment }
          : {}),
        ...(input.workflow !== undefined ? { workflow: input.workflow } : {}),
        ...(input.serviceMappings !== undefined
          ? {
              serviceMappings:
                input.serviceMappings as unknown as Prisma.InputJsonValue,
            }
          : {}),
        ...(input.currency !== undefined ? { currency: input.currency } : {}),
        ...(input.zipRetentionDays !== undefined
          ? { zipRetentionDays: input.zipRetentionDays }
          : {}),
        ...(input.recordRetentionDays !== undefined
          ? { recordRetentionDays: input.recordRetentionDays }
          : {}),
      },
    });

    await tx.auditEvent.create({
      data: {
        projectId: project.id,
        actorId,
        action: 'PROJECT_UPDATED',
        targetType: 'PROJECT',
        targetId: project.id,
        metadata: { updatedFields: Object.keys(input) },
      },
    });

    return project;
  });

  return mapProjectSummary(updated, role);
}

export async function deleteProject(projectId: string): Promise<void> {
  await prisma.project.delete({
    where: { id: projectId },
  });
}

export async function listProjectAuditEvents(
  projectId: string,
  page: number,
  limit: number,
): Promise<{ items: AuditEventItem[]; total: number; page: number; limit: number }> {
  const skip = (page - 1) * limit;
  const [rows, total] = await Promise.all([
    prisma.auditEvent.findMany({
      where: { projectId },
      include: {
        actor: {
          select: { name: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.auditEvent.count({ where: { projectId } }),
  ]);

  const items: AuditEventItem[] = rows.map((row) => ({
    id: row.id,
    projectId: row.projectId,
    actorId: row.actorId,
    actorName: row.actor?.name ?? null,
    action: row.action,
    targetType: row.targetType,
    targetId: row.targetId,
    metadata:
      row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
        ? (row.metadata as Record<string, unknown>)
        : null,
    createdAt: row.createdAt.toISOString(),
  }));

  return { items, total, page, limit };
}

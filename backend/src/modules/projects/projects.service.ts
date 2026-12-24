import type {
  AnalysisRunSummary,
  AuditEventItem,
  DatasetStatus,
  DatasetSummary,
  DetectedIssueSummary,
  IntegrityRuleConfig,
  InvestigationNoteItem,
  IssueCategory,
  IssueStatus,
  NormalisedTransactionRecord,
  ProjectEnvironment,
  ProjectExportPayload,
  ProjectSummary,
  RetentionCleanupSummary,
  RuleConditionType,
  RuleOperator,
  RunStatus,
  ServiceRoleMappings,
  SeverityLevel,
  SimulatedIssueSnapshot,
  SimulationActualFindings,
  SimulationEvidenceReference,
  SimulationExpectedFindings,
  SimulationOutcome,
  SimulationRunSummary,
  SimulationScenarioKey,
  UserRole,
} from '@flowproof/shared';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import { parseServiceMappings } from '../../engines/correlation/service-role-resolver';
import { evaluateRetentionPolicy } from '../../engines/reports/retention-policy';
import { NotFoundError } from '../../middleware/error-handler';
import { removeProjectReportStorage } from '../../storage/report-storage';
import {
  removeDatasetStorage,
  removeProjectUploadStorage,
} from '../../storage/upload-storage';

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
  await Promise.all([
    removeProjectUploadStorage(projectId),
    removeProjectReportStorage(projectId),
  ]);
  await prisma.project.delete({
    where: { id: projectId },
  });
}

export async function listProjectAuditEvents(
  projectId: string,
  page: number,
  limit: number,
  filter?: { action?: string; targetType?: string },
): Promise<{ items: AuditEventItem[]; total: number; page: number; limit: number }> {
  const where: Prisma.AuditEventWhereInput = {
    projectId,
    ...(filter?.action ? { action: filter.action } : {}),
    ...(filter?.targetType ? { targetType: filter.targetType } : {}),
  };

  const skip = (page - 1) * limit;
  const [rows, total] = await Promise.all([
    prisma.auditEvent.findMany({
      where,
      include: {
        actor: {
          select: { name: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    }),
    prisma.auditEvent.count({ where }),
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

export async function runProjectRetentionCleanup(
  projectId: string,
  actorId: string,
  now = new Date(),
): Promise<RetentionCleanupSummary> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      zipRetentionDays: true,
      recordRetentionDays: true,
      datasets: {
        select: {
          id: true,
          status: true,
          storagePath: true,
          createdAt: true,
          recordCount: true,
        },
      },
    },
  });

  if (!project) {
    throw new NotFoundError('Project not found.');
  }

  const evaluation = evaluateRetentionPolicy({
    now,
    zipRetentionDays: project.zipRetentionDays,
    recordRetentionDays: project.recordRetentionDays,
    datasets: project.datasets,
  });

  for (const dsId of evaluation.zipExpiredDatasetIds) {
    await removeDatasetStorage(projectId, dsId);
  }

  let deletedRecordCount = 0;
  await prisma.$transaction(async (tx) => {
    if (evaluation.zipExpiredDatasetIds.length > 0) {
      await tx.sourceFile.updateMany({
        where: { projectId, datasetId: { in: evaluation.zipExpiredDatasetIds } },
        data: { storagePath: null },
      });
      await tx.dataset.updateMany({
        where: { projectId, id: { in: evaluation.zipExpiredDatasetIds } },
        data: { storagePath: null },
      });
    }

    if (evaluation.recordExpiredDatasetIds.length > 0) {
      const delRes = await tx.transactionRecord.deleteMany({
        where: {
          projectId,
          datasetId: { in: evaluation.recordExpiredDatasetIds },
        },
      });
      deletedRecordCount = delRes.count;
    }

    await tx.auditEvent.create({
      data: {
        projectId,
        actorId,
        action: 'RETENTION_CLEANUP_EXECUTED',
        targetType: 'PROJECT',
        targetId: projectId,
        metadata: {
          zipRetentionDays: project.zipRetentionDays,
          recordRetentionDays: project.recordRetentionDays,
          expiredZipDatasetsCount: evaluation.zipExpiredDatasetIds.length,
          purgedRecordDatasetsCount: evaluation.recordExpiredDatasetIds.length,
          deletedRecordCount,
        },
      },
    });
  });

  return {
    projectId,
    expiredZipDatasetsCount: evaluation.zipExpiredDatasetIds.length,
    purgedRecordDatasetsCount: evaluation.recordExpiredDatasetIds.length,
    deletedRecordCount,
    executedAt: now.toISOString(),
  };
}

export async function exportProjectData(
  projectId: string,
  role: UserRole,
  actorId: string,
): Promise<ProjectExportPayload> {
  const projectSummary = await getProjectForMember(projectId, role);

  const [
    rulesRows,
    datasetRows,
    versionRows,
    recordRows,
    analysisRows,
    simRows,
    issueRows,
    noteRows,
    auditRows,
  ] = await Promise.all([
    prisma.integrityRule.findMany({
      where: { projectId },
      orderBy: { ruleKey: 'asc' },
    }),
    prisma.dataset.findMany({
      where: { projectId },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.projectVersion.findMany({
      where: { projectId },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.transactionRecord.findMany({
      where: { projectId },
      orderBy: [{ timestamp: 'asc' }, { recordIndex: 'asc' }],
    }),
    prisma.analysisRun.findMany({
      where: { projectId },
      include: { dataset: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.simulationRun.findMany({
      where: { projectId },
      include: { dataset: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.issue.findMany({
      where: { projectId },
      include: { evidence: true },
      orderBy: { issueCode: 'asc' },
    }),
    prisma.investigationNote.findMany({
      where: { projectId },
      include: { author: { select: { name: true, email: true } } },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.auditEvent.findMany({
      where: { projectId },
      include: { actor: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  await prisma.auditEvent.create({
    data: {
      projectId,
      actorId,
      action: 'PROJECT_DATA_EXPORTED',
      targetType: 'PROJECT',
      targetId: projectId,
      metadata: {
        datasetCount: datasetRows.length,
        recordCount: recordRows.length,
        issueCount: issueRows.length,
      },
    },
  });

  const rules: IntegrityRuleConfig[] = rulesRows.map((r) => ({
    id: r.id,
    projectId: r.projectId,
    ruleKey: r.ruleKey,
    name: r.name,
    description: r.description,
    category: r.category as IssueCategory,
    conditionType: r.conditionType as RuleConditionType,
    isPredefined: r.isPredefined,
    enabled: r.enabled,
    severity: r.severity as SeverityLevel,
    sourceService: r.sourceService,
    targetService: r.targetService,
    sourceField: r.sourceField,
    targetField: r.targetField,
    operator: r.operator as RuleOperator | null,
    thresholdSeconds: r.thresholdSeconds,
    expectedBehavior: r.expectedBehavior,
    version: r.version,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  }));

  const datasets: DatasetSummary[] = datasetRows.map((d) => ({
    id: d.id,
    projectId: d.projectId,
    name: d.name,
    uploadType: d.uploadType as 'ZIP' | 'JSON',
    status: d.status as DatasetStatus,
    originalFilename: d.originalFilename,
    totalSizeBytes: d.totalSizeBytes,
    fileCount: d.fileCount,
    recordCount: d.recordCount,
    warnings: [],
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
  }));

  const normalisedRecords: NormalisedTransactionRecord[] = recordRows.map((r) => ({
    id: r.id,
    projectId: r.projectId,
    datasetId: r.datasetId,
    sourceFileId: r.sourceFileId,
    recordIndex: r.recordIndex,
    transaction_id: r.transactionId,
    ...(r.eventId ? { event_id: r.eventId } : {}),
    service_name: r.serviceName,
    event_type: r.eventType,
    status: r.status,
    ...(r.amount !== null ? { amount: Number(r.amount.toString()) } : {}),
    ...(r.currency ? { currency: r.currency } : {}),
    timestamp: r.timestamp.toISOString(),
    rawPayload:
      r.rawPayload && typeof r.rawPayload === 'object' && !Array.isArray(r.rawPayload)
        ? (r.rawPayload as Record<string, unknown>)
        : {},
  }));

  const analysisRuns: AnalysisRunSummary[] = analysisRows.map((run) => ({
    id: run.id,
    projectId: run.projectId,
    datasetId: run.datasetId,
    datasetName: run.dataset.name,
    status: run.status as RunStatus,
    totalRecords: run.totalRecords,
    totalTransactions: run.totalTransactions,
    checksPerformed: run.checksPerformed,
    checksPassed: run.checksPassed,
    checksFailed: run.checksFailed,
    inconclusiveChecks: run.inconclusiveChecks,
    issuesFound: run.issuesFound,
    createdAt: run.createdAt.toISOString(),
  }));

  const simulationRuns: SimulationRunSummary[] = simRows.map((sim) => ({
    id: sim.id,
    projectId: sim.projectId,
    datasetId: sim.datasetId,
    datasetName: sim.dataset.name,
    scenarioKey: sim.scenarioKey as SimulationScenarioKey,
    scenarioName: sim.scenarioName,
    parameters:
      sim.parameters && typeof sim.parameters === 'object' && !Array.isArray(sim.parameters)
        ? (sim.parameters as Record<string, unknown>)
        : {},
    affectedTransactionId: sim.affectedTransactionId,
    expectedBehavior: sim.expectedBehavior,
    observedResult: sim.observedResult,
    detected: sim.detected,
    outcome:
      (sim.outcome as SimulationOutcome) ??
      (sim.detected ? 'DETECTED' : 'NOT_DETECTED'),
    injectionSucceeded: sim.injectionSucceeded,
    mutationSummary: sim.mutationSummary ?? '',
    expectedFindings:
      sim.expectedFindings &&
      typeof sim.expectedFindings === 'object' &&
      !Array.isArray(sim.expectedFindings)
        ? (sim.expectedFindings as unknown as SimulationExpectedFindings)
        : null,
    actualFindings:
      sim.actualFindings &&
      typeof sim.actualFindings === 'object' &&
      !Array.isArray(sim.actualFindings)
        ? (sim.actualFindings as unknown as SimulationActualFindings)
        : null,
    evidenceReferences: Array.isArray(sim.evidenceReferences)
      ? (sim.evidenceReferences as unknown as SimulationEvidenceReference[])
      : [],
    status: sim.status as RunStatus,
    totalRecords: sim.totalRecords,
    issuesFound: sim.issuesFound,
    simulatedIssues: Array.isArray(sim.simulatedIssues)
      ? (sim.simulatedIssues as unknown as SimulatedIssueSnapshot[])
      : [],
    createdAt: sim.createdAt.toISOString(),
  }));

  const issues: DetectedIssueSummary[] = issueRows.map((i) => ({
    id: i.id,
    issueCode: i.issueCode,
    projectId: i.projectId,
    analysisRunId: i.analysisRunId,
    ruleId: i.ruleId,
    ruleKey: i.ruleKey,
    transactionId: i.transactionId,
    affectedServices: i.affectedServices,
    category: i.category as IssueCategory,
    severity: i.severity as SeverityLevel,
    status: i.status as IssueStatus,
    title: i.title,
    description: i.description,
    expectedBehavior: i.expectedBehavior,
    actualBehavior: i.actualBehavior,
    detectedAt: i.detectedAt.toISOString(),
    resolvedAt: i.resolvedAt ? i.resolvedAt.toISOString() : null,
    evidence: i.evidence.map((ev) => ({
      id: ev.id,
      transactionRecordId: ev.transactionRecordId,
      serviceName: ev.serviceName,
      violatingFields: ev.violatingFields,
      recordSnapshot:
        ev.recordSnapshot &&
        typeof ev.recordSnapshot === 'object' &&
        !Array.isArray(ev.recordSnapshot)
          ? (ev.recordSnapshot as Record<string, unknown>)
          : {},
    })),
  }));

  const investigationNotes: InvestigationNoteItem[] = noteRows.map((n) => ({
    id: n.id,
    issueId: n.issueId,
    projectId: n.projectId,
    authorId: n.authorId,
    authorName: n.author?.name ?? null,
    authorEmail: n.author?.email ?? null,
    content: n.content,
    createdAt: n.createdAt.toISOString(),
    updatedAt: n.updatedAt.toISOString(),
  }));

  const auditEvents: AuditEventItem[] = auditRows.map((ev) => ({
    id: ev.id,
    projectId: ev.projectId,
    actorId: ev.actorId,
    actorName: ev.actor?.name ?? null,
    action: ev.action,
    targetType: ev.targetType,
    targetId: ev.targetId,
    metadata:
      ev.metadata && typeof ev.metadata === 'object' && !Array.isArray(ev.metadata)
        ? (ev.metadata as Record<string, unknown>)
        : null,
    createdAt: ev.createdAt.toISOString(),
  }));

  return {
    exportedAt: new Date().toISOString(),
    project: projectSummary,
    rules,
    datasets,
    versions: versionRows.map((v) => ({
      id: v.id,
      versionNumber: v.versionNumber,
      releaseTitle: v.releaseTitle,
      releaseNotes: v.releaseNotes,
      releaseTag: v.releaseTag,
      datasetId: v.datasetId,
      analysisRunId: v.analysisRunId,
      parentVersionId: v.parentVersionId,
      createdAt: v.createdAt.toISOString(),
    })),
    normalisedRecords,
    analysisRuns,
    simulationRuns,
    issues,
    investigationNotes,
    auditEvents,
  };
}

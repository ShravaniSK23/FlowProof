import path from 'node:path';
import type {
  AnalysisRunSummary,
  DatasetFieldMapping,
  DetectedIssueSummary,
  NormalisedTransactionRecord,
  ProjectEnvironment,
  ProjectVersionConfigSnapshot,
  ProjectVersionDetail,
  ProjectVersionStatus,
  ProjectVersionSummary,
  VersionComparisonResponse,
} from '@flowproof/shared';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import { parseServiceMappings } from '../../engines/correlation/service-role-resolver';
import { compareVersionSnapshots } from '../../engines/versions/version-comparator';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../middleware/error-handler';
import { cleanupStagingFiles } from '../../storage/upload-storage';
import {
  mapAnalysisRunSummary,
  mapIssueSummary,
  runIntegrityAnalysis,
} from '../analysis/analysis.service';
import {
  deleteDatasetCompletely,
  mapDatasetSummary,
  processAndCreateDataset,
} from '../datasets/datasets.service';
import { listProjectRules } from '../rules/rules.service';

export interface CreateProjectVersionInput {
  projectId: string;
  userId: string;
  stagedFiles: Array<{ originalname: string; path: string; size: number }>;
  versionNumber: string;
  releaseTitle?: string;
  releaseNotes?: string;
  releaseTag?: string;
  releaseDetails?: Record<string, unknown>;
  parentVersionId?: string;
  datasetName?: string;
  allowUnmappedFields?: boolean;
}

function parseConfigSnapshot(raw: unknown): ProjectVersionConfigSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const env =
    obj.environment === 'DEVELOPMENT' ||
    obj.environment === 'TESTING' ||
    obj.environment === 'PRODUCTION'
      ? (obj.environment as ProjectEnvironment)
      : 'DEVELOPMENT';
  const workflow = Array.isArray(obj.workflow)
    ? obj.workflow.filter((w): w is string => typeof w === 'string')
    : [];
  const currency = typeof obj.currency === 'string' ? obj.currency : 'INR';
  const serviceMappings = parseServiceMappings(obj.serviceMappings);
  return {
    environment: env,
    workflow,
    currency,
    ...(Object.keys(serviceMappings).length > 0 ? { serviceMappings } : {}),
  };
}

function deriveVersionStatus(
  datasetStatus: string,
  latestRun: AnalysisRunSummary | null,
): ProjectVersionStatus {
  if (datasetStatus === 'FAILED' || latestRun?.status === 'FAILED') {
    return 'FAILED';
  }
  if (latestRun && latestRun.status === 'COMPLETED') {
    return 'ANALYSED';
  }
  if (datasetStatus === 'NORMALISED') {
    return 'NORMALISED';
  }
  return 'UPLOADED';
}

type VersionWithRelations = Prisma.ProjectVersionGetPayload<{
  include: {
    dataset: {
      include: {
        sourceFiles: true;
      };
    };
    analysisRun: {
      include: {
        dataset: { select: { name: true } };
      };
    };
    parentVersion: {
      select: { versionNumber: true };
    };
    createdBy: {
      select: { name: true };
    };
  };
}>;

function mapProjectVersionSummary(
  row: VersionWithRelations,
): ProjectVersionSummary {
  const dataset = mapDatasetSummary(row.dataset);
  const latestRun = row.analysisRun
    ? mapAnalysisRunSummary(row.analysisRun)
    : null;
  const releaseDetails =
    row.releaseDetails &&
    typeof row.releaseDetails === 'object' &&
    !Array.isArray(row.releaseDetails)
      ? (row.releaseDetails as Record<string, unknown>)
      : null;

  return {
    id: row.id,
    projectId: row.projectId,
    versionNumber: row.versionNumber,
    releaseTitle: row.releaseTitle,
    releaseNotes: row.releaseNotes,
    releaseTag: row.releaseTag,
    releaseDetails,
    datasetId: row.datasetId,
    analysisRunId: row.analysisRunId,
    parentVersionId: row.parentVersionId,
    parentVersionNumber: row.parentVersion?.versionNumber ?? null,
    createdById: row.createdById,
    createdByName: row.createdBy?.name ?? null,
    configSnapshot: parseConfigSnapshot(row.configSnapshot),
    status: deriveVersionStatus(dataset.status, latestRun),
    dataset,
    latestRun,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function createProjectVersion(
  input: CreateProjectVersionInput,
): Promise<ProjectVersionSummary> {
  const stagingPaths = input.stagedFiles.map((f) => f.path);

  try {
    if (input.stagedFiles.length === 0) {
      throw new ValidationError(
        'A complete .zip dataset snapshot is required to create a project version.',
      );
    }

    const zipFiles = input.stagedFiles.filter(
      (f) => path.extname(f.originalname).toLowerCase() === '.zip',
    );
    if (zipFiles.length !== 1 || input.stagedFiles.length !== 1) {
      throw new ValidationError(
        'Each project version snapshot must be uploaded as a single .zip archive.',
      );
    }

    const [project, existingSemver] = await Promise.all([
      prisma.project.findUnique({
        where: { id: input.projectId },
        select: {
          id: true,
          name: true,
          environment: true,
          workflow: true,
          serviceMappings: true,
          currency: true,
        },
      }),
      prisma.projectVersion.findUnique({
        where: {
          projectId_versionNumber: {
            projectId: input.projectId,
            versionNumber: input.versionNumber,
          },
        },
        select: { id: true },
      }),
    ]);

    if (!project) {
      throw new NotFoundError('Project not found.');
    }

    if (existingSemver) {
      throw new ConflictError(
        `Version "${input.versionNumber}" already exists for this project.`,
      );
    }

    let resolvedParentId: string | null = input.parentVersionId ?? null;
    let parentFieldMappingConfig: DatasetFieldMapping | undefined;

    if (resolvedParentId) {
      const parentRow = await prisma.projectVersion.findFirst({
        where: { id: resolvedParentId, projectId: input.projectId },
        include: { dataset: { select: { fieldMappingConfig: true } } },
      });
      if (!parentRow) {
        throw new NotFoundError('Parent project version not found.');
      }
      if (
        parentRow.dataset.fieldMappingConfig &&
        typeof parentRow.dataset.fieldMappingConfig === 'object' &&
        !Array.isArray(parentRow.dataset.fieldMappingConfig)
      ) {
        parentFieldMappingConfig = parentRow.dataset
          .fieldMappingConfig as DatasetFieldMapping;
      }
    } else {
      const latestVersion = await prisma.projectVersion.findFirst({
        where: { projectId: input.projectId },
        orderBy: { createdAt: 'desc' },
        include: { dataset: { select: { fieldMappingConfig: true } } },
      });
      if (latestVersion) {
        resolvedParentId = latestVersion.id;
        if (
          latestVersion.dataset.fieldMappingConfig &&
          typeof latestVersion.dataset.fieldMappingConfig === 'object' &&
          !Array.isArray(latestVersion.dataset.fieldMappingConfig)
        ) {
          parentFieldMappingConfig = latestVersion.dataset
            .fieldMappingConfig as DatasetFieldMapping;
        }
      }
    }

    const derivedDatasetName =
      input.datasetName?.trim() ||
      (input.releaseTitle?.trim()
        ? `v${input.versionNumber} — ${input.releaseTitle.trim()}`
        : `v${input.versionNumber} Snapshot`);

    const datasetSummary = await processAndCreateDataset({
      projectId: input.projectId,
      userId: input.userId,
      stagedFiles: input.stagedFiles,
      datasetName: derivedDatasetName,
      allowUnmappedFields: input.allowUnmappedFields,
      parentFieldMappingConfig,
    });

    const configSnapshot: ProjectVersionConfigSnapshot = {
      environment: project.environment as ProjectEnvironment,
      workflow: project.workflow,
      currency: project.currency,
      ...(() => {
        const parsed = parseServiceMappings(project.serviceMappings);
        return Object.keys(parsed).length > 0 ? { serviceMappings: parsed } : {};
      })(),
    };

    try {
      const created = await prisma.$transaction(async (tx) => {
        const version = await tx.projectVersion.create({
          data: {
            projectId: input.projectId,
            versionNumber: input.versionNumber,
            releaseTitle: input.releaseTitle?.trim() || null,
            releaseNotes: input.releaseNotes?.trim() || null,
            releaseTag: input.releaseTag?.trim() || null,
            releaseDetails: (input.releaseDetails ??
              null) as unknown as Prisma.InputJsonValue,
            datasetId: datasetSummary.id,
            parentVersionId: resolvedParentId,
            createdById: input.userId,
            configSnapshot: configSnapshot as unknown as Prisma.InputJsonValue,
          },
          include: {
            dataset: {
              include: {
                sourceFiles: { orderBy: { filename: 'asc' } },
              },
            },
            analysisRun: {
              include: { dataset: { select: { name: true } } },
            },
            parentVersion: { select: { versionNumber: true } },
            createdBy: { select: { name: true } },
          },
        });

        await tx.auditEvent.create({
          data: {
            projectId: input.projectId,
            actorId: input.userId,
            action: 'PROJECT_VERSION_CREATED',
            targetType: 'PROJECT_VERSION',
            targetId: version.id,
            metadata: {
              versionNumber: version.versionNumber,
              releaseTitle: version.releaseTitle,
              releaseTag: version.releaseTag,
              datasetId: version.datasetId,
              parentVersionId: version.parentVersionId,
            },
          },
        });

        return version;
      });

      return mapProjectVersionSummary(created);
    } catch (err) {
      await deleteDatasetCompletely(
        input.projectId,
        datasetSummary.id,
        input.userId,
      ).catch(() => {});
      throw err;
    }
  } finally {
    await cleanupStagingFiles(stagingPaths);
  }
}

export async function listProjectVersions(
  projectId: string,
): Promise<ProjectVersionSummary[]> {
  const rows = await prisma.projectVersion.findMany({
    where: { projectId },
    include: {
      dataset: {
        include: {
          sourceFiles: { orderBy: { filename: 'asc' } },
        },
      },
      analysisRun: {
        include: { dataset: { select: { name: true } } },
      },
      parentVersion: { select: { versionNumber: true } },
      createdBy: { select: { name: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return rows.map(mapProjectVersionSummary);
}

export async function getProjectVersionDetail(
  projectId: string,
  versionId: string,
): Promise<ProjectVersionDetail> {
  const row = await prisma.projectVersion.findFirst({
    where: { id: versionId, projectId },
    include: {
      dataset: {
        include: {
          sourceFiles: { orderBy: { filename: 'asc' } },
        },
      },
      analysisRun: {
        include: { dataset: { select: { name: true } } },
      },
      parentVersion: { select: { versionNumber: true } },
      createdBy: { select: { name: true } },
    },
  });

  if (!row) {
    throw new NotFoundError('Project version not found.');
  }

  const runRows = await prisma.analysisRun.findMany({
    where: { projectId, datasetId: row.datasetId },
    include: { dataset: { select: { name: true } } },
    orderBy: { createdAt: 'desc' },
  });

  const primaryRunId = row.analysisRunId ?? runRows[0]?.id ?? null;
  const issueRows = primaryRunId
    ? await prisma.issue.findMany({
        where: { projectId, analysisRunId: primaryRunId },
        include: { evidence: true },
        orderBy: { issueCode: 'asc' },
      })
    : [];

  const summary = mapProjectVersionSummary(row);
  if (!summary.latestRun && runRows[0]) {
    summary.latestRun = mapAnalysisRunSummary(runRows[0]);
    summary.analysisRunId = runRows[0].id;
    summary.status = deriveVersionStatus(summary.dataset.status, summary.latestRun);
  }

  return {
    ...summary,
    runs: runRows.map((r) => mapAnalysisRunSummary(r)),
    issues: issueRows.map((i) => mapIssueSummary(i)),
  };
}

export async function analyzeProjectVersion(input: {
  projectId: string;
  versionId: string;
  actorId: string;
  ruleIds?: string[];
}): Promise<{ version: ProjectVersionDetail; run: AnalysisRunSummary }> {
  const version = await prisma.projectVersion.findFirst({
    where: { id: input.versionId, projectId: input.projectId },
    select: { id: true, datasetId: true, versionNumber: true },
  });

  if (!version) {
    throw new NotFoundError('Project version not found.');
  }

  const run = await runIntegrityAnalysis({
    projectId: input.projectId,
    datasetId: version.datasetId,
    actorId: input.actorId,
    ruleIds: input.ruleIds,
  });

  const updated = await getProjectVersionDetail(input.projectId, version.id);
  return { version: updated, run };
}

function mapTransactionRecords(
  rows: Array<{
    id: string;
    projectId: string;
    datasetId: string;
    sourceFileId: string;
    recordIndex: number;
    transactionId: string;
    eventId: string | null;
    serviceName: string;
    eventType: string;
    status: string;
    amount: Prisma.Decimal | null;
    currency: string | null;
    timestamp: Date;
    rawPayload: unknown;
  }>,
): NormalisedTransactionRecord[] {
  return rows.map((row) => ({
    id: row.id,
    projectId: row.projectId,
    datasetId: row.datasetId,
    sourceFileId: row.sourceFileId,
    recordIndex: row.recordIndex,
    transaction_id: row.transactionId,
    ...(row.eventId ? { event_id: row.eventId } : {}),
    service_name: row.serviceName,
    event_type: row.eventType,
    status: row.status,
    ...(row.amount !== null ? { amount: Number(row.amount.toString()) } : {}),
    ...(row.currency ? { currency: row.currency } : {}),
    timestamp: row.timestamp.toISOString(),
    rawPayload:
      row.rawPayload &&
      typeof row.rawPayload === 'object' &&
      !Array.isArray(row.rawPayload)
        ? (row.rawPayload as Record<string, unknown>)
        : {},
  }));
}

export async function compareProjectVersions(input: {
  projectId: string;
  baseVersionId: string;
  targetVersionId: string;
  baseRunId?: string;
  targetRunId?: string;
}): Promise<VersionComparisonResponse> {
  const [baseRow, targetRow, project, fallbackRules] = await Promise.all([
    prisma.projectVersion.findFirst({
      where: { id: input.baseVersionId, projectId: input.projectId },
      include: {
        dataset: { include: { sourceFiles: { orderBy: { filename: 'asc' } } } },
        analysisRun: { include: { dataset: { select: { name: true } } } },
        parentVersion: { select: { versionNumber: true } },
        createdBy: { select: { name: true } },
      },
    }),
    prisma.projectVersion.findFirst({
      where: { id: input.targetVersionId, projectId: input.projectId },
      include: {
        dataset: { include: { sourceFiles: { orderBy: { filename: 'asc' } } } },
        analysisRun: { include: { dataset: { select: { name: true } } } },
        parentVersion: { select: { versionNumber: true } },
        createdBy: { select: { name: true } },
      },
    }),
    prisma.project.findUnique({
      where: { id: input.projectId },
      select: { serviceMappings: true },
    }),
    listProjectRules(input.projectId),
  ]);

  if (!baseRow) {
    throw new NotFoundError('Base project version not found.');
  }
  if (!targetRow) {
    throw new NotFoundError('Target project version not found.');
  }

  const [baseRunRow, targetRunRow] = await Promise.all([
    input.baseRunId
      ? prisma.analysisRun.findFirst({
          where: {
            id: input.baseRunId,
            projectId: input.projectId,
            datasetId: baseRow.datasetId,
          },
          include: { dataset: { select: { name: true } } },
        })
      : baseRow.analysisRunId
        ? prisma.analysisRun.findFirst({
            where: { id: baseRow.analysisRunId, projectId: input.projectId },
            include: { dataset: { select: { name: true } } },
          })
        : prisma.analysisRun.findFirst({
            where: {
              projectId: input.projectId,
              datasetId: baseRow.datasetId,
              status: 'COMPLETED',
            },
            include: { dataset: { select: { name: true } } },
            orderBy: { createdAt: 'desc' },
          }),
    input.targetRunId
      ? prisma.analysisRun.findFirst({
          where: {
            id: input.targetRunId,
            projectId: input.projectId,
            datasetId: targetRow.datasetId,
          },
          include: { dataset: { select: { name: true } } },
        })
      : targetRow.analysisRunId
        ? prisma.analysisRun.findFirst({
            where: { id: targetRow.analysisRunId, projectId: input.projectId },
            include: { dataset: { select: { name: true } } },
          })
        : prisma.analysisRun.findFirst({
            where: {
              projectId: input.projectId,
              datasetId: targetRow.datasetId,
              status: 'COMPLETED',
            },
            include: { dataset: { select: { name: true } } },
            orderBy: { createdAt: 'desc' },
          }),
  ]);

  if (!baseRunRow) {
    throw new ValidationError(
      `Base version ${baseRow.versionNumber} has no completed integrity analysis run yet.`,
    );
  }
  if (!targetRunRow) {
    throw new ValidationError(
      `Target version ${targetRow.versionNumber} has no completed integrity analysis run yet.`,
    );
  }

  const [baseIssueRows, targetIssueRows, baseRecordRows, targetRecordRows] =
    await Promise.all([
      prisma.issue.findMany({
        where: { projectId: input.projectId, analysisRunId: baseRunRow.id },
        include: { evidence: true },
        orderBy: { issueCode: 'asc' },
      }),
      prisma.issue.findMany({
        where: { projectId: input.projectId, analysisRunId: targetRunRow.id },
        include: { evidence: true },
        orderBy: { issueCode: 'asc' },
      }),
      prisma.transactionRecord.findMany({
        where: { projectId: input.projectId, datasetId: baseRow.datasetId },
        orderBy: [{ timestamp: 'asc' }, { recordIndex: 'asc' }],
      }),
      prisma.transactionRecord.findMany({
        where: { projectId: input.projectId, datasetId: targetRow.datasetId },
        orderBy: [{ timestamp: 'asc' }, { recordIndex: 'asc' }],
      }),
    ]);

  const baseIssues: DetectedIssueSummary[] = baseIssueRows.map(mapIssueSummary);
  const targetIssues: DetectedIssueSummary[] =
    targetIssueRows.map(mapIssueSummary);

  return compareVersionSnapshots({
    projectId: input.projectId,
    baseVersion: mapProjectVersionSummary(baseRow),
    targetVersion: mapProjectVersionSummary(targetRow),
    baseRun: mapAnalysisRunSummary(baseRunRow),
    targetRun: mapAnalysisRunSummary(targetRunRow),
    baseRuleSnapshot: baseRunRow.ruleSnapshot,
    targetRuleSnapshot: targetRunRow.ruleSnapshot,
    baseIssues,
    targetIssues,
    baseRecords: mapTransactionRecords(baseRecordRows),
    targetRecords: mapTransactionRecords(targetRecordRows),
    fallbackProjectRules: fallbackRules,
    projectServiceMappings: parseServiceMappings(project?.serviceMappings),
  });
}

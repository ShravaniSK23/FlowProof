import type {
  CorrelatedTransactionSummary,
  DetectedIssueSummary,
  IssueCategory,
  IssueStatus,
  NormalisedTransactionRecord,
  SeverityLevel,
  TransactionTimelineResponse,
} from '@flowproof/shared';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import { correlateTransactions } from '../../engines/correlation/correlation-engine';
import { parseServiceMappings } from '../../engines/correlation/service-role-resolver';
import { buildTransactionTimeline } from '../../engines/evidence/timeline-builder';
import { NotFoundError } from '../../middleware/error-handler';

export interface ListTransactionsFilter {
  projectId: string;
  datasetId?: string;
  analysisRunId?: string;
  serviceName?: string;
  status?: string;
  transactionId?: string;
  page: number;
  limit: number;
}

function mapDbRecordToNormalised(row: {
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
}): NormalisedTransactionRecord {
  const rawObj =
    row.rawPayload &&
    typeof row.rawPayload === 'object' &&
    !Array.isArray(row.rawPayload)
      ? (row.rawPayload as Record<string, unknown>)
      : {};

  return {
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
    rawPayload: rawObj,
  };
}

export async function listNormalisedTransactions(
  filter: ListTransactionsFilter,
): Promise<{
  items: NormalisedTransactionRecord[];
  total: number;
  page: number;
  limit: number;
}> {
  let effectiveDatasetId = filter.datasetId;
  if (!effectiveDatasetId && filter.analysisRunId) {
    const run = await prisma.analysisRun.findFirst({
      where: { id: filter.analysisRunId, projectId: filter.projectId },
      select: { datasetId: true },
    });
    if (run) {
      effectiveDatasetId = run.datasetId;
    }
  }

  const where: Prisma.TransactionRecordWhereInput = {
    projectId: filter.projectId,
    ...(effectiveDatasetId ? { datasetId: effectiveDatasetId } : {}),
    ...(filter.serviceName
      ? { serviceName: { equals: filter.serviceName, mode: 'insensitive' } }
      : {}),
    ...(filter.status
      ? { status: { equals: filter.status, mode: 'insensitive' } }
      : {}),
    ...(filter.transactionId
      ? { transactionId: { contains: filter.transactionId, mode: 'insensitive' } }
      : {}),
  };

  const skip = (filter.page - 1) * filter.limit;
  const [rows, total] = await Promise.all([
    prisma.transactionRecord.findMany({
      where,
      orderBy: [{ timestamp: 'asc' }, { recordIndex: 'asc' }],
      skip,
      take: filter.limit,
    }),
    prisma.transactionRecord.count({ where }),
  ]);

  return {
    items: rows.map(mapDbRecordToNormalised),
    total,
    page: filter.page,
    limit: filter.limit,
  };
}

export async function listCorrelatedTransactions(
  projectId: string,
  datasetId: string | undefined,
  page: number,
  limit: number,
): Promise<{
  items: CorrelatedTransactionSummary[];
  total: number;
  page: number;
  limit: number;
  metrics: {
    totalTransactions: number;
    crossServiceTransactions: number;
    singleServiceTransactions: number;
    servicesDetected: string[];
    canCorrelate: boolean;
  };
}> {
  const rows = await prisma.transactionRecord.findMany({
    where: {
      projectId,
      ...(datasetId ? { datasetId } : {}),
    },
    orderBy: [{ timestamp: 'asc' }, { recordIndex: 'asc' }],
  });

  const normalised = rows.map(mapDbRecordToNormalised);
  const correlation = correlateTransactions(normalised);
  const skip = (page - 1) * limit;
  const pagedSummaries = correlation.summaries.slice(skip, skip + limit);

  return {
    items: pagedSummaries,
    total: correlation.totalTransactions,
    page,
    limit,
    metrics: {
      totalTransactions: correlation.totalTransactions,
      crossServiceTransactions: correlation.crossServiceTransactions,
      singleServiceTransactions: correlation.singleServiceTransactions,
      servicesDetected: correlation.servicesDetected,
      canCorrelate: correlation.canCorrelate,
    },
  };
}

export async function getTransactionTimeline(
  projectId: string,
  transactionId: string,
  datasetId?: string,
): Promise<TransactionTimelineResponse> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { workflow: true, serviceMappings: true },
  });
  if (!project) {
    throw new NotFoundError('Project not found.');
  }

  // If datasetId is not specified, pick the most recent dataset containing this transactionId
  let resolvedDatasetId = datasetId;
  if (!resolvedDatasetId) {
    const latestRecord = await prisma.transactionRecord.findFirst({
      where: { projectId, transactionId },
      orderBy: { createdAt: 'desc' },
      select: { datasetId: true },
    });
    resolvedDatasetId = latestRecord?.datasetId;
  }

  const recordRows = resolvedDatasetId
    ? await prisma.transactionRecord.findMany({
        where: { projectId, datasetId: resolvedDatasetId, transactionId },
        orderBy: [{ timestamp: 'asc' }, { recordIndex: 'asc' }],
      })
    : [];

  // Load latest run's issues for this transaction (or across latest run on that dataset)
  const latestRun = resolvedDatasetId
    ? await prisma.analysisRun.findFirst({
        where: { projectId, datasetId: resolvedDatasetId },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      })
    : await prisma.analysisRun.findFirst({
        where: { projectId },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      });

  const issueRows = await prisma.issue.findMany({
    where: {
      projectId,
      transactionId,
      ...(latestRun ? { analysisRunId: latestRun.id } : {}),
    },
    include: { evidence: true },
    orderBy: { issueCode: 'asc' },
  });

  if (recordRows.length === 0 && issueRows.length === 0) {
    throw new NotFoundError(
      `No records or issues found for transaction "${transactionId}".`,
    );
  }

  const mappedRecords = recordRows.map(mapDbRecordToNormalised);
  const mappedIssues: DetectedIssueSummary[] = issueRows.map((row) => ({
    id: row.id,
    issueCode: row.issueCode,
    projectId: row.projectId,
    analysisRunId: row.analysisRunId,
    ruleId: row.ruleId,
    ruleKey: row.ruleKey,
    transactionId: row.transactionId,
    affectedServices: row.affectedServices,
    category: row.category as IssueCategory,
    severity: row.severity as SeverityLevel,
    status: row.status as IssueStatus,
    title: row.title,
    description: row.description,
    expectedBehavior: row.expectedBehavior,
    actualBehavior: row.actualBehavior,
    detectedAt: row.detectedAt.toISOString(),
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    evidence: row.evidence.map((ev) => ({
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

  return buildTransactionTimeline({
    projectId,
    transactionId,
    records: mappedRecords,
    issues: mappedIssues,
    workflow: project.workflow,
    serviceMappings: parseServiceMappings(project.serviceMappings),
  });
}

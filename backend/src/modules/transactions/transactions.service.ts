import type {
  CorrelatedTransactionSummary,
  NormalisedTransactionRecord,
} from '@flowproof/shared';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import { correlateTransactions } from '../../engines/correlation/correlation-engine';

export interface ListTransactionsFilter {
  projectId: string;
  datasetId?: string;
  serviceName?: string;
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
  const where: Prisma.TransactionRecordWhereInput = {
    projectId: filter.projectId,
    ...(filter.datasetId ? { datasetId: filter.datasetId } : {}),
    ...(filter.serviceName ? { serviceName: filter.serviceName } : {}),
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

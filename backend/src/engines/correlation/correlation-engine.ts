import type {
  CorrelatedTransactionSummary,
  NormalisedTransactionRecord,
} from '@flowproof/shared';

export interface CorrelatedTransactionGroup {
  transactionId: string;
  services: string[];
  records: NormalisedTransactionRecord[];
  firstTimestamp: string;
  lastTimestamp: string;
  statuses: string[];
  isCrossService: boolean;
}

export interface UncorrelatableRecord {
  recordIndex: number;
  serviceName: string;
  reason: string;
}

export interface CorrelationResult {
  groups: CorrelatedTransactionGroup[];
  summaries: CorrelatedTransactionSummary[];
  uncorrelatableRecords: UncorrelatableRecord[];
  servicesDetected: string[];
  totalTransactions: number;
  crossServiceTransactions: number;
  singleServiceTransactions: number;
  canCorrelate: boolean;
  diagnosticMessage?: string;
}

function extractCorrelationKey(
  record: NormalisedTransactionRecord,
  correlationField?: string,
): string | null {
  if (correlationField && correlationField !== 'transaction_id') {
    const rawVal = record.rawPayload[correlationField];
    if (typeof rawVal === 'string' && rawVal.trim().length > 0) {
      return rawVal.trim();
    }
    if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
      return String(rawVal);
    }
  }
  const trimmed = record.transaction_id?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

export function correlateTransactions(
  records: NormalisedTransactionRecord[],
  options: { correlationField?: string } = {},
): CorrelationResult {
  const byTxn = new Map<string, NormalisedTransactionRecord[]>();
  const uncorrelatableRecords: UncorrelatableRecord[] = [];
  const allServices = new Set<string>();

  for (const record of records) {
    if (record.service_name) {
      allServices.add(record.service_name);
    }

    const key = extractCorrelationKey(record, options.correlationField);
    if (!key) {
      uncorrelatableRecords.push({
        recordIndex: record.recordIndex,
        serviceName: record.service_name || 'unknown',
        reason: `Missing correlation key "${options.correlationField ?? 'transaction_id'}".`,
      });
      continue;
    }

    const group = byTxn.get(key);
    if (group) {
      group.push(record);
    } else {
      byTxn.set(key, [record]);
    }
  }

  const sortedTxnIds = Array.from(byTxn.keys()).sort((a, b) =>
    a.localeCompare(b),
  );

  const groups: CorrelatedTransactionGroup[] = [];
  const summaries: CorrelatedTransactionSummary[] = [];
  let crossServiceTransactions = 0;
  let singleServiceTransactions = 0;

  for (const transactionId of sortedTxnIds) {
    const groupRecords = [...(byTxn.get(transactionId) ?? [])].sort((a, b) => {
      const timeDiff = Date.parse(a.timestamp) - Date.parse(b.timestamp);
      if (timeDiff !== 0) return timeDiff;
      const idxDiff = a.recordIndex - b.recordIndex;
      if (idxDiff !== 0) return idxDiff;
      const svcDiff = a.service_name.localeCompare(b.service_name);
      if (svcDiff !== 0) return svcDiff;
      return a.event_type.localeCompare(b.event_type);
    });

    const serviceSet = new Set<string>();
    const statusSet = new Set<string>();
    for (const rec of groupRecords) {
      serviceSet.add(rec.service_name);
      statusSet.add(rec.status);
    }

    const services = Array.from(serviceSet);
    const statuses = Array.from(statusSet);
    const isCrossService = services.length >= 2;
    if (isCrossService) {
      crossServiceTransactions += 1;
    } else {
      singleServiceTransactions += 1;
    }

    const firstTimestamp = groupRecords[0]!.timestamp;
    const lastTimestamp = groupRecords[groupRecords.length - 1]!.timestamp;

    groups.push({
      transactionId,
      services,
      records: groupRecords,
      firstTimestamp,
      lastTimestamp,
      statuses,
      isCrossService,
    });

    summaries.push({
      transactionId,
      services,
      eventCount: groupRecords.length,
      firstTimestamp,
      lastTimestamp,
      statuses,
      isCrossService,
    });
  }

  const servicesDetected = Array.from(allServices).sort((a, b) =>
    a.localeCompare(b),
  );

  let canCorrelate = groups.length > 0 && uncorrelatableRecords.length === 0;
  let diagnosticMessage: string | undefined;

  if (uncorrelatableRecords.length > 0) {
    canCorrelate = false;
    diagnosticMessage = `${uncorrelatableRecords.length} record(s) could not be correlated due to missing identifiers.`;
  } else if (servicesDetected.length >= 2 && crossServiceTransactions === 0) {
    canCorrelate = false;
    diagnosticMessage =
      'Multiple services were detected, but no records share a matching transaction_id across services. Verify your field mapping.';
  }

  return {
    groups,
    summaries,
    uncorrelatableRecords,
    servicesDetected,
    totalTransactions: groups.length,
    crossServiceTransactions,
    singleServiceTransactions,
    canCorrelate,
    ...(diagnosticMessage ? { diagnosticMessage } : {}),
  };
}

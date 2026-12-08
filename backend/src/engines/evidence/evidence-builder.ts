import type { NormalisedTransactionRecord } from '@flowproof/shared';

export interface EvidenceSnapshotDraft {
  transactionRecordId: string | null;
  serviceName: string;
  violatingFields: string[];
  recordSnapshot: Record<string, unknown>;
}

export function buildEvidenceSnapshots(
  records: NormalisedTransactionRecord[],
  violatingFields: string[],
): EvidenceSnapshotDraft[] {
  return records.map((rec) => ({
    transactionRecordId: rec.id ?? null,
    serviceName: rec.service_name,
    violatingFields,
    recordSnapshot: {
      transaction_id: rec.transaction_id,
      ...(rec.event_id ? { event_id: rec.event_id } : {}),
      service_name: rec.service_name,
      event_type: rec.event_type,
      status: rec.status,
      ...(rec.amount !== undefined ? { amount: rec.amount } : {}),
      ...(rec.currency ? { currency: rec.currency } : {}),
      timestamp: rec.timestamp,
      raw: rec.rawPayload,
    },
  }));
}

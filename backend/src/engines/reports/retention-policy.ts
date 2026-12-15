export interface RetentionDatasetCandidate {
  id: string;
  status: string;
  storagePath: string | null;
  createdAt: Date;
  recordCount: number;
}

export interface RetentionPolicyEvaluation {
  zipExpiredDatasetIds: string[];
  recordExpiredDatasetIds: string[];
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Pure retention policy evaluator determining which datasets have exceeded
 * configured ZIP storage retention or normalised transaction record retention.
 */
export function evaluateRetentionPolicy(input: {
  now: Date;
  zipRetentionDays: number;
  recordRetentionDays: number;
  datasets: RetentionDatasetCandidate[];
}): RetentionPolicyEvaluation {
  const nowMs = input.now.getTime();
  const zipExpiredDatasetIds: string[] = [];
  const recordExpiredDatasetIds: string[] = [];

  for (const ds of input.datasets) {
    const ageMs = nowMs - ds.createdAt.getTime();

    if (ds.storagePath) {
      if (input.zipRetentionDays === 0) {
        if (ds.status === 'NORMALISED' || ds.status === 'FAILED') {
          zipExpiredDatasetIds.push(ds.id);
        }
      } else if (ageMs >= input.zipRetentionDays * MS_PER_DAY) {
        zipExpiredDatasetIds.push(ds.id);
      }
    }

    if (ageMs >= input.recordRetentionDays * MS_PER_DAY) {
      recordExpiredDatasetIds.push(ds.id);
    }
  }

  return {
    zipExpiredDatasetIds,
    recordExpiredDatasetIds,
  };
}

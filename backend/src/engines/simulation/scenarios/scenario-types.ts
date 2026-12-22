import type {
  NormalisedTransactionRecord,
  ServiceRoleMappings,
  SimulationScenarioDefinition,
  SimulationScenarioKey,
} from '@flowproof/shared';
import {
  matchesExpectedServiceOrRole,
  matchesServiceName,
} from '../../correlation/service-role-resolver';

export interface ScenarioApplyParams {
  transactionId: string;
  targetService: string;
  serviceMappings?: ServiceRoleMappings;
  delaySeconds?: number;
  mutatedAmount?: number;
}

export interface ScenarioApplyResult {
  mutatedRecords: NormalisedTransactionRecord[];
  injectionSucceeded: boolean;
  failureReason?: string;
  mutationSummary: string;
}

export interface FailureScenarioModule {
  definition: SimulationScenarioDefinition;
  apply(
    isolatedCopy: NormalisedTransactionRecord[],
    params: ScenarioApplyParams,
  ): ScenarioApplyResult;
}

export function markSimulatedRecord(
  record: NormalisedTransactionRecord,
  scenarioKey: SimulationScenarioKey,
  note: string,
): NormalisedTransactionRecord {
  return {
    ...record,
    rawPayload: {
      ...record.rawPayload,
      __simulated: true,
      __scenario: scenarioKey,
      __simulationNote: note,
    },
  };
}

/**
 * Finds records on a transaction matching targetService, checking exact/decorator
 * match first and then central role resolution (project serviceMappings -> event_type -> aliases).
 */
export function findTargetRecords(
  records: NormalisedTransactionRecord[],
  transactionId: string,
  targetService: string,
  serviceMappings?: ServiceRoleMappings,
): NormalisedTransactionRecord[] {
  const txnRecs = records.filter((r) => r.transaction_id === transactionId);
  const directMatches = txnRecs.filter((r) =>
    matchesServiceName(r.service_name, targetService),
  );
  if (directMatches.length > 0) {
    return directMatches;
  }
  return txnRecs.filter((r) =>
    matchesExpectedServiceOrRole(r, targetService, serviceMappings),
  );
}

export function findAnchorTimestamp(
  records: NormalisedTransactionRecord[],
  transactionId: string,
): number {
  const txnRecs = records.filter((r) => r.transaction_id === transactionId);
  if (txnRecs.length === 0) return Date.now();
  return Math.min(...txnRecs.map((r) => Date.parse(r.timestamp)));
}

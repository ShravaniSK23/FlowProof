import type {
  NormalisedTransactionRecord,
  SimulationScenarioDefinition,
  SimulationScenarioKey,
} from '@flowproof/shared';
import { matchesServiceName } from '../../integrity/rule-evaluator';

export interface ScenarioApplyParams {
  transactionId: string;
  targetService: string;
  delaySeconds?: number;
  mutatedAmount?: number;
}

export interface ScenarioApplyResult {
  mutatedRecords: NormalisedTransactionRecord[];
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

export function findTargetRecords(
  records: NormalisedTransactionRecord[],
  transactionId: string,
  targetService: string,
): NormalisedTransactionRecord[] {
  return records.filter(
    (r) =>
      r.transaction_id === transactionId &&
      matchesServiceName(r.service_name, targetService),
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

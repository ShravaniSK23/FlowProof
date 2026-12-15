import {
  runSimulationItemSchema,
  type IntegrityRuleConfig,
  type NormalisedTransactionRecord,
  type ServiceRoleMappings,
  type SimulatedIssueSnapshot,
  type SimulationScenarioKey,
} from '@flowproof/shared';
import { integrityEngine } from '../integrity/integrity-engine';
import { getScenarioModule } from './scenario-registry';

export interface SimulationRequestItem {
  scenarioKey: SimulationScenarioKey;
  targetService?: string;
  transactionId?: string;
  delaySeconds?: number;
  mutatedAmount?: number;
  expectedBehavior?: string;
}

export interface RunSimulationInput {
  projectId: string;
  datasetId: string;
  baselineRecords: NormalisedTransactionRecord[];
  rules: IntegrityRuleConfig[];
  scenario: SimulationRequestItem;
  serviceMappings?: ServiceRoleMappings;
}

export interface SimulationExecutionResult {
  scenarioKey: SimulationScenarioKey;
  scenarioName: string;
  parameters: Record<string, unknown>;
  affectedTransactionId: string;
  expectedBehavior: string;
  observedResult: string;
  detected: boolean;
  totalRecords: number;
  issuesFound: number;
  simulatedIssues: SimulatedIssueSnapshot[];
  simulatedRecordsSample: NormalisedTransactionRecord[];
  mutationSummary: string;
}

export function cloneRecordsDeep(
  records: NormalisedTransactionRecord[],
): NormalisedTransactionRecord[] {
  return records.map((rec) => ({
    ...rec,
    rawPayload: JSON.parse(JSON.stringify(rec.rawPayload)) as Record<
      string,
      unknown
    >,
  }));
}

function selectTargetTransactionId(
  records: NormalisedTransactionRecord[],
  requestedTxnId?: string,
): string {
  if (requestedTxnId && requestedTxnId.trim().length > 0) {
    const exists = records.some((r) => r.transaction_id === requestedTxnId.trim());
    if (!exists) {
      throw new Error(
        `Transaction "${requestedTxnId.trim()}" does not exist in the selected baseline dataset.`,
      );
    }
    return requestedTxnId.trim();
  }

  // Deterministically select the first transaction in sorted order
  const uniqueTxns = Array.from(new Set(records.map((r) => r.transaction_id))).sort(
    (a, b) => a.localeCompare(b),
  );
  if (uniqueTxns.length === 0) {
    throw new Error('Baseline dataset contains no normalised transactions.');
  }
  return uniqueTxns[0]!;
}

export const simulationEngine = {
  runScenario(input: RunSimulationInput): SimulationExecutionResult {
    const parsedScenario = runSimulationItemSchema.parse(input.scenario);
    const scenarioModule = getScenarioModule(parsedScenario.scenarioKey);
    const def = scenarioModule.definition;

    // 1. Strictly clone baseline records into an isolated working copy
    const isolatedCopy = cloneRecordsDeep(input.baselineRecords);

    // 2. Determine target transaction & service
    const affectedTransactionId = selectTargetTransactionId(
      isolatedCopy,
      parsedScenario.transactionId,
    );
    const targetService =
      parsedScenario.targetService?.trim() || def.defaultTargetService;

    // 3. Apply deterministic data-driven mutation on the isolated copy
    const applied = scenarioModule.apply(isolatedCopy, {
      transactionId: affectedTransactionId,
      targetService,
      delaySeconds: parsedScenario.delaySeconds,
      mutatedAmount: parsedScenario.mutatedAmount,
    });

    // 4. Evaluate the isolated simulated copy through the shared Integrity Engine
    const analysis = integrityEngine.analyze({
      projectId: input.projectId,
      datasetId: input.datasetId,
      records: applied.mutatedRecords,
      rules: input.rules,
      serviceMappings: input.serviceMappings,
    });

    const txnIssues = analysis.issues.filter(
      (issue) => issue.transactionId === affectedTransactionId,
    );
    const matchingIssues = txnIssues.filter((issue) =>
      def.expectedCategories.includes(issue.category),
    );
    const detected = matchingIssues.length > 0;

    const expectedBehavior =
      parsedScenario.expectedBehavior?.trim() || def.defaultExpectedBehavior;

    const observedResult = detected
      ? `Detected ${matchingIssues.map((i) => i.category).join(', ')} on ${affectedTransactionId}: ${matchingIssues[0]!.actualBehavior}`
      : txnIssues.length > 0
        ? `Target scenario (${def.expectedCategories.join('/')}) not detected on ${affectedTransactionId}; observed ${txnIssues.map((i) => i.category).join(', ')}.`
        : `No integrity violation detected on ${affectedTransactionId} after applying ${def.name}.`;

    const simulatedIssues: SimulatedIssueSnapshot[] = txnIssues.map((issue) => ({
      ruleKey: issue.ruleKey,
      transactionId: issue.transactionId,
      affectedServices: issue.affectedServices,
      category: issue.category,
      severity: issue.severity,
      title: issue.title,
      description: issue.description,
      expectedBehavior: issue.expectedBehavior,
      actualBehavior: issue.actualBehavior,
      evidenceCount: issue.evidence.length,
    }));

    const simulatedRecordsSample = applied.mutatedRecords
      .filter((r) => r.transaction_id === affectedTransactionId)
      .slice(0, 10);

    return {
      scenarioKey: def.key,
      scenarioName: def.name,
      parameters: {
        targetService,
        transactionId: affectedTransactionId,
        ...(parsedScenario.delaySeconds !== undefined
          ? { delaySeconds: parsedScenario.delaySeconds }
          : {}),
        ...(parsedScenario.mutatedAmount !== undefined
          ? { mutatedAmount: parsedScenario.mutatedAmount }
          : {}),
      },
      affectedTransactionId,
      expectedBehavior,
      observedResult,
      detected,
      totalRecords: applied.mutatedRecords.length,
      issuesFound: txnIssues.length,
      simulatedIssues,
      simulatedRecordsSample,
      mutationSummary: applied.mutationSummary,
    };
  },
};

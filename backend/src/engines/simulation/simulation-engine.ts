import {
  runSimulationItemSchema,
  type IntegrityRuleConfig,
  type NormalisedTransactionRecord,
  type ServiceRoleMappings,
  type SimulatedIssueSnapshot,
  type SimulationActualFindings,
  type SimulationActualIssueComparison,
  type SimulationEvidenceReference,
  type SimulationExpectedFindings,
  type SimulationOutcome,
  type SimulationRuleEvaluationSummary,
  type SimulationScenarioDefinition,
  type SimulationScenarioKey,
} from '@flowproof/shared';
import { correlateTransactions } from '../correlation/correlation-engine';
import {
  matchesServiceName,
  resolveExpectedLogicalRole,
  resolveRecordLogicalRole,
} from '../correlation/service-role-resolver';
import { integrityEngine, type DetectedIssueResult } from '../integrity/integrity-engine';
import { evaluateSingleRuleForGroup } from '../integrity/rule-evaluator';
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
  allRules?: IntegrityRuleConfig[];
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
  outcome: SimulationOutcome;
  injectionSucceeded: boolean;
  mutationSummary: string;
  expectedFindings: SimulationExpectedFindings;
  actualFindings: SimulationActualFindings;
  evidenceReferences: SimulationEvidenceReference[];
  totalRecords: number;
  issuesFound: number;
  simulatedIssues: SimulatedIssueSnapshot[];
  simulatedRecordsSample: NormalisedTransactionRecord[];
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
    const trimmed = requestedTxnId.trim();
    const exists = records.some((r) => r.transaction_id === trimmed);
    if (!exists) {
      throw new Error(
        `Transaction "${trimmed}" does not exist in the selected baseline dataset.`,
      );
    }
    return trimmed;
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

function ruleMatchesTargetService(
  rule: IntegrityRuleConfig,
  targetService: string,
  serviceMappings?: ServiceRoleMappings,
): boolean {
  const targetRole = resolveExpectedLogicalRole(targetService, serviceMappings);
  const candidates = [rule.sourceService, rule.targetService].filter(
    (s): s is string => Boolean(s),
  );
  for (const svc of candidates) {
    if (matchesServiceName(svc, targetService)) return true;
    const svcRole = resolveExpectedLogicalRole(svc, serviceMappings);
    if (targetRole && svcRole && svcRole === targetRole) return true;
  }
  return false;
}

function isRuleRelevantForScenario(
  rule: IntegrityRuleConfig,
  def: SimulationScenarioDefinition,
  targetService: string,
  serviceMappings?: ServiceRoleMappings,
): boolean {
  if (def.expectedCategories.includes(rule.category)) {
    // Only count predefined missing-order / missing-ledger if aligned with targetService when targetService is explicit
    if (
      rule.isPredefined &&
      def.key === 'MISSING_EVENT' &&
      !ruleMatchesTargetService(rule, targetService, serviceMappings)
    ) {
      return false;
    }
    return true;
  }

  if (
    rule.ruleKey === 'PREDEFINED_SEQUENCE_AND_DELAY' &&
    def.expectedCategories.includes('UNEXPECTED_SEQUENCE')
  ) {
    return true;
  }

  if (
    !rule.isPredefined &&
    ruleMatchesTargetService(rule, targetService, serviceMappings)
  ) {
    if (def.key === 'MISSING_EVENT' && rule.conditionType === 'REQUIRED') {
      return true;
    }
    if (
      (def.key === 'DUPLICATE_WEBHOOK' ||
        def.key === 'DUPLICATE_TRANSACTION_REQUEST' ||
        def.key === 'CONCURRENT_REQUESTS') &&
      rule.conditionType === 'UNIQUE'
    ) {
      return true;
    }
    if (def.key === 'AMOUNT_MISMATCH' && rule.conditionType === 'COMPARE') {
      return true;
    }
    if (
      (def.key === 'DELAYED_EVENT' || def.key === 'OUT_OF_ORDER_EVENTS') &&
      rule.conditionType === 'SEQUENCE_DELAY'
    ) {
      return true;
    }
  }

  return false;
}

function validateScenarioConfiguration(
  def: SimulationScenarioDefinition,
  parsedScenario: SimulationRequestItem,
  targetService: string,
  txnRecords: NormalisedTransactionRecord[],
  allRules: IntegrityRuleConfig[],
  serviceMappings?: ServiceRoleMappings,
): void {
  if (parsedScenario.delaySeconds !== undefined && !def.supportsDelaySeconds) {
    throw new Error(
      `Invalid scenario configuration: "delaySeconds" is only supported for DELAYED_EVENT (not ${def.key}).`,
    );
  }

  if (parsedScenario.mutatedAmount !== undefined && !def.supportsAmount) {
    throw new Error(
      `Invalid scenario configuration: "mutatedAmount" is only supported for AMOUNT_MISMATCH (not ${def.key}).`,
    );
  }

  const resolvedFromName = resolveExpectedLogicalRole(
    targetService,
    serviceMappings,
  );
  const matchingBaselineRec = txnRecords.find((r) =>
    matchesServiceName(r.service_name, targetService),
  );
  const resolvedFromRecord = matchingBaselineRec
    ? resolveRecordLogicalRole(matchingBaselineRec, serviceMappings)
    : null;
  const effectiveRole = resolvedFromName ?? resolvedFromRecord;

  const builtInSupported =
    effectiveRole !== null && def.supportedTargetRoles.includes(effectiveRole);
  const customRuleSupported = allRules.some(
    (rule) =>
      !rule.isPredefined &&
      isRuleRelevantForScenario(rule, def, targetService, serviceMappings),
  );

  if (!builtInSupported && !customRuleSupported) {
    throw new Error(
      `Invalid scenario configuration: targetService "${targetService}" is not supported for scenario ${def.name} (${def.key}). Expected a service mapping to ${def.supportedTargetRoles.join(', ')} or covered by a matching rule.`,
    );
  }
}

function evaluateRulesMapForTxn(
  records: NormalisedTransactionRecord[],
  transactionId: string,
  rules: IntegrityRuleConfig[],
  serviceMappings?: ServiceRoleMappings,
): Map<string, 'PASS' | 'FAIL' | 'INCONCLUSIVE'> {
  const outcomes = new Map<string, 'PASS' | 'FAIL' | 'INCONCLUSIVE'>();
  const correlation = correlateTransactions(records);
  const group = correlation.groups.find(
    (g) => g.transactionId === transactionId,
  );
  if (!group) {
    return outcomes;
  }

  for (const rule of rules) {
    const res = evaluateSingleRuleForGroup(rule, group, serviceMappings);
    outcomes.set(rule.ruleKey, res.outcome);
  }
  return outcomes;
}

function extractEvidenceReferences(
  issue: DetectedIssueResult,
): SimulationEvidenceReference[] {
  return issue.evidence.map((ev) => {
    const snap = ev.recordSnapshot;
    const simulated = Boolean(
      snap.raw &&
        typeof snap.raw === 'object' &&
        !Array.isArray(snap.raw) &&
        (snap.raw as Record<string, unknown>).__simulated === true,
    );
    const simulationNote =
      snap.raw &&
      typeof snap.raw === 'object' &&
      !Array.isArray(snap.raw) &&
      typeof (snap.raw as Record<string, unknown>).__simulationNote === 'string'
        ? ((snap.raw as Record<string, unknown>).__simulationNote as string)
        : undefined;

    return {
      transactionRecordId: ev.transactionRecordId,
      eventId: typeof snap.event_id === 'string' ? snap.event_id : null,
      serviceName: ev.serviceName,
      eventType: typeof snap.event_type === 'string' ? snap.event_type : 'UNKNOWN',
      status: typeof snap.status === 'string' ? snap.status : 'UNKNOWN',
      timestamp: typeof snap.timestamp === 'string' ? snap.timestamp : '',
      violatingFields: ev.violatingFields,
      ruleKey: issue.ruleKey,
      category: issue.category,
      simulated,
      ...(simulationNote ? { simulationNote } : {}),
    };
  });
}

function deduplicateEvidenceReferences(
  refs: SimulationEvidenceReference[],
): SimulationEvidenceReference[] {
  const seen = new Set<string>();
  const out: SimulationEvidenceReference[] = [];
  for (const ref of refs) {
    const key = [
      ref.ruleKey,
      ref.category,
      ref.transactionRecordId ?? '',
      ref.eventId ?? '',
      ref.serviceName,
      ref.eventType,
      ref.timestamp,
      ref.simulated ? '1' : '0',
    ].join('::');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(ref);
  }
  return out;
}

export const simulationEngine = {
  runScenario(input: RunSimulationInput): SimulationExecutionResult {
    const parsedScenario = runSimulationItemSchema.parse(input.scenario);
    const scenarioModule = getScenarioModule(parsedScenario.scenarioKey);
    const def = scenarioModule.definition;

    const baselineCopy = cloneRecordsDeep(input.baselineRecords);
    const affectedTransactionId = selectTargetTransactionId(
      baselineCopy,
      parsedScenario.transactionId,
    );
    const targetService =
      parsedScenario.targetService?.trim() || def.defaultTargetService;

    const baselineTxnRecords = baselineCopy.filter(
      (r) => r.transaction_id === affectedTransactionId,
    );
    const allProjectRules = input.allRules ?? input.rules;
    const enabledRules = input.rules.filter((r) => r.enabled);

    // 1. Validate scenario & targetService configuration
    validateScenarioConfiguration(
      def,
      parsedScenario,
      targetService,
      baselineTxnRecords,
      allProjectRules,
      input.serviceMappings,
    );

    const relevantEnabledRules = enabledRules.filter((rule) =>
      isRuleRelevantForScenario(
        rule,
        def,
        targetService,
        input.serviceMappings,
      ),
    );
    const relevantRuleKeySet = new Set(relevantEnabledRules.map((r) => r.ruleKey));

    const expectedBehavior =
      parsedScenario.expectedBehavior?.trim() || def.defaultExpectedBehavior;

    const expectedFindings: SimulationExpectedFindings = {
      targetService,
      expectedCategories: [...def.expectedCategories],
      expectedRuleKeys: relevantEnabledRules.map((r) => r.ruleKey),
      expectedBehavior,
    };

    // 2. Analyze unmodified baseline before injecting any failure
    const baselineAnalysis = integrityEngine.analyze({
      projectId: input.projectId,
      datasetId: input.datasetId,
      records: baselineCopy,
      rules: enabledRules,
      serviceMappings: input.serviceMappings,
    });
    const baselineTxnIssues = baselineAnalysis.issues.filter(
      (issue) => issue.transactionId === affectedTransactionId,
    );
    const baselineFingerprints = new Set(
      baselineTxnIssues.map((issue) => issue.fingerprint),
    );
    const baselineEvalMap = evaluateRulesMapForTxn(
      baselineCopy,
      affectedTransactionId,
      relevantEnabledRules,
      input.serviceMappings,
    );

    // 3. Apply deterministic data-driven mutation on an isolated copy
    const isolatedCopy = cloneRecordsDeep(input.baselineRecords);
    const applied = scenarioModule.apply(isolatedCopy, {
      transactionId: affectedTransactionId,
      targetService,
      serviceMappings: input.serviceMappings,
      delaySeconds: parsedScenario.delaySeconds,
      mutatedAmount: parsedScenario.mutatedAmount,
    });

    const baseParameters: Record<string, unknown> = {
      targetService,
      transactionId: affectedTransactionId,
      ...(parsedScenario.delaySeconds !== undefined
        ? { delaySeconds: parsedScenario.delaySeconds }
        : {}),
      ...(parsedScenario.mutatedAmount !== undefined
        ? { mutatedAmount: parsedScenario.mutatedAmount }
        : {}),
    };

    if (!applied.injectionSucceeded) {
      const outcomeReason = applied.failureReason ?? applied.mutationSummary;
      const baselineComparisons: SimulationActualIssueComparison[] =
        baselineTxnIssues.map((issue) => ({
          fingerprint: issue.fingerprint,
          ruleKey: issue.ruleKey,
          category: issue.category,
          severity: issue.severity,
          title: issue.title,
          actualBehavior: issue.actualBehavior,
          affectedServices: issue.affectedServices,
          origin: 'PREEXISTING_IN_BASELINE',
          matchesExpected:
            def.expectedCategories.includes(issue.category) ||
            relevantRuleKeySet.has(issue.ruleKey),
          evidenceReferences: extractEvidenceReferences(issue),
        }));

      const ruleEvaluations: SimulationRuleEvaluationSummary[] =
        relevantEnabledRules.map((rule) => {
          const baseOutcome = baselineEvalMap.get(rule.ruleKey) ?? 'INCONCLUSIVE';
          return {
            ruleKey: rule.ruleKey,
            ruleName: rule.name,
            baselineOutcome: baseOutcome,
            simulatedOutcome: baseOutcome,
          };
        });

      return {
        scenarioKey: def.key,
        scenarioName: def.name,
        parameters: baseParameters,
        affectedTransactionId,
        expectedBehavior,
        observedResult: `Injection failed: ${outcomeReason}`,
        detected: false,
        outcome: 'INJECTION_FAILED',
        injectionSucceeded: false,
        mutationSummary: applied.mutationSummary,
        expectedFindings,
        actualFindings: {
          baselineIssueFingerprints: Array.from(baselineFingerprints),
          baselineIssuesCount: baselineTxnIssues.length,
          simulatedIssuesCount: 0,
          newlyIntroducedIssuesCount: 0,
          matchingNewIssuesCount: 0,
          preexistingMatchingIssuesCount: baselineComparisons.filter(
            (c) => c.matchesExpected,
          ).length,
          outcomeReason,
          ruleEvaluations,
          issues: baselineComparisons,
        },
        evidenceReferences: [],
        totalRecords: baselineCopy.length,
        issuesFound: 0,
        simulatedIssues: [],
        simulatedRecordsSample: baselineTxnRecords.slice(0, 10),
      };
    }

    // 4. Evaluate mutated isolated copy through the real Integrity Engine
    const simulatedAnalysis = integrityEngine.analyze({
      projectId: input.projectId,
      datasetId: input.datasetId,
      records: applied.mutatedRecords,
      rules: enabledRules,
      serviceMappings: input.serviceMappings,
    });

    const simulatedTxnIssues = simulatedAnalysis.issues.filter(
      (issue) => issue.transactionId === affectedTransactionId,
    );
    const simulatedEvalMap = evaluateRulesMapForTxn(
      applied.mutatedRecords,
      affectedTransactionId,
      relevantEnabledRules,
      input.serviceMappings,
    );

    const ruleEvaluations: SimulationRuleEvaluationSummary[] =
      relevantEnabledRules.map((rule) => ({
        ruleKey: rule.ruleKey,
        ruleName: rule.name,
        baselineOutcome: baselineEvalMap.get(rule.ruleKey) ?? 'INCONCLUSIVE',
        simulatedOutcome: simulatedEvalMap.get(rule.ruleKey) ?? 'INCONCLUSIVE',
      }));

    const isIssueExpectedMatch = (issue: DetectedIssueResult): boolean => {
      if (def.expectedCategories.includes(issue.category)) {
        return true;
      }
      if (relevantRuleKeySet.has(issue.ruleKey)) {
        // Guard against unrelated sequence outcome if a sequence rule produced delay instead of sequence or vice versa
        if (
          def.key === 'OUT_OF_ORDER_EVENTS' &&
          issue.category === 'DELAYED_EVENT'
        ) {
          return false;
        }
        return true;
      }
      return false;
    };

    const enrichedComparisons: SimulationActualIssueComparison[] = [];
    const issueSnapshotsWithMeta: SimulatedIssueSnapshot[] = [];
    const collectedEvidenceRefs: SimulationEvidenceReference[] = [];

    for (const issue of simulatedTxnIssues) {
      const origin: 'NEW_IN_SIMULATION' | 'PREEXISTING_IN_BASELINE' =
        baselineFingerprints.has(issue.fingerprint)
          ? 'PREEXISTING_IN_BASELINE'
          : 'NEW_IN_SIMULATION';
      const matchesExpected = isIssueExpectedMatch(issue);
      const refs = extractEvidenceReferences(issue);

      if (origin === 'NEW_IN_SIMULATION') {
        collectedEvidenceRefs.push(...refs);
      }

      enrichedComparisons.push({
        fingerprint: issue.fingerprint,
        ruleKey: issue.ruleKey,
        category: issue.category,
        severity: issue.severity,
        title: issue.title,
        actualBehavior: issue.actualBehavior,
        affectedServices: issue.affectedServices,
        origin,
        matchesExpected,
        evidenceReferences: refs,
      });

      issueSnapshotsWithMeta.push({
        ruleKey: issue.ruleKey,
        fingerprint: issue.fingerprint,
        transactionId: issue.transactionId,
        affectedServices: issue.affectedServices,
        category: issue.category,
        severity: issue.severity,
        title: issue.title,
        description: issue.description,
        expectedBehavior: issue.expectedBehavior,
        actualBehavior: issue.actualBehavior,
        evidenceCount: issue.evidence.length,
        origin,
        matchesExpected,
        evidenceReferences: refs,
      });
    }

    const newlyIntroducedComparisons = enrichedComparisons.filter(
      (c) => c.origin === 'NEW_IN_SIMULATION',
    );
    const matchingNewComparisons = newlyIntroducedComparisons.filter(
      (c) => c.matchesExpected,
    );
    const preexistingMatchingComparisons = enrichedComparisons.filter(
      (c) => c.origin === 'PREEXISTING_IN_BASELINE' && c.matchesExpected,
    );

    // 5. Compute one of the four accurate outcomes
    let outcome: SimulationOutcome;
    let outcomeReason: string;
    let observedResult: string;

    if (matchingNewComparisons.length > 0) {
      outcome = 'DETECTED';
      outcomeReason = `Detected ${matchingNewComparisons.length} newly introduced matching issue(s): ${matchingNewComparisons.map((i) => i.category).join(', ')}.`;
      observedResult = `Detected new ${matchingNewComparisons.map((i) => i.category).join(', ')} on ${affectedTransactionId}: ${matchingNewComparisons[0]!.actualBehavior}`;
    } else if (preexistingMatchingComparisons.length > 0) {
      outcome = 'INCONCLUSIVE';
      outcomeReason = `Target transaction ${affectedTransactionId} already violated ${def.expectedCategories.join('/')} in the baseline dataset prior to simulation; newly injected failure detection is inconclusive.`;
      observedResult = `Inconclusive: ${affectedTransactionId} already failed ${preexistingMatchingComparisons.map((i) => i.category).join(', ')} in baseline prior to simulation.`;
    } else if (
      ruleEvaluations.length > 0 &&
      ruleEvaluations.every((ev) => ev.simulatedOutcome === 'INCONCLUSIVE')
    ) {
      outcome = 'INCONCLUSIVE';
      outcomeReason = `Injection succeeded (${applied.mutationSummary}), but all ${ruleEvaluations.length} relevant enabled integrity rule(s) returned INCONCLUSIVE on ${affectedTransactionId} due to missing prerequisite events or fields.`;
      observedResult = `Inconclusive: Integrity Engine could not complete relevant checks on ${affectedTransactionId} (prerequisite events/fields missing).`;
    } else {
      outcome = 'NOT_DETECTED';
      const unrelatedNew = newlyIntroducedComparisons.filter(
        (c) => !c.matchesExpected,
      );
      if (ruleEvaluations.length === 0) {
        outcomeReason = `Injection succeeded (${applied.mutationSummary}), but no enabled rule covers ${def.name} on "${targetService}".`;
      } else {
        outcomeReason = `Injection succeeded (${applied.mutationSummary}), and relevant enabled rules passed without raising ${def.expectedCategories.join('/')}.`;
      }
      observedResult =
        unrelatedNew.length > 0
          ? `Expected failure (${def.expectedCategories.join('/')}) not detected on ${affectedTransactionId}; observed unrelated new finding(s): ${unrelatedNew.map((i) => i.category).join(', ')}.`
          : `Expected failure (${def.expectedCategories.join('/')}) not detected on ${affectedTransactionId} after applying ${def.name}.`;
    }

    // Prioritize newly introduced issues in simulatedIssues while marking origin cleanly
    const orderedSimulatedIssues = [
      ...issueSnapshotsWithMeta.filter((i) => i.origin === 'NEW_IN_SIMULATION'),
      ...issueSnapshotsWithMeta.filter(
        (i) => i.origin === 'PREEXISTING_IN_BASELINE',
      ),
    ];

    const simulatedRecordsSample = applied.mutatedRecords
      .filter((r) => r.transaction_id === affectedTransactionId)
      .slice(0, 10);

    const evidenceReferences = deduplicateEvidenceReferences(
      collectedEvidenceRefs.length > 0
        ? collectedEvidenceRefs
        : simulatedTxnIssues.flatMap(extractEvidenceReferences),
    );

    return {
      scenarioKey: def.key,
      scenarioName: def.name,
      parameters: baseParameters,
      affectedTransactionId,
      expectedBehavior,
      observedResult,
      detected: outcome === 'DETECTED',
      outcome,
      injectionSucceeded: true,
      mutationSummary: applied.mutationSummary,
      expectedFindings,
      actualFindings: {
        baselineIssueFingerprints: Array.from(baselineFingerprints),
        baselineIssuesCount: baselineTxnIssues.length,
        simulatedIssuesCount: simulatedTxnIssues.length,
        newlyIntroducedIssuesCount: newlyIntroducedComparisons.length,
        matchingNewIssuesCount: matchingNewComparisons.length,
        preexistingMatchingIssuesCount: preexistingMatchingComparisons.length,
        outcomeReason,
        ruleEvaluations,
        issues: enrichedComparisons,
      },
      evidenceReferences,
      totalRecords: applied.mutatedRecords.length,
      issuesFound: newlyIntroducedComparisons.length,
      simulatedIssues: orderedSimulatedIssues,
      simulatedRecordsSample,
    };
  },
};

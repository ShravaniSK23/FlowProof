import { describe, expect, it } from 'vitest';
import {
  type IntegrityRuleConfig,
  type NormalisedTransactionRecord,
  type SimulationScenarioKey,
} from '@flowproof/shared';
import { PREDEFINED_RULES } from '../../src/engines/integrity/predefined-rules';
import {
  getScenarioModule,
  SCENARIO_DEFINITIONS,
} from '../../src/engines/simulation/scenario-registry';
import { simulationEngine } from '../../src/engines/simulation/simulation-engine';

function buildRules(): IntegrityRuleConfig[] {
  return PREDEFINED_RULES.map((def, idx) => ({
    id: `rule-${idx + 1}`,
    projectId: 'proj-sim',
    ruleKey: def.ruleKey,
    name: def.name,
    description: def.description,
    category: def.category,
    conditionType: def.conditionType,
    isPredefined: true,
    enabled: true,
    severity: def.severity,
    sourceService: def.sourceService,
    targetService: def.targetService,
    sourceField: def.sourceField,
    targetField: def.targetField,
    operator: def.operator,
    thresholdSeconds: def.thresholdSeconds,
    expectedBehavior: def.expectedBehavior,
    version: 1,
    createdAt: '2026-12-10T10:00:00.000Z',
    updatedAt: '2026-12-10T10:00:00.000Z',
  }));
}

function buildConsistentBaseline(): NormalisedTransactionRecord[] {
  return [
    {
      id: 'rec-pay-1',
      transaction_id: 'TXN-SIM-1',
      event_id: 'PAY-1',
      service_name: 'payment',
      event_type: 'PAYMENT_COMPLETED',
      status: 'SUCCESS',
      amount: 5000,
      currency: 'INR',
      timestamp: '2026-12-10T10:00:00.000Z',
      recordIndex: 0,
      rawPayload: { transaction_id: 'TXN-SIM-1', amount: 5000 },
    },
    {
      id: 'rec-ord-1',
      transaction_id: 'TXN-SIM-1',
      event_id: 'ORD-1',
      service_name: 'order',
      event_type: 'ORDER_CONFIRMED',
      status: 'SUCCESS',
      timestamp: '2026-12-10T10:00:04.000Z',
      recordIndex: 0,
      rawPayload: { transaction_id: 'TXN-SIM-1', status: 'SUCCESS' },
    },
    {
      id: 'rec-wh-1',
      transaction_id: 'TXN-SIM-1',
      event_id: 'WH-1',
      service_name: 'webhook',
      event_type: 'PAYMENT_WEBHOOK',
      status: 'SUCCESS',
      timestamp: '2026-12-10T10:00:06.000Z',
      recordIndex: 0,
      rawPayload: { transaction_id: 'TXN-SIM-1', event_id: 'WH-1' },
    },
    {
      id: 'rec-ldg-1',
      transaction_id: 'TXN-SIM-1',
      event_id: 'LDG-1',
      service_name: 'ledger',
      event_type: 'LEDGER_CREDIT',
      status: 'SUCCESS',
      amount: 5000,
      currency: 'INR',
      timestamp: '2026-12-10T10:00:08.000Z',
      recordIndex: 0,
      rawPayload: { transaction_id: 'TXN-SIM-1', amount: 5000 },
    },
  ];
}

describe('Failure Simulation Engine & Scenario Registry (Unit)', () => {
  const rules = buildRules();

  it('registers all 8 MVP failure scenarios and rejects unknown keys', () => {
    expect(SCENARIO_DEFINITIONS).toHaveLength(8);
    expect(() =>
      getScenarioModule('NON_EXISTENT' as SimulationScenarioKey),
    ).toThrow(/Unknown simulation scenario/);
  });

  it('rejects invalid scenario parameters and unknown transaction IDs', () => {
    const baseline = buildConsistentBaseline();

    expect(() =>
      simulationEngine.runScenario({
        projectId: 'proj-sim',
        datasetId: 'ds-sim',
        baselineRecords: baseline,
        rules,
        scenario: {
          scenarioKey: 'DELAYED_EVENT',
          delaySeconds: -10,
        },
      }),
    ).toThrow();

    expect(() =>
      simulationEngine.runScenario({
        projectId: 'proj-sim',
        datasetId: 'ds-sim',
        baselineRecords: baseline,
        rules,
        scenario: {
          scenarioKey: 'MISSING_EVENT',
          transactionId: 'DOES_NOT_EXIST',
        },
      }),
    ).toThrow(/does not exist/);
  });

  it.each<[SimulationScenarioKey, Record<string, unknown>]>([
    ['DUPLICATE_WEBHOOK', {}],
    ['DUPLICATE_TRANSACTION_REQUEST', {}],
    ['MISSING_EVENT', { targetService: 'ledger' }],
    ['DELAYED_EVENT', { delaySeconds: 900 }],
    ['AMOUNT_MISMATCH', { mutatedAmount: 9500 }],
    ['SERVICE_FAILURE', { targetService: 'order' }],
    ['CONCURRENT_REQUESTS', {}],
    ['OUT_OF_ORDER_EVENTS', {}],
  ])(
    'executes %s deterministically and detects the expected failure',
    (scenarioKey, extraParams) => {
      const baseline = buildConsistentBaseline();
      const baselineSnapshotBefore = JSON.stringify(baseline);

      const resA = simulationEngine.runScenario({
        projectId: 'proj-sim',
        datasetId: 'ds-sim',
        baselineRecords: baseline,
        rules,
        scenario: {
          scenarioKey,
          ...extraParams,
        },
      });

      const resB = simulationEngine.runScenario({
        projectId: 'proj-sim',
        datasetId: 'ds-sim',
        baselineRecords: baseline,
        rules,
        scenario: {
          scenarioKey,
          ...extraParams,
        },
      });

      expect(resA.detected).toBe(true);
      expect(resA.outcome).toBe('DETECTED');
      expect(resA.injectionSucceeded).toBe(true);
      expect(resA.mutationSummary.length).toBeGreaterThan(0);
      expect(resA.expectedFindings.expectedCategories.length).toBeGreaterThanOrEqual(1);
      expect(resA.actualFindings.matchingNewIssuesCount).toBeGreaterThanOrEqual(1);
      expect(resA.evidenceReferences.length).toBeGreaterThanOrEqual(1);
      expect(resA.affectedTransactionId).toBe('TXN-SIM-1');
      expect(resA.issuesFound).toBeGreaterThanOrEqual(1);
      expect(resA).toEqual(resB);

      // Baseline array and rawPayloads remain strictly untouched
      expect(JSON.stringify(baseline)).toBe(baselineSnapshotBefore);
    },
  );

  it('rejects invalid targetService and incompatible optional parameters', () => {
    const baseline = buildConsistentBaseline();

    expect(() =>
      simulationEngine.runScenario({
        projectId: 'proj-sim',
        datasetId: 'ds-sim',
        baselineRecords: baseline,
        rules,
        scenario: {
          scenarioKey: 'MISSING_EVENT',
          delaySeconds: 120,
        },
      }),
    ).toThrow(/delaySeconds.*only supported for DELAYED_EVENT/i);

    expect(() =>
      simulationEngine.runScenario({
        projectId: 'proj-sim',
        datasetId: 'ds-sim',
        baselineRecords: baseline,
        rules,
        scenario: {
          scenarioKey: 'SERVICE_FAILURE',
          mutatedAmount: 500,
        },
      }),
    ).toThrow(/mutatedAmount.*only supported for AMOUNT_MISMATCH/i);

    expect(() =>
      simulationEngine.runScenario({
        projectId: 'proj-sim',
        datasetId: 'ds-sim',
        baselineRecords: baseline,
        rules,
        scenario: {
          scenarioKey: 'MISSING_EVENT',
          targetService: 'webhook',
        },
      }),
    ).toThrow(/Invalid scenario configuration/i);

    expect(() =>
      simulationEngine.runScenario({
        projectId: 'proj-sim',
        datasetId: 'ds-sim',
        baselineRecords: baseline,
        rules,
        scenario: {
          scenarioKey: 'OUT_OF_ORDER_EVENTS',
          targetService: 'payment',
        },
      }),
    ).toThrow(/Invalid scenario configuration/i);
  });

  it('resolves non-canonical service names via project serviceMappings and role aliases', () => {
    const mappedBaseline: NormalisedTransactionRecord[] = [
      {
        id: 'm-pay',
        transaction_id: 'TXN-MAP-1',
        event_id: 'CHK-1',
        service_name: 'checkout_gateway',
        event_type: 'PAYMENT_CAPTURED',
        status: 'SUCCESS',
        amount: 2500,
        currency: 'INR',
        timestamp: '2026-12-10T10:00:00.000Z',
        recordIndex: 0,
        rawPayload: {},
      },
      {
        id: 'm-ord',
        transaction_id: 'TXN-MAP-1',
        event_id: 'FUL-1',
        service_name: 'fulfillment_hub',
        event_type: 'ORDER_CONFIRMED',
        status: 'CONFIRMED',
        timestamp: '2026-12-10T10:00:02.000Z',
        recordIndex: 0,
        rawPayload: {},
      },
      {
        id: 'm-ldg',
        transaction_id: 'TXN-MAP-1',
        event_id: 'ACC-1',
        service_name: 'accounting_core',
        event_type: 'LEDGER_CREDIT',
        status: 'POSTED',
        amount: 2500,
        currency: 'INR',
        timestamp: '2026-12-10T10:00:04.000Z',
        recordIndex: 0,
        rawPayload: {},
      },
      {
        id: 'm-wh',
        transaction_id: 'TXN-MAP-1',
        event_id: 'NOTIF-1',
        service_name: 'webhook_dispatcher',
        event_type: 'PAYMENT_WEBHOOK',
        status: 'DELIVERED',
        timestamp: '2026-12-10T10:00:06.000Z',
        recordIndex: 0,
        rawPayload: {},
      },
    ];

    const mappings = {
      checkout_gateway: 'payment' as const,
      fulfillment_hub: 'order' as const,
      accounting_core: 'ledger' as const,
      webhook_dispatcher: 'webhook' as const,
    };

    const missingLedger = simulationEngine.runScenario({
      projectId: 'proj-sim',
      datasetId: 'ds-sim',
      baselineRecords: mappedBaseline,
      rules,
      serviceMappings: mappings,
      scenario: { scenarioKey: 'MISSING_EVENT' },
    });
    expect(missingLedger.injectionSucceeded).toBe(true);
    expect(missingLedger.outcome).toBe('DETECTED');
    expect(missingLedger.mutationSummary).toContain('accounting_core');

    const svcFail = simulationEngine.runScenario({
      projectId: 'proj-sim',
      datasetId: 'ds-sim',
      baselineRecords: mappedBaseline,
      rules,
      serviceMappings: mappings,
      scenario: { scenarioKey: 'SERVICE_FAILURE' },
    });
    expect(svcFail.injectionSucceeded).toBe(true);
    expect(svcFail.outcome).toBe('DETECTED');
    expect(svcFail.mutationSummary).toContain('fulfillment_hub');
  });

  it('reports INJECTION_FAILED instead of silent no-ops when failure cannot be injected', () => {
    const noLedgerBaseline = buildConsistentBaseline().filter(
      (r) => r.service_name !== 'ledger',
    );
    const missingRes = simulationEngine.runScenario({
      projectId: 'proj-sim',
      datasetId: 'ds-sim',
      baselineRecords: noLedgerBaseline,
      rules,
      scenario: { scenarioKey: 'MISSING_EVENT', targetService: 'ledger' },
    });
    expect(missingRes.injectionSucceeded).toBe(false);
    expect(missingRes.outcome).toBe('INJECTION_FAILED');
    expect(missingRes.detected).toBe(false);
    expect(missingRes.issuesFound).toBe(0);
    expect(missingRes.mutationSummary).toContain('Injection failed');

    const sameAmountRes = simulationEngine.runScenario({
      projectId: 'proj-sim',
      datasetId: 'ds-sim',
      baselineRecords: buildConsistentBaseline(),
      rules,
      scenario: { scenarioKey: 'AMOUNT_MISMATCH', mutatedAmount: 5000 },
    });
    expect(sameAmountRes.injectionSucceeded).toBe(false);
    expect(sameAmountRes.outcome).toBe('INJECTION_FAILED');

    const alreadyFailedOrder = buildConsistentBaseline().map((r) =>
      r.service_name === 'order' ? { ...r, status: 'FAILED' } : r,
    );
    const svcFailRes = simulationEngine.runScenario({
      projectId: 'proj-sim',
      datasetId: 'ds-sim',
      baselineRecords: alreadyFailedOrder,
      rules,
      scenario: { scenarioKey: 'SERVICE_FAILURE', targetService: 'order' },
    });
    expect(svcFailRes.injectionSucceeded).toBe(false);
    expect(svcFailRes.outcome).toBe('INJECTION_FAILED');
  });

  it('reports INCONCLUSIVE when baseline already failed or prerequisite checks are inconclusive', () => {
    const preexistingMismatch = buildConsistentBaseline().map((r) =>
      r.service_name === 'ledger' ? { ...r, amount: 4200 } : r,
    );
    const dupMismatch = simulationEngine.runScenario({
      projectId: 'proj-sim',
      datasetId: 'ds-sim',
      baselineRecords: preexistingMismatch,
      rules,
      scenario: { scenarioKey: 'AMOUNT_MISMATCH', mutatedAmount: 9900 },
    });
    expect(dupMismatch.injectionSucceeded).toBe(true);
    expect(dupMismatch.detected).toBe(false);
    expect(dupMismatch.outcome).toBe('INCONCLUSIVE');
    expect(dupMismatch.actualFindings.preexistingMatchingIssuesCount).toBe(1);
    expect(dupMismatch.actualFindings.matchingNewIssuesCount).toBe(0);

    const noPaymentBaseline = buildConsistentBaseline().filter(
      (r) => r.service_name !== 'payment',
    );
    const missingPayRes = simulationEngine.runScenario({
      projectId: 'proj-sim',
      datasetId: 'ds-sim',
      baselineRecords: noPaymentBaseline,
      rules,
      scenario: { scenarioKey: 'SERVICE_FAILURE', targetService: 'order' },
    });
    expect(missingPayRes.injectionSucceeded).toBe(true);
    expect(missingPayRes.outcome).toBe('INCONCLUSIVE');

    const pendingPaymentBaseline = buildConsistentBaseline().map((r) =>
      r.service_name === 'payment' ? { ...r, status: 'PENDING' } : r,
    );
    const pendingRes = simulationEngine.runScenario({
      projectId: 'proj-sim',
      datasetId: 'ds-sim',
      baselineRecords: pendingPaymentBaseline,
      rules,
      scenario: { scenarioKey: 'AMOUNT_MISMATCH', mutatedAmount: 9500 },
    });
    expect(pendingRes.injectionSucceeded).toBe(true);
    expect(pendingRes.outcome).toBe('INCONCLUSIVE');
  });

  it('reports NOT_DETECTED when injection succeeds but enabled rules pass or expected rule is disabled', () => {
    const underThreshold = simulationEngine.runScenario({
      projectId: 'proj-sim',
      datasetId: 'ds-sim',
      baselineRecords: buildConsistentBaseline(),
      rules,
      scenario: { scenarioKey: 'DELAYED_EVENT', delaySeconds: 15 },
    });
    expect(underThreshold.injectionSucceeded).toBe(true);
    expect(underThreshold.detected).toBe(false);
    expect(underThreshold.outcome).toBe('NOT_DETECTED');

    const rulesWithoutWebhook = rules.map((r) =>
      r.ruleKey === 'PREDEFINED_DUPLICATE_WEBHOOK'
        ? { ...r, enabled: false }
        : r,
    );
    const disabledRuleRes = simulationEngine.runScenario({
      projectId: 'proj-sim',
      datasetId: 'ds-sim',
      baselineRecords: buildConsistentBaseline(),
      rules: rulesWithoutWebhook,
      scenario: { scenarioKey: 'DUPLICATE_WEBHOOK' },
    });
    expect(disabledRuleRes.injectionSucceeded).toBe(true);
    expect(disabledRuleRes.detected).toBe(false);
    expect(disabledRuleRes.outcome).toBe('NOT_DETECTED');
  });

  it('maintains strict cross-simulation isolation across consecutive runs', () => {
    const baseline = buildConsistentBaseline();

    const first = simulationEngine.runScenario({
      projectId: 'proj-sim',
      datasetId: 'ds-sim',
      baselineRecords: baseline,
      rules,
      scenario: {
        scenarioKey: 'AMOUNT_MISMATCH',
        mutatedAmount: 12345,
      },
    });
    expect(first.detected).toBe(true);

    const second = simulationEngine.runScenario({
      projectId: 'proj-sim',
      datasetId: 'ds-sim',
      baselineRecords: baseline,
      rules,
      scenario: {
        scenarioKey: 'SERVICE_FAILURE',
        targetService: 'order',
      },
    });

    expect(second.detected).toBe(true);
    expect(
      second.simulatedIssues.some((i) => i.category === 'AMOUNT_MISMATCH'),
    ).toBe(false);
    expect(
      second.simulatedIssues.some((i) => i.category === 'STATUS_INCONSISTENCY'),
    ).toBe(true);
  });
});

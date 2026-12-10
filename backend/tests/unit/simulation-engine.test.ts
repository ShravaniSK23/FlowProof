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
      expect(resA.affectedTransactionId).toBe('TXN-SIM-1');
      expect(resA.issuesFound).toBeGreaterThanOrEqual(1);
      expect(resA).toEqual(resB);

      // Baseline array and rawPayloads remain strictly untouched
      expect(JSON.stringify(baseline)).toBe(baselineSnapshotBefore);
    },
  );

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

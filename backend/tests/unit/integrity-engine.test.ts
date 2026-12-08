import { describe, expect, it } from 'vitest';
import {
  createIntegrityRuleSchema,
  type IntegrityRuleConfig,
  type NormalisedTransactionRecord,
} from '@flowproof/shared';
import { integrityEngine } from '../../src/engines/integrity/integrity-engine';
import { PREDEFINED_RULES } from '../../src/engines/integrity/predefined-rules';

function buildPredefinedRuleConfigs(): IntegrityRuleConfig[] {
  const now = '2026-12-08T10:00:00.000Z';
  return PREDEFINED_RULES.map((def, idx) => ({
    id: `rule-${idx + 1}`,
    projectId: 'proj-1',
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
    createdAt: now,
    updatedAt: now,
  }));
}

function makeRec(
  overrides: Partial<NormalisedTransactionRecord> & {
    transaction_id: string;
    service_name: string;
    event_type: string;
    status: string;
    timestamp: string;
  },
): NormalisedTransactionRecord {
  return {
    recordIndex: 0,
    rawPayload: { ...overrides },
    ...overrides,
  };
}

describe('Transaction Integrity Engine & Evidence Builder (Unit)', () => {
  const rules = buildPredefinedRuleConfigs();

  it('reports zero violations on a valid, consistent multi-service transaction', () => {
    const records: NormalisedTransactionRecord[] = [
      makeRec({
        id: 'r1',
        transaction_id: 'TXN-OK',
        event_id: 'PAY-1',
        service_name: 'payment',
        event_type: 'PAYMENT_COMPLETED',
        status: 'SUCCESS',
        amount: 5000,
        currency: 'INR',
        timestamp: '2026-12-08T10:00:00.000Z',
      }),
      makeRec({
        id: 'r2',
        transaction_id: 'TXN-OK',
        event_id: 'ORD-1',
        service_name: 'order',
        event_type: 'ORDER_CONFIRMED',
        status: 'SUCCESS',
        timestamp: '2026-12-08T10:00:05.000Z',
      }),
      makeRec({
        id: 'r3',
        transaction_id: 'TXN-OK',
        event_id: 'WH-1',
        service_name: 'webhook',
        event_type: 'PAYMENT_WEBHOOK',
        status: 'SUCCESS',
        timestamp: '2026-12-08T10:00:07.000Z',
      }),
      makeRec({
        id: 'r4',
        transaction_id: 'TXN-OK',
        event_id: 'LDG-1',
        service_name: 'ledger',
        event_type: 'LEDGER_CREDIT',
        status: 'SUCCESS',
        amount: 5000,
        currency: 'INR',
        timestamp: '2026-12-08T10:00:09.000Z',
      }),
    ];

    const result = integrityEngine.analyze({
      projectId: 'proj-1',
      datasetId: 'ds-1',
      records,
      rules,
    });

    expect(result.issuesFound).toBe(0);
    expect(result.issues).toEqual([]);
    expect(result.checksFailed).toBe(0);
  });

  it('detects duplicate ledger entry and builds supporting evidence', () => {
    const records: NormalisedTransactionRecord[] = [
      makeRec({
        id: 'p1',
        transaction_id: 'TXN-DUP-LDG',
        service_name: 'payment',
        event_type: 'PAYMENT_COMPLETED',
        status: 'SUCCESS',
        amount: 5000,
        currency: 'INR',
        timestamp: '2026-12-08T10:00:00.000Z',
      }),
      makeRec({
        id: 'o1',
        transaction_id: 'TXN-DUP-LDG',
        service_name: 'order',
        event_type: 'ORDER_CONFIRMED',
        status: 'SUCCESS',
        timestamp: '2026-12-08T10:00:03.000Z',
      }),
      makeRec({
        id: 'l1',
        transaction_id: 'TXN-DUP-LDG',
        service_name: 'ledger',
        event_type: 'LEDGER_CREDIT',
        status: 'SUCCESS',
        amount: 5000,
        currency: 'INR',
        timestamp: '2026-12-08T10:00:06.000Z',
      }),
      makeRec({
        id: 'l2',
        transaction_id: 'TXN-DUP-LDG',
        service_name: 'ledger',
        event_type: 'LEDGER_CREDIT',
        status: 'SUCCESS',
        amount: 5000,
        currency: 'INR',
        timestamp: '2026-12-08T10:00:08.000Z',
      }),
    ];

    const res = integrityEngine.analyze({
      projectId: 'proj-1',
      datasetId: 'ds-1',
      records,
      rules,
    });

    const dupIssue = res.issues.find(
      (i) => i.category === 'DUPLICATE_LEDGER_ENTRY',
    );
    expect(dupIssue).toBeDefined();
    expect(dupIssue?.severity).toBe('HIGH');
    expect(dupIssue?.evidence.length).toBeGreaterThanOrEqual(2);
    expect(dupIssue?.evidence[0]?.transactionRecordId).toBeTruthy();
  });

  it('detects missing ledger, missing order, amount mismatch, and status inconsistency', () => {
    const records: NormalisedTransactionRecord[] = [
      // TXN-MISS: payment ok, no order, no ledger
      makeRec({
        transaction_id: 'TXN-MISS',
        service_name: 'payment',
        event_type: 'PAYMENT_COMPLETED',
        status: 'SUCCESS',
        amount: 1000,
        currency: 'INR',
        timestamp: '2026-12-08T10:00:00.000Z',
      }),
      // TXN-AMT-STAT: payment ok ₹5000, order FAILED, ledger ₹9000
      makeRec({
        transaction_id: 'TXN-AMT-STAT',
        service_name: 'payment',
        event_type: 'PAYMENT_COMPLETED',
        status: 'SUCCESS',
        amount: 5000,
        currency: 'INR',
        timestamp: '2026-12-08T10:00:00.000Z',
      }),
      makeRec({
        transaction_id: 'TXN-AMT-STAT',
        service_name: 'order',
        event_type: 'ORDER_FAILED',
        status: 'FAILED',
        timestamp: '2026-12-08T10:00:02.000Z',
      }),
      makeRec({
        transaction_id: 'TXN-AMT-STAT',
        service_name: 'ledger',
        event_type: 'LEDGER_CREDIT',
        status: 'SUCCESS',
        amount: 9000,
        currency: 'INR',
        timestamp: '2026-12-08T10:00:05.000Z',
      }),
    ];

    const res = integrityEngine.analyze({
      projectId: 'proj-1',
      datasetId: 'ds-1',
      records,
      rules,
    });

    const categories = res.issues.map((i) => i.category);
    expect(categories).toContain('MISSING_LEDGER_RECORD');
    expect(categories).toContain('MISSING_ORDER');
    expect(categories).toContain('AMOUNT_MISMATCH');
    expect(categories).toContain('STATUS_INCONSISTENCY');
  });

  it('detects duplicate webhook, unexpected sequence, delayed event, and refund inconsistency', () => {
    const records: NormalisedTransactionRecord[] = [
      // TXN-WH-DELAY: duplicate webhook + delayed ledger (600s > 300s)
      makeRec({
        transaction_id: 'TXN-WH-DELAY',
        service_name: 'payment',
        event_type: 'PAYMENT_COMPLETED',
        status: 'SUCCESS',
        amount: 300,
        currency: 'INR',
        timestamp: '2026-12-08T10:00:00.000Z',
      }),
      makeRec({
        transaction_id: 'TXN-WH-DELAY',
        service_name: 'order',
        event_type: 'ORDER_CONFIRMED',
        status: 'SUCCESS',
        timestamp: '2026-12-08T10:00:02.000Z',
      }),
      makeRec({
        transaction_id: 'TXN-WH-DELAY',
        event_id: 'WH-99',
        service_name: 'webhook',
        event_type: 'PAYMENT_WEBHOOK',
        status: 'SUCCESS',
        timestamp: '2026-12-08T10:00:03.000Z',
      }),
      makeRec({
        transaction_id: 'TXN-WH-DELAY',
        event_id: 'WH-99',
        service_name: 'webhook',
        event_type: 'PAYMENT_WEBHOOK',
        status: 'SUCCESS',
        timestamp: '2026-12-08T10:00:04.000Z',
      }),
      makeRec({
        transaction_id: 'TXN-WH-DELAY',
        service_name: 'ledger',
        event_type: 'LEDGER_CREDIT',
        status: 'SUCCESS',
        amount: 300,
        currency: 'INR',
        timestamp: '2026-12-08T10:10:00.000Z',
      }),
      // TXN-SEQ-REFUND: ledger credit precedes payment + payment refund missing in ledger
      makeRec({
        transaction_id: 'TXN-SEQ-REFUND',
        service_name: 'ledger',
        event_type: 'LEDGER_CREDIT',
        status: 'SUCCESS',
        amount: 400,
        currency: 'INR',
        timestamp: '2026-12-08T10:00:00.000Z',
      }),
      makeRec({
        transaction_id: 'TXN-SEQ-REFUND',
        service_name: 'payment',
        event_type: 'PAYMENT_COMPLETED',
        status: 'SUCCESS',
        amount: 400,
        currency: 'INR',
        timestamp: '2026-12-08T10:00:10.000Z',
      }),
      makeRec({
        transaction_id: 'TXN-SEQ-REFUND',
        service_name: 'order',
        event_type: 'ORDER_CONFIRMED',
        status: 'SUCCESS',
        timestamp: '2026-12-08T10:00:12.000Z',
      }),
      makeRec({
        transaction_id: 'TXN-SEQ-REFUND',
        service_name: 'payment',
        event_type: 'PAYMENT_REFUND',
        status: 'REFUNDED',
        amount: 400,
        currency: 'INR',
        timestamp: '2026-12-08T10:00:20.000Z',
      }),
    ];

    const res = integrityEngine.analyze({
      projectId: 'proj-1',
      datasetId: 'ds-1',
      records,
      rules,
    });

    const categories = res.issues.map((i) => i.category);
    expect(categories).toContain('DUPLICATE_WEBHOOK');
    expect(categories).toContain('DELAYED_EVENT');
    expect(categories).toContain('UNEXPECTED_SEQUENCE');
    expect(categories).toContain('REFUND_INCONSISTENCY');
  });

  it('evaluates custom configurable rules and validates invalid rule configs', () => {
    const badRule = createIntegrityRuleSchema.safeParse({
      name: 'Incomplete Compare',
      conditionType: 'COMPARE',
      sourceService: 'payment',
      operator: 'EQUALS',
    });
    expect(badRule.success).toBe(false);

    const customRule: IntegrityRuleConfig = {
      id: 'custom-1',
      projectId: 'proj-1',
      ruleKey: 'CUSTOM_CURRENCY_CHECK',
      name: 'Currency Match',
      description: 'Payment currency must match ledger currency',
      category: 'CUSTOM_RULE_VIOLATION',
      conditionType: 'COMPARE',
      isPredefined: false,
      enabled: true,
      severity: 'CRITICAL',
      sourceService: 'billing',
      targetService: 'settlement',
      sourceField: 'currency',
      targetField: 'currency',
      operator: 'EQUALS',
      thresholdSeconds: null,
      expectedBehavior: 'Currencies must match.',
      version: 1,
      createdAt: '2026-12-08T10:00:00.000Z',
      updatedAt: '2026-12-08T10:00:00.000Z',
    };

    const res = integrityEngine.analyze({
      projectId: 'proj-1',
      datasetId: 'ds-1',
      records: [
        makeRec({
          transaction_id: 'TXN-C1',
          service_name: 'billing',
          event_type: 'BILLED',
          status: 'SUCCESS',
          currency: 'INR',
          timestamp: '2026-12-08T10:00:00.000Z',
        }),
        makeRec({
          transaction_id: 'TXN-C1',
          service_name: 'settlement',
          event_type: 'SETTLED',
          status: 'SUCCESS',
          currency: 'USD',
          timestamp: '2026-12-08T10:00:05.000Z',
        }),
      ],
      rules: [customRule],
    });

    expect(res.issuesFound).toBe(1);
    expect(res.issues[0]?.severity).toBe('CRITICAL');
    expect(res.issues[0]?.ruleKey).toBe('CUSTOM_CURRENCY_CHECK');
  });

  it('produces strictly deterministic outputs across repeated runs', () => {
    const records: NormalisedTransactionRecord[] = [
      makeRec({
        id: '1',
        transaction_id: 'TXN-DET',
        service_name: 'payment',
        event_type: 'PAYMENT_COMPLETED',
        status: 'SUCCESS',
        amount: 1000,
        currency: 'INR',
        timestamp: '2026-12-08T10:00:00.000Z',
      }),
      makeRec({
        id: '2',
        transaction_id: 'TXN-DET',
        service_name: 'ledger',
        event_type: 'LEDGER_CREDIT',
        status: 'SUCCESS',
        amount: 2000,
        currency: 'INR',
        timestamp: '2026-12-08T10:00:05.000Z',
      }),
    ];

    const runA = integrityEngine.analyze({
      projectId: 'proj-1',
      datasetId: 'ds-1',
      records,
      rules,
    });
    const runB = integrityEngine.analyze({
      projectId: 'proj-1',
      datasetId: 'ds-1',
      records,
      rules,
    });

    expect(runA).toEqual(runB);
  });
});

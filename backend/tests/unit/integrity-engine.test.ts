import { describe, expect, it } from 'vitest';
import {
  createIntegrityRuleSchema,
  type IntegrityRuleConfig,
  type NormalisedTransactionRecord,
} from '@flowproof/shared';
import { integrityEngine } from '../../src/engines/integrity/integrity-engine';
import { PREDEFINED_RULES } from '../../src/engines/integrity/predefined-rules';
import {
  classifyStatusForRole,
  resolveRecordLogicalRole,
} from '../../src/engines/correlation/service-role-resolver';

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

  it('resolves roles with explicit project serviceMappings > event_type > service aliases and interprets status per role', () => {
    // Tier 1 explicit mapping beats conflicting event_type/alias
    expect(
      resolveRecordLogicalRole(
        { service_name: 'checkout', event_type: 'payment' },
        { checkout: 'order' },
      ),
    ).toBe('order');

    // Tier 2 event_type resolves neutral service names
    expect(
      resolveRecordLogicalRole({
        service_name: 'custom_worker',
        event_type: 'order_confirmation',
      }),
    ).toBe('order');

    // Tier 3 service_name alias fallback
    expect(
      resolveRecordLogicalRole({
        service_name: 'fulfillment',
        event_type: 'custom_step',
      }),
    ).toBe('order');

    // Role-aware status: POSTED & DELIVERED are NOT payment success
    expect(classifyStatusForRole('POSTED', 'payment')).toBe('NEUTRAL');
    expect(classifyStatusForRole('DELIVERED', 'payment')).toBe('NEUTRAL');
    expect(classifyStatusForRole('POSTED', 'ledger', 'ledger_credit')).toBe(
      'SUCCESS',
    );
    expect(classifyStatusForRole('DELIVERED', 'webhook', 'webhook_delivery')).toBe(
      'SUCCESS',
    );
  });

  it('detects exact FP3001-FP3009 findings across checkout/fulfillment/ledger/webhook without false positives', () => {
    const records: NormalisedTransactionRecord[] = [
      // FP3001: valid baseline (checkout :00, ledger :02, fulfillment :05, webhook :08)
      makeRec({ transaction_id: 'FP3001', event_id: 'E1', service_name: 'checkout', event_type: 'payment', status: 'success', amount: 1250, currency: 'INR', timestamp: '2026-12-11T10:00:00Z' }),
      makeRec({ transaction_id: 'FP3001', event_id: 'E2', service_name: 'ledger', event_type: 'ledger_credit', status: 'posted', amount: 1250, currency: 'INR', timestamp: '2026-12-11T10:00:02Z' }),
      makeRec({ transaction_id: 'FP3001', event_id: 'E3', service_name: 'fulfillment', event_type: 'order_confirmation', status: 'confirmed', amount: 1250, currency: 'INR', timestamp: '2026-12-11T10:00:05Z' }),
      makeRec({ transaction_id: 'FP3001', event_id: 'E4', service_name: 'webhook', event_type: 'webhook_delivery', status: 'delivered', amount: 1250, currency: 'INR', timestamp: '2026-12-11T10:00:08Z' }),

      // FP3002: duplicate ledger credit
      makeRec({ transaction_id: 'FP3002', event_id: 'E5', service_name: 'checkout', event_type: 'payment', status: 'success', amount: 899, currency: 'INR', timestamp: '2026-12-11T10:15:00Z' }),
      makeRec({ transaction_id: 'FP3002', event_id: 'E6', service_name: 'ledger', event_type: 'ledger_credit', status: 'posted', amount: 899, currency: 'INR', timestamp: '2026-12-11T10:15:02Z' }),
      makeRec({ transaction_id: 'FP3002', event_id: 'E7', service_name: 'ledger', event_type: 'ledger_credit', status: 'posted', amount: 899, currency: 'INR', timestamp: '2026-12-11T10:15:03Z' }),
      makeRec({ transaction_id: 'FP3002', event_id: 'E8', service_name: 'fulfillment', event_type: 'order_confirmation', status: 'confirmed', amount: 899, currency: 'INR', timestamp: '2026-12-11T10:15:05Z' }),
      makeRec({ transaction_id: 'FP3002', event_id: 'E9', service_name: 'webhook', event_type: 'webhook_delivery', status: 'delivered', amount: 899, currency: 'INR', timestamp: '2026-12-11T10:15:08Z' }),

      // FP3003: missing ledger
      makeRec({ transaction_id: 'FP3003', event_id: 'E10', service_name: 'checkout', event_type: 'payment', status: 'success', amount: 2100, currency: 'INR', timestamp: '2026-12-11T10:30:00Z' }),
      makeRec({ transaction_id: 'FP3003', event_id: 'E11', service_name: 'fulfillment', event_type: 'order_confirmation', status: 'confirmed', amount: 2100, currency: 'INR', timestamp: '2026-12-11T10:30:05Z' }),
      makeRec({ transaction_id: 'FP3003', event_id: 'E12', service_name: 'webhook', event_type: 'webhook_delivery', status: 'delivered', amount: 2100, currency: 'INR', timestamp: '2026-12-11T10:30:08Z' }),

      // FP3004: amount mismatch (450 vs 400)
      makeRec({ transaction_id: 'FP3004', event_id: 'E13', service_name: 'checkout', event_type: 'payment', status: 'success', amount: 450, currency: 'INR', timestamp: '2026-12-11T10:45:00Z' }),
      makeRec({ transaction_id: 'FP3004', event_id: 'E14', service_name: 'ledger', event_type: 'ledger_credit', status: 'posted', amount: 400, currency: 'INR', timestamp: '2026-12-11T10:45:02Z' }),
      makeRec({ transaction_id: 'FP3004', event_id: 'E15', service_name: 'fulfillment', event_type: 'order_confirmation', status: 'confirmed', amount: 450, currency: 'INR', timestamp: '2026-12-11T10:45:05Z' }),
      makeRec({ transaction_id: 'FP3004', event_id: 'E16', service_name: 'webhook', event_type: 'webhook_delivery', status: 'delivered', amount: 450, currency: 'INR', timestamp: '2026-12-11T10:45:08Z' }),

      // FP3005: delayed ledger (+660s)
      makeRec({ transaction_id: 'FP3005', event_id: 'E17', service_name: 'checkout', event_type: 'payment', status: 'success', amount: 1575, currency: 'INR', timestamp: '2026-12-11T11:00:00Z' }),
      makeRec({ transaction_id: 'FP3005', event_id: 'E18', service_name: 'fulfillment', event_type: 'order_confirmation', status: 'confirmed', amount: 1575, currency: 'INR', timestamp: '2026-12-11T11:00:05Z' }),
      makeRec({ transaction_id: 'FP3005', event_id: 'E19', service_name: 'webhook', event_type: 'webhook_delivery', status: 'delivered', amount: 1575, currency: 'INR', timestamp: '2026-12-11T11:00:08Z' }),
      makeRec({ transaction_id: 'FP3005', event_id: 'E20', service_name: 'ledger', event_type: 'ledger_credit', status: 'posted', amount: 1575, currency: 'INR', timestamp: '2026-12-11T11:11:00Z' }),

      // FP3006: failed fulfillment followed by delivered webhook (ONLY STATUS_INCONSISTENCY, no sequence false positive)
      makeRec({ transaction_id: 'FP3006', event_id: 'E21', service_name: 'checkout', event_type: 'payment', status: 'success', amount: 3200, currency: 'INR', timestamp: '2026-12-11T11:15:00Z' }),
      makeRec({ transaction_id: 'FP3006', event_id: 'E22', service_name: 'ledger', event_type: 'ledger_credit', status: 'posted', amount: 3200, currency: 'INR', timestamp: '2026-12-11T11:15:02Z' }),
      makeRec({ transaction_id: 'FP3006', event_id: 'E23', service_name: 'fulfillment', event_type: 'order_confirmation', status: 'failed', amount: 3200, currency: 'INR', timestamp: '2026-12-11T11:15:05Z' }),
      makeRec({ transaction_id: 'FP3006', event_id: 'E24', service_name: 'webhook', event_type: 'webhook_delivery', status: 'delivered', amount: 3200, currency: 'INR', timestamp: '2026-12-11T11:15:08Z' }),

      // FP3007: duplicate webhook
      makeRec({ transaction_id: 'FP3007', event_id: 'E25', service_name: 'checkout', event_type: 'payment', status: 'success', amount: 640, currency: 'INR', timestamp: '2026-12-11T11:30:00Z' }),
      makeRec({ transaction_id: 'FP3007', event_id: 'E26', service_name: 'ledger', event_type: 'ledger_credit', status: 'posted', amount: 640, currency: 'INR', timestamp: '2026-12-11T11:30:02Z' }),
      makeRec({ transaction_id: 'FP3007', event_id: 'E27', service_name: 'fulfillment', event_type: 'order_confirmation', status: 'confirmed', amount: 640, currency: 'INR', timestamp: '2026-12-11T11:30:05Z' }),
      makeRec({ transaction_id: 'FP3007', event_id: 'EVT-WHK-3007-01', service_name: 'webhook', event_type: 'webhook_delivery', status: 'delivered', amount: 640, currency: 'INR', timestamp: '2026-12-11T11:30:08Z' }),
      makeRec({ transaction_id: 'FP3007', event_id: 'EVT-WHK-3007-01', service_name: 'webhook', event_type: 'webhook_delivery', status: 'delivered', amount: 640, currency: 'INR', timestamp: '2026-12-11T11:30:12Z' }),

      // FP3008: out-of-order ledger credit before payment
      makeRec({ transaction_id: 'FP3008', event_id: 'E28', service_name: 'ledger', event_type: 'ledger_credit', status: 'posted', amount: 980, currency: 'INR', timestamp: '2026-12-11T11:44:55Z' }),
      makeRec({ transaction_id: 'FP3008', event_id: 'E29', service_name: 'checkout', event_type: 'payment', status: 'success', amount: 980, currency: 'INR', timestamp: '2026-12-11T11:45:00Z' }),
      makeRec({ transaction_id: 'FP3008', event_id: 'E30', service_name: 'fulfillment', event_type: 'order_confirmation', status: 'confirmed', amount: 980, currency: 'INR', timestamp: '2026-12-11T11:45:05Z' }),
      makeRec({ transaction_id: 'FP3008', event_id: 'E31', service_name: 'webhook', event_type: 'webhook_delivery', status: 'delivered', amount: 980, currency: 'INR', timestamp: '2026-12-11T11:45:08Z' }),

      // FP3009: checkout refund without matching ledger refund (+600s later shouldn't falsely trigger DELAYED_EVENT)
      makeRec({ transaction_id: 'FP3009', event_id: 'E32', service_name: 'checkout', event_type: 'payment', status: 'success', amount: 1499, currency: 'INR', timestamp: '2026-12-11T12:00:00Z' }),
      makeRec({ transaction_id: 'FP3009', event_id: 'E33', service_name: 'ledger', event_type: 'ledger_credit', status: 'posted', amount: 1499, currency: 'INR', timestamp: '2026-12-11T12:00:02Z' }),
      makeRec({ transaction_id: 'FP3009', event_id: 'E34', service_name: 'fulfillment', event_type: 'order_confirmation', status: 'confirmed', amount: 1499, currency: 'INR', timestamp: '2026-12-11T12:00:05Z' }),
      makeRec({ transaction_id: 'FP3009', event_id: 'E35', service_name: 'webhook', event_type: 'webhook_delivery', status: 'delivered', amount: 1499, currency: 'INR', timestamp: '2026-12-11T12:00:08Z' }),
      makeRec({ transaction_id: 'FP3009', event_id: 'E36', service_name: 'checkout', event_type: 'refund', status: 'refunded', amount: 1499, currency: 'INR', timestamp: '2026-12-11T12:10:00Z' }),
    ];

    const res = integrityEngine.analyze({
      projectId: 'proj-1',
      datasetId: 'ds-1',
      records,
      rules,
    });

    const byTxn = (id: string) =>
      res.issues.filter((i) => i.transactionId === id).map((i) => i.category);

    expect(byTxn('FP3001')).toEqual([]);
    expect(byTxn('FP3002')).toEqual(['DUPLICATE_LEDGER_ENTRY']);
    expect(byTxn('FP3003')).toEqual(['MISSING_LEDGER_RECORD']);
    expect(byTxn('FP3004')).toEqual(['AMOUNT_MISMATCH']);
    expect(byTxn('FP3005')).toEqual(['DELAYED_EVENT']);
    expect(byTxn('FP3006')).toEqual(['STATUS_INCONSISTENCY']);
    expect(byTxn('FP3007')).toEqual(['DUPLICATE_WEBHOOK']);
    expect(byTxn('FP3008')).toEqual(['UNEXPECTED_SEQUENCE']);
    expect(byTxn('FP3009')).toEqual(['REFUND_INCONSISTENCY']);
  });

  it('reconciles failed or mismatched ledger refunds and avoids false positives on payment POSTED status', () => {
    const res = integrityEngine.analyze({
      projectId: 'proj-1',
      datasetId: 'ds-1',
      records: [
        // Payment with POSTED status (must NOT count as payment success for MISSING_LEDGER_RECORD)
        makeRec({
          transaction_id: 'TXN-ROLE-STATUS',
          service_name: 'checkout',
          event_type: 'payment',
          status: 'POSTED',
          amount: 500,
          currency: 'INR',
          timestamp: '2026-12-11T10:00:00Z',
        }),
        makeRec({
          transaction_id: 'TXN-ROLE-STATUS',
          service_name: 'fulfillment',
          event_type: 'order_confirmation',
          status: 'CONFIRMED',
          amount: 500,
          currency: 'INR',
          timestamp: '2026-12-11T10:00:02Z',
        }),
        // TXN-REF-FAIL: payment refund ok, ledger refund failed
        makeRec({
          transaction_id: 'TXN-REF-FAIL',
          service_name: 'checkout',
          event_type: 'refund',
          status: 'refunded',
          amount: 800,
          currency: 'INR',
          timestamp: '2026-12-11T10:05:00Z',
        }),
        makeRec({
          transaction_id: 'TXN-REF-FAIL',
          service_name: 'ledger',
          event_type: 'ledger_refund',
          status: 'failed',
          amount: 800,
          currency: 'INR',
          timestamp: '2026-12-11T10:05:02Z',
        }),
      ],
      rules,
    });

    expect(
      res.issues.filter((i) => i.transactionId === 'TXN-ROLE-STATUS'),
    ).toEqual([]);
    const refFail = res.issues.filter(
      (i) => i.transactionId === 'TXN-REF-FAIL',
    );
    expect(refFail.map((i) => i.category)).toEqual(['REFUND_INCONSISTENCY']);
  });
});

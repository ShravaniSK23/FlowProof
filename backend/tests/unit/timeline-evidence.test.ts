import { describe, expect, it } from 'vitest';
import type {
  DetectedIssueSummary,
  NormalisedTransactionRecord,
} from '@flowproof/shared';
import {
  buildExpectedActualDiff,
  buildTransactionTimeline,
} from '../../src/engines/evidence/timeline-builder';

function makeRecord(
  overrides: Partial<NormalisedTransactionRecord>,
): NormalisedTransactionRecord {
  return {
    id: overrides.id ?? 'rec-default',
    transaction_id: overrides.transaction_id ?? 'TXN-1001',
    service_name: overrides.service_name ?? 'payment',
    event_type: overrides.event_type ?? 'PAYMENT_CAPTURED',
    status: overrides.status ?? 'SUCCESS',
    timestamp: overrides.timestamp ?? '2026-01-10T10:00:00.000Z',
    amount: overrides.amount ?? 1500,
    currency: overrides.currency ?? 'INR',
    recordIndex: overrides.recordIndex ?? 0,
    rawPayload: overrides.rawPayload ?? {
      transaction_id: 'TXN-1001',
      status: 'SUCCESS',
      amount: 1500,
    },
    ...(overrides.event_id ? { event_id: overrides.event_id } : {}),
  };
}

function makeIssue(
  overrides: Partial<DetectedIssueSummary>,
): DetectedIssueSummary {
  return {
    id: overrides.id ?? 'issue-1',
    issueCode: overrides.issueCode ?? 'ISS-001',
    projectId: overrides.projectId ?? 'proj-1',
    analysisRunId: overrides.analysisRunId ?? 'run-1',
    ruleId: overrides.ruleId ?? 'rule-1',
    ruleKey: overrides.ruleKey ?? 'RULE_MISSING_LEDGER',
    transactionId: overrides.transactionId ?? 'TXN-1001',
    affectedServices: overrides.affectedServices ?? ['payment', 'ledger'],
    category: overrides.category ?? 'MISSING_LEDGER_RECORD',
    severity: overrides.severity ?? 'CRITICAL',
    status: overrides.status ?? 'OPEN',
    title: overrides.title ?? 'Missing ledger entry',
    description:
      overrides.description ??
      'Payment succeeded for TXN-1001, but no matching ledger record was found.',
    expectedBehavior:
      overrides.expectedBehavior ?? 'Ledger entry recorded for captured payment.',
    actualBehavior:
      overrides.actualBehavior ?? 'No matching ledger record exists.',
    detectedAt: overrides.detectedAt ?? '2026-01-10T10:05:00.000Z',
    resolvedAt: overrides.resolvedAt ?? null,
    evidence: overrides.evidence ?? [
      {
        id: 'ev-1',
        transactionRecordId: 'rec-pay',
        serviceName: 'payment',
        violatingFields: ['service_name', 'amount'],
        recordSnapshot: { transaction_id: 'TXN-1001', amount: 1500 },
      },
    ],
  };
}

describe('timeline-builder unit tests', () => {
  it('merges cross-service events chronologically and preserves tie-breaking by recordIndex', () => {
    const records: NormalisedTransactionRecord[] = [
      makeRecord({
        id: 'rec-ledger',
        service_name: 'ledger',
        event_type: 'LEDGER_POSTED',
        timestamp: '2026-01-10T10:00:05.000Z',
        recordIndex: 0,
      }),
      makeRecord({
        id: 'rec-order-2',
        service_name: 'order',
        event_type: 'ORDER_CONFIRMED',
        timestamp: '2026-01-10T10:00:02.000Z',
        recordIndex: 2,
      }),
      makeRecord({
        id: 'rec-pay',
        service_name: 'payment',
        event_type: 'PAYMENT_CAPTURED',
        timestamp: '2026-01-10T10:00:01.000Z',
        recordIndex: 1,
      }),
      makeRecord({
        id: 'rec-order-1',
        service_name: 'order',
        event_type: 'ORDER_CREATED',
        timestamp: '2026-01-10T10:00:02.000Z',
        recordIndex: 0,
      }),
    ];

    const timeline = buildTransactionTimeline({
      projectId: 'proj-1',
      transactionId: 'TXN-1001',
      records,
      issues: [],
      workflow: ['payment', 'order', 'ledger'],
    });

    expect(timeline.events.map((e) => e.id)).toEqual([
      'rec-pay',
      'rec-order-1',
      'rec-order-2',
      'rec-ledger',
    ]);
    expect(timeline.events.every((e) => e.state === 'SUCCESS')).toBe(true);
    expect(timeline.summary).toEqual({
      totalEvents: 4,
      missingCount: 0,
      issueCount: 0,
      services: ['payment', 'order', 'ledger'],
      primaryAmount: 1500,
      primaryCurrency: 'INR',
      findingSummary:
        'All observed transaction events are consistent with no detected issues.',
    });
  });

  it('adds missing-event placeholders from MISSING_LEDGER_RECORD issues and remaining workflow services', () => {
    const records: NormalisedTransactionRecord[] = [
      makeRecord({
        id: 'rec-pay',
        service_name: 'payment',
        event_type: 'PAYMENT_CAPTURED',
        timestamp: '2026-01-10T10:00:01.000Z',
      }),
    ];
    const issue = makeIssue({
      id: 'iss-missing-ledger',
      category: 'MISSING_LEDGER_RECORD',
    });

    const timeline = buildTransactionTimeline({
      projectId: 'proj-1',
      transactionId: 'TXN-1001',
      records,
      issues: [issue],
      workflow: ['payment', 'order', 'ledger', 'notification'],
    });

    expect(timeline.events).toHaveLength(4);
    const payEvent = timeline.events[0]!;
    expect(payEvent.state).toBe('ISSUE');
    expect(payEvent.violatingFields).toEqual(['service_name', 'amount']);
    expect(payEvent.linkedIssues).toHaveLength(1);

    const placeholders = timeline.events.filter(
      (e) => e.kind === 'MISSING_PLACEHOLDER',
    );
    expect(placeholders).toHaveLength(3);
    expect(placeholders.map((p) => p.serviceName)).toEqual([
      'ledger',
      'order',
      'notification',
    ]);
    expect(placeholders[0]?.placeholderReason).toBe(
      'Expected: ledger event, not found',
    );
    expect(placeholders[0]?.linkedIssues[0]?.id).toBe('iss-missing-ledger');
    expect(placeholders[1]?.linkedIssues).toEqual([]);
    expect(timeline.summary.missingCount).toBe(3);
    expect(timeline.summary.issueCount).toBe(1);
    expect(timeline.summary.findingSummary).toContain(
      'no matching ledger record was found',
    );
  });

  it('marks DELAYED_EVENT-only records as WARNING and formats ExpectedActualDiff', () => {
    const delayedIssue = makeIssue({
      id: 'iss-delay',
      category: 'DELAYED_EVENT',
      severity: 'LOW',
      expectedBehavior: 'Ledger posting occurs within 30s of payment.',
      actualBehavior: 'Ledger posted 180s after payment.',
      evidence: [
        {
          id: 'ev-pay',
          transactionRecordId: 'rec-pay',
          serviceName: 'payment',
          violatingFields: ['timestamp'],
          recordSnapshot: { timestamp: '2026-01-10T10:00:00.000Z' },
        },
        {
          id: 'ev-ledger',
          transactionRecordId: 'rec-ledger',
          serviceName: 'ledger',
          violatingFields: ['timestamp', 'delay_seconds'],
          recordSnapshot: { timestamp: '2026-01-10T10:03:00.000Z' },
        },
      ],
    });

    const timeline = buildTransactionTimeline({
      projectId: 'proj-1',
      transactionId: 'TXN-1001',
      records: [
        makeRecord({
          id: 'rec-pay',
          service_name: 'payment',
          timestamp: '2026-01-10T10:00:00.000Z',
        }),
        makeRecord({
          id: 'rec-ledger',
          service_name: 'ledger',
          timestamp: '2026-01-10T10:03:00.000Z',
        }),
      ],
      issues: [delayedIssue],
    });

    expect(timeline.events.every((e) => e.state === 'WARNING')).toBe(true);

    const diff = buildExpectedActualDiff(delayedIssue);
    expect(diff).toEqual({
      expected: 'Ledger posting occurs within 30s of payment.',
      actual: 'Ledger posted 180s after payment.',
      differingFields: ['timestamp', 'delay_seconds'],
    });
  });

  it('recognises checkout/fulfillment against default workflow via central role resolution and shows missing ledger refund placeholder on FP3009', () => {
    const completeTimeline = buildTransactionTimeline({
      projectId: 'proj-1',
      transactionId: 'FP3001',
      workflow: ['Payment', 'Order', 'Ledger', 'Webhook'],
      records: [
        makeRecord({
          id: 'r1',
          transaction_id: 'FP3001',
          service_name: 'checkout',
          event_type: 'payment',
          status: 'success',
          timestamp: '2026-12-11T10:00:00.000Z',
        }),
        makeRecord({
          id: 'r2',
          transaction_id: 'FP3001',
          service_name: 'ledger',
          event_type: 'ledger_credit',
          status: 'posted',
          timestamp: '2026-12-11T10:00:02.000Z',
        }),
        makeRecord({
          id: 'r3',
          transaction_id: 'FP3001',
          service_name: 'fulfillment',
          event_type: 'order_confirmation',
          status: 'confirmed',
          timestamp: '2026-12-11T10:00:05.000Z',
        }),
        makeRecord({
          id: 'r4',
          transaction_id: 'FP3001',
          service_name: 'webhook',
          event_type: 'webhook_delivery',
          status: 'delivered',
          timestamp: '2026-12-11T10:00:08.000Z',
        }),
      ],
      issues: [],
    });

    expect(completeTimeline.summary.missingCount).toBe(0);
    expect(
      completeTimeline.events.every(
        (e) => e.kind === 'RECORD' && e.state === 'SUCCESS',
      ),
    ).toBe(true);

    const fp3009Timeline = buildTransactionTimeline({
      projectId: 'proj-1',
      transactionId: 'FP3009',
      workflow: ['Payment', 'Order', 'Ledger', 'Webhook'],
      records: [
        makeRecord({
          id: 'r9-1',
          transaction_id: 'FP3009',
          service_name: 'checkout',
          event_type: 'payment',
          status: 'success',
          timestamp: '2026-12-11T12:00:00.000Z',
        }),
        makeRecord({
          id: 'r9-2',
          transaction_id: 'FP3009',
          service_name: 'ledger',
          event_type: 'ledger_credit',
          status: 'posted',
          timestamp: '2026-12-11T12:00:02.000Z',
        }),
        makeRecord({
          id: 'r9-3',
          transaction_id: 'FP3009',
          service_name: 'fulfillment',
          event_type: 'order_confirmation',
          status: 'confirmed',
          timestamp: '2026-12-11T12:00:05.000Z',
        }),
        makeRecord({
          id: 'r9-4',
          transaction_id: 'FP3009',
          service_name: 'webhook',
          event_type: 'webhook_delivery',
          status: 'delivered',
          timestamp: '2026-12-11T12:00:08.000Z',
        }),
        makeRecord({
          id: 'r9-5',
          transaction_id: 'FP3009',
          service_name: 'checkout',
          event_type: 'refund',
          status: 'refunded',
          timestamp: '2026-12-11T12:05:00.000Z',
        }),
      ],
      issues: [
        makeIssue({
          id: 'iss-ref-3009',
          transactionId: 'FP3009',
          category: 'REFUND_INCONSISTENCY',
          title: 'Missing ledger refund for FP3009',
          description:
            'Refund recorded in payment service for FP3009, but no valid refund entry exists in the ledger.',
          evidence: [
            {
              id: 'ev-ref',
              transactionRecordId: 'r9-5',
              serviceName: 'checkout',
              violatingFields: ['event_type', 'status'],
              recordSnapshot: { transaction_id: 'FP3009', event_type: 'refund' },
            },
          ],
        }),
      ],
    });

    const placeholders = fp3009Timeline.events.filter(
      (e) => e.kind === 'MISSING_PLACEHOLDER',
    );
    expect(placeholders).toHaveLength(1);
    expect(placeholders[0]?.placeholderReason).toBe(
      'Expected: Ledger refund event, not found',
    );
  });
});

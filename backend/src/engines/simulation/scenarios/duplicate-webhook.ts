import {
  findAnchorTimestamp,
  findTargetRecords,
  markSimulatedRecord,
  type FailureScenarioModule,
} from './scenario-types';

export const duplicateWebhookScenario: FailureScenarioModule = {
  definition: {
    key: 'DUPLICATE_WEBHOOK',
    name: 'Duplicate Webhook',
    description:
      'Simulates the same webhook event arriving more than once for a transaction.',
    defaultTargetService: 'webhook',
    expectedCategories: ['DUPLICATE_WEBHOOK'],
    defaultExpectedBehavior:
      'Integrity engine detects duplicate webhook delivery for the transaction.',
  },
  apply(isolatedCopy, params) {
    const existing = findTargetRecords(
      isolatedCopy,
      params.transactionId,
      params.targetService,
    );

    if (existing.length > 0) {
      const source = existing[0]!;
      const dup = markSimulatedRecord(
        {
          ...source,
          id: undefined,
          event_id: source.event_id ?? `WH-SIM-${params.transactionId}`,
          recordIndex: isolatedCopy.length,
          timestamp: new Date(
            Date.parse(source.timestamp) + 1000,
          ).toISOString(),
        },
        'DUPLICATE_WEBHOOK',
        'Duplicated webhook event record',
      );
      return {
        mutatedRecords: [...isolatedCopy, dup],
        mutationSummary: `Duplicated webhook event (${dup.event_id}) for ${params.transactionId}.`,
      };
    }

    const baseMs = findAnchorTimestamp(isolatedCopy, params.transactionId);
    const evtId = `WH-SIM-${params.transactionId}`;
    const first = markSimulatedRecord(
      {
        transaction_id: params.transactionId,
        event_id: evtId,
        service_name: params.targetService,
        event_type: 'PAYMENT_WEBHOOK',
        status: 'SUCCESS',
        timestamp: new Date(baseMs + 5000).toISOString(),
        recordIndex: isolatedCopy.length,
        rawPayload: { transaction_id: params.transactionId, event_id: evtId },
      },
      'DUPLICATE_WEBHOOK',
      'Inserted baseline webhook event for duplication',
    );
    const second = markSimulatedRecord(
      {
        ...first,
        recordIndex: isolatedCopy.length + 1,
        timestamp: new Date(baseMs + 6000).toISOString(),
      },
      'DUPLICATE_WEBHOOK',
      'Inserted duplicate webhook event',
    );

    return {
      mutatedRecords: [...isolatedCopy, first, second],
      mutationSummary: `Inserted duplicate webhook events (${evtId}) for ${params.transactionId}.`,
    };
  },
};

import {
  findAnchorTimestamp,
  findTargetRecords,
  markSimulatedRecord,
  type FailureScenarioModule,
} from './scenario-types';

export const concurrentRequestsScenario: FailureScenarioModule = {
  definition: {
    key: 'CONCURRENT_REQUESTS',
    name: 'Concurrent Requests',
    description:
      'Simulates concurrent overlapping requests creating two near-simultaneous credit records for one transaction.',
    defaultTargetService: 'ledger',
    expectedCategories: ['DUPLICATE_LEDGER_ENTRY'],
    defaultExpectedBehavior:
      'Integrity engine detects duplicate concurrent processing entries for the transaction.',
  },
  apply(isolatedCopy, params) {
    const existing = findTargetRecords(
      isolatedCopy,
      params.transactionId,
      params.targetService,
    );

    if (existing.length > 0) {
      const source = existing[0]!;
      const concurrent = markSimulatedRecord(
        {
          ...source,
          id: undefined,
          event_id: `${source.event_id ?? 'EVT'}-CONC-2`,
          recordIndex: isolatedCopy.length,
          timestamp: new Date(Date.parse(source.timestamp) + 15).toISOString(),
        },
        'CONCURRENT_REQUESTS',
        'Simulated concurrent request record (+15ms)',
      );
      return {
        mutatedRecords: [...isolatedCopy, concurrent],
        mutationSummary: `Added concurrent "${params.targetService}" record (+15ms) for ${params.transactionId}.`,
      };
    }

    const baseMs = findAnchorTimestamp(isolatedCopy, params.transactionId);
    const r1 = markSimulatedRecord(
      {
        transaction_id: params.transactionId,
        event_id: `CONC-${params.transactionId}-1`,
        service_name: params.targetService,
        event_type: 'LEDGER_CREDIT',
        status: 'SUCCESS',
        amount: 1000,
        currency: 'INR',
        timestamp: new Date(baseMs + 1000).toISOString(),
        recordIndex: isolatedCopy.length,
        rawPayload: { transaction_id: params.transactionId },
      },
      'CONCURRENT_REQUESTS',
      'Concurrent request #1',
    );
    const r2 = markSimulatedRecord(
      {
        ...r1,
        event_id: `CONC-${params.transactionId}-2`,
        recordIndex: isolatedCopy.length + 1,
        timestamp: new Date(baseMs + 1015).toISOString(),
      },
      'CONCURRENT_REQUESTS',
      'Concurrent request #2 (+15ms)',
    );

    return {
      mutatedRecords: [...isolatedCopy, r1, r2],
      mutationSummary: `Inserted two concurrent "${params.targetService}" records (+15ms apart) for ${params.transactionId}.`,
    };
  },
};

import {
  isRefundEvent,
  resolvePreferredServiceNameForRole,
} from '../../correlation/service-role-resolver';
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
    supportedTargetRoles: ['ledger'],
    expectedCategories: ['DUPLICATE_LEDGER_ENTRY'],
    defaultExpectedBehavior:
      'Integrity engine detects duplicate concurrent processing entries for the transaction.',
  },
  apply(isolatedCopy, params) {
    const existing = findTargetRecords(
      isolatedCopy,
      params.transactionId,
      params.targetService,
      params.serviceMappings,
    ).filter((r) => !isRefundEvent(r));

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
        injectionSucceeded: true,
        mutationSummary: `Added concurrent "${source.service_name}" record (+15ms) for ${params.transactionId}.`,
      };
    }

    const baseMs = findAnchorTimestamp(isolatedCopy, params.transactionId);
    const paymentMatches = findTargetRecords(
      isolatedCopy,
      params.transactionId,
      'payment',
      params.serviceMappings,
    ).filter((r) => !isRefundEvent(r));
    const amt = paymentMatches[0]?.amount ?? 1000;
    const ccy = paymentMatches[0]?.currency ?? 'INR';
    const resolvedLedgerService = resolvePreferredServiceNameForRole(
      isolatedCopy,
      params.targetService,
      params.serviceMappings,
    );

    const r1 = markSimulatedRecord(
      {
        transaction_id: params.transactionId,
        event_id: `CONC-${params.transactionId}-1`,
        service_name: resolvedLedgerService,
        event_type: 'LEDGER_CREDIT',
        status: 'POSTED',
        amount: amt,
        currency: ccy,
        timestamp: new Date(baseMs + 1000).toISOString(),
        recordIndex: isolatedCopy.length,
        rawPayload: { transaction_id: params.transactionId, amount: amt },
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
      injectionSucceeded: true,
      mutationSummary: `Inserted two concurrent "${resolvedLedgerService}" records (+15ms apart) for ${params.transactionId}.`,
    };
  },
};

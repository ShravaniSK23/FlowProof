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

export const duplicateTransactionRequestScenario: FailureScenarioModule = {
  definition: {
    key: 'DUPLICATE_TRANSACTION_REQUEST',
    name: 'Duplicate Transaction Request',
    description:
      'Simulates a transaction request submitted repeatedly, resulting in duplicate downstream ledger credit.',
    defaultTargetService: 'ledger',
    supportedTargetRoles: ['ledger', 'payment'],
    expectedCategories: ['DUPLICATE_LEDGER_ENTRY'],
    defaultExpectedBehavior:
      'Integrity engine detects duplicate ledger credit caused by repeated transaction submission.',
  },
  apply(isolatedCopy, params) {
    const ledgerMatches = findTargetRecords(
      isolatedCopy,
      params.transactionId,
      params.targetService,
      params.serviceMappings,
    ).filter((r) => !isRefundEvent(r));
    const paymentMatches = findTargetRecords(
      isolatedCopy,
      params.transactionId,
      'payment',
      params.serviceMappings,
    ).filter((r) => !isRefundEvent(r));

    const additions = [];
    if (paymentMatches.length > 0) {
      const p = paymentMatches[0]!;
      additions.push(
        markSimulatedRecord(
          {
            ...p,
            id: undefined,
            event_id: `${p.event_id ?? 'PAY'}-RETRY`,
            recordIndex: isolatedCopy.length,
            timestamp: new Date(Date.parse(p.timestamp) + 500).toISOString(),
          },
          'DUPLICATE_TRANSACTION_REQUEST',
          'Simulated duplicate transaction request',
        ),
      );
    }

    if (ledgerMatches.length > 0) {
      const l = ledgerMatches[0]!;
      additions.push(
        markSimulatedRecord(
          {
            ...l,
            id: undefined,
            event_id: `${l.event_id ?? 'LDG'}-DUP`,
            recordIndex: isolatedCopy.length + additions.length,
            timestamp: new Date(Date.parse(l.timestamp) + 1500).toISOString(),
          },
          'DUPLICATE_TRANSACTION_REQUEST',
          'Simulated duplicate credit from repeated transaction request',
        ),
      );
    } else {
      const baseMs = findAnchorTimestamp(isolatedCopy, params.transactionId);
      const amt = paymentMatches[0]?.amount ?? 1000;
      const ccy = paymentMatches[0]?.currency ?? 'INR';
      const resolvedLedgerService = resolvePreferredServiceNameForRole(
        isolatedCopy,
        params.targetService,
        params.serviceMappings,
      );
      for (let i = 0; i < 2; i += 1) {
        additions.push(
          markSimulatedRecord(
            {
              transaction_id: params.transactionId,
              event_id: `LDG-SIM-${params.transactionId}-${i + 1}`,
              service_name: resolvedLedgerService,
              event_type: 'LEDGER_CREDIT',
              status: 'POSTED',
              amount: amt,
              currency: ccy,
              timestamp: new Date(baseMs + (i + 1) * 2000).toISOString(),
              recordIndex: isolatedCopy.length + additions.length,
              rawPayload: { transaction_id: params.transactionId, amount: amt },
            },
            'DUPLICATE_TRANSACTION_REQUEST',
            'Simulated duplicate ledger credit from repeated request',
          ),
        );
      }
    }

    return {
      mutatedRecords: [...isolatedCopy, ...additions],
      injectionSucceeded: true,
      mutationSummary: `Simulated repeated transaction request and duplicate "${params.targetService}" credit (+${additions.length} record(s)) for ${params.transactionId}.`,
    };
  },
};

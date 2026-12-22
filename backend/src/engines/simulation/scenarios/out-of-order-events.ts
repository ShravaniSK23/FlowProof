import { isRefundEvent } from '../../correlation/service-role-resolver';
import {
  findAnchorTimestamp,
  findTargetRecords,
  markSimulatedRecord,
  type FailureScenarioModule,
} from './scenario-types';

export const outOfOrderEventsScenario: FailureScenarioModule = {
  definition: {
    key: 'OUT_OF_ORDER_EVENTS',
    name: 'Out-of-Order Events',
    description:
      'Reorders downstream event timestamps so a target event occurs earlier than the upstream payment.',
    defaultTargetService: 'ledger',
    supportedTargetRoles: ['ledger', 'order', 'webhook'],
    expectedCategories: ['UNEXPECTED_SEQUENCE'],
    defaultExpectedBehavior:
      'Integrity engine detects that downstream event timestamp precedes upstream payment.',
  },
  apply(isolatedCopy, params) {
    const matchedTargets = findTargetRecords(
      isolatedCopy,
      params.transactionId,
      params.targetService,
      params.serviceMappings,
    );
    const forwardTargets = matchedTargets.filter((r) => !isRefundEvent(r));
    const chosen = forwardTargets[0] ?? matchedTargets[0];

    if (!chosen) {
      return {
        mutatedRecords: isolatedCopy,
        injectionSucceeded: false,
        failureReason: `No "${params.targetService}" record found on ${params.transactionId} to reorder.`,
        mutationSummary: `Injection failed: no "${params.targetService}" record found for ${params.transactionId}.`,
      };
    }

    const otherTxnRecs = isolatedCopy.filter(
      (r) =>
        r.transaction_id === params.transactionId &&
        r !== chosen &&
        !isRefundEvent(r),
    );
    if (otherTxnRecs.length === 0) {
      return {
        mutatedRecords: isolatedCopy,
        injectionSucceeded: false,
        failureReason: `Transaction ${params.transactionId} has no upstream/counterpart event to reorder "${chosen.service_name}" before.`,
        mutationSummary: `Injection failed: no counterpart event on ${params.transactionId} to reorder before.`,
      };
    }

    const earliestOtherMs = findAnchorTimestamp(otherTxnRecs, params.transactionId);
    const earlierIso = new Date(earliestOtherMs - 120_000).toISOString();

    const mutatedRecords = isolatedCopy.map((rec) => {
      if (rec === chosen) {
        return markSimulatedRecord(
          { ...rec, timestamp: earlierIso },
          'OUT_OF_ORDER_EVENTS',
          `Shifted ${rec.service_name} timestamp before upstream events (-120s)`,
        );
      }
      return rec;
    });

    return {
      mutatedRecords,
      injectionSucceeded: true,
      mutationSummary: `Moved "${chosen.service_name}" timestamp to ${earlierIso} (-120s before upstream events) on ${params.transactionId}.`,
    };
  },
};

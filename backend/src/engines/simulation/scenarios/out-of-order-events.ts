import { matchesServiceName } from '../../integrity/rule-evaluator';
import {
  findAnchorTimestamp,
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
    expectedCategories: ['UNEXPECTED_SEQUENCE'],
    defaultExpectedBehavior:
      'Integrity engine detects that downstream event timestamp precedes upstream payment.',
  },
  apply(isolatedCopy, params) {
    const earliestMs = findAnchorTimestamp(isolatedCopy, params.transactionId);
    let reordered = false;

    const mutatedRecords = isolatedCopy.map((rec) => {
      if (
        !reordered &&
        rec.transaction_id === params.transactionId &&
        matchesServiceName(rec.service_name, params.targetService)
      ) {
        reordered = true;
        const earlierIso = new Date(earliestMs - 120_000).toISOString();
        return markSimulatedRecord(
          { ...rec, timestamp: earlierIso },
          'OUT_OF_ORDER_EVENTS',
          `Shifted ${params.targetService} timestamp before upstream payment (-120s)`,
        );
      }
      return rec;
    });

    return {
      mutatedRecords,
      mutationSummary: reordered
        ? `Moved "${params.targetService}" timestamp before upstream events (-120s) on ${params.transactionId}.`
        : `No "${params.targetService}" record found for ${params.transactionId}.`,
    };
  },
};

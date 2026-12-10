import { matchesServiceName } from '../../integrity/rule-evaluator';
import type { FailureScenarioModule } from './scenario-types';

export const missingEventScenario: FailureScenarioModule = {
  definition: {
    key: 'MISSING_EVENT',
    name: 'Missing Event',
    description:
      'Removes an expected downstream service event (such as ledger or order) from the transaction copy.',
    defaultTargetService: 'ledger',
    expectedCategories: ['MISSING_LEDGER_RECORD', 'MISSING_ORDER'],
    defaultExpectedBehavior:
      'Integrity engine flags the missing downstream service record.',
  },
  apply(isolatedCopy, params) {
    let removedCount = 0;
    const mutatedRecords = isolatedCopy.filter((rec) => {
      const shouldRemove =
        rec.transaction_id === params.transactionId &&
        matchesServiceName(rec.service_name, params.targetService);
      if (shouldRemove) {
        removedCount += 1;
      }
      return !shouldRemove;
    });

    return {
      mutatedRecords,
      mutationSummary: `Removed ${removedCount} "${params.targetService}" record(s) from ${params.transactionId}.`,
    };
  },
};

import {
  findTargetRecords,
  type FailureScenarioModule,
} from './scenario-types';

export const missingEventScenario: FailureScenarioModule = {
  definition: {
    key: 'MISSING_EVENT',
    name: 'Missing Event',
    description:
      'Removes an expected downstream service event (such as ledger or order) from the transaction copy.',
    defaultTargetService: 'ledger',
    supportedTargetRoles: ['ledger', 'order'],
    expectedCategories: ['MISSING_LEDGER_RECORD', 'MISSING_ORDER'],
    defaultExpectedBehavior:
      'Integrity engine flags the missing downstream service record.',
  },
  apply(isolatedCopy, params) {
    const matchedTargets = findTargetRecords(
      isolatedCopy,
      params.transactionId,
      params.targetService,
      params.serviceMappings,
    );

    if (matchedTargets.length === 0) {
      return {
        mutatedRecords: isolatedCopy,
        injectionSucceeded: false,
        failureReason: `No "${params.targetService}" record exists on ${params.transactionId} to remove.`,
        mutationSummary: `Injection failed: 0 "${params.targetService}" record(s) found on ${params.transactionId}.`,
      };
    }

    const toRemoveSet = new Set(matchedTargets);
    const mutatedRecords = isolatedCopy.filter((rec) => !toRemoveSet.has(rec));
    const remainingForTxn = mutatedRecords.filter(
      (rec) => rec.transaction_id === params.transactionId,
    );

    if (remainingForTxn.length === 0) {
      return {
        mutatedRecords: isolatedCopy,
        injectionSucceeded: false,
        failureReason: `Removing "${params.targetService}" leaves zero events for ${params.transactionId}.`,
        mutationSummary: `Injection failed: removing "${params.targetService}" would eliminate all records for ${params.transactionId}.`,
      };
    }

    const removedServices = Array.from(
      new Set(matchedTargets.map((r) => r.service_name)),
    ).join(', ');

    return {
      mutatedRecords,
      injectionSucceeded: true,
      mutationSummary: `Removed ${matchedTargets.length} "${params.targetService}" record(s) [${removedServices}] from ${params.transactionId}.`,
    };
  },
};

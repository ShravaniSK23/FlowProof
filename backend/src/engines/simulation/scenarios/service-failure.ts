import { matchesServiceName } from '../../integrity/rule-evaluator';
import { markSimulatedRecord, type FailureScenarioModule } from './scenario-types';

export const serviceFailureScenario: FailureScenarioModule = {
  definition: {
    key: 'SERVICE_FAILURE',
    name: 'Service Failure',
    description:
      'Marks the target service operation as FAILED in the copied dataset while upstream payment succeeded.',
    defaultTargetService: 'order',
    expectedCategories: ['STATUS_INCONSISTENCY'],
    defaultExpectedBehavior:
      'Integrity engine detects status inconsistency between successful payment and failed service.',
  },
  apply(isolatedCopy, params) {
    let modified = false;

    const mutatedRecords = isolatedCopy.map((rec) => {
      if (
        !modified &&
        rec.transaction_id === params.transactionId &&
        matchesServiceName(rec.service_name, params.targetService)
      ) {
        modified = true;
        return markSimulatedRecord(
          { ...rec, status: 'FAILED' },
          'SERVICE_FAILURE',
          `Simulated service failure status=FAILED on ${params.targetService}`,
        );
      }
      return rec;
    });

    return {
      mutatedRecords,
      mutationSummary: modified
        ? `Set "${params.targetService}" status to FAILED on ${params.transactionId}.`
        : `No "${params.targetService}" record found for ${params.transactionId}.`,
    };
  },
};

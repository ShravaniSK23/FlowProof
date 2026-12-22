import {
  classifyStatusForRole,
  isRefundEvent,
  resolveRecordLogicalRole,
} from '../../correlation/service-role-resolver';
import {
  findTargetRecords,
  markSimulatedRecord,
  type FailureScenarioModule,
} from './scenario-types';

export const serviceFailureScenario: FailureScenarioModule = {
  definition: {
    key: 'SERVICE_FAILURE',
    name: 'Service Failure',
    description:
      'Marks the target service operation as FAILED in the copied dataset while upstream payment succeeded.',
    defaultTargetService: 'order',
    supportedTargetRoles: ['order', 'payment'],
    expectedCategories: ['STATUS_INCONSISTENCY'],
    defaultExpectedBehavior:
      'Integrity engine detects status inconsistency between successful payment and failed service.',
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
        failureReason: `No "${params.targetService}" record found on ${params.transactionId}.`,
        mutationSummary: `Injection failed: no "${params.targetService}" record found for ${params.transactionId}.`,
      };
    }

    const candidates = matchedTargets.filter((r) => !isRefundEvent(r));
    const pool = candidates.length > 0 ? candidates : matchedTargets;

    const chosen = pool.find((rec) => {
      const role = resolveRecordLogicalRole(rec, params.serviceMappings);
      return classifyStatusForRole(rec.status, role, rec.event_type) !== 'FAILED';
    });

    if (!chosen) {
      return {
        mutatedRecords: isolatedCopy,
        injectionSucceeded: false,
        failureReason: `Target "${params.targetService}" record(s) on ${params.transactionId} already have a FAILED status; no new failure was introduced.`,
        mutationSummary: `Injection failed: "${params.targetService}" on ${params.transactionId} is already in FAILED state.`,
      };
    }

    const previousStatus = chosen.status;
    const mutatedRecords = isolatedCopy.map((rec) => {
      if (rec === chosen) {
        return markSimulatedRecord(
          { ...rec, status: 'FAILED' },
          'SERVICE_FAILURE',
          `Simulated service failure: changed ${rec.service_name} status from ${previousStatus} to FAILED`,
        );
      }
      return rec;
    });

    return {
      mutatedRecords,
      injectionSucceeded: true,
      mutationSummary: `Changed "${chosen.service_name}" status on ${params.transactionId} from ${previousStatus} to FAILED.`,
    };
  },
};

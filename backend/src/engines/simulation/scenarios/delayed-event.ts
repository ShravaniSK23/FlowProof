import { MVP_DEFAULTS } from '@flowproof/shared';
import { isRefundEvent } from '../../correlation/service-role-resolver';
import {
  findAnchorTimestamp,
  findTargetRecords,
  markSimulatedRecord,
  type FailureScenarioModule,
} from './scenario-types';

export const delayedEventScenario: FailureScenarioModule = {
  definition: {
    key: 'DELAYED_EVENT',
    name: 'Delayed Event',
    description:
      'Shifts the target service event timestamp past the configured delay threshold.',
    defaultTargetService: 'ledger',
    supportedTargetRoles: ['ledger', 'order', 'webhook'],
    expectedCategories: ['DELAYED_EVENT'],
    defaultExpectedBehavior:
      'Integrity engine flags the event occurring beyond the delay threshold.',
    supportsDelaySeconds: true,
  },
  apply(isolatedCopy, params) {
    const matchedTargets = findTargetRecords(
      isolatedCopy,
      params.transactionId,
      params.targetService,
      params.serviceMappings,
    );
    const forwardTargets = matchedTargets.filter((r) => !isRefundEvent(r));
    const effectiveTargets =
      forwardTargets.length > 0 ? forwardTargets : matchedTargets;

    if (effectiveTargets.length === 0) {
      return {
        mutatedRecords: isolatedCopy,
        injectionSucceeded: false,
        failureReason: `No "${params.targetService}" record found on ${params.transactionId} to delay.`,
        mutationSummary: `Injection failed: 0 "${params.targetService}" event(s) found on ${params.transactionId}.`,
      };
    }

    const targetSet = new Set(effectiveTargets);
    const otherTxnRecords = isolatedCopy.filter(
      (r) =>
        r.transaction_id === params.transactionId &&
        !targetSet.has(r) &&
        !isRefundEvent(r),
    );
    if (otherTxnRecords.length === 0) {
      return {
        mutatedRecords: isolatedCopy,
        injectionSucceeded: false,
        failureReason: `Transaction ${params.transactionId} has no upstream/counterpart event to measure delay against.`,
        mutationSummary: `Injection failed: "${params.targetService}" is the only service on ${params.transactionId}; cannot inject cross-service delay.`,
      };
    }

    const delaySec =
      params.delaySeconds ?? MVP_DEFAULTS.DEFAULT_DELAY_THRESHOLD_SECONDS + 300;
    const anchorMs = findAnchorTimestamp(otherTxnRecords, params.transactionId);

    const mutatedRecords = isolatedCopy.map((rec) => {
      if (targetSet.has(rec)) {
        const shiftedIso = new Date(anchorMs + delaySec * 1000).toISOString();
        return markSimulatedRecord(
          { ...rec, timestamp: shiftedIso },
          'DELAYED_EVENT',
          `Delayed ${rec.service_name} timestamp to +${delaySec}s after upstream anchor`,
        );
      }
      return rec;
    });

    return {
      mutatedRecords,
      injectionSucceeded: true,
      mutationSummary: `Shifted ${effectiveTargets.length} "${params.targetService}" event(s) to +${delaySec}s after anchor on ${params.transactionId}.`,
    };
  },
};

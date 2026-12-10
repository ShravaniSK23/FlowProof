import { MVP_DEFAULTS } from '@flowproof/shared';
import { matchesServiceName } from '../../integrity/rule-evaluator';
import {
  findAnchorTimestamp,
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
    expectedCategories: ['DELAYED_EVENT'],
    defaultExpectedBehavior:
      'Integrity engine flags the event occurring beyond the delay threshold.',
    supportsDelaySeconds: true,
  },
  apply(isolatedCopy, params) {
    const delaySec =
      params.delaySeconds ?? MVP_DEFAULTS.DEFAULT_DELAY_THRESHOLD_SECONDS + 300;
    const anchorMs = findAnchorTimestamp(isolatedCopy, params.transactionId);
    let shiftedCount = 0;

    const mutatedRecords = isolatedCopy.map((rec) => {
      if (
        rec.transaction_id === params.transactionId &&
        matchesServiceName(rec.service_name, params.targetService)
      ) {
        shiftedCount += 1;
        const shiftedIso = new Date(anchorMs + delaySec * 1000).toISOString();
        return markSimulatedRecord(
          { ...rec, timestamp: shiftedIso },
          'DELAYED_EVENT',
          `Delayed event timestamp by ${delaySec}s`,
        );
      }
      return rec;
    });

    return {
      mutatedRecords,
      mutationSummary: `Shifted ${shiftedCount} "${params.targetService}" event(s) forward by ${delaySec}s for ${params.transactionId}.`,
    };
  },
};

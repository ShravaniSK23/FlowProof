import { isRefundEvent } from '../../correlation/service-role-resolver';
import {
  findTargetRecords,
  markSimulatedRecord,
  type FailureScenarioModule,
} from './scenario-types';

export const amountMismatchScenario: FailureScenarioModule = {
  definition: {
    key: 'AMOUNT_MISMATCH',
    name: 'Amount Mismatch',
    description:
      'Alters the monetary amount on the target service record so services disagree on transaction value.',
    defaultTargetService: 'ledger',
    supportedTargetRoles: ['ledger', 'payment'],
    expectedCategories: ['AMOUNT_MISMATCH'],
    defaultExpectedBehavior:
      'Integrity engine detects the amount mismatch between payment and ledger.',
    supportsAmount: true,
  },
  apply(isolatedCopy, params) {
    const matchedTargets = findTargetRecords(
      isolatedCopy,
      params.transactionId,
      params.targetService,
      params.serviceMappings,
    );

    const numericCandidates = matchedTargets.filter(
      (rec) => rec.amount !== undefined && Number.isFinite(rec.amount),
    );
    const chosenTarget =
      numericCandidates.find((rec) => !isRefundEvent(rec)) ??
      numericCandidates[0];

    if (!chosenTarget || chosenTarget.amount === undefined) {
      return {
        mutatedRecords: isolatedCopy,
        injectionSucceeded: false,
        failureReason: `No "${params.targetService}" record with a numeric amount exists on ${params.transactionId}.`,
        mutationSummary: `Injection failed: no numeric amount record found in "${params.targetService}" for ${params.transactionId}.`,
      };
    }

    const oldAmount = chosenTarget.amount;
    if (
      params.mutatedAmount !== undefined &&
      Math.abs(params.mutatedAmount - oldAmount) <= 0.0001
    ) {
      return {
        mutatedRecords: isolatedCopy,
        injectionSucceeded: false,
        failureReason: `Specified mutatedAmount (${params.mutatedAmount}) equals the baseline amount (${oldAmount}); no mismatch was introduced.`,
        mutationSummary: `Injection failed: requested mutatedAmount (${params.mutatedAmount}) matches existing "${chosenTarget.service_name}" amount (${oldAmount}).`,
      };
    }

    const newAmount =
      params.mutatedAmount !== undefined
        ? params.mutatedAmount
        : Math.round((oldAmount * 2 + 100) * 100) / 100;

    const mutatedRecords = isolatedCopy.map((rec) => {
      if (rec === chosenTarget) {
        return markSimulatedRecord(
          { ...rec, amount: newAmount },
          'AMOUNT_MISMATCH',
          `Changed ${rec.service_name} amount from ${oldAmount} to ${newAmount}`,
        );
      }
      return rec;
    });

    return {
      mutatedRecords,
      injectionSucceeded: true,
      mutationSummary: `Updated "${chosenTarget.service_name}" amount on ${params.transactionId} from ${oldAmount} to ${newAmount}.`,
    };
  },
};

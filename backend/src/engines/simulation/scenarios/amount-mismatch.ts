import { matchesServiceName } from '../../integrity/rule-evaluator';
import { markSimulatedRecord, type FailureScenarioModule } from './scenario-types';

export const amountMismatchScenario: FailureScenarioModule = {
  definition: {
    key: 'AMOUNT_MISMATCH',
    name: 'Amount Mismatch',
    description:
      'Alters the monetary amount on the target service record so services disagree on transaction value.',
    defaultTargetService: 'ledger',
    expectedCategories: ['AMOUNT_MISMATCH'],
    defaultExpectedBehavior:
      'Integrity engine detects the amount mismatch between payment and ledger.',
    supportsAmount: true,
  },
  apply(isolatedCopy, params) {
    let modified = false;
    let oldAmount = 0;
    let newAmount = 0;

    const mutatedRecords = isolatedCopy.map((rec) => {
      if (
        !modified &&
        rec.transaction_id === params.transactionId &&
        matchesServiceName(rec.service_name, params.targetService) &&
        rec.amount !== undefined
      ) {
        modified = true;
        oldAmount = rec.amount;
        newAmount =
          params.mutatedAmount !== undefined &&
          Math.abs(params.mutatedAmount - oldAmount) > 0.01
            ? params.mutatedAmount
            : Math.round((oldAmount * 2 + 100) * 100) / 100;

        return markSimulatedRecord(
          { ...rec, amount: newAmount },
          'AMOUNT_MISMATCH',
          `Changed amount from ${oldAmount} to ${newAmount}`,
        );
      }
      return rec;
    });

    return {
      mutatedRecords,
      mutationSummary: modified
        ? `Updated "${params.targetService}" amount on ${params.transactionId} from ${oldAmount} to ${newAmount}.`
        : `No numeric amount record found in "${params.targetService}" for ${params.transactionId}.`,
    };
  },
};

import {
  MVP_DEFAULTS,
  type IntegrityRuleConfig,
  type IssueCategory,
  type LogicalServiceRole,
  type NormalisedTransactionRecord,
  type ServiceRoleMappings,
} from '@flowproof/shared';
import type { CorrelatedTransactionGroup } from '../correlation/correlation-engine';
import {
  classifyStatusForRole,
  isRefundEvent,
  matchesExpectedServiceOrRole,
  matchesServiceName,
  resolveRecordLogicalRole,
} from '../correlation/service-role-resolver';
import {
  buildEvidenceSnapshots,
  type EvidenceSnapshotDraft,
} from '../evidence/evidence-builder';

export { matchesServiceName };

export interface ViolationDraft {
  ruleId: string | null;
  ruleKey: string;
  fingerprint: string;
  transactionId: string;
  affectedServices: string[];
  category: IssueCategory;
  title: string;
  description: string;
  expectedBehavior: string;
  actualBehavior: string;
  evidence: EvidenceSnapshotDraft[];
}

export interface RuleEvaluationOutcome {
  checksPerformed: number;
  checksPassed: number;
  checksFailed: number;
  inconclusiveChecks: number;
  violations: ViolationDraft[];
}

function normUpper(val: string | undefined | null): string {
  return (val ?? '').trim().toUpperCase();
}

function isRecordSuccess(
  rec: NormalisedTransactionRecord,
  serviceMappings?: ServiceRoleMappings,
  fallbackRole?: LogicalServiceRole,
): boolean {
  const role =
    resolveRecordLogicalRole(rec, serviceMappings) ?? fallbackRole ?? null;
  return classifyStatusForRole(rec.status, role, rec.event_type) === 'SUCCESS';
}

function isRecordFailed(
  rec: NormalisedTransactionRecord,
  serviceMappings?: ServiceRoleMappings,
  fallbackRole?: LogicalServiceRole,
): boolean {
  const role =
    resolveRecordLogicalRole(rec, serviceMappings) ?? fallbackRole ?? null;
  return classifyStatusForRole(rec.status, role, rec.event_type) === 'FAILED';
}

function isRecordPending(
  rec: NormalisedTransactionRecord,
  serviceMappings?: ServiceRoleMappings,
  fallbackRole?: LogicalServiceRole,
): boolean {
  const role =
    resolveRecordLogicalRole(rec, serviceMappings) ?? fallbackRole ?? null;
  return classifyStatusForRole(rec.status, role, rec.event_type) === 'PENDING';
}

function isLedgerCreditRecord(
  rec: NormalisedTransactionRecord,
  serviceMappings?: ServiceRoleMappings,
): boolean {
  if (isRefundEvent(rec)) return false;
  const et = normUpper(rec.event_type);
  const st = normUpper(rec.status);
  if (et.includes('DEBIT') || st.includes('DEBIT')) return false;
  if (isRecordFailed(rec, serviceMappings, 'ledger')) return false;
  return et.includes('CREDIT') || isRecordSuccess(rec, serviceMappings, 'ledger');
}

function getFieldValue(
  rec: NormalisedTransactionRecord,
  field: string,
): unknown {
  switch (field) {
    case 'transaction_id':
      return rec.transaction_id;
    case 'event_id':
      return rec.event_id;
    case 'service_name':
      return rec.service_name;
    case 'event_type':
      return rec.event_type;
    case 'status':
      return rec.status;
    case 'amount':
      return rec.amount;
    case 'currency':
      return rec.currency;
    case 'timestamp':
      return rec.timestamp;
    default:
      return rec.rawPayload[field];
  }
}

function makeViolation(
  rule: IntegrityRuleConfig,
  transactionId: string,
  category: IssueCategory,
  title: string,
  description: string,
  expectedBehavior: string,
  actualBehavior: string,
  supportingRecords: NormalisedTransactionRecord[],
  violatingFields: string[],
): ViolationDraft {
  const services = Array.from(
    new Set(supportingRecords.map((r) => r.service_name)),
  ).sort((a, b) => a.localeCompare(b));

  return {
    ruleId: rule.id || null,
    ruleKey: rule.ruleKey,
    fingerprint: `${rule.ruleKey}::${transactionId}::${category}`,
    transactionId,
    affectedServices:
      services.length > 0
        ? services
        : [rule.sourceService, rule.targetService].filter(
            (s): s is string => Boolean(s),
          ),
    category,
    title,
    description,
    expectedBehavior,
    actualBehavior,
    evidence: buildEvidenceSnapshots(supportingRecords, violatingFields),
  };
}

function evaluatePredefinedRuleForGroup(
  rule: IntegrityRuleConfig,
  group: CorrelatedTransactionGroup,
  serviceMappings?: ServiceRoleMappings,
): { outcome: 'PASS' | 'FAIL' | 'INCONCLUSIVE'; violation?: ViolationDraft } {
  const txnId = group.transactionId;
  const srcService = rule.sourceService ?? 'payment';
  const tgtService = rule.targetService ?? 'ledger';

  const payments = group.records.filter((r) =>
    matchesExpectedServiceOrRole(r, 'payment', serviceMappings),
  );
  const orders = group.records.filter((r) =>
    matchesExpectedServiceOrRole(r, 'order', serviceMappings),
  );
  const ledgers = group.records.filter((r) =>
    matchesExpectedServiceOrRole(r, 'ledger', serviceMappings),
  );
  const webhooks = group.records.filter((r) =>
    matchesExpectedServiceOrRole(r, 'webhook', serviceMappings),
  );

  switch (rule.ruleKey) {
    case 'PREDEFINED_DUPLICATE_LEDGER': {
      const ledgerCredits = ledgers.filter((l) =>
        isLedgerCreditRecord(l, serviceMappings),
      );
      if (ledgerCredits.length === 0) {
        return { outcome: 'INCONCLUSIVE' };
      }
      if (ledgerCredits.length > 1) {
        const supporting = [
          ...ledgerCredits,
          ...payments.filter((p) => !isRefundEvent(p)),
        ];
        return {
          outcome: 'FAIL',
          violation: makeViolation(
            rule,
            txnId,
            'DUPLICATE_LEDGER_ENTRY',
            `Duplicate ledger credit for ${txnId}`,
            `Transaction ${txnId} has ${ledgerCredits.length} ledger credit entries.`,
            rule.expectedBehavior ??
              'Every successful payment must have at most one ledger credit.',
            `Observed ${ledgerCredits.length} ledger credit records.`,
            supporting,
            ['event_type', 'amount'],
          ),
        };
      }
      return { outcome: 'PASS' };
    }

    case 'PREDEFINED_MISSING_LEDGER': {
      const successfulPayments = payments.filter(
        (p) => !isRefundEvent(p) && isRecordSuccess(p, serviceMappings, 'payment'),
      );
      if (successfulPayments.length === 0) {
        return { outcome: 'INCONCLUSIVE' };
      }
      const ledgerCredits = ledgers.filter((l) =>
        isLedgerCreditRecord(l, serviceMappings),
      );
      if (ledgerCredits.length === 0) {
        return {
          outcome: 'FAIL',
          violation: makeViolation(
            rule,
            txnId,
            'MISSING_LEDGER_RECORD',
            `Missing ledger entry for ${txnId}`,
            `Payment succeeded for ${txnId}, but no matching ledger credit entry was found.`,
            rule.expectedBehavior ??
              'Every successful payment must have a corresponding ledger entry.',
            'Payment succeeded with 0 ledger credit records.',
            successfulPayments,
            ['status', 'service_name'],
          ),
        };
      }
      return { outcome: 'PASS' };
    }

    case 'PREDEFINED_AMOUNT_MISMATCH': {
      const pay = payments.find(
        (p) => !isRefundEvent(p) && isRecordSuccess(p, serviceMappings, 'payment'),
      );
      const ledgerCredit = ledgers.find((l) =>
        isLedgerCreditRecord(l, serviceMappings),
      );
      if (!pay || !ledgerCredit) {
        return { outcome: 'INCONCLUSIVE' };
      }
      if (pay.amount === undefined || ledgerCredit.amount === undefined) {
        return { outcome: 'INCONCLUSIVE' };
      }
      const currencyMismatch =
        Boolean(pay.currency && ledgerCredit.currency) &&
        normUpper(pay.currency) !== normUpper(ledgerCredit.currency);
      const amountDiffers = Math.abs(pay.amount - ledgerCredit.amount) > 0.0001;

      if (amountDiffers || currencyMismatch) {
        return {
          outcome: 'FAIL',
          violation: makeViolation(
            rule,
            txnId,
            'AMOUNT_MISMATCH',
            `Amount mismatch for ${txnId}`,
            `Payment amount (${pay.currency ?? ''} ${pay.amount}) differs from ledger credit (${ledgerCredit.currency ?? ''} ${ledgerCredit.amount}).`,
            rule.expectedBehavior ??
              'Payment amount and currency must match ledger credit amount.',
            `Payment: ${pay.currency ?? ''} ${pay.amount}; Ledger: ${ledgerCredit.currency ?? ''} ${ledgerCredit.amount}.`,
            [pay, ledgerCredit],
            currencyMismatch ? ['amount', 'currency'] : ['amount'],
          ),
        };
      }
      return { outcome: 'PASS' };
    }

    case 'PREDEFINED_STATUS_INCONSISTENCY': {
      const pay = payments.find((p) => !isRefundEvent(p));
      const order =
        orders.find((o) => isRecordFailed(o, serviceMappings, 'order')) ??
        orders.find((o) => isRecordPending(o, serviceMappings, 'order')) ??
        orders[0];
      if (!pay || !order) {
        return { outcome: 'INCONCLUSIVE' };
      }
      const paySucceeded = isRecordSuccess(pay, serviceMappings, 'payment');
      const payFailed = isRecordFailed(pay, serviceMappings, 'payment');
      const ordSucceeded = isRecordSuccess(order, serviceMappings, 'order');
      const ordFailedOrPending =
        isRecordFailed(order, serviceMappings, 'order') ||
        isRecordPending(order, serviceMappings, 'order');

      if ((paySucceeded && ordFailedOrPending) || (payFailed && ordSucceeded)) {
        return {
          outcome: 'FAIL',
          violation: makeViolation(
            rule,
            txnId,
            'STATUS_INCONSISTENCY',
            `Status inconsistency for ${txnId}`,
            `Payment status is "${pay.status}" while order status is "${order.status}".`,
            rule.expectedBehavior ??
              'Payment and order statuses must be consistent.',
            `Payment: ${pay.status}; Order: ${order.status}.`,
            [pay, order],
            ['status'],
          ),
        };
      }
      return { outcome: 'PASS' };
    }

    case 'PREDEFINED_MISSING_ORDER': {
      const pay = payments.find((p) => !isRefundEvent(p));
      if (!pay) {
        return { outcome: 'INCONCLUSIVE' };
      }
      if (orders.length === 0) {
        return {
          outcome: 'FAIL',
          violation: makeViolation(
            rule,
            txnId,
            'MISSING_ORDER',
            `Missing order record for ${txnId}`,
            `Payment record exists for ${txnId}, but no corresponding order record was found.`,
            rule.expectedBehavior ??
              'Every payment transaction must have a corresponding order record.',
            'Payment record found with 0 order records.',
            [pay],
            ['service_name', 'transaction_id'],
          ),
        };
      }
      return { outcome: 'PASS' };
    }

    case 'PREDEFINED_DUPLICATE_WEBHOOK': {
      if (webhooks.length === 0) {
        return { outcome: 'INCONCLUSIVE' };
      }
      const seenEventIds = new Set<string>();
      const seenSignatures = new Set<string>();
      let duplicateFound = false;

      for (const wh of webhooks) {
        if (wh.event_id) {
          if (seenEventIds.has(wh.event_id)) {
            duplicateFound = true;
            break;
          }
          seenEventIds.add(wh.event_id);
        }
        const sig = `${normUpper(wh.event_type)}::${normUpper(wh.status)}`;
        if (seenSignatures.has(sig)) {
          duplicateFound = true;
          break;
        }
        seenSignatures.add(sig);
      }

      if (duplicateFound) {
        return {
          outcome: 'FAIL',
          violation: makeViolation(
            rule,
            txnId,
            'DUPLICATE_WEBHOOK',
            `Duplicate webhook event for ${txnId}`,
            `Webhook service recorded ${webhooks.length} duplicate events for ${txnId}.`,
            rule.expectedBehavior ??
              'Each webhook event for a transaction should be recorded only once.',
            `Observed ${webhooks.length} matching webhook records.`,
            webhooks,
            ['event_id', 'event_type'],
          ),
        };
      }
      return { outcome: 'PASS' };
    }

    case 'PREDEFINED_SEQUENCE_AND_DELAY': {
      if (group.records.length < 2) {
        return { outcome: 'INCONCLUSIVE' };
      }

      // 1) Check chronological order anomalies (downstream ledger/order/webhook before payment)
      const firstPay = payments.find((p) => !isRefundEvent(p));
      const firstCredit = ledgers.find((l) =>
        isLedgerCreditRecord(l, serviceMappings),
      );
      if (
        firstPay &&
        firstCredit &&
        Date.parse(firstCredit.timestamp) < Date.parse(firstPay.timestamp)
      ) {
        return {
          outcome: 'FAIL',
          violation: makeViolation(
            rule,
            txnId,
            'UNEXPECTED_SEQUENCE',
            `Unexpected event sequence for ${txnId}`,
            `Ledger credit occurred at ${firstCredit.timestamp} before payment at ${firstPay.timestamp}.`,
            'Payment must occur before downstream ledger credit.',
            `Ledger timestamp (${firstCredit.timestamp}) precedes payment (${firstPay.timestamp}).`,
            [firstCredit, firstPay],
            ['timestamp', 'event_type'],
          ),
        };
      }

      if (firstPay) {
        const payMs = Date.parse(firstPay.timestamp);
        const earliestDownstream = [...orders, ...webhooks]
          .filter((r) => !isRefundEvent(r) && Date.parse(r.timestamp) < payMs)
          .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))[0];
        if (earliestDownstream) {
          return {
            outcome: 'FAIL',
            violation: makeViolation(
              rule,
              txnId,
              'UNEXPECTED_SEQUENCE',
              `Unexpected event sequence for ${txnId}`,
              `Downstream ${earliestDownstream.service_name}:${earliestDownstream.event_type} occurred at ${earliestDownstream.timestamp} before payment at ${firstPay.timestamp}.`,
              'Payment must precede downstream order and webhook events.',
              `${earliestDownstream.service_name} timestamp (${earliestDownstream.timestamp}) precedes payment (${firstPay.timestamp}).`,
              [earliestDownstream, firstPay],
              ['timestamp', 'event_type'],
            ),
          };
        }
      }

      // Also detect core completion events occurring after a failure or refund
      // Webhook delivery receipts are excluded so failure notification webhooks do not cause false positives
      let seenTerminalFailureOrRefund: NormalisedTransactionRecord | null = null;
      for (const rec of group.records) {
        const role = resolveRecordLogicalRole(rec, serviceMappings);
        if (role === 'webhook') {
          continue;
        }
        const recFailed = isRecordFailed(rec, serviceMappings);
        const recSucceeded = isRecordSuccess(rec, serviceMappings);
        if (isRefundEvent(rec) || recFailed) {
          if (!seenTerminalFailureOrRefund) {
            seenTerminalFailureOrRefund = rec;
          }
        } else if (seenTerminalFailureOrRefund && recSucceeded) {
          return {
            outcome: 'FAIL',
            violation: makeViolation(
              rule,
              txnId,
              'UNEXPECTED_SEQUENCE',
              `Unexpected event sequence for ${txnId}`,
              `Event ${rec.service_name}:${rec.event_type} (${rec.status}) occurred after ${seenTerminalFailureOrRefund.service_name}:${seenTerminalFailureOrRefund.event_type} (${seenTerminalFailureOrRefund.status}).`,
              'No completion event should occur after a failed or refunded state.',
              `${rec.event_type} at ${rec.timestamp} followed ${seenTerminalFailureOrRefund.event_type} at ${seenTerminalFailureOrRefund.timestamp}.`,
              [seenTerminalFailureOrRefund, rec],
              ['timestamp', 'status'],
            ),
          };
        }
      }

      // 2) Check delay threshold between forward non-refund events
      const thresholdSec =
        rule.thresholdSeconds ?? MVP_DEFAULTS.DEFAULT_DELAY_THRESHOLD_SECONDS;
      const forwardRecords = group.records.filter((r) => !isRefundEvent(r));
      const srcRecs = forwardRecords.filter((r) =>
        matchesExpectedServiceOrRole(r, srcService, serviceMappings),
      );
      const tgtRecs = forwardRecords.filter((r) =>
        matchesExpectedServiceOrRole(r, tgtService, serviceMappings),
      );

      if (srcRecs.length > 0 && tgtRecs.length > 0) {
        const startMs = Date.parse(srcRecs[0]!.timestamp);
        const endMs = Date.parse(tgtRecs[tgtRecs.length - 1]!.timestamp);
        const deltaSec = (endMs - startMs) / 1000;
        if (deltaSec > thresholdSec) {
          return {
            outcome: 'FAIL',
            violation: makeViolation(
              rule,
              txnId,
              'DELAYED_EVENT',
              `Delayed event for ${txnId}`,
              `${tgtService} occurred ${Math.round(deltaSec)}s after ${srcService}, exceeding the ${thresholdSec}s threshold.`,
              `Downstream ${tgtService} event expected within ${thresholdSec}s.`,
              `Observed ${Math.round(deltaSec)}s delay.`,
              [srcRecs[0]!, tgtRecs[tgtRecs.length - 1]!],
              ['timestamp'],
            ),
          };
        }
      }

      for (let i = 1; i < forwardRecords.length; i += 1) {
        const prev = forwardRecords[i - 1]!;
        const curr = forwardRecords[i]!;
        const deltaSec =
          (Date.parse(curr.timestamp) - Date.parse(prev.timestamp)) / 1000;
        if (deltaSec > thresholdSec) {
          return {
            outcome: 'FAIL',
            violation: makeViolation(
              rule,
              txnId,
              'DELAYED_EVENT',
              `Delayed event for ${txnId}`,
              `Event ${curr.service_name}:${curr.event_type} arrived ${Math.round(deltaSec)}s after ${prev.service_name}:${prev.event_type}, exceeding ${thresholdSec}s.`,
              `Consecutive events expected within ${thresholdSec}s.`,
              `Observed ${Math.round(deltaSec)}s delay.`,
              [prev, curr],
              ['timestamp'],
            ),
          };
        }
      }

      return { outcome: 'PASS' };
    }

    case 'PREDEFINED_REFUND_INCONSISTENCY': {
      const payRefunds = payments.filter((p) => isRefundEvent(p));
      const ledgerRefunds = ledgers.filter((l) => isRefundEvent(l));

      if (payRefunds.length === 0 && ledgerRefunds.length === 0) {
        return { outcome: 'INCONCLUSIVE' };
      }

      const validPayRefunds = payRefunds.filter(
        (r) => !isRecordFailed(r, serviceMappings, 'payment'),
      );
      const validLedgerRefunds = ledgerRefunds.filter(
        (r) => !isRecordFailed(r, serviceMappings, 'ledger'),
      );
      const failedLedgerRefunds = ledgerRefunds.filter((r) =>
        isRecordFailed(r, serviceMappings, 'ledger'),
      );

      if (validPayRefunds.length > 0 && validLedgerRefunds.length === 0) {
        const actualText =
          failedLedgerRefunds.length > 0
            ? 'Payment refund exists, but the ledger refund entry failed.'
            : 'Payment refund exists with 0 ledger refund entries.';
        return {
          outcome: 'FAIL',
          violation: makeViolation(
            rule,
            txnId,
            'REFUND_INCONSISTENCY',
            `Missing ledger refund for ${txnId}`,
            `Refund recorded in payment service for ${txnId}, but no valid refund entry exists in the ledger.`,
            rule.expectedBehavior ??
              'Every payment refund must have a matching refund entry in the ledger.',
            actualText,
            [...validPayRefunds, ...failedLedgerRefunds, ...ledgers],
            ['event_type', 'status'],
          ),
        };
      }

      if (validPayRefunds.length === 0 && validLedgerRefunds.length > 0) {
        return {
          outcome: 'FAIL',
          violation: makeViolation(
            rule,
            txnId,
            'REFUND_INCONSISTENCY',
            `Orphan ledger refund for ${txnId}`,
            `Refund entry exists in ledger for ${txnId}, but no valid refund record exists in payment service.`,
            rule.expectedBehavior ??
              'Ledger refunds must match a payment refund record.',
            'Ledger refund exists without a valid payment refund record.',
            [...validLedgerRefunds, ...payments],
            ['event_type', 'status'],
          ),
        };
      }

      if (validPayRefunds.length > 0 && validLedgerRefunds.length > 0) {
        const payCurrencies = new Set(
          validPayRefunds
            .map((r) => normUpper(r.currency))
            .filter((c) => c.length > 0),
        );
        const ledgerCurrencies = new Set(
          validLedgerRefunds
            .map((r) => normUpper(r.currency))
            .filter((c) => c.length > 0),
        );
        const currencyMismatch =
          payCurrencies.size > 0 &&
          ledgerCurrencies.size > 0 &&
          Array.from(payCurrencies).some((c) => !ledgerCurrencies.has(c));

        const payWithAmounts = validPayRefunds.filter(
          (r) => r.amount !== undefined,
        );
        const ledgerWithAmounts = validLedgerRefunds.filter(
          (r) => r.amount !== undefined,
        );
        const payTotal = payWithAmounts.reduce((sum, r) => sum + (r.amount ?? 0), 0);
        const ledgerTotal = ledgerWithAmounts.reduce(
          (sum, r) => sum + (r.amount ?? 0),
          0,
        );
        const amountMismatch =
          payWithAmounts.length > 0 &&
          ledgerWithAmounts.length > 0 &&
          Math.abs(payTotal - ledgerTotal) > 0.0001;

        if (amountMismatch || currencyMismatch) {
          return {
            outcome: 'FAIL',
            violation: makeViolation(
              rule,
              txnId,
              'REFUND_INCONSISTENCY',
              `Refund amount mismatch for ${txnId}`,
              `Payment refund (${payTotal}) differs from ledger refund (${ledgerTotal}).`,
              'Payment refund and ledger refund amounts must match.',
              `Payment refund: ${payTotal}; Ledger refund: ${ledgerTotal}.`,
              [...validPayRefunds, ...validLedgerRefunds],
              currencyMismatch ? ['amount', 'currency'] : ['amount'],
            ),
          };
        }

        if (validLedgerRefunds.length > validPayRefunds.length) {
          return {
            outcome: 'FAIL',
            violation: makeViolation(
              rule,
              txnId,
              'REFUND_INCONSISTENCY',
              `Duplicate ledger refund for ${txnId}`,
              `Observed ${validLedgerRefunds.length} ledger refund entries for ${validPayRefunds.length} payment refund(s).`,
              'Ledger refund entries must match payment refund count.',
              `Payment refunds: ${validPayRefunds.length}; Ledger refunds: ${validLedgerRefunds.length}.`,
              [...validPayRefunds, ...validLedgerRefunds],
              ['event_type', 'amount'],
            ),
          };
        }
      }

      return { outcome: 'PASS' };
    }

    default:
      return { outcome: 'INCONCLUSIVE' };
  }
}

function evaluateCustomRuleForGroup(
  rule: IntegrityRuleConfig,
  group: CorrelatedTransactionGroup,
  serviceMappings?: ServiceRoleMappings,
): { outcome: 'PASS' | 'FAIL' | 'INCONCLUSIVE'; violation?: ViolationDraft } {
  const txnId = group.transactionId;
  const sourceRecords = group.records.filter((r) =>
    matchesExpectedServiceOrRole(r, rule.sourceService, serviceMappings),
  );

  if (rule.conditionType === 'REQUIRED') {
    if (sourceRecords.length === 0) {
      return { outcome: 'INCONCLUSIVE' };
    }
    if (rule.targetService) {
      const targetRecords = group.records.filter((r) =>
        matchesExpectedServiceOrRole(r, rule.targetService, serviceMappings),
      );
      if (targetRecords.length === 0) {
        return {
          outcome: 'FAIL',
          violation: makeViolation(
            rule,
            txnId,
            rule.category,
            `${rule.name} (${txnId})`,
            `Record found in "${rule.sourceService}" for ${txnId}, but required record in "${rule.targetService}" is missing.`,
            rule.expectedBehavior ??
              `Every ${rule.sourceService} transaction requires a ${rule.targetService} record.`,
            `Missing ${rule.targetService} record.`,
            sourceRecords,
            ['service_name'],
          ),
        };
      }
      return { outcome: 'PASS' };
    }

    if (rule.sourceField) {
      const missingFieldRecs = sourceRecords.filter((rec) => {
        const val = getFieldValue(rec, rule.sourceField!);
        return val === undefined || val === null || String(val).trim() === '';
      });
      if (missingFieldRecs.length > 0) {
        return {
          outcome: 'FAIL',
          violation: makeViolation(
            rule,
            txnId,
            rule.category,
            `${rule.name} (${txnId})`,
            `Field "${rule.sourceField}" is missing on ${rule.sourceService} record for ${txnId}.`,
            rule.expectedBehavior ??
              `Field "${rule.sourceField}" is required on ${rule.sourceService}.`,
            `Missing "${rule.sourceField}".`,
            missingFieldRecs,
            [rule.sourceField],
          ),
        };
      }
    }
    return { outcome: 'PASS' };
  }

  if (rule.conditionType === 'UNIQUE') {
    if (sourceRecords.length === 0) {
      return { outcome: 'INCONCLUSIVE' };
    }
    if (rule.sourceField) {
      const seen = new Set<string>();
      const duplicates: NormalisedTransactionRecord[] = [];
      for (const rec of sourceRecords) {
        const val = getFieldValue(rec, rule.sourceField);
        if (val === undefined || val === null) continue;
        const key = String(val);
        if (seen.has(key)) {
          duplicates.push(rec);
        }
        seen.add(key);
      }
      if (duplicates.length > 0) {
        return {
          outcome: 'FAIL',
          violation: makeViolation(
            rule,
            txnId,
            rule.category,
            `${rule.name} (${txnId})`,
            `Duplicate value for "${rule.sourceField}" in ${rule.sourceService} for ${txnId}.`,
            rule.expectedBehavior ??
              `"${rule.sourceField}" in ${rule.sourceService} must be unique per transaction.`,
            `Observed duplicate "${rule.sourceField}" across ${sourceRecords.length} records.`,
            sourceRecords,
            [rule.sourceField],
          ),
        };
      }
      return { outcome: 'PASS' };
    }

    if (sourceRecords.length > 1) {
      return {
        outcome: 'FAIL',
        violation: makeViolation(
          rule,
          txnId,
          rule.category,
          `${rule.name} (${txnId})`,
          `Expected at most 1 ${rule.sourceService} record for ${txnId}, but observed ${sourceRecords.length}.`,
          rule.expectedBehavior ??
            `At most one ${rule.sourceService} record is expected per transaction.`,
          `Observed ${sourceRecords.length} records.`,
          sourceRecords,
          ['service_name'],
        ),
      };
    }
    return { outcome: 'PASS' };
  }

  if (rule.conditionType === 'COMPARE') {
    const targetRecords = group.records.filter((r) =>
      matchesExpectedServiceOrRole(r, rule.targetService, serviceMappings),
    );
    if (
      sourceRecords.length === 0 ||
      targetRecords.length === 0 ||
      !rule.sourceField ||
      !rule.targetField
    ) {
      return { outcome: 'INCONCLUSIVE' };
    }

    const srcRec = sourceRecords[0]!;
    const tgtRec = targetRecords[0]!;
    const srcVal = getFieldValue(srcRec, rule.sourceField);
    const tgtVal = getFieldValue(tgtRec, rule.targetField);

    if (srcVal === undefined || tgtVal === undefined) {
      return { outcome: 'INCONCLUSIVE' };
    }

    let passed = true;
    const op = rule.operator ?? 'EQUALS';
    if (op === 'EQUALS') {
      passed = String(srcVal).trim() === String(tgtVal).trim();
    } else if (op === 'NOT_EQUALS') {
      passed = String(srcVal).trim() !== String(tgtVal).trim();
    } else if (op === 'GREATER_THAN' || op === 'LESS_THAN') {
      const n1 = Number(srcVal);
      const n2 = Number(tgtVal);
      if (!Number.isFinite(n1) || !Number.isFinite(n2)) {
        return { outcome: 'INCONCLUSIVE' };
      }
      passed = op === 'GREATER_THAN' ? n1 > n2 : n1 < n2;
    }

    if (!passed) {
      return {
        outcome: 'FAIL',
        violation: makeViolation(
          rule,
          txnId,
          rule.category,
          `${rule.name} (${txnId})`,
          `${rule.sourceService}.${rule.sourceField} (${String(srcVal)}) failed ${op} check against ${rule.targetService}.${rule.targetField} (${String(tgtVal)}).`,
          rule.expectedBehavior ??
            `${rule.sourceService}.${rule.sourceField} ${op} ${rule.targetService}.${rule.targetField}`,
          `${String(srcVal)} vs ${String(tgtVal)}.`,
          [srcRec, tgtRec],
          [rule.sourceField, rule.targetField],
        ),
      };
    }
    return { outcome: 'PASS' };
  }

  if (rule.conditionType === 'SEQUENCE_DELAY') {
    const targetRecords = group.records.filter((r) =>
      matchesExpectedServiceOrRole(r, rule.targetService, serviceMappings),
    );
    if (sourceRecords.length === 0 || targetRecords.length === 0) {
      return { outcome: 'INCONCLUSIVE' };
    }

    const srcRec = sourceRecords[0]!;
    const tgtRec = targetRecords[targetRecords.length - 1]!;
    const deltaSec =
      (Date.parse(tgtRec.timestamp) - Date.parse(srcRec.timestamp)) / 1000;

    if (deltaSec < 0) {
      return {
        outcome: 'FAIL',
        violation: makeViolation(
          rule,
          txnId,
          'UNEXPECTED_SEQUENCE',
          `${rule.name} (${txnId})`,
          `${rule.targetService} occurred before ${rule.sourceService}.`,
          rule.expectedBehavior ??
            `${rule.sourceService} must precede ${rule.targetService}.`,
          `${rule.targetService} (${tgtRec.timestamp}) preceded ${rule.sourceService} (${srcRec.timestamp}).`,
          [srcRec, tgtRec],
          ['timestamp'],
        ),
      };
    }

    const thresholdSec =
      rule.thresholdSeconds ?? MVP_DEFAULTS.DEFAULT_DELAY_THRESHOLD_SECONDS;
    if (deltaSec > thresholdSec) {
      return {
        outcome: 'FAIL',
        violation: makeViolation(
          rule,
          txnId,
          'DELAYED_EVENT',
          `${rule.name} (${txnId})`,
          `${rule.targetService} arrived ${Math.round(deltaSec)}s after ${rule.sourceService}, exceeding ${thresholdSec}s.`,
          rule.expectedBehavior ??
            `${rule.targetService} expected within ${thresholdSec}s of ${rule.sourceService}.`,
          `Observed ${Math.round(deltaSec)}s delay.`,
          [srcRec, tgtRec],
          ['timestamp'],
        ),
      };
    }
    return { outcome: 'PASS' };
  }

  return { outcome: 'INCONCLUSIVE' };
}

export function evaluateSingleRuleForGroup(
  rule: IntegrityRuleConfig,
  group: CorrelatedTransactionGroup,
  serviceMappings?: ServiceRoleMappings,
): { outcome: 'PASS' | 'FAIL' | 'INCONCLUSIVE'; violation?: ViolationDraft } {
  return rule.conditionType === 'PREDEFINED'
    ? evaluatePredefinedRuleForGroup(rule, group, serviceMappings)
    : evaluateCustomRuleForGroup(rule, group, serviceMappings);
}

export function evaluateRulesAcrossGroups(
  groups: CorrelatedTransactionGroup[],
  rules: IntegrityRuleConfig[],
  serviceMappings?: ServiceRoleMappings,
): RuleEvaluationOutcome {
  const enabledRules = [...rules]
    .filter((r) => r.enabled)
    .sort((a, b) => a.ruleKey.localeCompare(b.ruleKey));

  let checksPerformed = 0;
  let checksPassed = 0;
  let checksFailed = 0;
  let inconclusiveChecks = 0;
  const violations: ViolationDraft[] = [];

  for (const group of groups) {
    for (const rule of enabledRules) {
      checksPerformed += 1;
      const result = evaluateSingleRuleForGroup(rule, group, serviceMappings);

      if (result.outcome === 'PASS') {
        checksPassed += 1;
      } else if (result.outcome === 'FAIL' && result.violation) {
        checksFailed += 1;
        violations.push(result.violation);
      } else {
        inconclusiveChecks += 1;
      }
    }
  }

  return {
    checksPerformed,
    checksPassed,
    checksFailed,
    inconclusiveChecks,
    violations,
  };
}

import type {
  DetectedIssueSummary,
  ExpectedActualDiff,
  NormalisedTransactionRecord,
  TimelineEventItem,
  TimelineEventState,
  TimelineLinkedIssue,
  TransactionTimelineResponse,
} from '@flowproof/shared';
import { matchesServiceName } from '../integrity/rule-evaluator';

export interface BuildTimelineInput {
  projectId: string;
  transactionId: string;
  records: NormalisedTransactionRecord[];
  issues: DetectedIssueSummary[];
  workflow?: string[];
}

function toLinkedIssue(issue: DetectedIssueSummary): TimelineLinkedIssue {
  return {
    id: issue.id,
    issueCode: issue.issueCode,
    severity: issue.severity,
    status: issue.status,
    category: issue.category,
    title: issue.title,
    description: issue.description,
    expectedBehavior: issue.expectedBehavior,
    actualBehavior: issue.actualBehavior,
  };
}

function determineEventState(
  record: NormalisedTransactionRecord,
  linkedIssues: DetectedIssueSummary[],
): TimelineEventState {
  if (linkedIssues.length > 0) {
    const onlyDelayedWarning = linkedIssues.every(
      (i) => i.category === 'DELAYED_EVENT',
    );
    return onlyDelayedWarning ? 'WARNING' : 'ISSUE';
  }
  const upperStatus = record.status.trim().toUpperCase();
  if (
    upperStatus === 'FAILED' ||
    upperStatus === 'FAILURE' ||
    upperStatus === 'ERROR' ||
    upperStatus === 'REJECTED'
  ) {
    return 'ISSUE';
  }
  if (upperStatus === 'PENDING' || upperStatus === 'PROCESSING') {
    return 'WARNING';
  }
  return 'SUCCESS';
}

export function buildExpectedActualDiff(
  issue: DetectedIssueSummary,
): ExpectedActualDiff {
  const differingFieldSet = new Set<string>();
  for (const ev of issue.evidence ?? []) {
    for (const f of ev.violatingFields) {
      differingFieldSet.add(f);
    }
  }
  return {
    expected: issue.expectedBehavior,
    actual: issue.actualBehavior,
    differingFields: Array.from(differingFieldSet),
  };
}

export function buildTransactionTimeline(
  input: BuildTimelineInput,
): TransactionTimelineResponse {
  const sortedRecords = [...input.records].sort((a, b) => {
    const tDiff = Date.parse(a.timestamp) - Date.parse(b.timestamp);
    if (tDiff !== 0) return tDiff;
    const idxDiff = a.recordIndex - b.recordIndex;
    if (idxDiff !== 0) return idxDiff;
    return a.service_name.localeCompare(b.service_name);
  });

  const events: TimelineEventItem[] = [];
  const presentServices = new Set<string>();

  for (let idx = 0; idx < sortedRecords.length; idx += 1) {
    const rec = sortedRecords[idx]!;
    presentServices.add(rec.service_name);

    const matchingIssues = input.issues.filter((issue) => {
      const evList = issue.evidence ?? [];
      if (
        rec.id &&
        evList.some((ev) => ev.transactionRecordId === rec.id)
      ) {
        return true;
      }
      // Fallback: match when no record-specific IDs exist (e.g., unit tests or legacy snapshots)
      if (
        evList.length === 0 &&
        issue.affectedServices.some((svc) =>
          matchesServiceName(rec.service_name, svc),
        )
      ) {
        return true;
      }
      return false;
    });

    const violatingFieldSet = new Set<string>();
    for (const issue of matchingIssues) {
      for (const ev of issue.evidence ?? []) {
        if (!rec.id || ev.transactionRecordId === rec.id) {
          for (const f of ev.violatingFields) {
            violatingFieldSet.add(f);
          }
        }
      }
    }

    events.push({
      id: rec.id ?? `rec-${idx}-${rec.service_name}`,
      kind: 'RECORD',
      timestamp: rec.timestamp,
      serviceName: rec.service_name,
      eventType: rec.event_type,
      status: rec.status,
      state: determineEventState(rec, matchingIssues),
      ...(rec.amount !== undefined ? { amount: rec.amount } : {}),
      ...(rec.currency ? { currency: rec.currency } : {}),
      ...(rec.id ? { transactionRecordId: rec.id } : {}),
      ...(rec.event_id ? { eventId: rec.event_id } : {}),
      rawPayload: rec.rawPayload,
      violatingFields: Array.from(violatingFieldSet),
      linkedIssues: matchingIssues.map(toLinkedIssue),
    });
  }

  // Generate missing-event placeholders from detected missing-record issues and workflow expectations
  const addedMissingServices = new Set<string>();

  for (const issue of input.issues) {
    let missingSvc: string | null = null;
    if (issue.category === 'MISSING_LEDGER_RECORD') {
      missingSvc = 'ledger';
    } else if (issue.category === 'MISSING_ORDER') {
      missingSvc = 'order';
    } else if (
      issue.category === 'REFUND_INCONSISTENCY' &&
      issue.title.toLowerCase().includes('missing ledger')
    ) {
      missingSvc = 'ledger';
    } else if (
      issue.category === 'CUSTOM_RULE_VIOLATION' &&
      issue.actualBehavior.toLowerCase().startsWith('missing ')
    ) {
      missingSvc = issue.actualBehavior
        .replace(/^missing\s+/i, '')
        .replace(/\s+record\.?$/i, '')
        .trim();
    }

    if (
      missingSvc &&
      !Array.from(presentServices).some((s) =>
        matchesServiceName(s, missingSvc),
      ) &&
      !addedMissingServices.has(missingSvc.toLowerCase())
    ) {
      addedMissingServices.add(missingSvc.toLowerCase());
      events.push({
        id: `missing-${missingSvc.toLowerCase()}-${issue.id}`,
        kind: 'MISSING_PLACEHOLDER',
        timestamp: null,
        serviceName: missingSvc,
        eventType: 'EXPECTED_EVENT_MISSING',
        status: 'MISSING',
        state: 'MISSING',
        violatingFields: ['service_name'],
        linkedIssues: [toLinkedIssue(issue)],
        placeholderReason: `Expected: ${missingSvc} event, not found`,
      });
    }
  }

  // Also check project workflow services if transaction exists and workflow includes services absent here
  if (sortedRecords.length > 0 && input.workflow && input.workflow.length > 0) {
    for (const wfService of input.workflow) {
      const alreadyPresent = Array.from(presentServices).some((s) =>
        matchesServiceName(s, wfService),
      );
      const alreadyPlaceholder = Array.from(addedMissingServices).some((s) =>
        matchesServiceName(s, wfService),
      );
      if (!alreadyPresent && !alreadyPlaceholder) {
        addedMissingServices.add(wfService.toLowerCase());
        events.push({
          id: `missing-wf-${wfService.toLowerCase()}`,
          kind: 'MISSING_PLACEHOLDER',
          timestamp: null,
          serviceName: wfService,
          eventType: 'EXPECTED_WORKFLOW_EVENT',
          status: 'MISSING',
          state: 'MISSING',
          violatingFields: [],
          linkedIssues: [],
          placeholderReason: `Expected: ${wfService} event, not found`,
        });
      }
    }
  }

  const primaryAmountRec = sortedRecords.find((r) => r.amount !== undefined);
  const missingCount = events.filter(
    (e) => e.kind === 'MISSING_PLACEHOLDER',
  ).length;

  let findingSummary =
    'All observed transaction events are consistent with no detected issues.';
  if (input.issues.length > 0) {
    findingSummary = input.issues.map((i) => i.description).join(' ');
  } else if (missingCount > 0) {
    findingSummary = `Transaction ${input.transactionId} has ${missingCount} missing expected workflow event(s).`;
  }

  return {
    transactionId: input.transactionId,
    projectId: input.projectId,
    summary: {
      totalEvents: sortedRecords.length,
      missingCount,
      issueCount: input.issues.length,
      services: Array.from(presentServices),
      ...(primaryAmountRec?.amount !== undefined
        ? { primaryAmount: primaryAmountRec.amount }
        : {}),
      ...(primaryAmountRec?.currency
        ? { primaryCurrency: primaryAmountRec.currency }
        : {}),
      findingSummary,
    },
    events,
  };
}

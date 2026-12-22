import { describe, expect, it } from 'vitest';
import {
  createProjectVersionSchema,
  type AnalysisRunSummary,
  type DetectedIssueSummary,
  type NormalisedTransactionRecord,
  type ProjectVersionSummary,
} from '@flowproof/shared';
import { compareVersionSnapshots } from '../../src/engines/versions/version-comparator';

function makeVersionSummary(
  id: string,
  versionNumber: string,
  datasetId: string,
  analysisRunId: string,
): ProjectVersionSummary {
  const now = '2026-12-20T10:00:00.000Z';
  return {
    id,
    projectId: 'proj-1',
    versionNumber,
    releaseTitle: `Release ${versionNumber}`,
    releaseNotes: null,
    releaseTag: 'release',
    releaseDetails: null,
    datasetId,
    analysisRunId,
    parentVersionId: null,
    parentVersionNumber: null,
    createdById: 'user-1',
    createdByName: 'Dev',
    configSnapshot: {
      environment: 'TESTING',
      workflow: ['payment', 'order', 'ledger', 'webhook'],
      currency: 'INR',
    },
    status: 'ANALYSED',
    dataset: {
      id: datasetId,
      projectId: 'proj-1',
      name: `ds-${versionNumber}`,
      uploadType: 'ZIP',
      status: 'NORMALISED',
      originalFilename: `v${versionNumber}.zip`,
      totalSizeBytes: 1024,
      fileCount: 3,
      recordCount: 10,
      warnings: [],
      createdAt: now,
      updatedAt: now,
    },
    latestRun: null,
    createdAt: now,
    updatedAt: now,
  };
}

function makeRunSummary(
  id: string,
  datasetId: string,
  totalTransactions: number,
  checksPerformed: number,
  checksPassed: number,
  issuesFound: number,
): AnalysisRunSummary {
  return {
    id,
    projectId: 'proj-1',
    datasetId,
    status: 'COMPLETED',
    totalRecords: totalTransactions * 3,
    totalTransactions,
    checksPerformed,
    checksPassed,
    checksFailed: issuesFound,
    inconclusiveChecks: checksPerformed - checksPassed - issuesFound,
    issuesFound,
    createdAt: '2026-12-20T10:05:00.000Z',
  };
}

function makeIssue(
  partial: Partial<DetectedIssueSummary> & {
    id: string;
    issueCode: string;
    ruleKey: string;
    transactionId: string;
    category: DetectedIssueSummary['category'];
  },
): DetectedIssueSummary {
  return {
    projectId: 'proj-1',
    analysisRunId: 'run-1',
    ruleId: null,
    affectedServices: ['payment', 'ledger'],
    severity: 'HIGH',
    status: 'OPEN',
    title: `${partial.category} for ${partial.transactionId}`,
    description: `Violation on ${partial.transactionId}`,
    expectedBehavior: 'Expected valid state',
    actualBehavior: 'Observed mismatch',
    detectedAt: '2026-12-20T10:05:00.000Z',
    resolvedAt: null,
    evidence: [
      {
        id: `ev-${partial.id}`,
        transactionRecordId: null,
        serviceName: 'payment',
        violatingFields: ['amount'],
        recordSnapshot: {},
      },
    ],
    ...partial,
  };
}

function makeRecord(
  datasetId: string,
  transactionId: string,
  serviceName: string,
  eventType: string,
  status: string,
  timestamp: string,
  amount?: number,
): NormalisedTransactionRecord {
  return {
    id: `${datasetId}-${transactionId}-${serviceName}-${eventType}`,
    projectId: 'proj-1',
    datasetId,
    sourceFileId: 'sf-1',
    recordIndex: 0,
    transaction_id: transactionId,
    service_name: serviceName,
    event_type: eventType,
    status,
    ...(amount !== undefined ? { amount, currency: 'INR' } : {}),
    timestamp,
    rawPayload: {},
  };
}

describe('Project Version validation & comparison engine', () => {
  it('validates and normalizes semantic version strings', () => {
    expect(
      createProjectVersionSchema.parse({ versionNumber: '1.0.0' }).versionNumber,
    ).toBe('1.0.0');
    expect(
      createProjectVersionSchema.parse({ versionNumber: 'v2.4.1-rc.1' })
        .versionNumber,
    ).toBe('2.4.1-rc.1');

    expect(() =>
      createProjectVersionSchema.parse({ versionNumber: '1.0' }),
    ).toThrow();
    expect(() =>
      createProjectVersionSchema.parse({ versionNumber: 'latest' }),
    ).toThrow();
  });

  it('classifies resolved, persistent, changed, newly detected, and unverified missing issues using logical keys', () => {
    const baseVer = makeVersionSummary('v1', '1.0.0', 'ds-1', 'run-1');
    const targetVer = makeVersionSummary('v2', '1.1.0', 'ds-2', 'run-2');

    const baseRules = [
      {
        ruleKey: 'PREDEFINED_AMOUNT_MISMATCH',
        name: 'Amount check',
        version: 1,
        severity: 'CRITICAL',
        conditionType: 'PREDEFINED',
      },
      {
        ruleKey: 'PREDEFINED_MISSING_LEDGER',
        name: 'Missing ledger',
        version: 1,
        severity: 'HIGH',
        conditionType: 'PREDEFINED',
      },
      {
        ruleKey: 'PREDEFINED_MISSING_ORDER',
        name: 'Missing order',
        version: 1,
        severity: 'MEDIUM',
        conditionType: 'PREDEFINED',
      },
      {
        ruleKey: 'PREDEFINED_DUPLICATE_WEBHOOK',
        name: 'Duplicate webhook',
        version: 1,
        severity: 'MEDIUM',
        conditionType: 'PREDEFINED',
      },
    ];

    // Target disables PREDEFINED_DUPLICATE_WEBHOOK and keeps others
    const targetRules = baseRules.slice(0, 3);

    const baseIssues: DetectedIssueSummary[] = [
      // 1) Fixed in v2 (TXN-FIXED exists in v2 with matching 5000 INR payment + ledger)
      makeIssue({
        id: 'base-uuid-1',
        issueCode: 'ISS-0001',
        ruleKey: 'PREDEFINED_AMOUNT_MISMATCH',
        transactionId: 'TXN-FIXED',
        category: 'AMOUNT_MISMATCH',
        severity: 'CRITICAL',
      }),
      // 2) TXN-OMITTED deleted from v2 snapshot -> must NOT be labeled resolved!
      makeIssue({
        id: 'base-uuid-2',
        issueCode: 'ISS-0002',
        ruleKey: 'PREDEFINED_MISSING_LEDGER',
        transactionId: 'TXN-OMITTED',
        category: 'MISSING_LEDGER_RECORD',
      }),
      // 3) Rule disabled in v2 -> must NOT be labeled resolved!
      makeIssue({
        id: 'base-uuid-3',
        issueCode: 'ISS-0003',
        ruleKey: 'PREDEFINED_DUPLICATE_WEBHOOK',
        transactionId: 'TXN-RULE-OFF',
        category: 'DUPLICATE_WEBHOOK',
        severity: 'MEDIUM',
      }),
      // 4) Persistent issue across completely different UUID / issueCode
      makeIssue({
        id: 'base-uuid-4',
        issueCode: 'ISS-0004',
        ruleKey: 'PREDEFINED_MISSING_ORDER',
        transactionId: 'TXN-PERSIST',
        category: 'MISSING_ORDER',
        severity: 'MEDIUM',
        actualBehavior: 'Payment record found with 0 order records.',
      }),
      // 5) Changed issue (severity & actualBehavior differ)
      makeIssue({
        id: 'base-uuid-5',
        issueCode: 'ISS-0005',
        ruleKey: 'PREDEFINED_AMOUNT_MISMATCH',
        transactionId: 'TXN-CHANGED',
        category: 'AMOUNT_MISMATCH',
        severity: 'HIGH',
        actualBehavior: 'Payment: INR 1000; Ledger: INR 1200.',
      }),
      // 6) Inconclusive missing: TXN-INCONC had AMOUNT_MISMATCH in v1, but v2 dropped its ledger record -> INCONCLUSIVE (not verified fixed!)
      makeIssue({
        id: 'base-uuid-6',
        issueCode: 'ISS-0006',
        ruleKey: 'PREDEFINED_AMOUNT_MISMATCH',
        transactionId: 'TXN-INCONC',
        category: 'AMOUNT_MISMATCH',
        severity: 'CRITICAL',
      }),
    ];

    const targetIssues: DetectedIssueSummary[] = [
      // Different generated UUID and ISS code!
      makeIssue({
        id: 'target-uuid-99',
        issueCode: 'ISS-0099',
        analysisRunId: 'run-2',
        ruleKey: 'PREDEFINED_MISSING_ORDER',
        transactionId: 'TXN-PERSIST',
        category: 'MISSING_ORDER',
        severity: 'MEDIUM',
        status: 'OPEN',
        actualBehavior: 'Payment record found with 0 order records.',
      }),
      makeIssue({
        id: 'target-uuid-100',
        issueCode: 'ISS-0100',
        analysisRunId: 'run-2',
        ruleKey: 'PREDEFINED_AMOUNT_MISMATCH',
        transactionId: 'TXN-CHANGED',
        category: 'AMOUNT_MISMATCH',
        severity: 'CRITICAL',
        actualBehavior: 'Payment: INR 1000; Ledger: INR 9999.',
      }),
      // Regression on TXN-REGRESS (existed in v1 cleanly, failed in v2)
      makeIssue({
        id: 'target-uuid-101',
        issueCode: 'ISS-0101',
        analysisRunId: 'run-2',
        ruleKey: 'PREDEFINED_MISSING_LEDGER',
        transactionId: 'TXN-REGRESS',
        category: 'MISSING_LEDGER_RECORD',
      }),
      // Issue on newly introduced transaction
      makeIssue({
        id: 'target-uuid-102',
        issueCode: 'ISS-0102',
        analysisRunId: 'run-2',
        ruleKey: 'PREDEFINED_MISSING_ORDER',
        transactionId: 'TXN-NEW-TX',
        category: 'MISSING_ORDER',
      }),
    ];

    const baseRecords: NormalisedTransactionRecord[] = [
      makeRecord('ds-1', 'TXN-FIXED', 'payment', 'PAYMENT_OK', 'SUCCESS', '2026-12-20T10:00:00Z', 5000),
      makeRecord('ds-1', 'TXN-FIXED', 'ledger', 'LEDGER_CREDIT', 'SUCCESS', '2026-12-20T10:00:02Z', 1000),
      makeRecord('ds-1', 'TXN-OMITTED', 'payment', 'PAYMENT_OK', 'SUCCESS', '2026-12-20T10:00:00Z', 500),
      makeRecord('ds-1', 'TXN-RULE-OFF', 'webhook', 'PAYMENT_WEBHOOK', 'DELIVERED', '2026-12-20T10:00:00Z'),
      makeRecord('ds-1', 'TXN-PERSIST', 'payment', 'PAYMENT_OK', 'SUCCESS', '2026-12-20T10:00:00Z', 300),
      makeRecord('ds-1', 'TXN-CHANGED', 'payment', 'PAYMENT_OK', 'SUCCESS', '2026-12-20T10:00:00Z', 1000),
      makeRecord('ds-1', 'TXN-INCONC', 'payment', 'PAYMENT_OK', 'SUCCESS', '2026-12-20T10:00:00Z', 800),
      makeRecord('ds-1', 'TXN-REGRESS', 'payment', 'PAYMENT_OK', 'SUCCESS', '2026-12-20T10:00:00Z', 900),
      makeRecord('ds-1', 'TXN-REGRESS', 'ledger', 'LEDGER_CREDIT', 'SUCCESS', '2026-12-20T10:00:02Z', 900),
    ];

    const targetRecords: NormalisedTransactionRecord[] = [
      makeRecord('ds-2', 'TXN-FIXED', 'payment', 'PAYMENT_OK', 'SUCCESS', '2026-12-20T10:00:00Z', 5000),
      makeRecord('ds-2', 'TXN-FIXED', 'ledger', 'LEDGER_CREDIT', 'SUCCESS', '2026-12-20T10:00:02Z', 5000),
      makeRecord('ds-2', 'TXN-RULE-OFF', 'webhook', 'PAYMENT_WEBHOOK', 'DELIVERED', '2026-12-20T10:00:00Z'),
      makeRecord('ds-2', 'TXN-PERSIST', 'payment', 'PAYMENT_OK', 'SUCCESS', '2026-12-20T10:00:00Z', 300),
      makeRecord('ds-2', 'TXN-CHANGED', 'payment', 'PAYMENT_OK', 'SUCCESS', '2026-12-20T10:00:00Z', 1000),
      // TXN-INCONC only has payment (no ledger) -> AMOUNT_MISMATCH is INCONCLUSIVE
      makeRecord('ds-2', 'TXN-INCONC', 'payment', 'PAYMENT_OK', 'SUCCESS', '2026-12-20T10:00:00Z', 800),
      makeRecord('ds-2', 'TXN-REGRESS', 'payment', 'PAYMENT_OK', 'SUCCESS', '2026-12-20T10:00:00Z', 900),
      makeRecord('ds-2', 'TXN-NEW-TX', 'payment', 'PAYMENT_OK', 'SUCCESS', '2026-12-20T10:00:00Z', 400),
    ];

    const diff = compareVersionSnapshots({
      projectId: 'proj-1',
      baseVersion: baseVer,
      targetVersion: targetVer,
      baseRun: makeRunSummary('run-1', 'ds-1', 7, 20, 12, 6),
      targetRun: makeRunSummary('run-2', 'ds-2', 7, 18, 12, 4),
      baseRuleSnapshot: baseRules,
      targetRuleSnapshot: targetRules,
      baseIssues,
      targetIssues,
      baseRecords,
      targetRecords,
    });

    // Only TXN-FIXED genuinely passed verification -> 1 resolved
    expect(diff.resolvedIssues).toHaveLength(1);
    expect(diff.resolvedIssues[0]!.issue.transactionId).toBe('TXN-FIXED');

    // Omitted transaction, disabled rule, and inconclusive check stay out of resolved!
    expect(diff.unverifiedMissingIssues).toHaveLength(3);
    const reasonByTxn = new Map(
      diff.unverifiedMissingIssues.map((u) => [u.issue.transactionId, u.reason]),
    );
    expect(reasonByTxn.get('TXN-OMITTED')).toBe('TRANSACTION_NOT_IN_TARGET');
    expect(reasonByTxn.get('TXN-RULE-OFF')).toBe('RULE_NOT_EVALUATED');
    expect(reasonByTxn.get('TXN-INCONC')).toBe('CHECK_INCONCLUSIVE');

    // Logical match despite different UUID & ISS-0004 vs ISS-0099
    expect(diff.persistentIssues).toHaveLength(1);
    expect(diff.persistentIssues[0]!.base.issueCode).toBe('ISS-0004');
    expect(diff.persistentIssues[0]!.target.issueCode).toBe('ISS-0099');

    // Changed attributes tracked
    expect(diff.changedIssues).toHaveLength(1);
    expect(diff.changedIssues[0]!.changes.map((c) => c.field)).toEqual([
      'severity',
      'actualBehavior',
    ]);

    // Newly detected issues distinguish regressions from new transactions
    expect(diff.newlyDetectedIssues).toHaveLength(2);
    const classByTxn = new Map(
      diff.newlyDetectedIssues.map((n) => [n.issue.transactionId, n.classification]),
    );
    expect(classByTxn.get('TXN-REGRESS')).toBe('REGRESSION');
    expect(classByTxn.get('TXN-NEW-TX')).toBe('NEW_TRANSACTION');

    expect(diff.ruleChanges).toHaveLength(1);
    expect(diff.ruleChanges[0]!.changeType).toBe('REMOVED');
    expect(diff.transactionDelta.removedTransactionsSample).toContain(
      'TXN-OMITTED',
    );
    expect(diff.transactionDelta.addedTransactionsSample).toContain(
      'TXN-NEW-TX',
    );
  });
});

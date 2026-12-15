import { describe, expect, it } from 'vitest';
import type { ReportPreviewResponse } from '@flowproof/shared';
import {
  generateCsvReport,
  generatePdfReport,
} from '../../src/engines/reports/report-generator';
import { evaluateRetentionPolicy } from '../../src/engines/reports/retention-policy';

function makePreview(
  runType: 'ANALYSIS' | 'SIMULATION',
): ReportPreviewResponse {
  return {
    project: {
      id: 'proj-rpt-1',
      name: 'FlowProof Checkout Audit',
      description: 'Verification report',
      environment: 'TESTING',
      currency: 'INR',
      workflow: ['Payment', 'Order', 'Ledger', 'Webhook'],
    },
    run: {
      id: runType === 'ANALYSIS' ? 'run-analysis-1' : 'run-sim-1',
      runType,
      title:
        runType === 'ANALYSIS'
          ? 'Analysis Run (Batch A)'
          : 'Simulation: Duplicate Webhook',
      datasetId: 'ds-1',
      datasetName: 'Batch A',
      status: 'COMPLETED',
      createdAt: '2026-12-15T01:00:00.000Z',
      totalRecords: 12,
      totalTransactions: 3,
      checksPerformed: 24,
      checksPassed: 22,
      checksFailed: 2,
      issuesFound: 1,
      ...(runType === 'SIMULATION'
        ? {
            scenarioName: 'Duplicate Webhook',
            affectedTransactionId: 'TXN-1001',
            detected: true,
          }
        : {}),
    },
    generatedAt: '2026-12-15T01:05:00.000Z',
    issues: [
      {
        issueCode: runType === 'ANALYSIS' ? 'ISS-0001' : 'SIM-001',
        transactionId: 'TXN-1001',
        affectedServices: ['payment', 'ledger'],
        category: 'AMOUNT_MISMATCH',
        severity: 'CRITICAL',
        status: runType === 'ANALYSIS' ? 'UNDER_INVESTIGATION' : null,
        ruleKey: 'PREDEFINED_AMOUNT_MISMATCH',
        title: 'Amount mismatch for TXN-1001',
        description: 'Payment ₹500 differs from ledger ₹450.',
        expectedBehavior: 'Payment and ledger amounts must match.',
        actualBehavior: 'Payment: INR 500; Ledger: INR 450.',
        evidenceCount: 2,
        supportingRecordIds: ['rec-pay-1', 'rec-ldg-1'],
        notesSummary: ['Investigator (2026-12-15): Escalated to ledger team'],
        detectedAt: '2026-12-15T01:00:01.000Z',
      },
    ],
    investigationHistory: [
      {
        id: 'aud-1',
        projectId: 'proj-rpt-1',
        actorId: 'usr-1',
        actorName: 'Investigator',
        action: 'ISSUE_STATUS_UPDATED',
        targetType: 'ISSUE',
        targetId: 'iss-1',
        metadata: { fromStatus: 'OPEN', toStatus: 'UNDER_INVESTIGATION' },
        createdAt: '2026-12-15T01:02:00.000Z',
      },
    ],
  };
}

describe('Phase 8 Reports & Retention Unit Tests', () => {
  it('generates valid CSV reports for both Analysis and Simulation runs and neutralizes formula injection', () => {
    const analysisCsv = generateCsvReport(makePreview('ANALYSIS')).toString(
      'utf8',
    );
    expect(analysisCsv).toContain('FlowProof Checkout Audit');
    expect(analysisCsv).toContain('run-analysis-1');
    expect(analysisCsv).toContain('ISS-0001');
    expect(analysisCsv).toContain('AMOUNT_MISMATCH');
    expect(analysisCsv).toContain('Escalated to ledger team');
    expect(analysisCsv).toContain('ISSUE_STATUS_UPDATED');

    const simPreview = makePreview('SIMULATION');
    simPreview.issues[0]!.title = '=CMD("calc")';
    const simCsv = generateCsvReport(simPreview).toString('utf8');
    expect(simCsv).toContain('Duplicate Webhook');
    expect(simCsv).toContain('TXN-1001');
    expect(simCsv).toContain("'=CMD");
  });

  it('generates valid multi-section PDF 1.4 documents with white background, greyscale severity tags, and xref for Analysis and Simulation runs', () => {
    const analysisPdf = generatePdfReport(makePreview('ANALYSIS'));
    const analysisText = analysisPdf.toString('latin1');
    expect(analysisText.startsWith('%PDF-1.4\n')).toBe(true);
    expect(analysisText).toContain('FlowProof - Integrity Analysis Report');
    expect(analysisText).toContain('ISS-0001');
    expect(analysisText).toContain('[!!] CRITICAL');
    expect(analysisText).toContain('Page 1 of 1');
    expect(analysisText).toContain('xref');
    expect(analysisText.trimEnd().endsWith('%%EOF')).toBe(true);

    const simPdf = generatePdfReport(makePreview('SIMULATION'));
    const simText = simPdf.toString('latin1');
    expect(simText.startsWith('%PDF-1.4\n')).toBe(true);
    expect(simText).toContain('FlowProof - Failure Simulation Report');
    expect(simText).toContain('Duplicate Webhook');
    expect(simText).toContain('DETECTED');
  });

  it('evaluates ZIP and normalised record retention windows deterministically', () => {
    const now = new Date('2026-12-15T12:00:00.000Z');
    const twoDaysAgo = new Date('2026-12-13T11:00:00.000Z');
    const tenDaysAgo = new Date('2026-12-05T11:00:00.000Z');
    const hundredDaysAgo = new Date('2026-09-01T11:00:00.000Z');

    const evalNormal = evaluateRetentionPolicy({
      now,
      zipRetentionDays: 7,
      recordRetentionDays: 90,
      datasets: [
        {
          id: 'ds-fresh',
          status: 'NORMALISED',
          storagePath: 'p/ds-fresh',
          createdAt: twoDaysAgo,
          recordCount: 10,
        },
        {
          id: 'ds-zip-old',
          status: 'NORMALISED',
          storagePath: 'p/ds-zip-old',
          createdAt: tenDaysAgo,
          recordCount: 10,
        },
        {
          id: 'ds-rec-old',
          status: 'NORMALISED',
          storagePath: 'p/ds-rec-old',
          createdAt: hundredDaysAgo,
          recordCount: 50,
        },
      ],
    });

    expect(evalNormal.zipExpiredDatasetIds).toEqual([
      'ds-zip-old',
      'ds-rec-old',
    ]);
    expect(evalNormal.recordExpiredDatasetIds).toEqual(['ds-rec-old']);

    const evalImmediateZip = evaluateRetentionPolicy({
      now,
      zipRetentionDays: 0,
      recordRetentionDays: 30,
      datasets: [
        {
          id: 'ds-pending',
          status: 'VALIDATED',
          storagePath: 'p/ds-pending',
          createdAt: twoDaysAgo,
          recordCount: 0,
        },
        {
          id: 'ds-ready',
          status: 'NORMALISED',
          storagePath: 'p/ds-ready',
          createdAt: twoDaysAgo,
          recordCount: 12,
        },
      ],
    });

    expect(evalImmediateZip.zipExpiredDatasetIds).toEqual(['ds-ready']);
    expect(evalImmediateZip.recordExpiredDatasetIds).toEqual([]);
  });
});

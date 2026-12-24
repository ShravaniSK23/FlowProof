import {
  ISSUE_CATEGORIES,
  ISSUE_CATEGORY_LABELS,
  SEVERITY_META,
  type AnalysisRunSummary,
  type DetectedIssueSummary,
  type EvidenceItem,
  type IssueCategory,
  type IssueStatus,
  type NormalisedTransactionRecord,
  type ProjectOverviewStats,
  type RunStatus,
  type SeverityLevel,
} from '@flowproof/shared';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import { parseServiceMappings } from '../../engines/correlation/service-role-resolver';
import { integrityEngine } from '../../engines/integrity/integrity-engine';
import {
  NotFoundError,
  ValidationError,
} from '../../middleware/error-handler';
import { listProjectRules } from '../rules/rules.service';

function mapEvidence(row: {
  id: string;
  transactionRecordId: string | null;
  serviceName: string;
  violatingFields: string[];
  recordSnapshot: unknown;
}): EvidenceItem {
  return {
    id: row.id,
    transactionRecordId: row.transactionRecordId,
    serviceName: row.serviceName,
    violatingFields: row.violatingFields,
    recordSnapshot:
      row.recordSnapshot &&
      typeof row.recordSnapshot === 'object' &&
      !Array.isArray(row.recordSnapshot)
        ? (row.recordSnapshot as Record<string, unknown>)
        : {},
  };
}

export function mapIssueSummary(row: {
  id: string;
  issueCode: string;
  projectId: string;
  analysisRunId: string;
  ruleId: string | null;
  ruleKey: string;
  transactionId: string;
  affectedServices: string[];
  category: string;
  severity: string;
  status: string;
  title: string;
  description: string;
  expectedBehavior: string;
  actualBehavior: string;
  detectedAt: Date;
  resolvedAt: Date | null;
  evidence?: Array<{
    id: string;
    transactionRecordId: string | null;
    serviceName: string;
    violatingFields: string[];
    recordSnapshot: unknown;
  }>;
}): DetectedIssueSummary {
  return {
    id: row.id,
    issueCode: row.issueCode,
    projectId: row.projectId,
    analysisRunId: row.analysisRunId,
    ruleId: row.ruleId,
    ruleKey: row.ruleKey,
    transactionId: row.transactionId,
    affectedServices: row.affectedServices,
    category: row.category as IssueCategory,
    severity: row.severity as SeverityLevel,
    status: row.status as IssueStatus,
    title: row.title,
    description: row.description,
    expectedBehavior: row.expectedBehavior,
    actualBehavior: row.actualBehavior,
    detectedAt: row.detectedAt.toISOString(),
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    ...(row.evidence ? { evidence: row.evidence.map(mapEvidence) } : {}),
  };
}

export function mapAnalysisRunSummary(row: {
  id: string;
  projectId: string;
  datasetId: string;
  status: string;
  totalRecords: number;
  totalTransactions: number;
  checksPerformed: number;
  checksPassed: number;
  checksFailed: number;
  inconclusiveChecks: number;
  issuesFound: number;
  createdAt: Date;
  dataset?: { name: string };
  issues?: Array<Parameters<typeof mapIssueSummary>[0]>;
}): AnalysisRunSummary {
  return {
    id: row.id,
    projectId: row.projectId,
    datasetId: row.datasetId,
    ...(row.dataset ? { datasetName: row.dataset.name } : {}),
    status: row.status as RunStatus,
    totalRecords: row.totalRecords,
    totalTransactions: row.totalTransactions,
    checksPerformed: row.checksPerformed,
    checksPassed: row.checksPassed,
    checksFailed: row.checksFailed,
    inconclusiveChecks: row.inconclusiveChecks,
    issuesFound: row.issuesFound,
    createdAt: row.createdAt.toISOString(),
    ...(row.issues ? { issues: row.issues.map(mapIssueSummary) } : {}),
  };
}

export async function runIntegrityAnalysis(input: {
  projectId: string;
  datasetId: string;
  actorId: string;
  ruleIds?: string[];
}): Promise<AnalysisRunSummary> {
  const dataset = await prisma.dataset.findFirst({
    where: { id: input.datasetId, projectId: input.projectId },
    include: {
      project: { select: { serviceMappings: true } },
    },
  });

  if (!dataset) {
    throw new NotFoundError('Dataset not found.');
  }

  if (dataset.status !== 'NORMALISED') {
    throw new ValidationError(
      'Dataset must be mapped and normalised before running integrity analysis.',
    );
  }

  const allProjectRules = await listProjectRules(input.projectId);
  const selectedRules =
    input.ruleIds && input.ruleIds.length > 0
      ? allProjectRules.filter((r) => input.ruleIds!.includes(r.id) && r.enabled)
      : allProjectRules.filter((r) => r.enabled);

  if (selectedRules.length === 0) {
    throw new ValidationError(
      'At least one enabled integrity rule is required to run analysis.',
    );
  }

  const dbRecords = await prisma.transactionRecord.findMany({
    where: { projectId: input.projectId, datasetId: input.datasetId },
    orderBy: [{ timestamp: 'asc' }, { recordIndex: 'asc' }],
  });

  if (dbRecords.length === 0) {
    throw new ValidationError(
      'No normalised transaction records found for this dataset.',
    );
  }

  const records: NormalisedTransactionRecord[] = dbRecords.map((row) => ({
    id: row.id,
    projectId: row.projectId,
    datasetId: row.datasetId,
    sourceFileId: row.sourceFileId,
    recordIndex: row.recordIndex,
    transaction_id: row.transactionId,
    ...(row.eventId ? { event_id: row.eventId } : {}),
    service_name: row.serviceName,
    event_type: row.eventType,
    status: row.status,
    ...(row.amount !== null ? { amount: Number(row.amount.toString()) } : {}),
    ...(row.currency ? { currency: row.currency } : {}),
    timestamp: row.timestamp.toISOString(),
    rawPayload:
      row.rawPayload &&
      typeof row.rawPayload === 'object' &&
      !Array.isArray(row.rawPayload)
        ? (row.rawPayload as Record<string, unknown>)
        : {},
  }));

  const serviceMappings = parseServiceMappings(dataset.project.serviceMappings);

  const engineResult = integrityEngine.analyze({
    projectId: input.projectId,
    datasetId: input.datasetId,
    records,
    rules: selectedRules,
    serviceMappings,
  });

  const evaluatedRuleKeys = new Set(selectedRules.map((r) => r.ruleKey));
  const detectedFingerprints = new Set(
    engineResult.issues.map((i) => i.fingerprint),
  );

  const persisted = await prisma.$transaction(async (tx) => {
    const existingCodes = await tx.issue.findMany({
      where: { projectId: input.projectId },
      select: { issueCode: true },
    });
    let maxIssueSeq = existingCodes.length;
    for (const row of existingCodes) {
      const m = /^ISS-(\d+)$/.exec(row.issueCode);
      if (m) {
        const num = Number.parseInt(m[1]!, 10);
        if (Number.isFinite(num) && num > maxIssueSeq) {
          maxIssueSeq = num;
        }
      }
    }

    const linkedVersion = await tx.projectVersion.findUnique({
      where: { datasetId: input.datasetId },
      select: { id: true, versionNumber: true },
    });

    // Versioned datasets are analysed independently without mutating previous versions' issues.
    const priorIssues = await tx.issue.findMany({
      where: linkedVersion
        ? {
            projectId: input.projectId,
            analysisRun: { datasetId: input.datasetId },
          }
        : { projectId: input.projectId },
      orderBy: { detectedAt: 'asc' },
    });

    // Latest status per fingerprint from prior runs
    const priorStatusByFingerprint = new Map<string, IssueStatus>();
    for (const prev of priorIssues) {
      priorStatusByFingerprint.set(prev.fingerprint, prev.status as IssueStatus);
    }

    // Prior unresolved issues whose fingerprint did NOT appear in this run (for evaluated rules) -> RESOLVED
    const toAutoResolve = priorIssues.filter(
      (prev) =>
        (prev.status === 'OPEN' ||
          prev.status === 'UNDER_INVESTIGATION' ||
          prev.status === 'REOPENED') &&
        evaluatedRuleKeys.has(prev.ruleKey) &&
        !detectedFingerprints.has(prev.fingerprint),
    );

    const now = new Date();
    const run = await tx.analysisRun.create({
      data: {
        projectId: input.projectId,
        datasetId: input.datasetId,
        triggeredById: input.actorId,
        status: 'COMPLETED',
        totalRecords: engineResult.totalRecords,
        totalTransactions: engineResult.totalTransactions,
        checksPerformed: engineResult.checksPerformed,
        checksPassed: engineResult.checksPassed,
        checksFailed: engineResult.checksFailed,
        inconclusiveChecks: engineResult.inconclusiveChecks,
        issuesFound: engineResult.issuesFound,
        ruleSnapshot:
          engineResult.ruleSnapshot as unknown as Prisma.InputJsonValue,
      },
      include: {
        dataset: { select: { name: true } },
      },
    });

    if (toAutoResolve.length > 0) {
      await tx.issue.updateMany({
        where: { id: { in: toAutoResolve.map((i) => i.id) } },
        data: { status: 'RESOLVED', resolvedAt: now },
      });

      await tx.auditEvent.create({
        data: {
          projectId: input.projectId,
          actorId: input.actorId,
          action: 'ISSUES_VERIFIED_RESOLVED',
          targetType: 'ISSUE',
          metadata: {
            analysisRunId: run.id,
            resolvedIssueIds: toAutoResolve.map((i) => i.id),
            resolvedIssueCodes: toAutoResolve.map((i) => i.issueCode),
            count: toAutoResolve.length,
          },
        },
      });
    }

    const reopenedIssues: Array<{ id: string; issueCode: string }> = [];
    const createdIssues: Array<Parameters<typeof mapIssueSummary>[0]> = [];

    for (let idx = 0; idx < engineResult.issues.length; idx += 1) {
      const detected = engineResult.issues[idx]!;
      const issueSeq = maxIssueSeq + idx + 1;
      const issueCode = `ISS-${String(issueSeq).padStart(4, '0')}`;

      const priorStatus = priorStatusByFingerprint.get(detected.fingerprint);
      const initialStatus: IssueStatus =
        priorStatus === 'RESOLVED' ? 'REOPENED' : 'OPEN';

      const createdIssue = await tx.issue.create({
        data: {
          issueCode,
          projectId: input.projectId,
          analysisRunId: run.id,
          ruleId: detected.ruleId,
          ruleKey: detected.ruleKey,
          fingerprint: detected.fingerprint,
          transactionId: detected.transactionId,
          affectedServices: detected.affectedServices,
          category: detected.category,
          severity: detected.severity,
          status: initialStatus,
          title: detected.title,
          description: detected.description,
          expectedBehavior: detected.expectedBehavior,
          actualBehavior: detected.actualBehavior,
          evidence: {
            create: detected.evidence.map((ev) => ({
              projectId: input.projectId,
              transactionRecordId: ev.transactionRecordId,
              serviceName: ev.serviceName,
              violatingFields: ev.violatingFields,
              recordSnapshot:
                ev.recordSnapshot as unknown as Prisma.InputJsonValue,
            })),
          },
        },
        include: {
          evidence: true,
        },
      });

      if (initialStatus === 'REOPENED') {
        reopenedIssues.push({
          id: createdIssue.id,
          issueCode: createdIssue.issueCode,
        });
      }
      createdIssues.push(createdIssue);
    }

    if (reopenedIssues.length > 0) {
      await tx.auditEvent.create({
        data: {
          projectId: input.projectId,
          actorId: input.actorId,
          action: 'ISSUES_REOPENED',
          targetType: 'ISSUE',
          targetId: run.id,
          metadata: {
            analysisRunId: run.id,
            reopenedIssueIds: reopenedIssues.map((r) => r.id),
            reopenedIssueCodes: reopenedIssues.map((r) => r.issueCode),
            reopenedCount: reopenedIssues.length,
          },
        },
      });
    }

    if (linkedVersion) {
      await tx.projectVersion.update({
        where: { id: linkedVersion.id },
        data: { analysisRunId: run.id },
      });
    }

    await tx.auditEvent.create({
      data: {
        projectId: input.projectId,
        actorId: input.actorId,
        action: 'ANALYSIS_RUN_COMPLETED',
        targetType: 'ANALYSIS_RUN',
        targetId: run.id,
        metadata: {
          datasetId: input.datasetId,
          ...(linkedVersion
            ? {
                projectVersionId: linkedVersion.id,
                versionNumber: linkedVersion.versionNumber,
              }
            : {}),
          totalTransactions: run.totalTransactions,
          checksPerformed: run.checksPerformed,
          issuesFound: run.issuesFound,
          autoResolvedCount: toAutoResolve.length,
          reopenedCount: reopenedIssues.length,
        },
      },
    });

    return {
      run,
      createdIssues,
      autoResolvedCount: toAutoResolve.length,
      reopenedCount: reopenedIssues.length,
    };
  });

  const summary = mapAnalysisRunSummary({
    ...persisted.run,
    issues: persisted.createdIssues,
  });

  return {
    ...summary,
    verification: {
      autoResolvedCount: persisted.autoResolvedCount,
      reopenedCount: persisted.reopenedCount,
    },
  };
}

export async function listAnalysisRuns(
  projectId: string,
): Promise<AnalysisRunSummary[]> {
  const runs = await prisma.analysisRun.findMany({
    where: { projectId },
    include: {
      dataset: { select: { name: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return runs.map((r) => mapAnalysisRunSummary(r));
}

export async function getAnalysisRunById(
  projectId: string,
  runId: string,
): Promise<AnalysisRunSummary> {
  const run = await prisma.analysisRun.findFirst({
    where: { id: runId, projectId },
    include: {
      dataset: { select: { name: true } },
      issues: {
        include: { evidence: true },
        orderBy: { issueCode: 'asc' },
      },
    },
  });

  if (!run) {
    throw new NotFoundError('Analysis run not found.');
  }

  return mapAnalysisRunSummary(run);
}

export async function getProjectOverviewStats(
  projectId: string,
): Promise<ProjectOverviewStats> {
  const [recentRuns, latestRun] = await Promise.all([
    prisma.analysisRun.findMany({
      where: { projectId },
      include: { dataset: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 5,
    }),
    prisma.analysisRun.findFirst({
      where: { projectId },
      include: {
        dataset: {
          select: {
            projectVersion: { select: { id: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  const latestIsVersioned = Boolean(latestRun?.dataset?.projectVersion);
  const unresolvedIssues = await prisma.issue.findMany({
    where: {
      projectId,
      status: { in: ['OPEN', 'UNDER_INVESTIGATION', 'REOPENED'] },
      ...(latestIsVersioned && latestRun ? { analysisRunId: latestRun.id } : {}),
    },
    select: { severity: true, category: true },
  });

  const severityCounts = new Map<SeverityLevel, number>();
  const categoryCounts = new Map<IssueCategory, number>();

  for (const issue of unresolvedIssues) {
    const sev = issue.severity as SeverityLevel;
    const cat = issue.category as IssueCategory;
    severityCounts.set(sev, (severityCounts.get(sev) ?? 0) + 1);
    categoryCounts.set(cat, (categoryCounts.get(cat) ?? 0) + 1);
  }

  return {
    transactionsAnalysed: latestRun?.totalTransactions ?? 0,
    checksPerformed: latestRun?.checksPerformed ?? 0,
    checksPassed: latestRun?.checksPassed ?? 0,
    checksFailed: latestRun?.checksFailed ?? 0,
    openIssues: unresolvedIssues.length,
    issuesBySeverity: (['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as SeverityLevel[]).map(
      (sev) => ({
        severity: sev,
        label: SEVERITY_META[sev].label,
        count: severityCounts.get(sev) ?? 0,
      }),
    ),
    issuesByCategory: ISSUE_CATEGORIES.map((cat) => ({
      category: cat,
      label: ISSUE_CATEGORY_LABELS[cat],
      count: categoryCounts.get(cat) ?? 0,
    })).filter((entry) => entry.count > 0),
    recentRuns: recentRuns.map((r) => mapAnalysisRunSummary(r)),
  };
}

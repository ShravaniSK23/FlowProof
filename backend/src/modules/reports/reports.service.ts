import type {
  AuditEventItem,
  IssueCategory,
  IssueStatus,
  ProjectEnvironment,
  ReportFormat,
  ReportIssueEntry,
  ReportPreviewResponse,
  ReportRunSummary,
  ReportRunType,
  RunStatus,
  SeverityLevel,
  SimulatedIssueSnapshot,
  SimulationOutcome,
} from '@flowproof/shared';
import { prisma } from '../../config/database';
import {
  generateCsvReport,
  generatePdfReport,
} from '../../engines/reports/report-generator';
import { NotFoundError } from '../../middleware/error-handler';
import { saveReportArtifact } from '../../storage/report-storage';

export async function listProjectReportRuns(
  projectId: string,
): Promise<ReportRunSummary[]> {
  const [analysisRuns, simulationRuns] = await Promise.all([
    prisma.analysisRun.findMany({
      where: { projectId },
      include: { dataset: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.simulationRun.findMany({
      where: { projectId },
      include: { dataset: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  const analysisSummaries: ReportRunSummary[] = analysisRuns.map((run) => ({
    id: run.id,
    runType: 'ANALYSIS',
    title: `Analysis Run (${run.dataset.name})`,
    datasetId: run.datasetId,
    datasetName: run.dataset.name,
    status: run.status as RunStatus,
    createdAt: run.createdAt.toISOString(),
    totalRecords: run.totalRecords,
    totalTransactions: run.totalTransactions,
    checksPerformed: run.checksPerformed,
    checksPassed: run.checksPassed,
    checksFailed: run.checksFailed,
    issuesFound: run.issuesFound,
  }));

  const simulationSummaries: ReportRunSummary[] = simulationRuns.map((sim) => ({
    id: sim.id,
    runType: 'SIMULATION',
    title: `Simulation: ${sim.scenarioName}`,
    datasetId: sim.datasetId,
    datasetName: sim.dataset.name,
    status: sim.status as RunStatus,
    createdAt: sim.createdAt.toISOString(),
    totalRecords: sim.totalRecords,
    totalTransactions: 1,
    checksPerformed: 1,
    checksPassed: sim.detected ? 0 : 1,
    checksFailed: sim.detected ? 1 : 0,
    issuesFound: sim.issuesFound,
    scenarioName: sim.scenarioName,
    affectedTransactionId: sim.affectedTransactionId,
    detected: sim.detected,
    outcome:
      (sim.outcome as SimulationOutcome) ??
      (sim.detected ? 'DETECTED' : 'NOT_DETECTED'),
    mutationSummary: sim.mutationSummary ?? '',
  }));

  return [...analysisSummaries, ...simulationSummaries].sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
}

export async function getReportPreview(
  projectId: string,
  runId: string,
  runType: ReportRunType,
): Promise<ReportPreviewResponse> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
  });
  if (!project) {
    throw new NotFoundError('Project not found.');
  }

  const projectSummary = {
    id: project.id,
    name: project.name,
    description: project.description,
    environment: project.environment as ProjectEnvironment,
    currency: project.currency,
    workflow: project.workflow,
  };

  if (runType === 'ANALYSIS') {
    const run = await prisma.analysisRun.findFirst({
      where: { id: runId, projectId },
      include: {
        dataset: { select: { name: true } },
        issues: {
          include: {
            evidence: true,
            notes: {
              include: { author: { select: { name: true } } },
              orderBy: { createdAt: 'asc' },
            },
          },
          orderBy: { issueCode: 'asc' },
        },
      },
    });
    if (!run) {
      throw new NotFoundError('Analysis run not found.');
    }

    const auditRows = await prisma.auditEvent.findMany({
      where: {
        projectId,
        OR: [
          { targetId: run.id },
          { targetId: { in: run.issues.map((i) => i.id) } },
          { action: { in: ['ANALYSIS_RUN_COMPLETED', 'ISSUES_VERIFIED_RESOLVED', 'ISSUES_REOPENED'] } },
        ],
      },
      include: { actor: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    const issues: ReportIssueEntry[] = run.issues.map((issue) => ({
      issueCode: issue.issueCode,
      transactionId: issue.transactionId,
      affectedServices: issue.affectedServices,
      category: issue.category as IssueCategory,
      severity: issue.severity as SeverityLevel,
      status: issue.status as IssueStatus,
      ruleKey: issue.ruleKey,
      title: issue.title,
      description: issue.description,
      expectedBehavior: issue.expectedBehavior,
      actualBehavior: issue.actualBehavior,
      evidenceCount: issue.evidence.length,
      supportingRecordIds: issue.evidence
        .map((e) => e.transactionRecordId ?? e.id)
        .filter(Boolean),
      notesSummary: issue.notes.map(
        (n) => `${n.author?.name ?? 'User'} (${n.createdAt.toISOString()}): ${n.content}`,
      ),
      detectedAt: issue.detectedAt.toISOString(),
    }));

    const investigationHistory: AuditEventItem[] = auditRows.map((ev) => ({
      id: ev.id,
      projectId: ev.projectId,
      actorId: ev.actorId,
      actorName: ev.actor?.name ?? null,
      action: ev.action,
      targetType: ev.targetType,
      targetId: ev.targetId,
      metadata:
        ev.metadata && typeof ev.metadata === 'object' && !Array.isArray(ev.metadata)
          ? (ev.metadata as Record<string, unknown>)
          : null,
      createdAt: ev.createdAt.toISOString(),
    }));

    return {
      project: projectSummary,
      run: {
        id: run.id,
        runType: 'ANALYSIS',
        title: `Analysis Run (${run.dataset.name})`,
        datasetId: run.datasetId,
        datasetName: run.dataset.name,
        status: run.status as RunStatus,
        createdAt: run.createdAt.toISOString(),
        totalRecords: run.totalRecords,
        totalTransactions: run.totalTransactions,
        checksPerformed: run.checksPerformed,
        checksPassed: run.checksPassed,
        checksFailed: run.checksFailed,
        issuesFound: run.issuesFound,
      },
      generatedAt: new Date().toISOString(),
      issues,
      investigationHistory,
    };
  }

  const sim = await prisma.simulationRun.findFirst({
    where: { id: runId, projectId },
    include: { dataset: { select: { name: true } } },
  });
  if (!sim) {
    throw new NotFoundError('Simulation run not found.');
  }

  const simulatedSnapshots = Array.isArray(sim.simulatedIssues)
    ? (sim.simulatedIssues as unknown as SimulatedIssueSnapshot[])
    : [];

  const issues: ReportIssueEntry[] = simulatedSnapshots.map((snap, idx) => ({
    issueCode: `SIM-${String(idx + 1).padStart(3, '0')}`,
    transactionId: snap.transactionId,
    affectedServices: snap.affectedServices,
    category: snap.category,
    severity: snap.severity,
    status: null,
    ruleKey: snap.ruleKey,
    title: snap.title,
    description: snap.description,
    expectedBehavior: snap.expectedBehavior,
    actualBehavior: snap.actualBehavior,
    evidenceCount: snap.evidenceCount,
    supportingRecordIds: Array.isArray(snap.evidenceReferences)
      ? snap.evidenceReferences
          .map((ref) => ref.transactionRecordId ?? ref.eventId ?? '')
          .filter(Boolean)
      : [],
    notesSummary: [],
    detectedAt: sim.createdAt.toISOString(),
  }));

  const auditRows = await prisma.auditEvent.findMany({
    where: { projectId, targetId: sim.id },
    include: { actor: { select: { name: true } } },
    orderBy: { createdAt: 'desc' },
    take: 25,
  });

  return {
    project: projectSummary,
    run: {
      id: sim.id,
      runType: 'SIMULATION',
      title: `Simulation: ${sim.scenarioName}`,
      datasetId: sim.datasetId,
      datasetName: sim.dataset.name,
      status: sim.status as RunStatus,
      createdAt: sim.createdAt.toISOString(),
      totalRecords: sim.totalRecords,
      totalTransactions: 1,
      checksPerformed: 1,
      checksPassed: sim.detected ? 0 : 1,
      checksFailed: sim.detected ? 1 : 0,
      issuesFound: sim.issuesFound,
      scenarioName: sim.scenarioName,
      affectedTransactionId: sim.affectedTransactionId,
      detected: sim.detected,
      outcome:
        (sim.outcome as SimulationOutcome) ??
        (sim.detected ? 'DETECTED' : 'NOT_DETECTED'),
      mutationSummary: sim.mutationSummary ?? '',
    },
    generatedAt: new Date().toISOString(),
    issues,
    investigationHistory: auditRows.map((ev) => ({
      id: ev.id,
      projectId: ev.projectId,
      actorId: ev.actorId,
      actorName: ev.actor?.name ?? null,
      action: ev.action,
      targetType: ev.targetType,
      targetId: ev.targetId,
      metadata:
        ev.metadata && typeof ev.metadata === 'object' && !Array.isArray(ev.metadata)
          ? (ev.metadata as Record<string, unknown>)
          : null,
      createdAt: ev.createdAt.toISOString(),
    })),
  };
}

export async function generateAndStoreReportDownload(input: {
  projectId: string;
  runId: string;
  runType: ReportRunType;
  format: ReportFormat;
  actorId: string;
}): Promise<{ filename: string; contentType: string; buffer: Buffer }> {
  const preview = await getReportPreview(
    input.projectId,
    input.runId,
    input.runType,
  );

  const ext = input.format === 'PDF' ? 'pdf' : 'csv';
  const safePrefix = input.runType.toLowerCase();
  const filename = `flowproof-${safePrefix}-${input.runId}.${ext}`;
  const buffer =
    input.format === 'PDF'
      ? generatePdfReport(preview)
      : generateCsvReport(preview);

  await saveReportArtifact(input.projectId, filename, buffer);

  await prisma.auditEvent.create({
    data: {
      projectId: input.projectId,
      actorId: input.actorId,
      action: 'REPORT_EXPORTED',
      targetType: input.runType === 'ANALYSIS' ? 'ANALYSIS_RUN' : 'SIMULATION_RUN',
      targetId: input.runId,
      metadata: {
        format: input.format,
        runType: input.runType,
        filename,
      },
    },
  });

  return {
    filename,
    contentType:
      input.format === 'PDF'
        ? 'application/pdf'
        : 'text/csv; charset=utf-8',
    buffer,
  };
}

import type {
  NormalisedTransactionRecord,
  RunStatus,
  SimulatedIssueSnapshot,
  SimulationActualFindings,
  SimulationEvidenceReference,
  SimulationExpectedFindings,
  SimulationOutcome,
  SimulationRunSummary,
  SimulationScenarioDefinition,
  SimulationScenarioKey,
} from '@flowproof/shared';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/database';
import { parseServiceMappings } from '../../engines/correlation/service-role-resolver';
import { SCENARIO_DEFINITIONS } from '../../engines/simulation/scenario-registry';
import {
  simulationEngine,
  type SimulationRequestItem,
} from '../../engines/simulation/simulation-engine';
import {
  NotFoundError,
  ValidationError,
} from '../../middleware/error-handler';
import { listProjectRules } from '../rules/rules.service';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function mapSimulationRun(row: {
  id: string;
  projectId: string;
  datasetId: string;
  scenarioKey: string;
  scenarioName: string;
  parameters: unknown;
  affectedTransactionId: string;
  expectedBehavior: string;
  observedResult: string;
  detected: boolean;
  outcome: string;
  injectionSucceeded: boolean;
  mutationSummary: string;
  expectedFindings: unknown;
  actualFindings: unknown;
  evidenceReferences: unknown;
  status: string;
  totalRecords: number;
  issuesFound: number;
  simulatedIssues: unknown;
  createdAt: Date;
  dataset?: { name: string };
}): SimulationRunSummary {
  return {
    id: row.id,
    projectId: row.projectId,
    datasetId: row.datasetId,
    ...(row.dataset ? { datasetName: row.dataset.name } : {}),
    scenarioKey: row.scenarioKey as SimulationScenarioKey,
    scenarioName: row.scenarioName,
    parameters: isPlainObject(row.parameters) ? row.parameters : {},
    affectedTransactionId: row.affectedTransactionId,
    expectedBehavior: row.expectedBehavior,
    observedResult: row.observedResult,
    detected: row.detected,
    outcome: (row.outcome as SimulationOutcome) ?? (row.detected ? 'DETECTED' : 'NOT_DETECTED'),
    injectionSucceeded: row.injectionSucceeded,
    mutationSummary: row.mutationSummary ?? '',
    expectedFindings: isPlainObject(row.expectedFindings)
      ? (row.expectedFindings as unknown as SimulationExpectedFindings)
      : null,
    actualFindings: isPlainObject(row.actualFindings)
      ? (row.actualFindings as unknown as SimulationActualFindings)
      : null,
    evidenceReferences: Array.isArray(row.evidenceReferences)
      ? (row.evidenceReferences as unknown as SimulationEvidenceReference[])
      : [],
    status: row.status as RunStatus,
    totalRecords: row.totalRecords,
    issuesFound: row.issuesFound,
    simulatedIssues: Array.isArray(row.simulatedIssues)
      ? (row.simulatedIssues as SimulatedIssueSnapshot[])
      : [],
    createdAt: row.createdAt.toISOString(),
  };
}

export function listSimulationScenarios(): readonly SimulationScenarioDefinition[] {
  return SCENARIO_DEFINITIONS;
}

export async function runFailureSimulations(input: {
  projectId: string;
  datasetId: string;
  actorId: string;
  scenarios: SimulationRequestItem[];
}): Promise<SimulationRunSummary[]> {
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
      'Baseline dataset must be mapped and normalised before running failure simulations.',
    );
  }

  const dbRecords = await prisma.transactionRecord.findMany({
    where: { projectId: input.projectId, datasetId: input.datasetId },
    orderBy: [{ timestamp: 'asc' }, { recordIndex: 'asc' }],
  });

  if (dbRecords.length === 0) {
    throw new ValidationError(
      'Baseline dataset contains no normalised transaction records.',
    );
  }

  const baselineRecords: NormalisedTransactionRecord[] = dbRecords.map(
    (row) => ({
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
    }),
  );

  const rules = await listProjectRules(input.projectId);
  const enabledRules = rules.filter((r) => r.enabled);
  if (enabledRules.length === 0) {
    throw new ValidationError(
      'At least one enabled integrity rule is required to run simulations.',
    );
  }

  const serviceMappings = parseServiceMappings(dataset.project.serviceMappings);

  // Execute each scenario on its own isolated copy
  const executed = input.scenarios.map((scenario) => {
    try {
      return simulationEngine.runScenario({
        projectId: input.projectId,
        datasetId: input.datasetId,
        baselineRecords,
        rules: enabledRules,
        allRules: rules,
        scenario,
        serviceMappings,
      });
    } catch (err) {
      throw new ValidationError(
        err instanceof Error ? err.message : 'Simulation execution error.',
      );
    }
  });

  const savedRuns = await prisma.$transaction(async (tx) => {
    const cleared = await tx.simulationRun.deleteMany({
      where: { projectId: input.projectId },
    });

    const createdRows = [];
    for (const sim of executed) {
      const row = await tx.simulationRun.create({
        data: {
          projectId: input.projectId,
          datasetId: input.datasetId,
          triggeredById: input.actorId,
          scenarioKey: sim.scenarioKey,
          scenarioName: sim.scenarioName,
          parameters: sim.parameters as unknown as Prisma.InputJsonValue,
          affectedTransactionId: sim.affectedTransactionId,
          expectedBehavior: sim.expectedBehavior,
          observedResult: sim.observedResult,
          detected: sim.detected,
          outcome: sim.outcome,
          injectionSucceeded: sim.injectionSucceeded,
          mutationSummary: sim.mutationSummary,
          expectedFindings:
            sim.expectedFindings as unknown as Prisma.InputJsonValue,
          actualFindings:
            sim.actualFindings as unknown as Prisma.InputJsonValue,
          evidenceReferences:
            sim.evidenceReferences as unknown as Prisma.InputJsonValue,
          status: 'COMPLETED',
          totalRecords: sim.totalRecords,
          issuesFound: sim.issuesFound,
          simulatedIssues:
            sim.simulatedIssues as unknown as Prisma.InputJsonValue,
          simulatedRecordsSample:
            sim.simulatedRecordsSample as unknown as Prisma.InputJsonValue,
        },
        include: {
          dataset: { select: { name: true } },
        },
      });
      createdRows.push(row);
    }

    await tx.auditEvent.create({
      data: {
        projectId: input.projectId,
        actorId: input.actorId,
        action: 'SIMULATION_RUN_COMPLETED',
        targetType: 'SIMULATION_RUN',
        targetId: createdRows[0]?.id ?? null,
        metadata: {
          datasetId: input.datasetId,
          clearedPreviousRunsCount: cleared.count,
          scenariosRun: executed.map((e) => ({
            scenarioKey: e.scenarioKey,
            detected: e.detected,
            outcome: e.outcome,
            injectionSucceeded: e.injectionSucceeded,
            mutationSummary: e.mutationSummary,
            affectedTransactionId: e.affectedTransactionId,
          })),
        },
      },
    });

    return createdRows;
  });

  return savedRuns.map(mapSimulationRun);
}

export async function listSimulationRuns(
  projectId: string,
): Promise<SimulationRunSummary[]> {
  const rows = await prisma.simulationRun.findMany({
    where: { projectId },
    include: { dataset: { select: { name: true } } },
    orderBy: { createdAt: 'desc' },
  });

  return rows.map(mapSimulationRun);
}

export async function getSimulationRunById(
  projectId: string,
  simulationId: string,
): Promise<SimulationRunSummary> {
  const row = await prisma.simulationRun.findFirst({
    where: { id: simulationId, projectId },
    include: { dataset: { select: { name: true } } },
  });

  if (!row) {
    throw new NotFoundError('Simulation run not found.');
  }

  return mapSimulationRun(row);
}

import type {
  NormalisedTransactionRecord,
  RunStatus,
  SimulatedIssueSnapshot,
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
    parameters:
      row.parameters &&
      typeof row.parameters === 'object' &&
      !Array.isArray(row.parameters)
        ? (row.parameters as Record<string, unknown>)
        : {},
    affectedTransactionId: row.affectedTransactionId,
    expectedBehavior: row.expectedBehavior,
    observedResult: row.observedResult,
    detected: row.detected,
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
          scenariosRun: executed.map((e) => ({
            scenarioKey: e.scenarioKey,
            detected: e.detected,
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

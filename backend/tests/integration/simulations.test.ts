import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { disconnectDatabase, prisma } from '../../src/config/database';
import { getEnv } from '../../src/config/env';
import { getUploadsRoot } from '../../src/storage/upload-storage';

describe('Failure Simulations API, Baseline Immutability & RBAC integration', () => {
  const app = createApp();
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const devEmail = `sim-dev-${suffix}@flowproof.test`;
  const viewerEmail = `sim-viewer-${suffix}@flowproof.test`;
  const outsiderEmail = `sim-outsider-${suffix}@flowproof.test`;
  const password = 'SecurePassword123!';

  const devAgent = request.agent(app);
  const viewerAgent = request.agent(app);
  const outsiderAgent = request.agent(app);

  let projectId = '';
  let datasetId = '';

  beforeAll(async () => {
    getEnv();

    await devAgent.post('/api/auth/register').send({
      name: 'Sim Dev',
      email: devEmail,
      password,
    });
    await viewerAgent.post('/api/auth/register').send({
      name: 'Sim Viewer',
      email: viewerEmail,
      password,
    });
    await outsiderAgent.post('/api/auth/register').send({
      name: 'Sim Outsider',
      email: outsiderEmail,
      password,
    });

    const projRes = await devAgent.post('/api/projects').send({
      name: 'Simulation Test Project',
      environment: 'TESTING',
      currency: 'INR',
    });
    projectId = projRes.body.project.id;

    await devAgent
      .post(`/api/projects/${projectId}/members`)
      .send({ email: viewerEmail, role: 'VIEWER' });

    const up = await devAgent
      .post(`/api/projects/${projectId}/datasets`)
      .field('name', 'Clean Baseline')
      .attach(
        'files',
        Buffer.from(
          JSON.stringify([
            {
              transaction_id: 'TXN-BASE-1',
              event_id: 'PAY-B1',
              service_name: 'payment',
              event_type: 'PAYMENT_COMPLETED',
              status: 'SUCCESS',
              amount: 5000,
              currency: 'INR',
              timestamp: '2026-12-10T10:00:00Z',
            },
          ]),
        ),
        'payments.json',
      )
      .attach(
        'files',
        Buffer.from(
          JSON.stringify([
            {
              transaction_id: 'TXN-BASE-1',
              event_id: 'ORD-B1',
              service_name: 'order',
              event_type: 'ORDER_CONFIRMED',
              status: 'SUCCESS',
              timestamp: '2026-12-10T10:00:04Z',
            },
          ]),
        ),
        'orders.json',
      )
      .attach(
        'files',
        Buffer.from(
          JSON.stringify([
            {
              transaction_id: 'TXN-BASE-1',
              event_id: 'LDG-B1',
              service_name: 'ledger',
              event_type: 'LEDGER_CREDIT',
              status: 'SUCCESS',
              amount: 5000,
              currency: 'INR',
              timestamp: '2026-12-10T10:00:08Z',
            },
          ]),
        ),
        'ledger.json',
      );
    expect(up.status).toBe(201);
    datasetId = up.body.dataset.id;

    const norm = await devAgent
      .post(`/api/projects/${projectId}/datasets/${datasetId}/normalise`)
      .send({ mapping: {}, defaultCurrency: 'INR' });
    expect(norm.status).toBe(200);
  });

  afterAll(async () => {
    if (projectId) {
      await fs.promises.rm(path.join(getUploadsRoot(), projectId), {
        recursive: true,
        force: true,
      });
    }
    await prisma.project.deleteMany({
      where: { createdBy: { email: { in: [devEmail, viewerEmail, outsiderEmail] } } },
    });
    await prisma.user.deleteMany({
      where: { email: { in: [devEmail, viewerEmail, outsiderEmail] } },
    });
    await disconnectDatabase();
  });

  it('lists all 8 scenarios and enforces RBAC + tenant isolation', async () => {
    const scenRes = await viewerAgent.get(
      `/api/projects/${projectId}/simulations/scenarios`,
    );
    expect(scenRes.status).toBe(200);
    expect(scenRes.body.scenarios).toHaveLength(8);

    const viewerRun = await viewerAgent
      .post(`/api/projects/${projectId}/simulations`)
      .send({
        datasetId,
        scenarios: [{ scenarioKey: 'DUPLICATE_WEBHOOK' }],
      });
    expect(viewerRun.status).toBe(403);

    const outsiderRun = await outsiderAgent
      .post(`/api/projects/${projectId}/simulations`)
      .send({
        datasetId,
        scenarios: [{ scenarioKey: 'DUPLICATE_WEBHOOK' }],
      });
    expect(outsiderRun.status).toBe(403);
  });

  it('executes simulations, persists results separately, and leaves baseline dataset & analysis untouched', async () => {
    // Run baseline analysis first (clean -> 0 issues)
    const baselineAnalysisBefore = await devAgent
      .post(`/api/projects/${projectId}/analysis`)
      .send({ datasetId });
    expect(baselineAnalysisBefore.status).toBe(201);
    expect(baselineAnalysisBefore.body.run.issuesFound).toBe(0);

    const baselineRecordsBefore = await prisma.transactionRecord.findMany({
      where: { projectId, datasetId },
      orderBy: [{ serviceName: 'asc' }, { recordIndex: 'asc' }],
    });
    const baselineSnapshot = JSON.stringify(baselineRecordsBefore);

    // Run multiple failure simulations in batch
    const simRes = await devAgent
      .post(`/api/projects/${projectId}/simulations`)
      .send({
        datasetId,
        scenarios: [
          { scenarioKey: 'DUPLICATE_WEBHOOK' },
          { scenarioKey: 'AMOUNT_MISMATCH', mutatedAmount: 8500 },
          { scenarioKey: 'DELAYED_EVENT', delaySeconds: 900 },
          { scenarioKey: 'SERVICE_FAILURE', targetService: 'order' },
        ],
      });

    expect(simRes.status).toBe(201);
    expect(simRes.body.runs).toHaveLength(4);
    for (const run of simRes.body.runs) {
      expect(run.detected).toBe(true);
      expect(run.outcome).toBe('DETECTED');
      expect(run.injectionSucceeded).toBe(true);
      expect(run.mutationSummary.length).toBeGreaterThan(0);
      expect(run.expectedFindings).toBeTruthy();
      expect(run.actualFindings.matchingNewIssuesCount).toBeGreaterThanOrEqual(1);
      expect(run.evidenceReferences.length).toBeGreaterThanOrEqual(1);
      expect(run.affectedTransactionId).toBe('TXN-BASE-1');
    }

    // Verify baseline transaction_records are 100% identical
    const baselineRecordsAfter = await prisma.transactionRecord.findMany({
      where: { projectId, datasetId },
      orderBy: [{ serviceName: 'asc' }, { recordIndex: 'asc' }],
    });
    expect(JSON.stringify(baselineRecordsAfter)).toBe(baselineSnapshot);

    // Verify baseline issues table was NOT polluted by simulation runs
    const projectIssuesCount = await prisma.issue.count({
      where: { projectId },
    });
    expect(projectIssuesCount).toBe(0);

    // Re-run baseline Mode A analysis -> still 0 issues
    const baselineAnalysisAfter = await devAgent
      .post(`/api/projects/${projectId}/analysis`)
      .send({ datasetId });
    expect(baselineAnalysisAfter.status).toBe(201);
    expect(baselineAnalysisAfter.body.run.issuesFound).toBe(0);

    // List and retrieve stored simulation runs
    const listRes = await viewerAgent.get(
      `/api/projects/${projectId}/simulations`,
    );
    expect(listRes.status).toBe(200);
    expect(listRes.body.runs).toHaveLength(4);

    const firstSimId = listRes.body.runs[0].id as string;
    const getOne = await viewerAgent.get(
      `/api/projects/${projectId}/simulations/${firstSimId}`,
    );
    expect(getOne.status).toBe(200);
    expect(getOne.body.run.id).toBe(firstSimId);

    // Audit log recorded SIMULATION_RUN_COMPLETED
    const auditRes = await devAgent.get(`/api/projects/${projectId}/audit`);
    expect(auditRes.status).toBe(200);
    expect(
      auditRes.body.items.some(
        (item: { action: string }) => item.action === 'SIMULATION_RUN_COMPLETED',
      ),
    ).toBe(true);
  });

  it('persists NOT_DETECTED, INCONCLUSIVE, and INJECTION_FAILED outcomes, honors serviceMappings, and rejects invalid configs', async () => {
    // Update project with custom serviceMappings
    const mapPatch = await devAgent.patch(`/api/projects/${projectId}`).send({
      serviceMappings: {
        accounting_core: 'ledger',
        checkout_api: 'payment',
        fulfillment_svc: 'order',
      },
    });
    expect(mapPatch.status).toBe(200);

    // Upload mapped dataset where TXN-BROKEN already has AMOUNT_MISMATCH and no ledger for TXN-NO-LEDGER
    const up = await devAgent
      .post(`/api/projects/${projectId}/datasets`)
      .field('name', 'Edge Cases Batch')
      .attach(
        'files',
        Buffer.from(
          JSON.stringify([
            {
              transaction_id: 'TXN-BROKEN',
              event_id: 'CHK-B1',
              service_name: 'checkout_api',
              event_type: 'PAYMENT_CAPTURED',
              status: 'SUCCESS',
              amount: 5000,
              currency: 'INR',
              timestamp: '2026-12-10T10:00:00Z',
            },
            {
              transaction_id: 'TXN-NO-LEDGER',
              event_id: 'CHK-NL1',
              service_name: 'checkout_api',
              event_type: 'PAYMENT_CAPTURED',
              status: 'SUCCESS',
              amount: 1000,
              currency: 'INR',
              timestamp: '2026-12-10T10:05:00Z',
            },
          ]),
        ),
        'checkout_api.json',
      )
      .attach(
        'files',
        Buffer.from(
          JSON.stringify([
            {
              transaction_id: 'TXN-BROKEN',
              event_id: 'FUL-B1',
              service_name: 'fulfillment_svc',
              event_type: 'ORDER_CONFIRMED',
              status: 'CONFIRMED',
              timestamp: '2026-12-10T10:00:02Z',
            },
            {
              transaction_id: 'TXN-NO-LEDGER',
              event_id: 'FUL-NL1',
              service_name: 'fulfillment_svc',
              event_type: 'ORDER_CONFIRMED',
              status: 'CONFIRMED',
              timestamp: '2026-12-10T10:05:02Z',
            },
          ]),
        ),
        'fulfillment_svc.json',
      )
      .attach(
        'files',
        Buffer.from(
          JSON.stringify([
            {
              transaction_id: 'TXN-BROKEN',
              event_id: 'ACC-B1',
              service_name: 'accounting_core',
              event_type: 'LEDGER_CREDIT',
              status: 'POSTED',
              amount: 4000,
              currency: 'INR',
              timestamp: '2026-12-10T10:00:04Z',
            },
          ]),
        ),
        'accounting_core.json',
      );
    expect(up.status).toBe(201);
    const edgeDsId = up.body.dataset.id as string;

    const norm = await devAgent
      .post(`/api/projects/${projectId}/datasets/${edgeDsId}/normalise`)
      .send({ mapping: {}, defaultCurrency: 'INR' });
    expect(norm.status).toBe(200);

    // Invalid config: webhook is not supported for MISSING_EVENT
    const invalidRes = await devAgent
      .post(`/api/projects/${projectId}/simulations`)
      .send({
        datasetId: edgeDsId,
        scenarios: [
          {
            scenarioKey: 'MISSING_EVENT',
            targetService: 'webhook',
            transactionId: 'TXN-BROKEN',
          },
        ],
      });
    expect(invalidRes.status).toBe(400);

    // Run 4 accurate outcome cases across mapped services
    const edgeSim = await devAgent
      .post(`/api/projects/${projectId}/simulations`)
      .send({
        datasetId: edgeDsId,
        scenarios: [
          // 1. Mapped accounting_core removed for TXN-BROKEN -> DETECTED
          { scenarioKey: 'MISSING_EVENT', transactionId: 'TXN-BROKEN' },
          // 2. Delay below threshold (15s) -> NOT_DETECTED
          {
            scenarioKey: 'DELAYED_EVENT',
            transactionId: 'TXN-BROKEN',
            delaySeconds: 15,
          },
          // 3. Baseline TXN-BROKEN already has AMOUNT_MISMATCH -> INCONCLUSIVE
          {
            scenarioKey: 'AMOUNT_MISMATCH',
            transactionId: 'TXN-BROKEN',
            mutatedAmount: 9000,
          },
          // 4. TXN-NO-LEDGER has no ledger record to remove -> INJECTION_FAILED
          { scenarioKey: 'MISSING_EVENT', transactionId: 'TXN-NO-LEDGER' },
        ],
      });

    expect(edgeSim.status).toBe(201);
    expect(edgeSim.body.runs).toHaveLength(4);
    const [rDetected, rNotDetected, rInconclusive, rInjectionFailed] =
      edgeSim.body.runs as Array<{
        outcome: string;
        detected: boolean;
        injectionSucceeded: boolean;
        mutationSummary: string;
        actualFindings: { preexistingMatchingIssuesCount: number };
      }>;

    expect(rDetected!.outcome).toBe('DETECTED');
    expect(rDetected!.detected).toBe(true);
    expect(rDetected!.injectionSucceeded).toBe(true);
    expect(rDetected!.mutationSummary).toContain('accounting_core');

    expect(rNotDetected!.outcome).toBe('NOT_DETECTED');
    expect(rNotDetected!.detected).toBe(false);
    expect(rNotDetected!.injectionSucceeded).toBe(true);

    expect(rInconclusive!.outcome).toBe('INCONCLUSIVE');
    expect(rInconclusive!.detected).toBe(false);
    expect(rInconclusive!.injectionSucceeded).toBe(true);
    expect(rInconclusive!.actualFindings.preexistingMatchingIssuesCount).toBe(1);

    expect(rInjectionFailed!.outcome).toBe('INJECTION_FAILED');
    expect(rInjectionFailed!.detected).toBe(false);
    expect(rInjectionFailed!.injectionSucceeded).toBe(false);

    // Verify previous simulation results were cleared when the new simulation batch ran
    const afterList = await viewerAgent.get(
      `/api/projects/${projectId}/simulations`,
    );
    expect(afterList.status).toBe(200);
    expect(afterList.body.runs).toHaveLength(4);
    const currentIds = new Set(
      (afterList.body.runs as Array<{ id: string }>).map((r) => r.id),
    );
    expect(currentIds.size).toBe(4);
    for (const run of edgeSim.body.runs as Array<{ id: string }>) {
      expect(currentIds.has(run.id)).toBe(true);
    }
  });
});

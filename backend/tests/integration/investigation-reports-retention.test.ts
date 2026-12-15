import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { disconnectDatabase, prisma } from '../../src/config/database';
import { getEnv } from '../../src/config/env';
import { getReportsRoot } from '../../src/storage/report-storage';
import { getUploadsRoot } from '../../src/storage/upload-storage';

describe('Phase 8 Investigation Workflow, Reports, Retention, Export & Cleanup Integration', () => {
  const app = createApp();
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const ownerEmail = `p8-owner-${suffix}@flowproof.test`;
  const devEmail = `p8-dev-${suffix}@flowproof.test`;
  const viewerEmail = `p8-viewer-${suffix}@flowproof.test`;
  const outsiderEmail = `p8-outsider-${suffix}@flowproof.test`;
  const password = 'SecurePassword123!';

  const ownerAgent = request.agent(app);
  const devAgent = request.agent(app);
  const viewerAgent = request.agent(app);
  const outsiderAgent = request.agent(app);

  let projectId = '';
  let datasetId = '';
  let analysisRunId = '';
  let simulationRunId = '';
  let issueId = '';
  let noteId = '';
  let expectedIssueCount = 0;

  beforeAll(async () => {
    getEnv();

    await ownerAgent.post('/api/auth/register').send({
      name: 'P8 Owner',
      email: ownerEmail,
      password,
    });
    await devAgent.post('/api/auth/register').send({
      name: 'P8 Developer',
      email: devEmail,
      password,
    });
    await viewerAgent.post('/api/auth/register').send({
      name: 'P8 Viewer',
      email: viewerEmail,
      password,
    });
    await outsiderAgent.post('/api/auth/register').send({
      name: 'P8 Outsider',
      email: outsiderEmail,
      password,
    });

    const projRes = await ownerAgent.post('/api/projects').send({
      name: 'Phase 8 Workflow Project',
      environment: 'TESTING',
      currency: 'INR',
      zipRetentionDays: 7,
      recordRetentionDays: 90,
    });
    expect(projRes.status).toBe(201);
    projectId = projRes.body.project.id as string;

    await ownerAgent
      .post(`/api/projects/${projectId}/members`)
      .send({ email: devEmail, role: 'DEVELOPER' });
    await ownerAgent
      .post(`/api/projects/${projectId}/members`)
      .send({ email: viewerEmail, role: 'VIEWER' });

    const payments = [
      {
        transaction_id: 'TXN-P8-01',
        event_id: 'P8-1',
        service_name: 'payment',
        event_type: 'PAYMENT_CAPTURED',
        status: 'SUCCESS',
        amount: 2000,
        currency: 'INR',
        timestamp: '2026-12-10T10:00:00.000Z',
      },
    ];
    const orders = [
      {
        transaction_id: 'TXN-P8-01',
        event_id: 'O8-1',
        service_name: 'order',
        event_type: 'ORDER_FAILED',
        status: 'FAILED',
        amount: 2000,
        currency: 'INR',
        timestamp: '2026-12-10T10:00:03.000Z',
      },
    ];
    const ledger = [
      {
        transaction_id: 'TXN-P8-01',
        event_id: 'L8-1',
        service_name: 'ledger',
        event_type: 'LEDGER_CREDIT',
        status: 'SUCCESS',
        amount: 2000,
        currency: 'INR',
        timestamp: '2026-12-10T10:00:05.000Z',
      },
    ];

    const up = await devAgent
      .post(`/api/projects/${projectId}/datasets`)
      .field('name', 'P8 Dataset')
      .attach('files', Buffer.from(JSON.stringify(payments)), 'payments.json')
      .attach('files', Buffer.from(JSON.stringify(orders)), 'orders.json')
      .attach('files', Buffer.from(JSON.stringify(ledger)), 'ledger.json');
    expect(up.status).toBe(201);
    datasetId = up.body.dataset.id as string;

    const norm = await devAgent
      .post(`/api/projects/${projectId}/datasets/${datasetId}/normalise`)
      .send({ mapping: {}, defaultCurrency: 'INR' });
    expect(norm.status).toBe(200);

    const runRes = await devAgent
      .post(`/api/projects/${projectId}/analysis`)
      .send({ datasetId });
    expect(runRes.status).toBe(201);
    analysisRunId = runRes.body.run.id as string;
    expectedIssueCount = (runRes.body.run.issues as unknown[]).length;
    expect(expectedIssueCount).toBe(2);
    issueId = runRes.body.run.issues[0].id as string;

    const simRes = await devAgent
      .post(`/api/projects/${projectId}/simulations`)
      .send({
        datasetId,
        scenarios: [{ scenarioKey: 'AMOUNT_MISMATCH', mutatedAmount: 777 }],
      });
    expect(simRes.status).toBe(201);
    simulationRunId = simRes.body.runs[0].id as string;
  });

  afterAll(async () => {
    if (projectId) {
      await fs.promises.rm(path.join(getUploadsRoot(), projectId), {
        recursive: true,
        force: true,
      });
      await fs.promises.rm(path.join(getReportsRoot(), projectId), {
        recursive: true,
        force: true,
      });
    }
    await prisma.project.deleteMany({
      where: {
        createdBy: {
          email: { in: [ownerEmail, devEmail, viewerEmail, outsiderEmail] },
        },
      },
    });
    await prisma.user.deleteMany({
      where: {
        email: { in: [ownerEmail, devEmail, viewerEmail, outsiderEmail] },
      },
    });
    await disconnectDatabase();
  });

  it('supports issue status transitions, investigation notes CRUD, full history, and enforces Viewer refusal', async () => {
    // Viewer cannot change status or post notes
    const viewerStatus = await viewerAgent
      .patch(`/api/projects/${projectId}/issues/${issueId}/status`)
      .send({ status: 'UNDER_INVESTIGATION' });
    expect(viewerStatus.status).toBe(403);

    const viewerNote = await viewerAgent
      .post(`/api/projects/${projectId}/issues/${issueId}/notes`)
      .send({ content: 'Blocked note' });
    expect(viewerNote.status).toBe(403);

    // Developer progresses status through Open -> Under Investigation -> Resolved -> Reopened
    for (const st of ['UNDER_INVESTIGATION', 'RESOLVED', 'REOPENED']) {
      const res = await devAgent
        .patch(`/api/projects/${projectId}/issues/${issueId}/status`)
        .send({ status: st });
      expect(res.status).toBe(200);
      expect(res.body.issue.status).toBe(st);
    }

    // Create, update, and delete notes
    const addRes = await devAgent
      .post(`/api/projects/${projectId}/issues/${issueId}/notes`)
      .send({ content: 'Initial triage note' });
    expect(addRes.status).toBe(201);
    noteId = addRes.body.note.id as string;
    expect(addRes.body.note.authorName).toBe('P8 Developer');

    const editNote = await devAgent
      .patch(`/api/projects/${projectId}/issues/${issueId}/notes/${noteId}`)
      .send({ content: 'Updated triage note' });
    expect(editNote.status).toBe(200);
    expect(editNote.body.note.content).toBe('Updated triage note');

    const detail = await viewerAgent.get(
      `/api/projects/${projectId}/issues/${issueId}`,
    );
    expect(detail.status).toBe(200);
    expect(detail.body.notes).toHaveLength(1);
    expect(detail.body.history.length).toBeGreaterThanOrEqual(5);
    expect(
      (detail.body.history as Array<{ action: string }>).map((h) => h.action),
    ).toContain('ISSUE_STATUS_UPDATED');

    const delNote = await devAgent.delete(
      `/api/projects/${projectId}/issues/${issueId}/notes/${noteId}`,
    );
    expect(delNote.status).toBe(204);
  });

  it('serves Analysis & Simulation CSV and PDF reports, stores files locally, and blocks outsiders', async () => {
    const runsList = await viewerAgent.get(`/api/projects/${projectId}/reports`);
    expect(runsList.status).toBe(200);
    expect(runsList.body.runs.length).toBe(2);

    const preview = await viewerAgent.get(
      `/api/projects/${projectId}/reports/${analysisRunId}?type=analysis`,
    );
    expect(preview.status).toBe(200);
    expect(preview.body.issues.length).toBe(expectedIssueCount);

    const pdfAnalysis = await devAgent.get(
      `/api/projects/${projectId}/reports/${analysisRunId}/download?type=analysis&format=pdf`,
    );
    expect(pdfAnalysis.status).toBe(200);
    expect(pdfAnalysis.headers['content-type']).toContain('application/pdf');
    expect(Buffer.from(pdfAnalysis.body).toString('latin1')).toContain(
      '%PDF-1.4',
    );

    const csvSim = await devAgent.get(
      `/api/projects/${projectId}/reports/${simulationRunId}/download?type=simulation&format=csv`,
    );
    expect(csvSim.status).toBe(200);
    expect(csvSim.headers['content-type']).toContain('text/csv');
    expect(csvSim.text).toContain('Run Type,SIMULATION');
    expect(csvSim.text).toContain('Scenario,Amount Mismatch');

    // Verify files exist in backend/reports/{projectId}
    const reportDir = path.join(getReportsRoot(), projectId);
    const reportFiles = await fs.promises.readdir(reportDir);
    expect(reportFiles.length).toBeGreaterThanOrEqual(2);

    // Cross-tenant outsider denied
    const outsiderRes = await outsiderAgent.get(
      `/api/projects/${projectId}/reports/${analysisRunId}/download?type=analysis&format=pdf`,
    );
    expect(outsiderRes.status).toBe(403);
  });

  it('supports filterable audit log, project data export, upload file deletion, and Owner-gated project deletion across DB + disk', async () => {
    const auditFiltered = await ownerAgent.get(
      `/api/projects/${projectId}/audit?action=ISSUE_STATUS_UPDATED&targetType=ISSUE`,
    );
    expect(auditFiltered.status).toBe(200);
    expect(auditFiltered.body.total).toBeGreaterThanOrEqual(3);

    // Developer lacks PROJECT_EXPORT, Owner succeeds
    const devExport = await devAgent.get(`/api/projects/${projectId}/export`);
    expect(devExport.status).toBe(403);

    const ownerExport = await ownerAgent.get(`/api/projects/${projectId}/export`);
    expect(ownerExport.status).toBe(200);
    expect(ownerExport.body.project.id).toBe(projectId);
    expect(ownerExport.body.normalisedRecords).toHaveLength(3);
    expect(ownerExport.body.issues).toHaveLength(expectedIssueCount);
    expect(ownerExport.body.auditEvents.length).toBeGreaterThan(0);

    // Delete raw upload files early while keeping normalised records
    const delUploads = await ownerAgent.delete(
      `/api/projects/${projectId}/datasets/${datasetId}/uploads`,
    );
    expect(delUploads.status).toBe(200);
    const dsDirExists = fs.existsSync(
      path.join(getUploadsRoot(), projectId, datasetId),
    );
    expect(dsDirExists).toBe(false);

    // Retention cleanup endpoint
    const cleanupRes = await ownerAgent.post(
      `/api/projects/${projectId}/retention/cleanup`,
    );
    expect(cleanupRes.status).toBe(200);
    expect(cleanupRes.body.cleanup.projectId).toBe(projectId);

    // Developer cannot delete project
    const devDelete = await devAgent.delete(`/api/projects/${projectId}`);
    expect(devDelete.status).toBe(403);

    // Project Owner deletes project -> DB rows AND backend/uploads + backend/reports removed
    const ownerDelete = await ownerAgent.delete(`/api/projects/${projectId}`);
    expect(ownerDelete.status).toBe(204);

    const remainingProject = await prisma.project.findUnique({
      where: { id: projectId },
    });
    expect(remainingProject).toBeNull();
    expect(fs.existsSync(path.join(getUploadsRoot(), projectId))).toBe(false);
    expect(fs.existsSync(path.join(getReportsRoot(), projectId))).toBe(false);
    projectId = '';
  });
});

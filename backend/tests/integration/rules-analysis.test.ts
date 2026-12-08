import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { disconnectDatabase, prisma } from '../../src/config/database';
import { getEnv } from '../../src/config/env';
import { getUploadsRoot } from '../../src/storage/upload-storage';

describe('Integrity Rules, Analysis Runs & Re-Run Verification API integration', () => {
  const app = createApp();
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const adminEmail = `int-admin-${suffix}@flowproof.test`;
  const devEmail = `int-dev-${suffix}@flowproof.test`;
  const viewerEmail = `int-viewer-${suffix}@flowproof.test`;
  const password = 'SecurePassword123!';

  const adminAgent = request.agent(app);
  const devAgent = request.agent(app);
  const viewerAgent = request.agent(app);

  let projectId = '';
  let brokenDatasetId = '';
  let fixedDatasetId = '';

  async function uploadAndNormalise(
    name: string,
    payments: unknown[],
    orders: unknown[],
    ledger: unknown[],
  ): Promise<string> {
    const up = await devAgent
      .post(`/api/projects/${projectId}/datasets`)
      .field('name', name)
      .attach('files', Buffer.from(JSON.stringify(payments)), 'payments.json')
      .attach('files', Buffer.from(JSON.stringify(orders)), 'orders.json')
      .attach('files', Buffer.from(JSON.stringify(ledger)), 'ledger.json');
    expect(up.status).toBe(201);

    const dsId = up.body.dataset.id as string;
    const norm = await devAgent
      .post(`/api/projects/${projectId}/datasets/${dsId}/normalise`)
      .send({ mapping: {}, defaultCurrency: 'INR' });
    expect(norm.status).toBe(200);
    return dsId;
  }

  beforeAll(async () => {
    getEnv();

    await adminAgent.post('/api/auth/register').send({
      name: 'Integrity Admin',
      email: adminEmail,
      password,
    });
    await devAgent.post('/api/auth/register').send({
      name: 'Integrity Dev',
      email: devEmail,
      password,
    });
    await viewerAgent.post('/api/auth/register').send({
      name: 'Integrity Viewer',
      email: viewerEmail,
      password,
    });

    const projRes = await adminAgent.post('/api/projects').send({
      name: 'Integrity Engine Project',
      environment: 'TESTING',
      currency: 'INR',
    });
    projectId = projRes.body.project.id;

    await adminAgent
      .post(`/api/projects/${projectId}/members`)
      .send({ email: devEmail, role: 'DEVELOPER' });
    await adminAgent
      .post(`/api/projects/${projectId}/members`)
      .send({ email: viewerEmail, role: 'VIEWER' });
  });

  afterAll(async () => {
    if (projectId) {
      await fs.promises.rm(path.join(getUploadsRoot(), projectId), {
        recursive: true,
        force: true,
      });
    }
    await prisma.project.deleteMany({
      where: { createdBy: { email: { in: [adminEmail, devEmail, viewerEmail] } } },
    });
    await prisma.user.deleteMany({
      where: { email: { in: [adminEmail, devEmail, viewerEmail] } },
    });
    await disconnectDatabase();
  });

  it('seeds predefined rules, enforces RBAC on rule mutations, and manages custom rules', async () => {
    const listRes = await viewerAgent.get(`/api/projects/${projectId}/rules`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.rules.length).toBe(8);

    // Developer cannot create/update rules
    const devCreate = await devAgent
      .post(`/api/projects/${projectId}/rules`)
      .send({
        name: 'Blocked rule',
        conditionType: 'REQUIRED',
        sourceService: 'payment',
      });
    expect(devCreate.status).toBe(403);

    // Admin creates and deletes a custom rule
    const adminCreate = await adminAgent
      .post(`/api/projects/${projectId}/rules`)
      .send({
        name: 'Custom Currency Check',
        conditionType: 'COMPARE',
        severity: 'MEDIUM',
        sourceService: 'payment',
        targetService: 'ledger',
        sourceField: 'currency',
        targetField: 'currency',
        operator: 'EQUALS',
      });
    expect(adminCreate.status).toBe(201);
    const customRuleId = adminCreate.body.rule.id as string;

    // Predefined rule cannot be deleted
    const predefinedRuleId = listRes.body.rules[0].id as string;
    const delPredef = await adminAgent.delete(
      `/api/projects/${projectId}/rules/${predefinedRuleId}`,
    );
    expect(delPredef.status).toBe(400);

    // Delete custom rule so only predefined rules run next
    const delCustom = await adminAgent.delete(
      `/api/projects/${projectId}/rules/${customRuleId}`,
    );
    expect(delCustom.status).toBe(204);
  });

  it('runs Mode A analysis, enforces Viewer refusal, and verifies Resolved/Reopened transitions on re-run', async () => {
    brokenDatasetId = await uploadAndNormalise(
      'Broken Batch',
      [
        {
          transaction_id: 'TXN-9001',
          service_name: 'payment',
          event_type: 'PAYMENT_COMPLETED',
          status: 'SUCCESS',
          amount: 5000,
          currency: 'INR',
          timestamp: '2026-12-08T12:00:00Z',
        },
      ],
      [
        {
          transaction_id: 'TXN-9001',
          service_name: 'order',
          event_type: 'ORDER_CONFIRMED',
          status: 'SUCCESS',
          timestamp: '2026-12-08T12:00:04Z',
        },
      ],
      [
        {
          transaction_id: 'TXN-9001',
          service_name: 'ledger',
          event_type: 'LEDGER_CREDIT',
          status: 'SUCCESS',
          amount: 10000,
          currency: 'INR',
          timestamp: '2026-12-08T12:00:08Z',
        },
      ],
    );

    // Viewer cannot trigger analysis
    const viewerRun = await viewerAgent
      .post(`/api/projects/${projectId}/analysis`)
      .send({ datasetId: brokenDatasetId });
    expect(viewerRun.status).toBe(403);

    // Run 1: detects AMOUNT_MISMATCH
    const run1 = await devAgent
      .post(`/api/projects/${projectId}/analysis`)
      .send({ datasetId: brokenDatasetId });
    expect(run1.status).toBe(201);
    expect(run1.body.run.issuesFound).toBe(1);
    expect(run1.body.run.issues[0].category).toBe('AMOUNT_MISMATCH');
    expect(run1.body.run.issues[0].status).toBe('OPEN');
    expect(run1.body.run.issues[0].evidence.length).toBe(2);

    // Upload fixed dataset & Run 2 -> auto-resolves prior issue
    fixedDatasetId = await uploadAndNormalise(
      'Fixed Batch',
      [
        {
          transaction_id: 'TXN-9001',
          service_name: 'payment',
          event_type: 'PAYMENT_COMPLETED',
          status: 'SUCCESS',
          amount: 5000,
          currency: 'INR',
          timestamp: '2026-12-08T12:00:00Z',
        },
      ],
      [
        {
          transaction_id: 'TXN-9001',
          service_name: 'order',
          event_type: 'ORDER_CONFIRMED',
          status: 'SUCCESS',
          timestamp: '2026-12-08T12:00:04Z',
        },
      ],
      [
        {
          transaction_id: 'TXN-9001',
          service_name: 'ledger',
          event_type: 'LEDGER_CREDIT',
          status: 'SUCCESS',
          amount: 5000,
          currency: 'INR',
          timestamp: '2026-12-08T12:00:08Z',
        },
      ],
    );

    const run2 = await devAgent
      .post(`/api/projects/${projectId}/analysis`)
      .send({ datasetId: fixedDatasetId });
    expect(run2.status).toBe(201);
    expect(run2.body.run.issuesFound).toBe(0);
    expect(run2.body.run.verification.autoResolvedCount).toBe(1);

    // Run 3 on broken dataset again -> previously resolved issue reappears as REOPENED
    const run3 = await devAgent
      .post(`/api/projects/${projectId}/analysis`)
      .send({ datasetId: brokenDatasetId });
    expect(run3.status).toBe(201);
    expect(run3.body.run.issuesFound).toBe(1);
    expect(run3.body.run.issues[0].status).toBe('REOPENED');
    expect(run3.body.run.verification.reopenedCount).toBe(1);

    // Overview stats reflect latest run & open issues
    const overviewRes = await viewerAgent.get(
      `/api/projects/${projectId}/analysis/overview`,
    );
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.openIssues).toBe(1);
    expect(overviewRes.body.recentRuns.length).toBe(3);
  });
});

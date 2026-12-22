import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { disconnectDatabase, prisma } from '../../src/config/database';
import { getEnv } from '../../src/config/env';
import { getUploadsRoot } from '../../src/storage/upload-storage';

async function buildSnapshotZip(files: Record<string, unknown>): Promise<Buffer> {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(files)) {
    zip.file(name, JSON.stringify(content, null, 2));
  }
  return zip.generateAsync({ type: 'nodebuffer' });
}

describe('Project Version Management & Integrity Regression Tracking API integration', () => {
  const app = createApp();
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const adminEmail = `ver-admin-${suffix}@flowproof.test`;
  const devEmail = `ver-dev-${suffix}@flowproof.test`;
  const viewerEmail = `ver-viewer-${suffix}@flowproof.test`;
  const outsiderEmail = `ver-outsider-${suffix}@flowproof.test`;
  const password = 'SecurePassword123!';

  const adminAgent = request.agent(app);
  const devAgent = request.agent(app);
  const viewerAgent = request.agent(app);
  const outsiderAgent = request.agent(app);

  let projectId = '';
  let version1Id = '';
  let version2Id = '';
  let version1DatasetId = '';

  beforeAll(async () => {
    getEnv();

    await adminAgent.post('/api/auth/register').send({
      name: 'Version Admin',
      email: adminEmail,
      password,
    });
    await devAgent.post('/api/auth/register').send({
      name: 'Version Dev',
      email: devEmail,
      password,
    });
    await viewerAgent.post('/api/auth/register').send({
      name: 'Version Viewer',
      email: viewerEmail,
      password,
    });
    await outsiderAgent.post('/api/auth/register').send({
      name: 'Version Outsider',
      email: outsiderEmail,
      password,
    });

    const projRes = await adminAgent.post('/api/projects').send({
      name: 'Versioned Checkout Service',
      environment: 'TESTING',
      currency: 'INR',
      workflow: ['payment', 'order', 'ledger', 'webhook'],
    });
    expect(projRes.status).toBe(201);
    projectId = projRes.body.project.id as string;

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
      where: {
        createdBy: {
          email: { in: [adminEmail, devEmail, viewerEmail, outsiderEmail] },
        },
      },
    });
    await prisma.user.deleteMany({
      where: {
        email: { in: [adminEmail, devEmail, viewerEmail, outsiderEmail] },
      },
    });
    await disconnectDatabase();
  });

  it('creates, validates, normalises, and independently analyses multiple versions with RBAC & audit trail', async () => {
    const v1Zip = await buildSnapshotZip({
      'project_info.json': {
        name: 'Versioned Checkout v1.0.0',
        environment: 'Testing',
        workflow: ['payment', 'order', 'ledger', 'webhook'],
        currency: 'INR',
      },
      'payments.json': [
        {
          transaction_id: 'TXN-V-FIX',
          event_id: 'P-1',
          service_name: 'payment',
          event_type: 'PAYMENT_CAPTURED',
          status: 'SUCCESS',
          amount: 1000,
          currency: 'INR',
          timestamp: '2026-12-15T10:00:00.000Z',
        },
        {
          transaction_id: 'TXN-V-PERSIST',
          event_id: 'P-2',
          service_name: 'payment',
          event_type: 'PAYMENT_CAPTURED',
          status: 'SUCCESS',
          amount: 500,
          currency: 'INR',
          timestamp: '2026-12-15T10:01:00.000Z',
        },
        {
          transaction_id: 'TXN-V-CHANGED',
          event_id: 'P-3',
          service_name: 'payment',
          event_type: 'PAYMENT_CAPTURED',
          status: 'SUCCESS',
          amount: 2000,
          currency: 'INR',
          timestamp: '2026-12-15T10:02:00.000Z',
        },
        {
          transaction_id: 'TXN-V-OMITTED',
          event_id: 'P-4',
          service_name: 'payment',
          event_type: 'PAYMENT_CAPTURED',
          status: 'SUCCESS',
          amount: 750,
          currency: 'INR',
          timestamp: '2026-12-15T10:03:00.000Z',
        },
        {
          transaction_id: 'TXN-V-REG',
          event_id: 'P-5',
          service_name: 'payment',
          event_type: 'PAYMENT_CAPTURED',
          status: 'SUCCESS',
          amount: 1200,
          currency: 'INR',
          timestamp: '2026-12-15T10:04:00.000Z',
        },
      ],
      'orders.json': [
        {
          transaction_id: 'TXN-V-FIX',
          event_id: 'O-1',
          service_name: 'order',
          event_type: 'ORDER_CONFIRMED',
          status: 'CONFIRMED',
          timestamp: '2026-12-15T10:00:02.000Z',
        },
        {
          transaction_id: 'TXN-V-PERSIST',
          event_id: 'O-2',
          service_name: 'order',
          event_type: 'ORDER_CONFIRMED',
          status: 'CONFIRMED',
          timestamp: '2026-12-15T10:01:02.000Z',
        },
        {
          transaction_id: 'TXN-V-CHANGED',
          event_id: 'O-3',
          service_name: 'order',
          event_type: 'ORDER_CONFIRMED',
          status: 'CONFIRMED',
          timestamp: '2026-12-15T10:02:02.000Z',
        },
        {
          transaction_id: 'TXN-V-OMITTED',
          event_id: 'O-4',
          service_name: 'order',
          event_type: 'ORDER_CONFIRMED',
          status: 'CONFIRMED',
          timestamp: '2026-12-15T10:03:02.000Z',
        },
        {
          transaction_id: 'TXN-V-REG',
          event_id: 'O-5',
          service_name: 'order',
          event_type: 'ORDER_CONFIRMED',
          status: 'CONFIRMED',
          timestamp: '2026-12-15T10:04:02.000Z',
        },
      ],
      'ledger.json': [
        // TXN-V-FIX mismatch (1000 vs 2000)
        {
          transaction_id: 'TXN-V-FIX',
          event_id: 'L-1',
          service_name: 'ledger',
          event_type: 'LEDGER_CREDIT',
          status: 'POSTED',
          amount: 2000,
          currency: 'INR',
          timestamp: '2026-12-15T10:00:04.000Z',
        },
        // TXN-V-PERSIST missing ledger (no record)
        // TXN-V-CHANGED mismatch (2000 vs 2500)
        {
          transaction_id: 'TXN-V-CHANGED',
          event_id: 'L-3',
          service_name: 'ledger',
          event_type: 'LEDGER_CREDIT',
          status: 'POSTED',
          amount: 2500,
          currency: 'INR',
          timestamp: '2026-12-15T10:02:04.000Z',
        },
        // TXN-V-OMITTED missing ledger (no record)
        // TXN-V-REG consistent in v1
        {
          transaction_id: 'TXN-V-REG',
          event_id: 'L-5',
          service_name: 'ledger',
          event_type: 'LEDGER_CREDIT',
          status: 'POSTED',
          amount: 1200,
          currency: 'INR',
          timestamp: '2026-12-15T10:04:04.000Z',
        },
      ],
      'webhooks.json': [
        {
          transaction_id: 'TXN-V-FIX',
          event_id: 'W-1',
          service_name: 'webhook',
          event_type: 'PAYMENT_WEBHOOK',
          status: 'DELIVERED',
          timestamp: '2026-12-15T10:00:06.000Z',
        },
        {
          transaction_id: 'TXN-V-PERSIST',
          event_id: 'W-2',
          service_name: 'webhook',
          event_type: 'PAYMENT_WEBHOOK',
          status: 'DELIVERED',
          timestamp: '2026-12-15T10:01:06.000Z',
        },
        {
          transaction_id: 'TXN-V-CHANGED',
          event_id: 'W-3',
          service_name: 'webhook',
          event_type: 'PAYMENT_WEBHOOK',
          status: 'DELIVERED',
          timestamp: '2026-12-15T10:02:06.000Z',
        },
        {
          transaction_id: 'TXN-V-OMITTED',
          event_id: 'W-4',
          service_name: 'webhook',
          event_type: 'PAYMENT_WEBHOOK',
          status: 'DELIVERED',
          timestamp: '2026-12-15T10:03:06.000Z',
        },
        {
          transaction_id: 'TXN-V-REG',
          event_id: 'W-5',
          service_name: 'webhook',
          event_type: 'PAYMENT_WEBHOOK',
          status: 'DELIVERED',
          timestamp: '2026-12-15T10:04:06.000Z',
        },
      ],
    });

    // Reject invalid semver and Viewer upload
    const badSemver = await devAgent
      .post(`/api/projects/${projectId}/versions`)
      .field('versionNumber', 'v-bad')
      .attach('files', v1Zip, 'v1.zip');
    expect(badSemver.status).toBe(400);

    const viewerCreate = await viewerAgent
      .post(`/api/projects/${projectId}/versions`)
      .field('versionNumber', '1.0.0')
      .attach('files', v1Zip, 'v1.zip');
    expect(viewerCreate.status).toBe(403);

    // Create v1.0.0
    const createV1 = await devAgent
      .post(`/api/projects/${projectId}/versions`)
      .field('versionNumber', '1.0.0')
      .field('releaseTitle', 'Baseline release')
      .field('releaseTag', 'stable')
      .field('releaseNotes', 'Initial production-like checkout snapshot.')
      .field('releaseDetails', JSON.stringify({ commit: 'abc1234' }))
      .attach('files', v1Zip, 'checkout-v1.0.0.zip');
    expect(createV1.status).toBe(201);
    expect(createV1.body.version.versionNumber).toBe('1.0.0');
    expect(createV1.body.version.releaseTitle).toBe('Baseline release');
    expect(createV1.body.version.releaseDetails).toEqual({ commit: 'abc1234' });
    version1Id = createV1.body.version.id as string;
    version1DatasetId = createV1.body.version.datasetId as string;

    // Duplicate version number rejected with 409
    const dupV1 = await devAgent
      .post(`/api/projects/${projectId}/versions`)
      .field('versionNumber', 'v1.0.0')
      .attach('files', v1Zip, 'checkout-v1.0.0.zip');
    expect(dupV1.status).toBe(409);

    // Normalise & analyse v1.0.0
    const normV1 = await devAgent
      .post(`/api/projects/${projectId}/datasets/${version1DatasetId}/normalise`)
      .send({ mapping: {}, defaultCurrency: 'INR' });
    expect(normV1.status).toBe(200);

    const viewerAnalyze = await viewerAgent
      .post(`/api/projects/${projectId}/versions/${version1Id}/analyze`)
      .send({});
    expect(viewerAnalyze.status).toBe(403);

    const analyzeV1 = await devAgent
      .post(`/api/projects/${projectId}/versions/${version1Id}/analyze`)
      .send({});
    expect(analyzeV1.status).toBe(201);
    expect(analyzeV1.body.run.issuesFound).toBe(4);
    const v1IssueIdsBeforeV2 = (
      analyzeV1.body.version.issues as Array<{ id: string; status: string }>
    ).map((i) => `${i.id}:${i.status}`);

    // Upload v1.1.0:
    // - TXN-V-FIX is genuinely fixed (ledger amount now 1000)
    // - TXN-V-PERSIST still missing ledger (unchanged)
    // - TXN-V-CHANGED ledger amount changed from 2500 -> 3999 (Changed issue)
    // - TXN-V-OMITTED removed from dataset (must stay unverified, NOT resolved!)
    // - TXN-V-REG now missing ledger (Regression)
    // - TXN-V-NEW newly added without order (Newly detected)
    const v2Zip = await buildSnapshotZip({
      'project_info.json': {
        name: 'Versioned Checkout v1.1.0',
        environment: 'Testing',
        workflow: ['payment', 'order', 'ledger', 'webhook'],
        currency: 'INR',
      },
      'payments.json': [
        {
          transaction_id: 'TXN-V-FIX',
          event_id: 'P-1',
          service_name: 'payment',
          event_type: 'PAYMENT_CAPTURED',
          status: 'SUCCESS',
          amount: 1000,
          currency: 'INR',
          timestamp: '2026-12-16T10:00:00.000Z',
        },
        {
          transaction_id: 'TXN-V-PERSIST',
          event_id: 'P-2',
          service_name: 'payment',
          event_type: 'PAYMENT_CAPTURED',
          status: 'SUCCESS',
          amount: 500,
          currency: 'INR',
          timestamp: '2026-12-16T10:01:00.000Z',
        },
        {
          transaction_id: 'TXN-V-CHANGED',
          event_id: 'P-3',
          service_name: 'payment',
          event_type: 'PAYMENT_CAPTURED',
          status: 'SUCCESS',
          amount: 2000,
          currency: 'INR',
          timestamp: '2026-12-16T10:02:00.000Z',
        },
        {
          transaction_id: 'TXN-V-REG',
          event_id: 'P-5',
          service_name: 'payment',
          event_type: 'PAYMENT_CAPTURED',
          status: 'SUCCESS',
          amount: 1200,
          currency: 'INR',
          timestamp: '2026-12-16T10:04:00.000Z',
        },
        {
          transaction_id: 'TXN-V-NEW',
          event_id: 'P-6',
          service_name: 'payment',
          event_type: 'PAYMENT_CAPTURED',
          status: 'SUCCESS',
          amount: 600,
          currency: 'INR',
          timestamp: '2026-12-16T10:05:00.000Z',
        },
      ],
      'orders.json': [
        {
          transaction_id: 'TXN-V-FIX',
          event_id: 'O-1',
          service_name: 'order',
          event_type: 'ORDER_CONFIRMED',
          status: 'CONFIRMED',
          timestamp: '2026-12-16T10:00:02.000Z',
        },
        {
          transaction_id: 'TXN-V-PERSIST',
          event_id: 'O-2',
          service_name: 'order',
          event_type: 'ORDER_CONFIRMED',
          status: 'CONFIRMED',
          timestamp: '2026-12-16T10:01:02.000Z',
        },
        {
          transaction_id: 'TXN-V-CHANGED',
          event_id: 'O-3',
          service_name: 'order',
          event_type: 'ORDER_CONFIRMED',
          status: 'CONFIRMED',
          timestamp: '2026-12-16T10:02:02.000Z',
        },
        {
          transaction_id: 'TXN-V-REG',
          event_id: 'O-5',
          service_name: 'order',
          event_type: 'ORDER_CONFIRMED',
          status: 'CONFIRMED',
          timestamp: '2026-12-16T10:04:02.000Z',
        },
      ],
      'ledger.json': [
        {
          transaction_id: 'TXN-V-FIX',
          event_id: 'L-1',
          service_name: 'ledger',
          event_type: 'LEDGER_CREDIT',
          status: 'POSTED',
          amount: 1000,
          currency: 'INR',
          timestamp: '2026-12-16T10:00:04.000Z',
        },
        {
          transaction_id: 'TXN-V-CHANGED',
          event_id: 'L-3',
          service_name: 'ledger',
          event_type: 'LEDGER_CREDIT',
          status: 'POSTED',
          amount: 3999,
          currency: 'INR',
          timestamp: '2026-12-16T10:02:04.000Z',
        },
        {
          transaction_id: 'TXN-V-NEW',
          event_id: 'L-6',
          service_name: 'ledger',
          event_type: 'LEDGER_CREDIT',
          status: 'POSTED',
          amount: 600,
          currency: 'INR',
          timestamp: '2026-12-16T10:05:04.000Z',
        },
      ],
      'webhooks.json': [
        {
          transaction_id: 'TXN-V-FIX',
          event_id: 'W-1',
          service_name: 'webhook',
          event_type: 'PAYMENT_WEBHOOK',
          status: 'DELIVERED',
          timestamp: '2026-12-16T10:00:06.000Z',
        },
        {
          transaction_id: 'TXN-V-PERSIST',
          event_id: 'W-2',
          service_name: 'webhook',
          event_type: 'PAYMENT_WEBHOOK',
          status: 'DELIVERED',
          timestamp: '2026-12-16T10:01:06.000Z',
        },
        {
          transaction_id: 'TXN-V-CHANGED',
          event_id: 'W-3',
          service_name: 'webhook',
          event_type: 'PAYMENT_WEBHOOK',
          status: 'DELIVERED',
          timestamp: '2026-12-16T10:02:06.000Z',
        },
        {
          transaction_id: 'TXN-V-REG',
          event_id: 'W-5',
          service_name: 'webhook',
          event_type: 'PAYMENT_WEBHOOK',
          status: 'DELIVERED',
          timestamp: '2026-12-16T10:04:06.000Z',
        },
        {
          transaction_id: 'TXN-V-NEW',
          event_id: 'W-6',
          service_name: 'webhook',
          event_type: 'PAYMENT_WEBHOOK',
          status: 'DELIVERED',
          timestamp: '2026-12-16T10:05:06.000Z',
        },
      ],
    });

    const createV2 = await devAgent
      .post(`/api/projects/${projectId}/versions`)
      .field('versionNumber', '1.1.0')
      .field('releaseTitle', 'Hotfix & expanded batch')
      .attach('files', v2Zip, 'checkout-v1.1.0.zip');
    expect(createV2.status).toBe(201);
    expect(createV2.body.version.parentVersionNumber).toBe('1.0.0');
    version2Id = createV2.body.version.id as string;
    const v2DatasetId = createV2.body.version.datasetId as string;

    const normV2 = await devAgent
      .post(`/api/projects/${projectId}/datasets/${v2DatasetId}/normalise`)
      .send({ mapping: {}, defaultCurrency: 'INR' });
    expect(normV2.status).toBe(200);

    const analyzeV2 = await devAgent
      .post(`/api/projects/${projectId}/versions/${version2Id}/analyze`)
      .send({});
    expect(analyzeV2.status).toBe(201);

    // Previous version (v1.0.0) issues remain completely unchanged (still OPEN!)
    const v1DetailAfter = await viewerAgent.get(
      `/api/projects/${projectId}/versions/${version1Id}`,
    );
    expect(v1DetailAfter.status).toBe(200);
    const v1IssueIdsAfterV2 = (
      v1DetailAfter.body.version.issues as Array<{ id: string; status: string }>
    ).map((i) => `${i.id}:${i.status}`);
    expect(v1IssueIdsAfterV2).toEqual(v1IssueIdsBeforeV2);

    // Viewer can read version list & compare versions; outsider gets 403
    const outsiderCompare = await outsiderAgent.get(
      `/api/projects/${projectId}/versions/compare?baseVersionId=${version1Id}&targetVersionId=${version2Id}`,
    );
    expect(outsiderCompare.status).toBe(403);

    const compareRes = await viewerAgent.get(
      `/api/projects/${projectId}/versions/compare?baseVersionId=${version1Id}&targetVersionId=${version2Id}`,
    );
    expect(compareRes.status).toBe(200);

    const diff = compareRes.body;
    expect(diff.summary.resolvedCount).toBe(1);
    expect(diff.resolvedIssues[0].issue.transactionId).toBe('TXN-V-FIX');

    expect(diff.summary.unverifiedMissingCount).toBe(1);
    expect(diff.unverifiedMissingIssues[0].issue.transactionId).toBe(
      'TXN-V-OMITTED',
    );
    expect(diff.unverifiedMissingIssues[0].reason).toBe(
      'TRANSACTION_NOT_IN_TARGET',
    );

    expect(diff.summary.persistentCount).toBe(1);
    expect(diff.persistentIssues[0].target.transactionId).toBe(
      'TXN-V-PERSIST',
    );

    expect(diff.summary.changedCount).toBe(1);
    expect(diff.changedIssues[0].target.transactionId).toBe('TXN-V-CHANGED');
    expect(
      diff.changedIssues[0].changes.some(
        (c: { field: string }) => c.field === 'actualBehavior',
      ),
    ).toBe(true);

    expect(diff.summary.newlyDetectedCount).toBe(2);
    const newTxns = (
      diff.newlyDetectedIssues as Array<{
        issue: { transactionId: string };
        classification: string;
      }>
    ).map((n) => `${n.issue.transactionId}:${n.classification}`);
    expect(newTxns).toContain('TXN-V-REG:REGRESSION');
    expect(newTxns).toContain('TXN-V-NEW:NEW_TRANSACTION');

    // Audit events logged for version creation
    const auditRes = await viewerAgent.get(
      `/api/projects/${projectId}/audit?action=PROJECT_VERSION_CREATED`,
    );
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.total).toBe(2);
  });
});

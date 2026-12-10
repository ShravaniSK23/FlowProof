import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { disconnectDatabase, prisma } from '../../src/config/database';
import { getEnv } from '../../src/config/env';
import { getUploadsRoot } from '../../src/storage/upload-storage';

describe('Timeline Explorer & Issues API integration', () => {
  const app = createApp();
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const ownerEmail = `tl-owner-${suffix}@flowproof.test`;
  const outsiderEmail = `tl-outsider-${suffix}@flowproof.test`;
  const password = 'SecurePassword123!';

  const ownerAgent = request.agent(app);
  const outsiderAgent = request.agent(app);

  let projectId = '';
  let datasetId = '';
  let analysisRunId = '';
  let firstIssueId = '';

  beforeAll(async () => {
    getEnv();

    await ownerAgent.post('/api/auth/register').send({
      name: 'Timeline Owner',
      email: ownerEmail,
      password,
    });
    await outsiderAgent.post('/api/auth/register').send({
      name: 'Timeline Outsider',
      email: outsiderEmail,
      password,
    });

    const projRes = await ownerAgent.post('/api/projects').send({
      name: 'Timeline Verification Project',
      environment: 'TESTING',
      currency: 'INR',
      workflow: ['payments', 'orders', 'ledger'],
    });
    expect(projRes.status).toBe(201);
    projectId = projRes.body.project.id as string;

    const payments = [
      {
        transaction_id: 'TXN-TL-OK',
        event_id: 'pay-ok',
        event_type: 'PAYMENT_CAPTURED',
        status: 'SUCCESS',
        amount: 2500,
        currency: 'INR',
        timestamp: '2026-02-01T10:00:00.000Z',
      },
      {
        transaction_id: 'TXN-TL-BROKEN',
        event_id: 'pay-broken',
        event_type: 'PAYMENT_CAPTURED',
        status: 'SUCCESS',
        amount: 5000,
        currency: 'INR',
        timestamp: '2026-02-01T11:00:00.000Z',
      },
    ];
    const orders = [
      {
        transaction_id: 'TXN-TL-OK',
        event_id: 'ord-ok',
        event_type: 'ORDER_CONFIRMED',
        status: 'SUCCESS',
        amount: 2500,
        currency: 'INR',
        timestamp: '2026-02-01T10:00:02.000Z',
      },
      {
        transaction_id: 'TXN-TL-BROKEN',
        event_id: 'ord-broken',
        event_type: 'ORDER_FAILED',
        status: 'FAILED',
        amount: 4200,
        currency: 'INR',
        timestamp: '2026-02-01T11:00:03.000Z',
      },
    ];
    const ledger = [
      {
        transaction_id: 'TXN-TL-OK',
        event_id: 'led-ok',
        event_type: 'LEDGER_POSTED',
        status: 'SUCCESS',
        amount: 2500,
        currency: 'INR',
        timestamp: '2026-02-01T10:00:04.000Z',
      },
    ];

    const up = await ownerAgent
      .post(`/api/projects/${projectId}/datasets`)
      .field('name', 'Timeline Dataset')
      .attach('files', Buffer.from(JSON.stringify(payments)), 'payments.json')
      .attach('files', Buffer.from(JSON.stringify(orders)), 'orders.json')
      .attach('files', Buffer.from(JSON.stringify(ledger)), 'ledger.json');
    expect(up.status).toBe(201);
    datasetId = up.body.dataset.id as string;

    const norm = await ownerAgent
      .post(`/api/projects/${projectId}/datasets/${datasetId}/normalise`)
      .send({ mapping: {}, defaultCurrency: 'INR' });
    expect(norm.status).toBe(200);

    const runRes = await ownerAgent
      .post(`/api/projects/${projectId}/analysis`)
      .send({ datasetId });
    expect(runRes.status).toBe(201);
    analysisRunId = runRes.body.run.id as string;
  });

  afterAll(async () => {
    if (projectId) {
      await fs.promises.rm(path.join(getUploadsRoot(), projectId), {
        recursive: true,
        force: true,
      });
    }
    await prisma.project.deleteMany({
      where: { createdBy: { email: { in: [ownerEmail, outsiderEmail] } } },
    });
    await prisma.user.deleteMany({
      where: { email: { in: [ownerEmail, outsiderEmail] } },
    });
    await disconnectDatabase();
  });

  it('searches transaction records by transactionId, serviceName, status, and analysisRunId', async () => {
    const byTxn = await ownerAgent.get(
      `/api/projects/${projectId}/transactions?transactionId=TXN-TL-BROKEN`,
    );
    expect(byTxn.status).toBe(200);
    expect(byTxn.body.total).toBe(2);
    expect(byTxn.body.items).toHaveLength(2);

    const byStatusAndRun = await ownerAgent.get(
      `/api/projects/${projectId}/transactions?analysisRunId=${analysisRunId}&status=FAILED&serviceName=orders`,
    );
    expect(byStatusAndRun.status).toBe(200);
    expect(byStatusAndRun.body.total).toBe(1);
    expect(byStatusAndRun.body.items[0].transaction_id).toBe('TXN-TL-BROKEN');
  });

  it('returns chronological timeline with linked issues and missing placeholders', async () => {
    const okRes = await ownerAgent.get(
      `/api/projects/${projectId}/transactions/TXN-TL-OK/timeline`,
    );
    expect(okRes.status).toBe(200);
    expect(okRes.body.summary.totalEvents).toBe(3);
    expect(okRes.body.summary.missingCount).toBe(0);
    expect(okRes.body.summary.issueCount).toBe(0);
    expect(okRes.body.events.map((e: { serviceName: string }) => e.serviceName)).toEqual([
      'payments',
      'orders',
      'ledger',
    ]);

    const brokenRes = await ownerAgent.get(
      `/api/projects/${projectId}/transactions/TXN-TL-BROKEN/timeline`,
    );
    expect(brokenRes.status).toBe(200);
    expect(brokenRes.body.summary.totalEvents).toBe(2);
    expect(brokenRes.body.summary.missingCount).toBeGreaterThanOrEqual(1);
    expect(brokenRes.body.summary.issueCount).toBeGreaterThanOrEqual(1);

    const placeholder = brokenRes.body.events.find(
      (e: { kind: string; serviceName: string }) =>
        e.kind === 'MISSING_PLACEHOLDER' && e.serviceName === 'ledger',
    );
    expect(placeholder).toBeDefined();
    expect(placeholder.placeholderReason).toContain('ledger');

    const missingTxn = await ownerAgent.get(
      `/api/projects/${projectId}/transactions/TXN-DOES-NOT-EXIST/timeline`,
    );
    expect(missingTxn.status).toBe(404);
  });

  it('lists paginated filtered issues and returns issue detail with diff, rule, and mini-timeline', async () => {
    const listAll = await ownerAgent.get(
      `/api/projects/${projectId}/issues?analysisRunId=${analysisRunId}&page=1&limit=10`,
    );
    expect(listAll.status).toBe(200);
    expect(listAll.body.total).toBeGreaterThanOrEqual(2);
    expect(listAll.body.items.length).toBeGreaterThanOrEqual(2);
    firstIssueId = listAll.body.items[0].id as string;

    const filteredMissing = await ownerAgent.get(
      `/api/projects/${projectId}/issues?category=MISSING_LEDGER_RECORD&status=OPEN`,
    );
    expect(filteredMissing.status).toBe(200);
    expect(
      filteredMissing.body.items.every(
        (i: { category: string; status: string }) =>
          i.category === 'MISSING_LEDGER_RECORD' && i.status === 'OPEN',
      ),
    ).toBe(true);

    const detailRes = await ownerAgent.get(
      `/api/projects/${projectId}/issues/${firstIssueId}`,
    );
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.issue.id).toBe(firstIssueId);
    expect(detailRes.body.diff).toBeDefined();
    expect(typeof detailRes.body.diff.expected).toBe('string');
    expect(typeof detailRes.body.diff.actual).toBe('string');
    expect(Array.isArray(detailRes.body.diff.differingFields)).toBe(true);
    expect(detailRes.body.violatedRule).not.toBeNull();
    expect(Array.isArray(detailRes.body.timeline)).toBe(true);
    expect(detailRes.body.timeline.length).toBeGreaterThanOrEqual(2);
  });

  it('enforces strict project-level tenant isolation on timelines and issues', async () => {
    const outsiderTx = await outsiderAgent.get(
      `/api/projects/${projectId}/transactions`,
    );
    expect(outsiderTx.status).toBe(403);

    const outsiderTimeline = await outsiderAgent.get(
      `/api/projects/${projectId}/transactions/TXN-TL-BROKEN/timeline`,
    );
    expect(outsiderTimeline.status).toBe(403);

    const outsiderIssues = await outsiderAgent.get(
      `/api/projects/${projectId}/issues`,
    );
    expect(outsiderIssues.status).toBe(403);

    const outsiderDetail = await outsiderAgent.get(
      `/api/projects/${projectId}/issues/${firstIssueId}`,
    );
    expect(outsiderDetail.status).toBe(403);
  });
});

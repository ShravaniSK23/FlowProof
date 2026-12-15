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

  it('detects FP3006/FP3008/FP3009 across checkout/fulfillment/ledger/webhook, omits false Missing Payment/Order, and returns >8 correlated transactions', async () => {
    const fpProjRes = await ownerAgent.post('/api/projects').send({
      name: 'FP3001-FP3009 Audit Suite',
      environment: 'TESTING',
      currency: 'INR',
      workflow: ['Payment', 'Order', 'Ledger', 'Webhook'],
    });
    expect(fpProjRes.status).toBe(201);
    const fpProjectId = fpProjRes.body.project.id as string;

    const checkout = [
      { transaction_id: 'FP3001', event_id: 'C1', service_name: 'checkout', event_type: 'payment', status: 'success', amount: 1250, currency: 'INR', timestamp: '2026-12-11T10:00:00Z' },
      { transaction_id: 'FP3002', event_id: 'C2', service_name: 'checkout', event_type: 'payment', status: 'success', amount: 899, currency: 'INR', timestamp: '2026-12-11T10:15:00Z' },
      { transaction_id: 'FP3003', event_id: 'C3', service_name: 'checkout', event_type: 'payment', status: 'success', amount: 2100, currency: 'INR', timestamp: '2026-12-11T10:30:00Z' },
      { transaction_id: 'FP3004', event_id: 'C4', service_name: 'checkout', event_type: 'payment', status: 'success', amount: 450, currency: 'INR', timestamp: '2026-12-11T10:45:00Z' },
      { transaction_id: 'FP3005', event_id: 'C5', service_name: 'checkout', event_type: 'payment', status: 'success', amount: 1575, currency: 'INR', timestamp: '2026-12-11T11:00:00Z' },
      { transaction_id: 'FP3006', event_id: 'C6', service_name: 'checkout', event_type: 'payment', status: 'success', amount: 3200, currency: 'INR', timestamp: '2026-12-11T11:15:00Z' },
      { transaction_id: 'FP3007', event_id: 'C7', service_name: 'checkout', event_type: 'payment', status: 'success', amount: 640, currency: 'INR', timestamp: '2026-12-11T11:30:00Z' },
      { transaction_id: 'FP3008', event_id: 'C8', service_name: 'checkout', event_type: 'payment', status: 'success', amount: 980, currency: 'INR', timestamp: '2026-12-11T11:45:00Z' },
      { transaction_id: 'FP3009', event_id: 'C9', service_name: 'checkout', event_type: 'payment', status: 'success', amount: 1499, currency: 'INR', timestamp: '2026-12-11T12:00:00Z' },
      { transaction_id: 'FP3009-R', event_id: 'C9R', service_name: 'checkout', event_type: 'refund', status: 'refunded', amount: 1499, currency: 'INR', timestamp: '2026-12-11T12:05:00Z' },
    ];
    // Fix FP3009-R transaction_id
    checkout[9]!.transaction_id = 'FP3009';

    const ledger = [
      { transaction_id: 'FP3001', event_id: 'L1', service_name: 'ledger', event_type: 'ledger_credit', status: 'posted', amount: 1250, currency: 'INR', timestamp: '2026-12-11T10:00:02Z' },
      { transaction_id: 'FP3002', event_id: 'L2', service_name: 'ledger', event_type: 'ledger_credit', status: 'posted', amount: 899, currency: 'INR', timestamp: '2026-12-11T10:15:02Z' },
      { transaction_id: 'FP3002', event_id: 'L2B', service_name: 'ledger', event_type: 'ledger_credit', status: 'posted', amount: 899, currency: 'INR', timestamp: '2026-12-11T10:15:03Z' },
      { transaction_id: 'FP3004', event_id: 'L4', service_name: 'ledger', event_type: 'ledger_credit', status: 'posted', amount: 400, currency: 'INR', timestamp: '2026-12-11T10:45:02Z' },
      { transaction_id: 'FP3005', event_id: 'L5', service_name: 'ledger', event_type: 'ledger_credit', status: 'posted', amount: 1575, currency: 'INR', timestamp: '2026-12-11T11:11:00Z' },
      { transaction_id: 'FP3006', event_id: 'L6', service_name: 'ledger', event_type: 'ledger_credit', status: 'posted', amount: 3200, currency: 'INR', timestamp: '2026-12-11T11:15:02Z' },
      { transaction_id: 'FP3007', event_id: 'L7', service_name: 'ledger', event_type: 'ledger_credit', status: 'posted', amount: 640, currency: 'INR', timestamp: '2026-12-11T11:30:02Z' },
      { transaction_id: 'FP3008', event_id: 'L8', service_name: 'ledger', event_type: 'ledger_credit', status: 'posted', amount: 980, currency: 'INR', timestamp: '2026-12-11T11:44:55Z' },
      { transaction_id: 'FP3009', event_id: 'L9', service_name: 'ledger', event_type: 'ledger_credit', status: 'posted', amount: 1499, currency: 'INR', timestamp: '2026-12-11T12:00:02Z' },
    ];
    const fulfillment = [
      { transaction_id: 'FP3001', event_id: 'F1', service_name: 'fulfillment', event_type: 'order_confirmation', status: 'confirmed', amount: 1250, currency: 'INR', timestamp: '2026-12-11T10:00:05Z' },
      { transaction_id: 'FP3002', event_id: 'F2', service_name: 'fulfillment', event_type: 'order_confirmation', status: 'confirmed', amount: 899, currency: 'INR', timestamp: '2026-12-11T10:15:05Z' },
      { transaction_id: 'FP3003', event_id: 'F3', service_name: 'fulfillment', event_type: 'order_confirmation', status: 'confirmed', amount: 2100, currency: 'INR', timestamp: '2026-12-11T10:30:05Z' },
      { transaction_id: 'FP3004', event_id: 'F4', service_name: 'fulfillment', event_type: 'order_confirmation', status: 'confirmed', amount: 450, currency: 'INR', timestamp: '2026-12-11T10:45:05Z' },
      { transaction_id: 'FP3005', event_id: 'F5', service_name: 'fulfillment', event_type: 'order_confirmation', status: 'confirmed', amount: 1575, currency: 'INR', timestamp: '2026-12-11T11:00:05Z' },
      { transaction_id: 'FP3006', event_id: 'F6', service_name: 'fulfillment', event_type: 'order_confirmation', status: 'failed', amount: 3200, currency: 'INR', timestamp: '2026-12-11T11:15:05Z' },
      { transaction_id: 'FP3007', event_id: 'F7', service_name: 'fulfillment', event_type: 'order_confirmation', status: 'confirmed', amount: 640, currency: 'INR', timestamp: '2026-12-11T11:30:05Z' },
      { transaction_id: 'FP3008', event_id: 'F8', service_name: 'fulfillment', event_type: 'order_confirmation', status: 'confirmed', amount: 980, currency: 'INR', timestamp: '2026-12-11T11:45:05Z' },
      { transaction_id: 'FP3009', event_id: 'F9', service_name: 'fulfillment', event_type: 'order_confirmation', status: 'confirmed', amount: 1499, currency: 'INR', timestamp: '2026-12-11T12:00:05Z' },
    ];
    const webhook = [
      { transaction_id: 'FP3001', event_id: 'W1', service_name: 'webhook', event_type: 'webhook_delivery', status: 'delivered', amount: 1250, currency: 'INR', timestamp: '2026-12-11T10:00:08Z' },
      { transaction_id: 'FP3002', event_id: 'W2', service_name: 'webhook', event_type: 'webhook_delivery', status: 'delivered', amount: 899, currency: 'INR', timestamp: '2026-12-11T10:15:08Z' },
      { transaction_id: 'FP3003', event_id: 'W3', service_name: 'webhook', event_type: 'webhook_delivery', status: 'delivered', amount: 2100, currency: 'INR', timestamp: '2026-12-11T10:30:08Z' },
      { transaction_id: 'FP3004', event_id: 'W4', service_name: 'webhook', event_type: 'webhook_delivery', status: 'delivered', amount: 450, currency: 'INR', timestamp: '2026-12-11T10:45:08Z' },
      { transaction_id: 'FP3005', event_id: 'W5', service_name: 'webhook', event_type: 'webhook_delivery', status: 'delivered', amount: 1575, currency: 'INR', timestamp: '2026-12-11T11:00:08Z' },
      { transaction_id: 'FP3006', event_id: 'W6', service_name: 'webhook', event_type: 'webhook_delivery', status: 'delivered', amount: 3200, currency: 'INR', timestamp: '2026-12-11T11:15:08Z' },
      { transaction_id: 'FP3007', event_id: 'W7', service_name: 'webhook', event_type: 'webhook_delivery', status: 'delivered', amount: 640, currency: 'INR', timestamp: '2026-12-11T11:30:08Z' },
      { transaction_id: 'FP3007', event_id: 'W7', service_name: 'webhook', event_type: 'webhook_delivery', status: 'delivered', amount: 640, currency: 'INR', timestamp: '2026-12-11T11:30:12Z' },
      { transaction_id: 'FP3008', event_id: 'W8', service_name: 'webhook', event_type: 'webhook_delivery', status: 'delivered', amount: 980, currency: 'INR', timestamp: '2026-12-11T11:45:08Z' },
      { transaction_id: 'FP3009', event_id: 'W9', service_name: 'webhook', event_type: 'webhook_delivery', status: 'delivered', amount: 1499, currency: 'INR', timestamp: '2026-12-11T12:00:08Z' },
    ];

    const up = await ownerAgent
      .post(`/api/projects/${fpProjectId}/datasets`)
      .field('name', 'FP1-9 Dataset')
      .attach('files', Buffer.from(JSON.stringify(checkout)), 'checkout.json')
      .attach('files', Buffer.from(JSON.stringify(ledger)), 'ledger.json')
      .attach('files', Buffer.from(JSON.stringify(fulfillment)), 'fulfillment.json')
      .attach('files', Buffer.from(JSON.stringify(webhook)), 'webhook.json');
    expect(up.status).toBe(201);
    const fpDsId = up.body.dataset.id as string;

    const norm = await ownerAgent
      .post(`/api/projects/${fpProjectId}/datasets/${fpDsId}/normalise`)
      .send({ mapping: {}, defaultCurrency: 'INR' });
    expect(norm.status).toBe(200);

    const runRes = await ownerAgent
      .post(`/api/projects/${fpProjectId}/analysis`)
      .send({ datasetId: fpDsId });
    expect(runRes.status).toBe(201);

    const issuesRes = await ownerAgent.get(
      `/api/projects/${fpProjectId}/issues?limit=50`,
    );
    expect(issuesRes.status).toBe(200);
    const issuesByTxn = (txn: string) =>
      (issuesRes.body.items as Array<{ transactionId: string; category: string }>)
        .filter((i) => i.transactionId === txn)
        .map((i) => i.category);

    expect(issuesByTxn('FP3001')).toEqual([]);
    expect(issuesByTxn('FP3002')).toEqual(['DUPLICATE_LEDGER_ENTRY']);
    expect(issuesByTxn('FP3003')).toEqual(['MISSING_LEDGER_RECORD']);
    expect(issuesByTxn('FP3004')).toEqual(['AMOUNT_MISMATCH']);
    expect(issuesByTxn('FP3005')).toEqual(['DELAYED_EVENT']);
    expect(issuesByTxn('FP3006')).toEqual(['STATUS_INCONSISTENCY']);
    expect(issuesByTxn('FP3007')).toEqual(['DUPLICATE_WEBHOOK']);
    expect(issuesByTxn('FP3008')).toEqual(['UNEXPECTED_SEQUENCE']);
    expect(issuesByTxn('FP3009')).toEqual(['REFUND_INCONSISTENCY']);

    const corrRes = await ownerAgent.get(
      `/api/projects/${fpProjectId}/transactions/correlated?page=1&limit=50`,
    );
    expect(corrRes.status).toBe(200);
    expect(corrRes.body.total).toBe(9);
    expect(
      (corrRes.body.items as Array<{ transactionId: string }>).map(
        (i) => i.transactionId,
      ),
    ).toContain('FP3009');

    const fp3001Timeline = await ownerAgent.get(
      `/api/projects/${fpProjectId}/transactions/FP3001/timeline`,
    );
    expect(fp3001Timeline.status).toBe(200);
    expect(fp3001Timeline.body.summary.missingCount).toBe(0);

    const fp3009Timeline = await ownerAgent.get(
      `/api/projects/${fpProjectId}/transactions/FP3009/timeline`,
    );
    expect(fp3009Timeline.status).toBe(200);
    expect(
      (fp3009Timeline.body.events as Array<{ kind: string; serviceName: string; placeholderReason?: string }>)
        .filter((e) => e.kind === 'MISSING_PLACEHOLDER')
        .map((e) => e.placeholderReason),
    ).toEqual(['Expected: Ledger refund event, not found']);

    await fs.promises.rm(path.join(getUploadsRoot(), fpProjectId), {
      recursive: true,
      force: true,
    });
  });
});

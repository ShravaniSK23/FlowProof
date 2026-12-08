import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { disconnectDatabase, prisma } from '../../src/config/database';
import { getEnv } from '../../src/config/env';
import { getUploadsRoot } from '../../src/storage/upload-storage';

describe('Field Mapping, Normalisation & Transactions API integration', () => {
  const app = createApp();
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const devEmail = `norm-dev-${suffix}@flowproof.test`;
  const viewerEmail = `norm-viewer-${suffix}@flowproof.test`;
  const outsiderEmail = `norm-outsider-${suffix}@flowproof.test`;
  const password = 'SecurePassword123!';

  const devAgent = request.agent(app);
  const viewerAgent = request.agent(app);
  const outsiderAgent = request.agent(app);

  let projectId = '';
  let datasetId = '';

  beforeAll(async () => {
    getEnv();

    await devAgent.post('/api/auth/register').send({
      name: 'Norm Dev',
      email: devEmail,
      password,
    });
    await viewerAgent.post('/api/auth/register').send({
      name: 'Norm Viewer',
      email: viewerEmail,
      password,
    });
    await outsiderAgent.post('/api/auth/register').send({
      name: 'Norm Outsider',
      email: outsiderEmail,
      password,
    });

    const projRes = await devAgent.post('/api/projects').send({
      name: 'Normalisation Test Project',
      environment: 'TESTING',
      currency: 'INR',
    });
    projectId = projRes.body.project.id;

    await devAgent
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
        createdBy: { email: { in: [devEmail, viewerEmail, outsiderEmail] } },
      },
    });
    await prisma.user.deleteMany({
      where: { email: { in: [devEmail, viewerEmail, outsiderEmail] } },
    });
    await disconnectDatabase();
  });

  it('uploads custom-field JSON files, previews 3 records, normalises, and persists correlated transactions', async () => {
    const customPayments = Buffer.from(
      JSON.stringify([
        {
          txn_ref: 'TXN-501',
          evt_id: 'P-1',
          evt_kind: 'PAYMENT_CAPTURED',
          state: 'SUCCESS',
          amt: '₹2,500.00',
          occurred_at: '2026-12-08T11:00:00Z',
        },
        {
          txn_ref: 'TXN-502',
          evt_id: 'P-2',
          evt_kind: 'PAYMENT_CAPTURED',
          state: 'SUCCESS',
          amt: 1500,
          occurred_at: '2026-12-08T11:01:00Z',
        },
      ]),
    );
    const customFulfillment = Buffer.from(
      JSON.stringify([
        {
          txn_ref: 'TXN-501',
          evt_id: 'F-1',
          evt_kind: 'ORDER_SHIPPED',
          state: 'SHIPPED',
          occurred_at: '2026-12-08T11:00:10Z',
        },
        {
          txn_ref: 'TXN-502',
          evt_id: 'F-2',
          evt_kind: 'ORDER_SHIPPED',
          state: 'SHIPPED',
          occurred_at: '2026-12-08T11:01:10Z',
        },
      ]),
    );

    const uploadRes = await devAgent
      .post(`/api/projects/${projectId}/datasets`)
      .field('allowUnmappedFields', 'true')
      .attach('files', customPayments, 'billing.json')
      .attach('files', customFulfillment, 'fulfillment.json');

    expect(uploadRes.status).toBe(201);
    datasetId = uploadRes.body.dataset.id;

    // Initial auto-suggested preview
    const previewRes = await devAgent.get(
      `/api/projects/${projectId}/datasets/${datasetId}/mapping-preview`,
    );
    expect(previewRes.status).toBe(200);
    expect(previewRes.body.files).toHaveLength(2);
    expect(previewRes.body.previewRecords.length).toBeLessThanOrEqual(3);

    // Explicit interactive mapping preview
    const customMapping = {
      services: {
        'billing.json': {
          serviceName: 'billing_gateway',
          fields: {
            transaction_id: 'txn_ref',
            event_id: 'evt_id',
            event_type: 'evt_kind',
            status: 'state',
            amount: 'amt',
            timestamp: 'occurred_at',
          },
        },
        'fulfillment.json': {
          serviceName: 'fulfillment_engine',
          fields: {
            transaction_id: 'txn_ref',
            event_id: 'evt_id',
            event_type: 'evt_kind',
            status: 'state',
            timestamp: 'occurred_at',
          },
        },
      },
    };

    const customPreviewRes = await devAgent
      .post(`/api/projects/${projectId}/datasets/${datasetId}/mapping-preview`)
      .send({ mapping: customMapping, defaultCurrency: 'INR' });
    expect(customPreviewRes.status).toBe(200);
    expect(customPreviewRes.body.errors).toEqual([]);
    expect(customPreviewRes.body.previewRecords).toHaveLength(3);
    expect(customPreviewRes.body.previewRecords[0].amount).toBe(2500);
    expect(customPreviewRes.body.previewRecords[0].service_name).toBe(
      'billing_gateway',
    );

    // Persist normalised records
    const normaliseRes = await devAgent
      .post(`/api/projects/${projectId}/datasets/${datasetId}/normalise`)
      .send({ mapping: customMapping, defaultCurrency: 'INR' });

    expect(normaliseRes.status).toBe(200);
    expect(normaliseRes.body.dataset.status).toBe('NORMALISED');
    expect(normaliseRes.body.normalisedCount).toBe(4);
    expect(normaliseRes.body.correlation.totalTransactions).toBe(2);
    expect(normaliseRes.body.correlation.crossServiceTransactions).toBe(2);
    expect(normaliseRes.body.correlation.servicesDetected).toEqual([
      'billing_gateway',
      'fulfillment_engine',
    ]);

    // Query persisted normalised records & correlated summaries
    const txnsRes = await viewerAgent.get(
      `/api/projects/${projectId}/transactions?datasetId=${datasetId}`,
    );
    expect(txnsRes.status).toBe(200);
    expect(txnsRes.body.total).toBe(4);

    const corrRes = await viewerAgent.get(
      `/api/projects/${projectId}/transactions/correlated?datasetId=${datasetId}`,
    );
    expect(corrRes.status).toBe(200);
    expect(corrRes.body.total).toBe(2);
    expect(corrRes.body.metrics.crossServiceTransactions).toBe(2);
    expect(corrRes.body.items[0].services).toEqual([
      'billing_gateway',
      'fulfillment_engine',
    ]);
  });

  it('enforces Viewer and cross-tenant isolation on mapping and transaction endpoints', async () => {
    const viewerNormalise = await viewerAgent
      .post(`/api/projects/${projectId}/datasets/${datasetId}/normalise`)
      .send({ mapping: {} });
    expect(viewerNormalise.status).toBe(403);

    const outsiderPreview = await outsiderAgent.get(
      `/api/projects/${projectId}/datasets/${datasetId}/mapping-preview`,
    );
    expect(outsiderPreview.status).toBe(403);

    const outsiderTxns = await outsiderAgent.get(
      `/api/projects/${projectId}/transactions`,
    );
    expect(outsiderTxns.status).toBe(403);
  });
});

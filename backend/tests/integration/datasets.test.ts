import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { disconnectDatabase, prisma } from '../../src/config/database';
import { getEnv } from '../../src/config/env';
import {
  getStagingDir,
  getUploadsRoot,
} from '../../src/storage/upload-storage';

const FIXTURES_DIR = path.resolve(__dirname, '../fixtures/valid-checkout');

async function buildValidFixtureZip(): Promise<Buffer> {
  const zip = new JSZip();
  for (const filename of fs.readdirSync(FIXTURES_DIR)) {
    zip.file(filename, fs.readFileSync(path.join(FIXTURES_DIR, filename)));
  }
  return zip.generateAsync({ type: 'nodebuffer' });
}

describe('Datasets Upload & Validation API integration', () => {
  const app = createApp();
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const devEmail = `ds-dev-${suffix}@flowproof.test`;
  const viewerEmail = `ds-viewer-${suffix}@flowproof.test`;
  const outsiderEmail = `ds-outsider-${suffix}@flowproof.test`;
  const password = 'SecurePassword123!';

  const devAgent = request.agent(app);
  const viewerAgent = request.agent(app);
  const outsiderAgent = request.agent(app);

  let projectId = '';
  let otherProjectId = '';
  let createdDatasetId = '';

  beforeAll(async () => {
    getEnv();

    await devAgent.post('/api/auth/register').send({
      name: 'Dataset Dev',
      email: devEmail,
      password,
    });
    await viewerAgent.post('/api/auth/register').send({
      name: 'Dataset Viewer',
      email: viewerEmail,
      password,
    });
    await outsiderAgent.post('/api/auth/register').send({
      name: 'Dataset Outsider',
      email: outsiderEmail,
      password,
    });

    const projRes = await devAgent.post('/api/projects').send({
      name: 'Dataset Test Project',
      environment: 'TESTING',
    });
    projectId = projRes.body.project.id;

    await devAgent
      .post(`/api/projects/${projectId}/members`)
      .send({ email: viewerEmail, role: 'VIEWER' });

    const otherProjRes = await outsiderAgent.post('/api/projects').send({
      name: 'Outsider Project',
      environment: 'DEVELOPMENT',
    });
    otherProjectId = otherProjRes.body.project.id;
  });

  afterAll(async () => {
    // Remove created upload files for test projects
    for (const pid of [projectId, otherProjectId]) {
      if (pid) {
        await fs.promises.rm(path.join(getUploadsRoot(), pid), {
          recursive: true,
          force: true,
        });
      }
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

  it('uploads and persists a valid multi-service ZIP without leaking storagePath', async () => {
    const zipBuffer = await buildValidFixtureZip();

    const res = await devAgent
      .post(`/api/projects/${projectId}/datasets`)
      .attach('files', zipBuffer, 'valid-checkout.zip');

    expect(res.status).toBe(201);
    expect(res.body.dataset.name).toBe('Synthetic Checkout Flow');
    expect(res.body.dataset.uploadType).toBe('ZIP');
    expect(res.body.dataset.recordCount).toBe(3);
    expect(res.body.dataset.fileCount).toBe(4);
    expect(res.body.dataset.storagePath).toBeUndefined();
    expect(res.body.dataset.sourceFiles).toHaveLength(4);

    createdDatasetId = res.body.dataset.id;

    // Staging directory should have zero leftover .upload temp files
    const stagingFiles = fs.existsSync(getStagingDir())
      ? fs.readdirSync(getStagingDir())
      : [];
    expect(stagingFiles).toEqual([]);
  });

  it('uploads individual JSON files through the same validation pipeline', async () => {
    const paymentsBuf = fs.readFileSync(
      path.join(FIXTURES_DIR, 'payments.json'),
    );

    const res = await devAgent
      .post(`/api/projects/${projectId}/datasets`)
      .attach('files', paymentsBuf, 'payments.json');

    expect(res.status).toBe(201);
    expect(res.body.dataset.uploadType).toBe('JSON');
    expect(res.body.dataset.recordCount).toBe(1);
  });

  it('rejects invalid JSON, missing fields, and path-traversal ZIPs and cleans up temp files', async () => {
    const badJsonRes = await devAgent
      .post(`/api/projects/${projectId}/datasets`)
      .attach('files', Buffer.from('{bad json'), 'payments.json');

    expect(badJsonRes.status).toBe(400);
    expect(badJsonRes.body.error.code).toBe('VALIDATION_ERROR');
    expect(badJsonRes.body.error.details[0].file).toBe('payments.json');

    const missingFieldRes = await devAgent
      .post(`/api/projects/${projectId}/datasets`)
      .attach(
        'files',
        Buffer.from(JSON.stringify([{ status: 'SUCCESS' }])),
        'orders.json',
      );
    expect(missingFieldRes.status).toBe(400);
    expect(missingFieldRes.body.error.details[0].field).toBe('transaction_id');

    const evilZip = new JSZip();
    evilZip.file('../escape.json', '[]');
    const evilBuf = await evilZip.generateAsync({ type: 'nodebuffer' });

    const traversalRes = await devAgent
      .post(`/api/projects/${projectId}/datasets`)
      .attach('files', evilBuf, 'evil.zip');
    expect(traversalRes.status).toBe(400);
    expect(traversalRes.body.error.code).toBe('VALIDATION_ERROR');

    // Verify no leftover temp files in staging directory
    const stagingFiles = fs.existsSync(getStagingDir())
      ? fs.readdirSync(getStagingDir())
      : [];
    expect(stagingFiles).toEqual([]);
  });

  it('enforces Viewer refusal, cross-tenant denial, and project-scoped reads', async () => {
    const zipBuffer = await buildValidFixtureZip();

    // Viewer cannot upload
    const viewerUpload = await viewerAgent
      .post(`/api/projects/${projectId}/datasets`)
      .attach('files', zipBuffer, 'valid.zip');
    expect(viewerUpload.status).toBe(403);

    // Viewer CAN read datasets
    const viewerList = await viewerAgent.get(
      `/api/projects/${projectId}/datasets`,
    );
    expect(viewerList.status).toBe(200);
    expect(viewerList.body.datasets.length).toBeGreaterThanOrEqual(2);

    // Outsider cannot upload or read
    const outsiderUpload = await outsiderAgent
      .post(`/api/projects/${projectId}/datasets`)
      .attach('files', zipBuffer, 'valid.zip');
    expect(outsiderUpload.status).toBe(403);

    const outsiderGet = await outsiderAgent.get(
      `/api/projects/${projectId}/datasets/${createdDatasetId}`,
    );
    expect(outsiderGet.status).toBe(403);

    // Cross-project dataset IDOR check using outsider's own project
    const crossProjectIdor = await outsiderAgent.get(
      `/api/projects/${otherProjectId}/datasets/${createdDatasetId}`,
    );
    expect(crossProjectIdor.status).toBe(404);
  });
});

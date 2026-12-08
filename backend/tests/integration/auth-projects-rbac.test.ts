import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { disconnectDatabase, prisma } from '../../src/config/database';
import { getEnv } from '../../src/config/env';

describe('Auth, Projects, Memberships, and RBAC integration', () => {
  const app = createApp();
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const ownerEmail = `owner-${suffix}@flowproof.test`;
  const adminEmail = `admin-${suffix}@flowproof.test`;
  const devEmail = `dev-${suffix}@flowproof.test`;
  const viewerEmail = `viewer-${suffix}@flowproof.test`;
  const outsiderEmail = `outsider-${suffix}@flowproof.test`;
  const password = 'SecurePassword123!';

  const ownerAgent = request.agent(app);
  const adminAgent = request.agent(app);
  const devAgent = request.agent(app);
  const viewerAgent = request.agent(app);
  const outsiderAgent = request.agent(app);

  let projectId = '';
  let adminMemberId = '';
  let devMemberId = '';
  let viewerMemberId = '';

  beforeAll(() => {
    getEnv();
  });

  afterAll(async () => {
    await prisma.project.deleteMany({
      where: {
        createdBy: {
          email: { in: [ownerEmail, adminEmail, devEmail, viewerEmail, outsiderEmail] },
        },
      },
    });
    await prisma.user.deleteMany({
      where: {
        email: { in: [ownerEmail, adminEmail, devEmail, viewerEmail, outsiderEmail] },
      },
    });
    await disconnectDatabase();
  });

  it('registers users without leaking passwordHash or token in JSON responses', async () => {
    const res = await ownerAgent.post('/api/auth/register').send({
      name: 'Owner User',
      email: ownerEmail,
      password,
    });

    expect(res.status).toBe(201);
    expect(res.body.user.email).toBe(ownerEmail);
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(res.body.token).toBeUndefined();
    expect(res.headers['set-cookie']).toBeDefined();

    // Register remaining test users
    await adminAgent.post('/api/auth/register').send({
      name: 'Admin User',
      email: adminEmail,
      password,
    });
    await devAgent.post('/api/auth/register').send({
      name: 'Dev User',
      email: devEmail,
      password,
    });
    await viewerAgent.post('/api/auth/register').send({
      name: 'Viewer User',
      email: viewerEmail,
      password,
    });
    await outsiderAgent.post('/api/auth/register').send({
      name: 'Outsider User',
      email: outsiderEmail,
      password,
    });
  });

  it('rejects duplicate email registration and invalid login credentials', async () => {
    const dupRes = await request(app).post('/api/auth/register').send({
      name: 'Duplicate',
      email: ownerEmail,
      password,
    });
    expect(dupRes.status).toBe(409);

    const badLogin = await request(app).post('/api/auth/login').send({
      email: ownerEmail,
      password: 'WrongPassword!',
    });
    expect(badLogin.status).toBe(401);

    const unauthMe = await request(app).get('/api/auth/me');
    expect(unauthMe.status).toBe(401);
  });

  it('supports login, /me, and logout cookie clearing', async () => {
    const tempAgent = request.agent(app);
    const loginRes = await tempAgent.post('/api/auth/login').send({
      email: ownerEmail,
      password,
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.user.email).toBe(ownerEmail);
    expect(loginRes.body.token).toBeUndefined();

    const meRes = await tempAgent.get('/api/users/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.user.email).toBe(ownerEmail);

    const logoutRes = await tempAgent.post('/api/auth/logout');
    expect(logoutRes.status).toBe(200);

    const afterLogout = await tempAgent.get('/api/auth/me');
    expect(afterLogout.status).toBe(401);
  });

  it('creates a project with PROJECT_OWNER membership and enforces tenant isolation', async () => {
    const createRes = await ownerAgent.post('/api/projects').send({
      name: 'Acme Checkout',
      description: 'Payment and ledger verification',
      environment: 'TESTING',
      workflow: ['Payment', 'Order', 'Ledger', 'Webhook'],
      currency: 'INR',
    });

    expect(createRes.status).toBe(201);
    expect(createRes.body.project.role).toBe('PROJECT_OWNER');
    projectId = createRes.body.project.id;

    // Owner sees the project
    const ownerList = await ownerAgent.get('/api/projects');
    expect(ownerList.status).toBe(200);
    expect(ownerList.body.projects.some((p: { id: string }) => p.id === projectId)).toBe(
      true,
    );

    // Outsider does NOT see the project and is denied access
    const outsiderList = await outsiderAgent.get('/api/projects');
    expect(outsiderList.status).toBe(200);
    expect(
      outsiderList.body.projects.some((p: { id: string }) => p.id === projectId),
    ).toBe(false);

    const outsiderGet = await outsiderAgent.get(`/api/projects/${projectId}`);
    expect(outsiderGet.status).toBe(403);

    const outsiderMembers = await outsiderAgent.get(
      `/api/projects/${projectId}/members`,
    );
    expect(outsiderMembers.status).toBe(403);
  });

  it('invites members, enforces role boundaries, and writes audit events', async () => {
    const addAdmin = await ownerAgent
      .post(`/api/projects/${projectId}/members`)
      .send({ email: adminEmail, role: 'ADMIN' });
    expect(addAdmin.status).toBe(201);
    adminMemberId = addAdmin.body.member.id;

    const addDev = await ownerAgent
      .post(`/api/projects/${projectId}/members`)
      .send({ email: devEmail, role: 'DEVELOPER' });
    expect(addDev.status).toBe(201);
    devMemberId = addDev.body.member.id;

    const addViewer = await adminAgent
      .post(`/api/projects/${projectId}/members`)
      .send({ email: viewerEmail, role: 'VIEWER' });
    expect(addViewer.status).toBe(201);
    viewerMemberId = addViewer.body.member.id;

    // Viewer cannot update project or manage members
    const viewerPatch = await viewerAgent
      .patch(`/api/projects/${projectId}`)
      .send({ name: 'Hijacked' });
    expect(viewerPatch.status).toBe(403);

    const viewerAdd = await viewerAgent
      .post(`/api/projects/${projectId}/members`)
      .send({ email: outsiderEmail, role: 'VIEWER' });
    expect(viewerAdd.status).toBe(403);

    // Developer cannot update project settings, manage members, or delete project
    const devPatch = await devAgent
      .patch(`/api/projects/${projectId}`)
      .send({ name: 'Dev Edit' });
    expect(devPatch.status).toBe(403);

    const devDelete = await devAgent.delete(`/api/projects/${projectId}`);
    expect(devDelete.status).toBe(403);

    // Admin can update project settings and update Developer -> Viewer, but cannot delete project or assign PROJECT_OWNER
    const adminPatch = await adminAgent
      .patch(`/api/projects/${projectId}`)
      .send({ environment: 'PRODUCTION' });
    expect(adminPatch.status).toBe(200);
    expect(adminPatch.body.project.environment).toBe('PRODUCTION');

    const adminDelete = await adminAgent.delete(`/api/projects/${projectId}`);
    expect(adminDelete.status).toBe(403);

    const adminAssignOwner = await adminAgent
      .patch(`/api/projects/${projectId}/members/${devMemberId}`)
      .send({ role: 'PROJECT_OWNER' });
    expect(adminAssignOwner.status).toBe(403);

    // Owner updates developer role and removes viewer
    const ownerUpdateDev = await ownerAgent
      .patch(`/api/projects/${projectId}/members/${devMemberId}`)
      .send({ role: 'ADMIN' });
    expect(ownerUpdateDev.status).toBe(200);
    expect(ownerUpdateDev.body.member.role).toBe('ADMIN');

    const ownerRemoveViewer = await ownerAgent.delete(
      `/api/projects/${projectId}/members/${viewerMemberId}`,
    );
    expect(ownerRemoveViewer.status).toBe(204);

    // Audit events recorded
    const auditRes = await ownerAgent.get(`/api/projects/${projectId}/audit`);
    expect(auditRes.status).toBe(200);
    const actions = auditRes.body.items.map(
      (item: { action: string }) => item.action,
    );
    expect(actions).toContain('PROJECT_CREATED');
    expect(actions).toContain('PROJECT_UPDATED');
    expect(actions).toContain('MEMBER_ADDED');
    expect(actions).toContain('MEMBER_ROLE_UPDATED');
    expect(actions).toContain('MEMBER_REMOVED');
    expect(adminMemberId).toBeTruthy();

    // Owner can delete project
    const ownerDelete = await ownerAgent.delete(`/api/projects/${projectId}`);
    expect(ownerDelete.status).toBe(204);
  });
});

import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from '../../src/app';
import { errorHandler, ValidationError } from '../../src/middleware/error-handler';
import express from 'express';

describe('GET /api/health and central error handler', () => {
  it('returns 200 OK when database is connected', async () => {
    const app = createApp({ checkDb: async () => true });
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
    expect(response.body.service).toBe('flowproof-backend');
    expect(response.body.database).toBe('connected');
    expect(typeof response.body.timestamp).toBe('string');
  });

  it('returns 503 degraded when database is disconnected', async () => {
    const app = createApp({ checkDb: async () => false });
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(503);
    expect(response.body.status).toBe('degraded');
    expect(response.body.database).toBe('disconnected');
  });

  it('returns 404 JSON for unknown routes without stack traces', async () => {
    const app = createApp({ checkDb: async () => true });
    const response = await request(app).get('/api/non-existent');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
    expect(response.body.error.stack).toBeUndefined();
  });

  it('formats unexpected internal errors safely without leaking stack traces', async () => {
    const app = express();
    app.get('/boom', () => {
      throw new Error('Sensitive DB password or internal path /srv/secret');
    });
    app.get('/validation', () => {
      throw new ValidationError('Invalid input', [
        { field: 'amount', message: 'Must be positive' },
      ]);
    });
    app.get('/zod', () => {
      z.object({ name: z.string().min(1) }).parse({ name: '' });
    });
    app.use(errorHandler);

    const boomRes = await request(app).get('/boom');
    expect(boomRes.status).toBe(500);
    expect(boomRes.body).toEqual({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected internal error occurred.',
      },
    });
    expect(JSON.stringify(boomRes.body)).not.toContain('/srv/secret');

    const validationRes = await request(app).get('/validation');
    expect(validationRes.status).toBe(400);
    expect(validationRes.body.error.code).toBe('VALIDATION_ERROR');
    expect(validationRes.body.error.details).toEqual([
      { field: 'amount', message: 'Must be positive' },
    ]);

    const zodRes = await request(app).get('/zod');
    expect(zodRes.status).toBe(400);
    expect(zodRes.body.error.code).toBe('VALIDATION_ERROR');
    expect(zodRes.body.error.details[0].field).toBe('name');
  });
});

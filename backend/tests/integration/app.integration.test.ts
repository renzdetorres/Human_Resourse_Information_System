import request from 'supertest';
import { describe, expect, it } from 'vitest';
import app from '../../src/app';

describe('HRIS Backend Express App Integration', () => {
  it('GET /health returns 200 and service metadata', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.service).toBe('hris-employee-core-backend');
  });

  it('POST /api/v1/auth/login returns 422 on invalid payload', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'not-an-email', password: '123' });

    expect(res.status).toBe(422);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(res.body.errors)).toBe(true);
  });

  it('blocks unauthenticated access to protected HRIS modules with 401', async () => {
    const protectedEndpoints = [
      '/api/v1/users',
      '/api/v1/applicants',
      '/api/v1/employees',
      '/api/v1/leave/requests',
      '/api/v1/leave/balances',
      '/api/v1/setup/departments',
      '/api/v1/audit-logs',
      '/api/v1/reports/dashboard',
    ];

    for (const endpoint of protectedEndpoints) {
      const res = await request(app).get(endpoint);
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.code).toBe('UNAUTHORIZED');
    }
  });

  it('returns 404 JSON for unknown routes', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('NOT_FOUND');
  });
});

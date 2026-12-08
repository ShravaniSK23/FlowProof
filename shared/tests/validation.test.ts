import { describe, expect, it } from 'vitest';
import {
  MVP_DEFAULTS,
  SEVERITY_LEVELS,
  ISSUE_STATUSES,
  canonicalTransactionRecordSchema,
  hasProjectPermission,
  registerSchema,
  createProjectSchema,
} from '../index';

describe('shared validation and constants', () => {
  it('exposes the 4-level severity scale and issue statuses', () => {
    expect(SEVERITY_LEVELS).toEqual(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
    expect(ISSUE_STATUSES).toEqual([
      'OPEN',
      'UNDER_INVESTIGATION',
      'RESOLVED',
      'REOPENED',
    ]);
    expect(MVP_DEFAULTS.MAX_ZIP_BYTES).toBe(25 * 1024 * 1024);
  });

  it('validates a canonical transaction record with optional fields omitted', () => {
    const parsed = canonicalTransactionRecordSchema.safeParse({
      transaction_id: 'TXN1001',
      service_name: 'order',
      event_type: 'ORDER_CONFIRMED',
      status: 'SUCCESS',
      timestamp: '2026-12-07T10:00:05Z',
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects a canonical transaction record with missing transaction_id or invalid timestamp', () => {
    const parsed = canonicalTransactionRecordSchema.safeParse({
      transaction_id: '',
      service_name: 'payment',
      event_type: 'PAYMENT_COMPLETED',
      status: 'SUCCESS',
      timestamp: 'not-a-date',
    });
    expect(parsed.success).toBe(false);
  });

  it('enforces role permission boundaries in shared RBAC matrix', () => {
    expect(hasProjectPermission('PROJECT_OWNER', 'PROJECT_DELETE')).toBe(true);
    expect(hasProjectPermission('ADMIN', 'PROJECT_DELETE')).toBe(false);
    expect(hasProjectPermission('ADMIN', 'MEMBERS_MANAGE')).toBe(true);
    expect(hasProjectPermission('DEVELOPER', 'DATASET_UPLOAD')).toBe(true);
    expect(hasProjectPermission('DEVELOPER', 'MEMBERS_MANAGE')).toBe(false);
    expect(hasProjectPermission('VIEWER', 'PROJECT_READ')).toBe(true);
    expect(hasProjectPermission('VIEWER', 'DATASET_UPLOAD')).toBe(false);
  });

  it('validates register and project creation schemas', () => {
    const reg = registerSchema.safeParse({
      name: 'Ada Lovelace',
      email: 'ADA@Example.com',
      password: 'password123',
    });
    expect(reg.success).toBe(true);
    if (reg.success) {
      expect(reg.data.email).toBe('ada@example.com');
    }

    const proj = createProjectSchema.safeParse({
      name: 'Acme Checkout',
      environment: 'TESTING',
    });
    expect(proj.success).toBe(true);
  });
});

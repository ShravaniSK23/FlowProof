import { describe, expect, it } from 'vitest';
import {
  MVP_DEFAULTS,
  SEVERITY_LEVELS,
  ISSUE_STATUSES,
  canonicalTransactionRecordSchema,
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
});

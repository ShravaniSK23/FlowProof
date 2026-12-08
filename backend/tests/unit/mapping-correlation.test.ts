import { describe, expect, it } from 'vitest';
import { correlateTransactions } from '../../src/engines/correlation/correlation-engine';
import {
  mapRecordFields,
  parseFieldMappingFileJson,
  suggestFieldMappings,
} from '../../src/engines/data-processing/field-mapper';
import { normalizeRecords } from '../../src/engines/data-processing/normalizer';

describe('Data Processing Engine — Part 2 (Mapping, Normalisation, Correlation)', () => {
  it('auto-suggests canonical matches from exact and alias field names', () => {
    const suggestions = suggestFieldMappings([
      'txn_ref',
      'event_id',
      'amt',
      'created_at',
      'custom_meta',
    ]);

    const byField = Object.fromEntries(
      suggestions.map((s) => [s.sourceField, s]),
    );
    expect(byField.txn_ref?.suggestedCanonical).toBe('transaction_id');
    expect(byField.txn_ref?.confidence).toBe('alias');
    expect(byField.event_id?.suggestedCanonical).toBe('event_id');
    expect(byField.event_id?.confidence).toBe('exact');
    expect(byField.amt?.suggestedCanonical).toBe('amount');
    expect(byField.created_at?.suggestedCanonical).toBe('timestamp');
    expect(byField.custom_meta?.suggestedCanonical).toBeNull();
  });

  it('maps custom, nested, and arbitrary-service fields cleanly', () => {
    const mapping = parseFieldMappingFileJson({
      billing_gateway: {
        transaction_id: 'meta.reference_id',
        amount: 'payment_total',
        status: 'state',
        timestamp: 'occurred_at',
      },
    });

    const mapped = mapRecordFields(
      {
        meta: { reference_id: 'TXN-900' },
        payment_total: '₹5,000.50',
        state: 'PAID',
        occurred_at: '2026-12-08T10:00:00Z',
      },
      {
        sourceFilename: 'billing_gateway.json',
        defaultServiceName: 'billing_gateway',
        mapping,
      },
    );

    expect(mapped.transaction_id).toBe('TXN-900');
    expect(mapped.service_name).toBe('billing_gateway');
    expect(mapped.amount).toBe('₹5,000.50');
    expect(mapped.status).toBe('PAID');
  });

  it('normalises timestamps, formatted amounts, and handles optional amount on order events', () => {
    const result = normalizeRecords(
      [
        {
          sourceFilename: 'billing_gateway.json',
          recordIndex: 0,
          rawRecord: { txn_ref: 'TXN-1', total: '₹5,000.00' },
          mapped: {
            transaction_id: ' TXN-1 ',
            service_name: 'billing_gateway',
            event_type: 'CHARGE_SUCCEEDED',
            status: 'SUCCESS',
            amount: '₹5,000.00',
            timestamp: '2026-12-08T10:00:00+00:00',
          },
        },
        {
          sourceFilename: 'fulfillment.json',
          recordIndex: 0,
          rawRecord: { txn_ref: 'TXN-1' },
          mapped: {
            transaction_id: 'TXN-1',
            service_name: 'fulfillment',
            event_type: 'ORDER_PACKED',
            status: 'CONFIRMED',
            timestamp: 1796724005, // unix seconds
          },
        },
      ],
      { defaultCurrency: 'INR' },
    );

    expect(result.valid).toBe(true);
    expect(result.records).toHaveLength(2);
    expect(result.records[0]?.amount).toBe(5000);
    expect(result.records[0]?.currency).toBe('INR');
    expect(result.records[0]?.timestamp).toBe('2026-12-08T10:00:00.000Z');
    expect(result.records[1]?.amount).toBeUndefined();
    expect(result.records[1]?.currency).toBeUndefined();
  });

  it('reports clear errors for missing transaction_id or invalid amount/timestamp', () => {
    const result = normalizeRecords([
      {
        sourceFilename: 'payments.json',
        recordIndex: 0,
        rawRecord: {},
        mapped: {
          service_name: 'payments',
          timestamp: '2026-12-08T10:00:00Z',
        },
      },
      {
        sourceFilename: 'payments.json',
        recordIndex: 1,
        rawRecord: {},
        mapped: {
          transaction_id: 'TXN-2',
          service_name: 'payments',
          amount: 'not-a-number',
          timestamp: '2026-12-08T10:00:00Z',
        },
      },
      {
        sourceFilename: 'payments.json',
        recordIndex: 2,
        rawRecord: {},
        mapped: {
          transaction_id: 'TXN-3',
          service_name: 'payments',
          timestamp: 'invalid-date',
        },
      },
    ]);

    expect(result.valid).toBe(false);
    expect(result.errors).toHaveLength(3);
    expect(result.errors[0]?.field).toBe('transaction_id');
    expect(result.errors[1]?.field).toBe('amount');
    expect(result.errors[2]?.field).toBe('timestamp');
  });

  it('correlates records across services in chronological order and detects partial/uncorrelatable sets', () => {
    const correlation = correlateTransactions([
      {
        transaction_id: 'TXN-100',
        service_name: 'ledger',
        event_type: 'LEDGER_CREDIT',
        status: 'SUCCESS',
        amount: 500,
        currency: 'INR',
        timestamp: '2026-12-08T10:00:09.000Z',
        recordIndex: 0,
        rawPayload: {},
      },
      {
        transaction_id: 'TXN-100',
        service_name: 'payment',
        event_type: 'PAYMENT_COMPLETED',
        status: 'SUCCESS',
        amount: 500,
        currency: 'INR',
        timestamp: '2026-12-08T10:00:00.000Z',
        recordIndex: 0,
        rawPayload: {},
      },
      {
        transaction_id: 'TXN-101',
        service_name: 'payment',
        event_type: 'PAYMENT_FAILED',
        status: 'FAILED',
        amount: 200,
        currency: 'INR',
        timestamp: '2026-12-08T10:05:00.000Z',
        recordIndex: 1,
        rawPayload: {},
      },
    ]);

    expect(correlation.canCorrelate).toBe(true);
    expect(correlation.totalTransactions).toBe(2);
    expect(correlation.crossServiceTransactions).toBe(1);
    expect(correlation.singleServiceTransactions).toBe(1);
    expect(correlation.groups[0]?.transactionId).toBe('TXN-100');
    expect(correlation.groups[0]?.records[0]?.service_name).toBe('payment');
    expect(correlation.groups[0]?.records[1]?.service_name).toBe('ledger');
  });

  it('flags multi-service datasets with zero cross-service matches or missing keys', () => {
    const disjoint = correlateTransactions([
      {
        transaction_id: 'PAY-ONLY-1',
        service_name: 'payment',
        event_type: 'PAY',
        status: 'SUCCESS',
        timestamp: '2026-12-08T10:00:00.000Z',
        recordIndex: 0,
        rawPayload: {},
      },
      {
        transaction_id: 'ORD-ONLY-2',
        service_name: 'order',
        event_type: 'ORD',
        status: 'SUCCESS',
        timestamp: '2026-12-08T10:00:05.000Z',
        recordIndex: 0,
        rawPayload: {},
      },
    ]);

    expect(disjoint.canCorrelate).toBe(false);
    expect(disjoint.diagnosticMessage).toContain(
      'no records share a matching transaction_id',
    );
  });
});

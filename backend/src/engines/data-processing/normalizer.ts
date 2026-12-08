import {
  canonicalTransactionRecordSchema,
  type NormalisedTransactionRecord,
  type ValidationIssue,
} from '@flowproof/shared';
import type { MappedRecordDraft } from './field-mapper';

export interface NormalizerInputItem {
  rawRecord: Record<string, unknown>;
  mapped: MappedRecordDraft;
  sourceFilename: string;
  sourceFileId?: string;
  recordIndex: number;
}

export interface NormalizerResult {
  valid: boolean;
  records: NormalisedTransactionRecord[];
  errors: ValidationIssue[];
}

function toTrimmedString(val: unknown): string | undefined {
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    return String(val);
  }
  return undefined;
}

function parseNormalizedAmount(val: unknown): {
  ok: true;
  amount: number | undefined;
} | {
  ok: false;
  message: string;
} {
  if (val === undefined || val === null || val === '') {
    return { ok: true, amount: undefined };
  }

  if (typeof val === 'number') {
    if (!Number.isFinite(val)) {
      return { ok: false, message: 'Amount must be a finite number.' };
    }
    return { ok: true, amount: Math.round(val * 10000) / 10000 };
  }

  if (typeof val === 'string') {
    // Strip common currency symbols, spaces, and thousands grouping commas
    const cleaned = val.trim().replace(/^[₹$€£¥\s]+/, '').replace(/,/g, '');
    if (cleaned.length === 0) {
      return { ok: true, amount: undefined };
    }
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed)) {
      return {
        ok: false,
        message: `Amount "${val}" is not a valid numeric value.`,
      };
    }
    return { ok: true, amount: Math.round(parsed * 10000) / 10000 };
  }

  return { ok: false, message: 'Amount must be a number or numeric string.' };
}

function parseNormalizedTimestamp(val: unknown): {
  ok: true;
  iso: string;
} | {
  ok: false;
  message: string;
} {
  if (val === undefined || val === null || val === '') {
    return { ok: false, message: 'Missing required field "timestamp".' };
  }

  if (typeof val === 'number' && Number.isFinite(val)) {
    // Support Unix seconds (< 1e12) or milliseconds
    const ms = Math.abs(val) < 1e12 ? val * 1000 : val;
    const date = new Date(ms);
    if (Number.isNaN(date.getTime())) {
      return { ok: false, message: `Invalid numeric timestamp "${val}".` };
    }
    return { ok: true, iso: date.toISOString() };
  }

  if (typeof val === 'string') {
    const trimmed = val.trim();
    const parsedMs = Date.parse(trimmed);
    if (Number.isNaN(parsedMs)) {
      return {
        ok: false,
        message: `Invalid timestamp "${val}". Expected ISO-8601 or parseable date.`,
      };
    }
    return { ok: true, iso: new Date(parsedMs).toISOString() };
  }

  return { ok: false, message: 'Timestamp must be an ISO string or epoch value.' };
}

export function normalizeRecords(
  items: NormalizerInputItem[],
  options: { defaultCurrency?: string } = {},
): NormalizerResult {
  const records: NormalisedTransactionRecord[] = [];
  const errors: ValidationIssue[] = [];

  for (const item of items) {
    const row = item.recordIndex + 1;
    const file = item.sourceFilename;
    const { mapped } = item;

    const transactionId = toTrimmedString(mapped.transaction_id);
    if (!transactionId) {
      errors.push({
        severity: 'error',
        code: 'MISSING_REQUIRED_FIELD',
        file,
        row,
        field: 'transaction_id',
        message: `Record #${row} in "${file}" is missing required "transaction_id".`,
      });
      continue;
    }

    const serviceName = toTrimmedString(mapped.service_name);
    if (!serviceName) {
      errors.push({
        severity: 'error',
        code: 'MISSING_REQUIRED_FIELD',
        file,
        row,
        field: 'service_name',
        message: `Record #${row} in "${file}" is missing required "service_name".`,
      });
      continue;
    }

    const tsResult = parseNormalizedTimestamp(mapped.timestamp);
    if (!tsResult.ok) {
      errors.push({
        severity: 'error',
        code: 'INVALID_TIMESTAMP',
        file,
        row,
        field: 'timestamp',
        message: `Record #${row} in "${file}": ${tsResult.message}`,
      });
      continue;
    }

    const amountResult = parseNormalizedAmount(mapped.amount);
    if (!amountResult.ok) {
      errors.push({
        severity: 'error',
        code: 'INVALID_AMOUNT',
        file,
        row,
        field: 'amount',
        message: `Record #${row} in "${file}": ${amountResult.message}`,
      });
      continue;
    }

    const eventId = toTrimmedString(mapped.event_id);
    const eventType = toTrimmedString(mapped.event_type) ?? 'EVENT';
    const status = toTrimmedString(mapped.status) ?? 'UNKNOWN';
    const rawCurrency = toTrimmedString(mapped.currency)?.toUpperCase();
    const currency =
      rawCurrency ??
      (amountResult.amount !== undefined
        ? options.defaultCurrency?.toUpperCase()
        : undefined);

    const candidate = {
      transaction_id: transactionId,
      ...(eventId !== undefined ? { event_id: eventId } : {}),
      service_name: serviceName,
      event_type: eventType,
      status,
      ...(amountResult.amount !== undefined ? { amount: amountResult.amount } : {}),
      ...(currency !== undefined ? { currency } : {}),
      timestamp: tsResult.iso,
    };

    const validated = canonicalTransactionRecordSchema.safeParse(candidate);
    if (!validated.success) {
      for (const issue of validated.error.issues) {
        errors.push({
          severity: 'error',
          code: 'NORMALISATION_ERROR',
          file,
          row,
          field: issue.path.join('.') || undefined,
          message: `Record #${row} in "${file}": ${issue.message}`,
        });
      }
      continue;
    }

    records.push({
      ...validated.data,
      ...(item.sourceFileId ? { sourceFileId: item.sourceFileId } : {}),
      recordIndex: item.recordIndex,
      rawPayload: item.rawRecord,
    });
  }

  return {
    valid: errors.length === 0,
    records,
    errors,
  };
}

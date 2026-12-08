import {
  CANONICAL_FIELDS,
  type CanonicalFieldName,
  type DatasetFieldMapping,
  type ServiceFieldMappingConfig,
  type SuggestedFieldMapping,
} from '@flowproof/shared';

const CANONICAL_SET = new Set<string>(CANONICAL_FIELDS);

const FIELD_ALIASES: Record<CanonicalFieldName, readonly string[]> = {
  transaction_id: [
    'transaction_id',
    'transactionid',
    'txn_id',
    'txnid',
    'txn_ref',
    'tx_id',
    'reference_id',
    'corr_id',
    'correlation_id',
    'payment_reference',
  ],
  event_id: [
    'event_id',
    'eventid',
    'evt_id',
    'message_id',
    'webhook_id',
    'entry_id',
    'ledger_id',
    'id',
  ],
  service_name: [
    'service_name',
    'servicename',
    'service',
    'source_service',
    'source',
    'origin',
    'system',
  ],
  event_type: [
    'event_type',
    'eventtype',
    'type',
    'event',
    'action',
    'operation',
    'kind',
  ],
  status: [
    'status',
    'state',
    'event_status',
    'txn_status',
    'payment_status',
    'order_status',
    'result',
  ],
  amount: [
    'amount',
    'amt',
    'value',
    'total',
    'total_amount',
    'price',
    'credit',
    'debit',
  ],
  currency: ['currency', 'curr', 'ccy', 'currency_code'],
  timestamp: [
    'timestamp',
    'created_at',
    'occurred_at',
    'event_time',
    'processed_at',
    'time',
    'date',
    'ts',
  ],
};

function normalizeKeyForMatch(raw: string): string {
  const leaf = raw.includes('.') ? raw.split('.').pop() ?? raw : raw;
  return leaf
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
}

export function suggestFieldMappings(
  detectedFields: string[],
): SuggestedFieldMapping[] {
  const claimedCanonical = new Set<CanonicalFieldName>();

  // Pass 1: exact canonical matches take priority
  const suggestions = detectedFields.map<SuggestedFieldMapping>((sourceField) => {
    const norm = normalizeKeyForMatch(sourceField);
    if (CANONICAL_SET.has(norm) && !claimedCanonical.has(norm as CanonicalFieldName)) {
      const canonical = norm as CanonicalFieldName;
      claimedCanonical.add(canonical);
      return {
        sourceField,
        suggestedCanonical: canonical,
        confidence: 'exact',
      };
    }
    return {
      sourceField,
      suggestedCanonical: null,
      confidence: 'none',
    };
  });

  // Pass 2: alias matches for remaining unclaimed canonical fields
  for (const item of suggestions) {
    if (item.suggestedCanonical !== null) continue;
    const norm = normalizeKeyForMatch(item.sourceField);
    for (const canonical of CANONICAL_FIELDS) {
      if (claimedCanonical.has(canonical)) continue;
      if (FIELD_ALIASES[canonical].includes(norm)) {
        item.suggestedCanonical = canonical;
        item.confidence = 'alias';
        claimedCanonical.add(canonical);
        break;
      }
    }
  }

  return suggestions;
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function normalizePairMap(
  rawMap: Record<string, unknown>,
): Partial<Record<CanonicalFieldName, string>> {
  const result: Partial<Record<CanonicalFieldName, string>> = {};
  for (const [k, v] of Object.entries(rawMap)) {
    if (typeof v !== 'string' || v.trim().length === 0) continue;
    if (CANONICAL_SET.has(k)) {
      result[k as CanonicalFieldName] = v.trim();
    } else if (CANONICAL_SET.has(v)) {
      result[v as CanonicalFieldName] = k.trim();
    }
  }
  return result;
}

export function parseFieldMappingFileJson(
  raw: Record<string, unknown>,
): DatasetFieldMapping {
  // Handle structured DatasetFieldMapping directly
  if (isPlainObject(raw.global) || isPlainObject(raw.services)) {
    const out: DatasetFieldMapping = {};
    if (isPlainObject(raw.global)) {
      out.global = normalizePairMap(raw.global);
    }
    if (isPlainObject(raw.services)) {
      out.services = {};
      for (const [svcKey, svcVal] of Object.entries(raw.services)) {
        if (!isPlainObject(svcVal)) continue;
        const fieldsRaw = isPlainObject(svcVal.fields) ? svcVal.fields : svcVal;
        out.services[svcKey] = {
          ...(typeof svcVal.serviceName === 'string' && svcVal.serviceName.trim()
            ? { serviceName: svcVal.serviceName.trim() }
            : {}),
          fields: normalizePairMap(fieldsRaw),
        };
      }
    }
    return out;
  }

  // Handle flat or per-service field_mapping.json
  const globalPairs: Record<string, unknown> = {};
  const services: Record<string, ServiceFieldMappingConfig> = {};

  for (const [key, val] of Object.entries(raw)) {
    if (typeof val === 'string') {
      globalPairs[key] = val;
    } else if (isPlainObject(val)) {
      services[key] = {
        serviceName: key,
        fields: normalizePairMap(val),
      };
    }
  }

  return {
    ...(Object.keys(globalPairs).length > 0
      ? { global: normalizePairMap(globalPairs) }
      : {}),
    ...(Object.keys(services).length > 0 ? { services } : {}),
  };
}

export function buildDefaultMappingForFiles(
  files: Array<{
    filename: string;
    serviceName: string | null;
    detectedFields: string[];
  }>,
  baseMapping?: DatasetFieldMapping,
): DatasetFieldMapping {
  const services: Record<string, ServiceFieldMappingConfig> = {};

  for (const file of files) {
    const serviceKey = file.serviceName ?? file.filename.replace(/\.json$/i, '');
    const existingService =
      baseMapping?.services?.[file.filename] ??
      baseMapping?.services?.[serviceKey];

    const autoFields: Partial<Record<CanonicalFieldName, string>> = {};
    for (const suggestion of suggestFieldMappings(file.detectedFields)) {
      if (suggestion.suggestedCanonical) {
        autoFields[suggestion.suggestedCanonical] = suggestion.sourceField;
      }
    }

    services[file.filename] = {
      serviceName: existingService?.serviceName ?? serviceKey,
      fields: {
        ...autoFields,
        ...(baseMapping?.global ?? {}),
        ...(existingService?.fields ?? {}),
      },
    };
  }

  return {
    ...(baseMapping?.global ? { global: baseMapping.global } : {}),
    services,
  };
}

export function getNestedValue(
  record: Record<string, unknown>,
  pathExpr: string,
): unknown {
  if (pathExpr in record) {
    return record[pathExpr];
  }
  if (!pathExpr.includes('.')) {
    return undefined;
  }

  const segments = pathExpr.split('.');
  let current: unknown = record;
  for (const seg of segments) {
    if (!isPlainObject(current) || !(seg in current)) {
      return undefined;
    }
    current = current[seg];
  }
  return current;
}

export interface MappedRecordDraft {
  transaction_id?: unknown;
  event_id?: unknown;
  service_name?: unknown;
  event_type?: unknown;
  status?: unknown;
  amount?: unknown;
  currency?: unknown;
  timestamp?: unknown;
}

export function mapRecordFields(
  rawRecord: Record<string, unknown>,
  options: {
    sourceFilename: string;
    defaultServiceName?: string | null;
    mapping?: DatasetFieldMapping;
  },
): MappedRecordDraft {
  const serviceKey =
    options.defaultServiceName ??
    options.sourceFilename.replace(/\.json$/i, '');
  const serviceConfig =
    options.mapping?.services?.[options.sourceFilename] ??
    options.mapping?.services?.[serviceKey];

  const resolveField = (canonical: CanonicalFieldName): unknown => {
    const sourceKey =
      serviceConfig?.fields?.[canonical] ??
      options.mapping?.global?.[canonical] ??
      canonical;
    const mappedVal = getNestedValue(rawRecord, sourceKey);
    if (mappedVal !== undefined) {
      return mappedVal;
    }
    return sourceKey !== canonical ? rawRecord[canonical] : undefined;
  };

  const mappedService = resolveField('service_name');
  const effectiveService =
    serviceConfig?.serviceName?.trim() ||
    (typeof mappedService === 'string' && mappedService.trim().length > 0
      ? mappedService.trim()
      : options.defaultServiceName?.trim() || serviceKey || 'unknown_service');

  return {
    transaction_id: resolveField('transaction_id'),
    event_id: resolveField('event_id'),
    service_name: effectiveService,
    event_type: resolveField('event_type'),
    status: resolveField('status'),
    amount: resolveField('amount'),
    currency: resolveField('currency'),
    timestamp: resolveField('timestamp'),
  };
}

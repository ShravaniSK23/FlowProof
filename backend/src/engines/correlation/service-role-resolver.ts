import type {
  LogicalServiceRole,
  NormalisedTransactionRecord,
  ServiceRoleMappings,
} from '@flowproof/shared';

export type RoleStatusKind =
  | 'SUCCESS'
  | 'FAILED'
  | 'PENDING'
  | 'REFUNDED'
  | 'NEUTRAL';

const LOGICAL_ROLES: readonly LogicalServiceRole[] = [
  'payment',
  'order',
  'ledger',
  'webhook',
];

const SERVICE_ALIASES: Record<LogicalServiceRole, readonly string[]> = {
  payment: [
    'payment',
    'pay',
    'checkout',
    'billing',
    'gateway',
    'psp',
    'card',
    'charge',
    'stripe',
    'razorpay',
  ],
  order: [
    'order',
    'fulfillment',
    'fulfilment',
    'oms',
    'cart',
    'shipping',
    'dispatch',
  ],
  ledger: ['ledger', 'accounting', 'books', 'journal', 'settlement'],
  webhook: ['webhook', 'hook', 'callback', 'notifier', 'notification'],
};

const ROLE_SUCCESS_STATUSES: Record<LogicalServiceRole, ReadonlySet<string>> = {
  payment: new Set([
    'SUCCESS',
    'SUCCEEDED',
    'COMPLETED',
    'PAID',
    'CAPTURED',
    'SETTLED',
    'AUTHORIZED',
    'PROCESSED',
    'OK',
  ]),
  order: new Set([
    'CONFIRMED',
    'FULFILLED',
    'COMPLETED',
    'SUCCESS',
    'SUCCEEDED',
    'PROCESSED',
    'SHIPPED',
    'DELIVERED',
    'OK',
  ]),
  ledger: new Set([
    'POSTED',
    'CREDITED',
    'RECORDED',
    'SETTLED',
    'COMPLETED',
    'SUCCESS',
    'SUCCEEDED',
    'CONFIRMED',
    'PROCESSED',
    'OK',
  ]),
  webhook: new Set([
    'DELIVERED',
    'SENT',
    'ACKED',
    'ACKNOWLEDGED',
    'COMPLETED',
    'SUCCESS',
    'SUCCEEDED',
    'OK',
    '200',
  ]),
};

const ROLE_FAILED_STATUSES: Record<LogicalServiceRole, ReadonlySet<string>> = {
  payment: new Set([
    'FAILED',
    'FAILURE',
    'DECLINED',
    'ERROR',
    'CANCELLED',
    'CANCELED',
    'REJECTED',
  ]),
  order: new Set([
    'FAILED',
    'FAILURE',
    'CANCELLED',
    'CANCELED',
    'REJECTED',
    'ERROR',
    'UNFULFILLED',
  ]),
  ledger: new Set(['FAILED', 'FAILURE', 'REJECTED', 'ERROR', 'VOIDED']),
  webhook: new Set([
    'FAILED',
    'FAILURE',
    'ERROR',
    'TIMEOUT',
    'REJECTED',
    'UNDELIVERABLE',
  ]),
};

const ROLE_PENDING_STATUSES: Record<LogicalServiceRole, ReadonlySet<string>> = {
  payment: new Set(['PENDING', 'PROCESSING', 'INITIATED', 'AWAITING']),
  order: new Set(['PENDING', 'PROCESSING', 'CREATED', 'AWAITING', 'HOLD']),
  ledger: new Set(['PENDING', 'PROCESSING']),
  webhook: new Set(['PENDING', 'RETRYING', 'QUEUED']),
};

function stripServiceDecorators(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[\s-]+/g, '_')
    .replace(/[_-]?(service|svc|gateway|api)$/i, '')
    .replace(/s$/i, '');
}

function normalizeToken(value: string | null | undefined): string {
  return (value ?? '')
    .trim()
    .toLowerCase()
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[\s-]+/g, '_');
}

export function matchesServiceName(
  actualService: string,
  expectedService: string | null | undefined,
): boolean {
  if (!expectedService) return false;
  const actual = actualService.trim().toLowerCase();
  const expected = expectedService.trim().toLowerCase();
  if (actual === expected) return true;
  return stripServiceDecorators(actual) === stripServiceDecorators(expected);
}

export function parseServiceMappings(raw: unknown): ServiceRoleMappings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const result: ServiceRoleMappings = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = k.trim();
    if (!key || typeof v !== 'string') continue;
    const role = normalizeLogicalRole(v);
    if (role) {
      result[key] = role;
    }
  }
  return result;
}

export function normalizeLogicalRole(
  value: string | null | undefined,
): LogicalServiceRole | null {
  if (!value) return null;
  const stripped = stripServiceDecorators(value);
  for (const role of LOGICAL_ROLES) {
    if (stripped === role) return role;
  }
  return null;
}

export function resolveExplicitMappingForService(
  serviceName: string,
  serviceMappings?: ServiceRoleMappings,
): LogicalServiceRole | null {
  if (!serviceMappings) return null;
  const rawLower = serviceName.trim().toLowerCase();
  const stripped = stripServiceDecorators(serviceName);
  for (const [mappedKey, mappedRole] of Object.entries(serviceMappings)) {
    const keyLower = mappedKey.trim().toLowerCase();
    if (keyLower === rawLower || stripServiceDecorators(mappedKey) === stripped) {
      return normalizeLogicalRole(mappedRole);
    }
  }
  return null;
}

export function resolveServiceRoleByAlias(
  serviceName: string,
): LogicalServiceRole | null {
  const stripped = stripServiceDecorators(serviceName);
  for (const role of LOGICAL_ROLES) {
    if (SERVICE_ALIASES[role].includes(stripped)) {
      return role;
    }
  }
  return null;
}

export function resolveRoleFromEventType(
  eventType: string | null | undefined,
  serviceName?: string | null,
): LogicalServiceRole | null {
  const et = normalizeToken(eventType);
  if (!et) return null;

  if (
    et.startsWith('ledger') ||
    et.includes('ledger_') ||
    et === 'credit' ||
    et === 'debit' ||
    et === 'journal_entry'
  ) {
    return 'ledger';
  }
  if (et.startsWith('webhook') || et.includes('webhook')) {
    return 'webhook';
  }
  if (
    et.startsWith('order') ||
    et.startsWith('fulfillment') ||
    et.startsWith('fulfilment') ||
    et.includes('order_')
  ) {
    return 'order';
  }
  if (
    et.startsWith('payment') ||
    et.startsWith('charge') ||
    et.startsWith('capture') ||
    et.startsWith('authorize') ||
    et.startsWith('payout')
  ) {
    return 'payment';
  }
  if (et.includes('refund') || et.includes('reversal')) {
    // Preserve ledger ownership when a ledger service emits a generic refund/reversal event_type
    if (serviceName && resolveServiceRoleByAlias(serviceName) === 'ledger') {
      return 'ledger';
    }
    if (serviceName && resolveServiceRoleByAlias(serviceName) === 'order') {
      return 'order';
    }
    return 'payment';
  }

  return null;
}

/**
 * Resolves a record's logical role centrally in priority order:
 * 1) explicit project-level serviceMappings
 * 2) event_type matching
 * 3) known service_name aliases fallback
 */
export function resolveRecordLogicalRole(
  record: Pick<NormalisedTransactionRecord, 'service_name' | 'event_type'>,
  serviceMappings?: ServiceRoleMappings,
): LogicalServiceRole | null {
  const explicit = resolveExplicitMappingForService(
    record.service_name,
    serviceMappings,
  );
  if (explicit) return explicit;

  const byEvent = resolveRoleFromEventType(record.event_type, record.service_name);
  if (byEvent) return byEvent;

  return resolveServiceRoleByAlias(record.service_name);
}

/**
 * Resolves what logical role a target service string or role name represents
 * via explicit project serviceMappings -> canonical role name -> alias lookup.
 */
export function resolveExpectedLogicalRole(
  expectedServiceOrRole: string | null | undefined,
  serviceMappings?: ServiceRoleMappings,
): LogicalServiceRole | null {
  if (!expectedServiceOrRole) return null;
  return (
    resolveExplicitMappingForService(expectedServiceOrRole, serviceMappings) ??
    normalizeLogicalRole(expectedServiceOrRole) ??
    resolveServiceRoleByAlias(expectedServiceOrRole)
  );
}

/**
 * Finds the concrete dataset service_name representing a logical role or target,
 * preferring baseline records, then project serviceMappings, then fallback.
 */
export function resolvePreferredServiceNameForRole(
  records: ReadonlyArray<Pick<NormalisedTransactionRecord, 'service_name' | 'event_type'>>,
  targetServiceOrRole: string,
  serviceMappings?: ServiceRoleMappings,
): string {
  const exactRecord = records.find((r) =>
    matchesServiceName(r.service_name, targetServiceOrRole),
  );
  if (exactRecord) return exactRecord.service_name;

  const targetRole = resolveExpectedLogicalRole(
    targetServiceOrRole,
    serviceMappings,
  );
  if (targetRole) {
    const roleRecord = records.find(
      (r) => resolveRecordLogicalRole(r, serviceMappings) === targetRole,
    );
    if (roleRecord) return roleRecord.service_name;

    if (serviceMappings) {
      for (const [mappedService, mappedRole] of Object.entries(serviceMappings)) {
        if (normalizeLogicalRole(mappedRole) === targetRole) {
          return mappedService;
        }
      }
    }
  }

  return targetServiceOrRole;
}

/**
 * Matches a record against an expected service name or logical workflow role
 * using the central resolution hierarchy.
 */
export function matchesExpectedServiceOrRole(
  record: Pick<NormalisedTransactionRecord, 'service_name' | 'event_type'>,
  expectedServiceOrRole: string | null | undefined,
  serviceMappings?: ServiceRoleMappings,
): boolean {
  if (!expectedServiceOrRole) return false;

  const expectedRole = resolveExpectedLogicalRole(
    expectedServiceOrRole,
    serviceMappings,
  );

  const explicitRecordRole = resolveExplicitMappingForService(
    record.service_name,
    serviceMappings,
  );

  if (explicitRecordRole) {
    if (expectedRole) {
      return explicitRecordRole === expectedRole;
    }
    return matchesServiceName(record.service_name, expectedServiceOrRole);
  }

  if (matchesServiceName(record.service_name, expectedServiceOrRole)) {
    return true;
  }

  if (!expectedRole) {
    return false;
  }

  const resolvedRole = resolveRecordLogicalRole(record, serviceMappings);
  return resolvedRole === expectedRole;
}

export function isRefundEvent(
  record: Pick<NormalisedTransactionRecord, 'event_type' | 'status'>,
): boolean {
  const et = record.event_type.trim().toUpperCase();
  const st = record.status.trim().toUpperCase();
  return (
    et.includes('REFUND') ||
    et.includes('REVERSAL') ||
    et.includes('CHARGEBACK') ||
    et === 'LEDGER_DEBIT' ||
    st.includes('REFUND') ||
    st.includes('REVERS')
  );
}

export function classifyStatusForRole(
  status: string,
  role: LogicalServiceRole | null,
  eventType?: string,
): RoleStatusKind {
  const st = status.trim().toUpperCase();
  const effectiveRole: LogicalServiceRole = role ?? 'payment';

  if (ROLE_FAILED_STATUSES[effectiveRole].has(st)) {
    return 'FAILED';
  }
  if (ROLE_PENDING_STATUSES[effectiveRole].has(st)) {
    return 'PENDING';
  }

  const et = (eventType ?? '').trim().toUpperCase();
  if (
    st === 'REFUNDED' ||
    st === 'REVERSED' ||
    st === 'DEBITED' ||
    et.includes('REFUND') ||
    et.includes('REVERSAL')
  ) {
    if (ROLE_SUCCESS_STATUSES[effectiveRole].has(st) || st === 'REFUNDED' || st === 'REVERSED' || st === 'DEBITED') {
      return 'REFUNDED';
    }
  }

  if (ROLE_SUCCESS_STATUSES[effectiveRole].has(st)) {
    return 'SUCCESS';
  }

  return 'NEUTRAL';
}

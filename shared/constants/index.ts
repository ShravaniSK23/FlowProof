import type {
  CanonicalFieldName,
  IssueCategory,
  IssueStatus,
  ProjectEnvironment,
  ProjectPermission,
  SeverityLevel,
  SimulationOutcome,
  UserRole,
} from '../types';

export const USER_ROLES: readonly UserRole[] = [
  'PROJECT_OWNER',
  'ADMIN',
  'DEVELOPER',
  'VIEWER',
] as const;

export const ROLE_LABELS: Record<UserRole, string> = {
  PROJECT_OWNER: 'Project Owner',
  ADMIN: 'Admin',
  DEVELOPER: 'Developer',
  VIEWER: 'Viewer',
};

export const ROLE_PERMISSIONS: Record<UserRole, readonly ProjectPermission[]> = {
  PROJECT_OWNER: [
    'PROJECT_READ',
    'DATASET_UPLOAD',
    'ANALYSIS_RUN',
    'SIMULATION_RUN',
    'ISSUE_INVESTIGATE',
    'RULES_MANAGE',
    'MEMBERS_MANAGE',
    'PROJECT_MANAGE',
    'PROJECT_EXPORT',
    'PROJECT_DELETE',
  ],
  ADMIN: [
    'PROJECT_READ',
    'DATASET_UPLOAD',
    'ANALYSIS_RUN',
    'SIMULATION_RUN',
    'ISSUE_INVESTIGATE',
    'RULES_MANAGE',
    'MEMBERS_MANAGE',
    'PROJECT_MANAGE',
    'PROJECT_EXPORT',
  ],
  DEVELOPER: [
    'PROJECT_READ',
    'DATASET_UPLOAD',
    'ANALYSIS_RUN',
    'SIMULATION_RUN',
    'ISSUE_INVESTIGATE',
  ],
  VIEWER: ['PROJECT_READ'],
} as const;

export function hasProjectPermission(
  role: UserRole,
  permission: ProjectPermission,
): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export const AUTH_COOKIE_NAME = 'flowproof_token';

export const ISSUE_CATEGORIES: readonly IssueCategory[] = [
  'DUPLICATE_LEDGER_ENTRY',
  'MISSING_LEDGER_RECORD',
  'AMOUNT_MISMATCH',
  'STATUS_INCONSISTENCY',
  'MISSING_ORDER',
  'DUPLICATE_WEBHOOK',
  'UNEXPECTED_SEQUENCE',
  'DELAYED_EVENT',
  'REFUND_INCONSISTENCY',
  'CUSTOM_RULE_VIOLATION',
] as const;

export const ISSUE_CATEGORY_LABELS: Record<IssueCategory, string> = {
  DUPLICATE_LEDGER_ENTRY: 'Duplicate ledger',
  MISSING_LEDGER_RECORD: 'Missing ledger',
  AMOUNT_MISMATCH: 'Amount mismatch',
  STATUS_INCONSISTENCY: 'Status mismatch',
  MISSING_ORDER: 'Missing order',
  DUPLICATE_WEBHOOK: 'Duplicate webhook',
  UNEXPECTED_SEQUENCE: 'Event sequence',
  DELAYED_EVENT: 'Delayed event',
  REFUND_INCONSISTENCY: 'Refund mismatch',
  CUSTOM_RULE_VIOLATION: 'Custom rule',
};

export const CHART_CATEGORICAL_PALETTE = [
  '#2F5BEA',
  '#0E9F8E',
  '#E08A00',
  '#8B5CF6',
  '#D6457A',
  '#64748B',
] as const;

export const PROJECT_ENVIRONMENTS: readonly ProjectEnvironment[] = [
  'DEVELOPMENT',
  'TESTING',
  'PRODUCTION',
] as const;

export const ENVIRONMENT_LABELS: Record<ProjectEnvironment, string> = {
  DEVELOPMENT: 'Development',
  TESTING: 'Testing',
  PRODUCTION: 'Production',
};

export const SEVERITY_LEVELS: readonly SeverityLevel[] = [
  'LOW',
  'MEDIUM',
  'HIGH',
  'CRITICAL',
] as const;

export const SEVERITY_META: Record<
  SeverityLevel,
  { label: string; icon: string; token: string }
> = {
  CRITICAL: { label: 'Critical', icon: 'octagon-alert', token: 'critical' },
  HIGH: { label: 'High', icon: 'triangle-alert', token: 'high' },
  MEDIUM: { label: 'Medium', icon: 'circle-alert', token: 'medium' },
  LOW: { label: 'Low', icon: 'info', token: 'low' },
};

export const ISSUE_STATUSES: readonly IssueStatus[] = [
  'OPEN',
  'UNDER_INVESTIGATION',
  'RESOLVED',
  'REOPENED',
] as const;

export const ISSUE_STATUS_META: Record<
  IssueStatus,
  { label: string; icon: string; token: string }
> = {
  OPEN: { label: 'Open', icon: 'circle', token: 'open' },
  UNDER_INVESTIGATION: {
    label: 'Under Investigation',
    icon: 'search',
    token: 'investigating',
  },
  RESOLVED: { label: 'Resolved', icon: 'check-circle', token: 'resolved' },
  REOPENED: { label: 'Reopened', icon: 'rotate-ccw', token: 'reopened' },
};

export const SIMULATION_OUTCOMES: readonly SimulationOutcome[] = [
  'DETECTED',
  'NOT_DETECTED',
  'INCONCLUSIVE',
  'INJECTION_FAILED',
] as const;

export const SIMULATION_OUTCOME_LABELS: Record<SimulationOutcome, string> = {
  DETECTED: 'Detected',
  NOT_DETECTED: 'Not detected',
  INCONCLUSIVE: 'Inconclusive',
  INJECTION_FAILED: 'Injection failed',
};

export const CANONICAL_FIELDS: readonly CanonicalFieldName[] = [
  'transaction_id',
  'event_id',
  'service_name',
  'event_type',
  'status',
  'amount',
  'currency',
  'timestamp',
] as const;

/**
 * Confirmed MVP operational defaults (aligned with PRD.md NFR-01, §12.2, §15.2).
 */
export const MVP_DEFAULTS = {
  AUTH_MECHANISM: 'JWT_HTTPONLY_COOKIE_AND_BEARER',
  PDF_LIBRARY: 'pdfkit',
  MAX_ZIP_BYTES: 25 * 1024 * 1024,
  MAX_JSON_BYTES: 10 * 1024 * 1024,
  MAX_ARCHIVE_ENTRIES: 50,
  MAX_DECOMPRESSED_BYTES: 100 * 1024 * 1024,
  MAX_RECORDS_PER_DATASET: 50_000,
  DEFAULT_DELAY_THRESHOLD_SECONDS: 300,
  DEFAULT_ZIP_RETENTION_DAYS: 7,
  DEFAULT_RECORD_RETENTION_DAYS: 90,
} as const;

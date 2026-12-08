export type UserRole = 'PROJECT_OWNER' | 'ADMIN' | 'DEVELOPER' | 'VIEWER';

export type ProjectEnvironment = 'DEVELOPMENT' | 'TESTING' | 'PRODUCTION';

export type SeverityLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export type IssueStatus =
  | 'OPEN'
  | 'UNDER_INVESTIGATION'
  | 'RESOLVED'
  | 'REOPENED';

export type ResultState = 'PASS' | 'FAIL' | 'WARNING' | 'NEUTRAL';

export type RuleOperator =
  | 'EQUALS'
  | 'NOT_EQUALS'
  | 'GREATER_THAN'
  | 'LESS_THAN'
  | 'REQUIRED'
  | 'UNIQUE';

export type CanonicalFieldName =
  | 'transaction_id'
  | 'event_id'
  | 'service_name'
  | 'event_type'
  | 'status'
  | 'amount'
  | 'currency'
  | 'timestamp';

export interface CanonicalTransactionRecord {
  transaction_id: string;
  event_id?: string;
  service_name: string;
  event_type: string;
  status: string;
  amount?: number;
  currency?: string;
  timestamp: string;
}

export interface ApiErrorDetail {
  field?: string;
  file?: string;
  message: string;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    requestId?: string;
    details?: ApiErrorDetail[];
  };
}

export interface HealthCheckResponse {
  status: 'ok' | 'degraded';
  service: string;
  timestamp: string;
  database: 'connected' | 'disconnected';
}

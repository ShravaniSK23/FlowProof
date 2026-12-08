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

export type ProjectPermission =
  | 'PROJECT_READ'
  | 'DATASET_UPLOAD'
  | 'ANALYSIS_RUN'
  | 'SIMULATION_RUN'
  | 'ISSUE_INVESTIGATE'
  | 'RULES_MANAGE'
  | 'MEMBERS_MANAGE'
  | 'PROJECT_MANAGE'
  | 'PROJECT_EXPORT'
  | 'PROJECT_DELETE';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface AuthResponse {
  user: UserProfile;
}

export interface ProjectSummary {
  id: string;
  name: string;
  description: string | null;
  environment: ProjectEnvironment;
  workflow: string[];
  currency: string;
  zipRetentionDays: number;
  recordRetentionDays: number;
  role: UserRole;
  openIssuesCount: number;
  lastRunAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectMember {
  id: string;
  userId: string;
  projectId: string;
  role: UserRole;
  email: string;
  name: string;
  joinedAt: string;
}

export interface AuditEventItem {
  id: string;
  projectId: string;
  actorId: string | null;
  actorName: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export type DatasetStatus = 'VALIDATED' | 'FAILED' | 'NORMALISED';

export type SourceFileKind =
  | 'PROJECT_INFO'
  | 'FIELD_MAPPING'
  | 'INTEGRITY_RULES'
  | 'FAILURE_SCENARIOS'
  | 'DATASET';

export interface ValidationIssue {
  severity: 'error' | 'warning';
  code: string;
  file: string;
  row?: number;
  line?: number;
  field?: string;
  message: string;
}

export interface SourceFileSummary {
  id: string;
  filename: string;
  serviceName: string | null;
  fileKind: SourceFileKind;
  sizeBytes: number;
  recordCount: number;
  detectedFields: string[];
  validationStatus: 'VALID' | 'INVALID';
  warnings: ValidationIssue[];
}

export interface DatasetSummary {
  id: string;
  projectId: string;
  name: string;
  uploadType: 'ZIP' | 'JSON';
  status: DatasetStatus;
  originalFilename: string;
  totalSizeBytes: number;
  fileCount: number;
  recordCount: number;
  warnings: ValidationIssue[];
  createdAt: string;
  updatedAt: string;
  sourceFiles?: SourceFileSummary[];
}

export interface ServiceFieldMappingConfig {
  serviceName?: string;
  fields: Partial<Record<CanonicalFieldName, string>>;
}

export interface DatasetFieldMapping {
  global?: Partial<Record<CanonicalFieldName, string>>;
  services?: Record<string, ServiceFieldMappingConfig>;
}

export interface SuggestedFieldMapping {
  sourceField: string;
  suggestedCanonical: CanonicalFieldName | null;
  confidence: 'exact' | 'alias' | 'none';
}

export interface NormalisedTransactionRecord extends CanonicalTransactionRecord {
  id?: string;
  projectId?: string;
  datasetId?: string;
  sourceFileId?: string;
  recordIndex: number;
  rawPayload: Record<string, unknown>;
}

export interface DatasetMappingPreview {
  datasetId: string;
  files: Array<{
    sourceFileId: string;
    filename: string;
    serviceName: string;
    recordCount: number;
    detectedFields: string[];
    suggestions: SuggestedFieldMapping[];
  }>;
  mapping: DatasetFieldMapping;
  previewRecords: NormalisedTransactionRecord[];
  errors: ValidationIssue[];
}

export interface CorrelatedTransactionSummary {
  transactionId: string;
  services: string[];
  eventCount: number;
  firstTimestamp: string;
  lastTimestamp: string;
  statuses: string[];
  isCrossService: boolean;
}

export interface DatasetNormalisationResult {
  dataset: DatasetSummary;
  normalisedCount: number;
  correlation: {
    totalTransactions: number;
    crossServiceTransactions: number;
    singleServiceTransactions: number;
    uncorrelatableRecords: number;
    canCorrelate: boolean;
    servicesDetected: string[];
  };
}

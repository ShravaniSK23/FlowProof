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
  serviceMappings?: ServiceRoleMappings;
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

export type RuleConditionType =
  | 'PREDEFINED'
  | 'REQUIRED'
  | 'UNIQUE'
  | 'COMPARE'
  | 'SEQUENCE_DELAY';

export type LogicalServiceRole = 'payment' | 'order' | 'ledger' | 'webhook';

export type ServiceRoleMappings = Record<string, LogicalServiceRole>;

export type IssueCategory =
  | 'DUPLICATE_LEDGER_ENTRY'
  | 'MISSING_LEDGER_RECORD'
  | 'AMOUNT_MISMATCH'
  | 'STATUS_INCONSISTENCY'
  | 'MISSING_ORDER'
  | 'DUPLICATE_WEBHOOK'
  | 'UNEXPECTED_SEQUENCE'
  | 'DELAYED_EVENT'
  | 'REFUND_INCONSISTENCY'
  | 'CUSTOM_RULE_VIOLATION';

export type RunStatus = 'COMPLETED' | 'FAILED';

export interface IntegrityRuleConfig {
  id: string;
  projectId: string;
  ruleKey: string;
  name: string;
  description: string | null;
  category: IssueCategory;
  conditionType: RuleConditionType;
  isPredefined: boolean;
  enabled: boolean;
  severity: SeverityLevel;
  sourceService: string | null;
  targetService: string | null;
  sourceField: string | null;
  targetField: string | null;
  operator: RuleOperator | null;
  thresholdSeconds: number | null;
  expectedBehavior: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface EvidenceItem {
  id: string;
  transactionRecordId: string | null;
  serviceName: string;
  violatingFields: string[];
  recordSnapshot: Record<string, unknown>;
}

export interface DetectedIssueSummary {
  id: string;
  issueCode: string;
  projectId: string;
  analysisRunId: string;
  ruleId: string | null;
  ruleKey: string;
  transactionId: string;
  affectedServices: string[];
  category: IssueCategory;
  severity: SeverityLevel;
  status: IssueStatus;
  title: string;
  description: string;
  expectedBehavior: string;
  actualBehavior: string;
  detectedAt: string;
  resolvedAt: string | null;
  evidence?: EvidenceItem[];
}

export interface AnalysisRunSummary {
  id: string;
  projectId: string;
  datasetId: string;
  datasetName?: string;
  status: RunStatus;
  totalRecords: number;
  totalTransactions: number;
  checksPerformed: number;
  checksPassed: number;
  checksFailed: number;
  inconclusiveChecks: number;
  issuesFound: number;
  createdAt: string;
  issues?: DetectedIssueSummary[];
  verification?: {
    autoResolvedCount: number;
    reopenedCount: number;
  };
}

export interface ProjectOverviewStats {
  transactionsAnalysed: number;
  checksPerformed: number;
  checksPassed: number;
  checksFailed: number;
  openIssues: number;
  issuesBySeverity: Array<{ severity: SeverityLevel; label: string; count: number }>;
  issuesByCategory: Array<{ category: IssueCategory; label: string; count: number }>;
  recentRuns: AnalysisRunSummary[];
}

export type SimulationScenarioKey =
  | 'DUPLICATE_WEBHOOK'
  | 'DUPLICATE_TRANSACTION_REQUEST'
  | 'MISSING_EVENT'
  | 'DELAYED_EVENT'
  | 'AMOUNT_MISMATCH'
  | 'SERVICE_FAILURE'
  | 'CONCURRENT_REQUESTS'
  | 'OUT_OF_ORDER_EVENTS';

export type SimulationOutcome =
  | 'DETECTED'
  | 'NOT_DETECTED'
  | 'INCONCLUSIVE'
  | 'INJECTION_FAILED';

export interface SimulationEvidenceReference {
  transactionRecordId: string | null;
  eventId: string | null;
  serviceName: string;
  eventType: string;
  status: string;
  timestamp: string;
  violatingFields: string[];
  ruleKey: string;
  category: IssueCategory;
  simulated: boolean;
  simulationNote?: string;
}

export interface SimulationExpectedFindings {
  targetService: string;
  expectedCategories: IssueCategory[];
  expectedRuleKeys: string[];
  expectedBehavior: string;
}

export interface SimulationActualIssueComparison {
  fingerprint: string;
  ruleKey: string;
  category: IssueCategory;
  severity: SeverityLevel;
  title: string;
  actualBehavior: string;
  affectedServices: string[];
  origin: 'NEW_IN_SIMULATION' | 'PREEXISTING_IN_BASELINE';
  matchesExpected: boolean;
  evidenceReferences: SimulationEvidenceReference[];
}

export interface SimulationRuleEvaluationSummary {
  ruleKey: string;
  ruleName: string;
  baselineOutcome: 'PASS' | 'FAIL' | 'INCONCLUSIVE';
  simulatedOutcome: 'PASS' | 'FAIL' | 'INCONCLUSIVE';
}

export interface SimulationActualFindings {
  baselineIssueFingerprints: string[];
  baselineIssuesCount: number;
  simulatedIssuesCount: number;
  newlyIntroducedIssuesCount: number;
  matchingNewIssuesCount: number;
  preexistingMatchingIssuesCount: number;
  outcomeReason: string;
  ruleEvaluations: SimulationRuleEvaluationSummary[];
  issues: SimulationActualIssueComparison[];
}

export interface SimulationScenarioDefinition {
  key: SimulationScenarioKey;
  name: string;
  description: string;
  defaultTargetService: string;
  supportedTargetRoles: LogicalServiceRole[];
  expectedCategories: IssueCategory[];
  defaultExpectedBehavior: string;
  supportsDelaySeconds?: boolean;
  supportsAmount?: boolean;
}

export interface SimulatedIssueSnapshot {
  ruleKey: string;
  fingerprint?: string;
  transactionId: string;
  affectedServices: string[];
  category: IssueCategory;
  severity: SeverityLevel;
  title: string;
  description: string;
  expectedBehavior: string;
  actualBehavior: string;
  evidenceCount: number;
  origin?: 'NEW_IN_SIMULATION' | 'PREEXISTING_IN_BASELINE';
  matchesExpected?: boolean;
  evidenceReferences?: SimulationEvidenceReference[];
}

export interface SimulationRunSummary {
  id: string;
  projectId: string;
  datasetId: string;
  datasetName?: string;
  scenarioKey: SimulationScenarioKey;
  scenarioName: string;
  parameters: Record<string, unknown>;
  affectedTransactionId: string;
  expectedBehavior: string;
  observedResult: string;
  detected: boolean;
  outcome: SimulationOutcome;
  injectionSucceeded: boolean;
  mutationSummary: string;
  expectedFindings: SimulationExpectedFindings | null;
  actualFindings: SimulationActualFindings | null;
  evidenceReferences: SimulationEvidenceReference[];
  status: RunStatus;
  totalRecords: number;
  issuesFound: number;
  simulatedIssues: SimulatedIssueSnapshot[];
  createdAt: string;
}

export type TimelineEventState = 'SUCCESS' | 'ISSUE' | 'WARNING' | 'MISSING';

export interface TimelineLinkedIssue {
  id: string;
  issueCode: string;
  severity: SeverityLevel;
  status: IssueStatus;
  category: IssueCategory;
  title: string;
  description: string;
  expectedBehavior: string;
  actualBehavior: string;
}

export interface TimelineEventItem {
  id: string;
  kind: 'RECORD' | 'MISSING_PLACEHOLDER';
  timestamp: string | null;
  serviceName: string;
  eventType: string;
  status: string;
  state: TimelineEventState;
  amount?: number;
  currency?: string;
  transactionRecordId?: string;
  eventId?: string;
  rawPayload?: Record<string, unknown>;
  violatingFields: string[];
  linkedIssues: TimelineLinkedIssue[];
  placeholderReason?: string;
}

export interface TransactionTimelineResponse {
  transactionId: string;
  projectId: string;
  summary: {
    totalEvents: number;
    missingCount: number;
    issueCount: number;
    services: string[];
    primaryAmount?: number;
    primaryCurrency?: string;
    findingSummary: string;
  };
  events: TimelineEventItem[];
}

export interface ExpectedActualDiff {
  expected: string;
  actual: string;
  differingFields: string[];
}

export interface InvestigationNoteItem {
  id: string;
  issueId: string;
  projectId: string;
  authorId: string | null;
  authorName: string | null;
  authorEmail: string | null;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface IssueHistoryItem {
  id: string;
  action: string;
  actorId: string | null;
  actorName: string | null;
  timestamp: string;
  summary: string;
  metadata: Record<string, unknown> | null;
}

export interface IssueDetailResponse {
  issue: DetectedIssueSummary;
  violatedRule: IntegrityRuleConfig | null;
  diff: ExpectedActualDiff;
  timeline: TimelineEventItem[];
  notes: InvestigationNoteItem[];
  history: IssueHistoryItem[];
}

export interface PaginatedIssuesResponse {
  items: DetectedIssueSummary[];
  total: number;
  page: number;
  limit: number;
}

export interface PaginatedAuditEventsResponse {
  items: AuditEventItem[];
  total: number;
  page: number;
  limit: number;
}

export type ReportRunType = 'ANALYSIS' | 'SIMULATION';
export type ReportFormat = 'PDF' | 'CSV';

export interface ReportRunSummary {
  id: string;
  runType: ReportRunType;
  title: string;
  datasetId: string;
  datasetName: string;
  status: RunStatus;
  createdAt: string;
  totalRecords: number;
  totalTransactions: number;
  checksPerformed: number;
  checksPassed: number;
  checksFailed: number;
  issuesFound: number;
  scenarioName?: string;
  affectedTransactionId?: string;
  detected?: boolean;
  outcome?: SimulationOutcome;
  mutationSummary?: string;
}

export interface ReportIssueEntry {
  issueCode: string;
  transactionId: string;
  affectedServices: string[];
  category: IssueCategory | string;
  severity: SeverityLevel | null;
  status: IssueStatus | null;
  ruleKey: string;
  title: string;
  description: string;
  expectedBehavior: string;
  actualBehavior: string;
  evidenceCount: number;
  supportingRecordIds: string[];
  notesSummary: string[];
  detectedAt: string;
}

export interface ReportPreviewResponse {
  project: {
    id: string;
    name: string;
    description: string | null;
    environment: ProjectEnvironment;
    currency: string;
    workflow: string[];
  };
  run: ReportRunSummary;
  generatedAt: string;
  issues: ReportIssueEntry[];
  investigationHistory: AuditEventItem[];
}

export interface RetentionCleanupSummary {
  projectId: string;
  expiredZipDatasetsCount: number;
  purgedRecordDatasetsCount: number;
  deletedRecordCount: number;
  executedAt: string;
}

export interface ProjectExportPayload {
  exportedAt: string;
  project: ProjectSummary;
  rules: IntegrityRuleConfig[];
  datasets: DatasetSummary[];
  versions?: Array<{
    id: string;
    versionNumber: string;
    releaseTitle: string | null;
    releaseNotes: string | null;
    releaseTag: string | null;
    datasetId: string;
    analysisRunId: string | null;
    parentVersionId: string | null;
    createdAt: string;
  }>;
  normalisedRecords: NormalisedTransactionRecord[];
  analysisRuns: AnalysisRunSummary[];
  simulationRuns: SimulationRunSummary[];
  issues: DetectedIssueSummary[];
  investigationNotes: InvestigationNoteItem[];
  auditEvents: AuditEventItem[];
}

export type ProjectVersionStatus =
  | 'UPLOADED'
  | 'NORMALISED'
  | 'ANALYSED'
  | 'FAILED';

export interface ProjectVersionConfigSnapshot {
  environment: ProjectEnvironment;
  workflow: string[];
  serviceMappings?: ServiceRoleMappings;
  currency: string;
}

export interface ProjectVersionSummary {
  id: string;
  projectId: string;
  versionNumber: string;
  releaseTitle: string | null;
  releaseNotes: string | null;
  releaseTag: string | null;
  releaseDetails: Record<string, unknown> | null;
  datasetId: string;
  analysisRunId: string | null;
  parentVersionId: string | null;
  parentVersionNumber?: string | null;
  createdById: string | null;
  createdByName: string | null;
  configSnapshot: ProjectVersionConfigSnapshot | null;
  status: ProjectVersionStatus;
  dataset: DatasetSummary;
  latestRun: AnalysisRunSummary | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectVersionDetail extends ProjectVersionSummary {
  runs: AnalysisRunSummary[];
  issues: DetectedIssueSummary[];
}

export interface VersionComparisonIssueItem {
  logicalKey: string;
  fingerprint: string;
  issueId: string;
  issueCode: string;
  ruleId: string | null;
  ruleKey: string;
  category: IssueCategory;
  severity: SeverityLevel;
  status: IssueStatus;
  transactionId: string;
  affectedServices: string[];
  title: string;
  description: string;
  expectedBehavior: string;
  actualBehavior: string;
  evidenceCount: number;
  detectedAt: string;
}

export interface VersionIssueAttributeChange {
  field:
    | 'severity'
    | 'category'
    | 'title'
    | 'description'
    | 'expectedBehavior'
    | 'actualBehavior'
    | 'affectedServices'
    | 'evidenceCount';
  label: string;
  before: string;
  after: string;
}

export interface VersionPersistentIssueItem {
  logicalKey: string;
  base: VersionComparisonIssueItem;
  target: VersionComparisonIssueItem;
}

export interface VersionChangedIssueItem {
  logicalKey: string;
  base: VersionComparisonIssueItem;
  target: VersionComparisonIssueItem;
  changes: VersionIssueAttributeChange[];
}

export interface VersionNewlyDetectedIssueItem {
  logicalKey: string;
  issue: VersionComparisonIssueItem;
  classification: 'REGRESSION' | 'NEW_TRANSACTION' | 'NEW_OR_ENABLED_RULE';
  transactionExistedInBase: boolean;
  ruleEvaluatedInBase: boolean;
}

export interface VersionResolvedIssueItem {
  logicalKey: string;
  issue: VersionComparisonIssueItem;
  verificationReason: 'VERIFIED_PASS';
  ruleConfigChanged: boolean;
  ruleChangeSummary: string | null;
}

export type UnverifiedMissingIssueReason =
  | 'RULE_NOT_EVALUATED'
  | 'TRANSACTION_NOT_IN_TARGET'
  | 'CHECK_INCONCLUSIVE'
  | 'TARGET_RECORDS_UNAVAILABLE';

export interface VersionUnverifiedMissingIssueItem {
  logicalKey: string;
  issue: VersionComparisonIssueItem;
  reason: UnverifiedMissingIssueReason;
  explanation: string;
}

export interface VersionRuleDiffItem {
  ruleKey: string;
  name: string;
  changeType: 'ADDED' | 'REMOVED' | 'MODIFIED';
  details: string;
}

export interface VersionComparisonResponse {
  projectId: string;
  baseVersion: ProjectVersionSummary;
  targetVersion: ProjectVersionSummary;
  baseRun: AnalysisRunSummary;
  targetRun: AnalysisRunSummary;
  summary: {
    baseIssuesCount: number;
    targetIssuesCount: number;
    resolvedCount: number;
    unverifiedMissingCount: number;
    persistentCount: number;
    newlyDetectedCount: number;
    changedCount: number;
    basePassRate: number;
    targetPassRate: number;
    passRateDelta: number;
    checksPerformedDelta: number;
    transactionsDelta: number;
  };
  ruleChanges: VersionRuleDiffItem[];
  resolvedIssues: VersionResolvedIssueItem[];
  unverifiedMissingIssues: VersionUnverifiedMissingIssueItem[];
  persistentIssues: VersionPersistentIssueItem[];
  newlyDetectedIssues: VersionNewlyDetectedIssueItem[];
  changedIssues: VersionChangedIssueItem[];
  transactionDelta: {
    baseTransactionCount: number;
    targetTransactionCount: number;
    commonCount: number;
    addedCount: number;
    removedCount: number;
    addedTransactionsSample: string[];
    removedTransactionsSample: string[];
  };
}

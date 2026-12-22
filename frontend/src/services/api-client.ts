import type {
  AnalysisRunSummary,
  ApiErrorResponse,
  AuthResponse,
  CorrelatedTransactionSummary,
  DatasetFieldMapping,
  DatasetMappingPreview,
  DatasetNormalisationResult,
  DatasetSummary,
  HealthCheckResponse,
  IntegrityRuleConfig,
  InvestigationNoteItem,
  IssueCategory,
  IssueDetailResponse,
  IssueStatus,
  NormalisedTransactionRecord,
  PaginatedAuditEventsResponse,
  PaginatedIssuesResponse,
  ProjectEnvironment,
  ProjectMember,
  ProjectOverviewStats,
  ProjectSummary,
  ProjectVersionDetail,
  ProjectVersionSummary,
  ReportFormat,
  ReportPreviewResponse,
  ReportRunSummary,
  ReportRunType,
  RetentionCleanupSummary,
  RuleOperator,
  ServiceRoleMappings,
  SeverityLevel,
  SimulationRunSummary,
  SimulationScenarioDefinition,
  SimulationScenarioKey,
  TransactionTimelineResponse,
  UserRole,
  VersionComparisonResponse,
} from '@flowproof/shared';

const DEFAULT_API_URL = 'http://localhost:4000/api';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: ApiErrorResponse['error']['details'];

  constructor(
    status: number,
    code: string,
    message: string,
    details?: ApiErrorResponse['error']['details'],
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getApiBaseUrl(): string {
  return process.env.NEXT_PUBLIC_API_URL ?? DEFAULT_API_URL;
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const baseUrl = getApiBaseUrl().replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${baseUrl}${normalizedPath}`, {
    ...init,
    headers,
    credentials: 'include',
  });

  const isJson = response.headers
    .get('content-type')
    ?.includes('application/json');

  if (!response.ok) {
    if (isJson) {
      const payload = (await response.json()) as Partial<ApiErrorResponse>;
      if (payload.error) {
        throw new ApiClientError(
          response.status,
          payload.error.code,
          payload.error.message,
          payload.error.details,
        );
      }
    }
    throw new ApiClientError(
      response.status,
      'HTTP_ERROR',
      `Request failed with status ${response.status}`,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export async function downloadApiFile(
  path: string,
  fallbackFilename: string,
): Promise<void> {
  const baseUrl = getApiBaseUrl().replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  const response = await fetch(`${baseUrl}${normalizedPath}`, {
    method: 'GET',
    credentials: 'include',
  });

  if (!response.ok) {
    if (response.headers.get('content-type')?.includes('application/json')) {
      const payload = (await response.json()) as Partial<ApiErrorResponse>;
      if (payload.error) {
        throw new ApiClientError(
          response.status,
          payload.error.code,
          payload.error.message,
          payload.error.details,
        );
      }
    }
    throw new ApiClientError(
      response.status,
      'HTTP_ERROR',
      `Download failed with status ${response.status}`,
    );
  }

  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition');
  const match = disposition?.match(/filename="([^"]+)"/i);
  const filename = match?.[1] ?? fallbackFilename;

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export async function getHealth(): Promise<HealthCheckResponse> {
  return apiRequest<HealthCheckResponse>('/health', { method: 'GET' });
}

export const authApi = {
  register(input: { name: string; email: string; password: string }) {
    return apiRequest<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  login(input: { email: string; password: string }) {
    return apiRequest<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  logout() {
    return apiRequest<{ ok: boolean }>('/auth/logout', { method: 'POST' });
  },
  getMe() {
    return apiRequest<AuthResponse>('/auth/me', { method: 'GET' });
  },
};

export interface CreateProjectPayload {
  name: string;
  description?: string;
  environment: ProjectEnvironment;
  workflow?: string[];
  serviceMappings?: ServiceRoleMappings;
  currency?: string;
  zipRetentionDays?: number;
  recordRetentionDays?: number;
}

export type UpdateProjectPayload = Partial<CreateProjectPayload>;

export const projectsApi = {
  list() {
    return apiRequest<{ projects: ProjectSummary[] }>('/projects', {
      method: 'GET',
    });
  },
  create(input: CreateProjectPayload) {
    return apiRequest<{ project: ProjectSummary }>('/projects', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  get(projectId: string) {
    return apiRequest<{ project: ProjectSummary }>(`/projects/${projectId}`, {
      method: 'GET',
    });
  },
  update(projectId: string, input: UpdateProjectPayload) {
    return apiRequest<{ project: ProjectSummary }>(`/projects/${projectId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },
  remove(projectId: string) {
    return apiRequest<void>(`/projects/${projectId}`, { method: 'DELETE' });
  },
  audit(
    projectId: string,
    params?: {
      page?: number;
      limit?: number;
      action?: string;
      targetType?: string;
    },
  ) {
    const query = new URLSearchParams();
    if (params?.page) query.set('page', String(params.page));
    if (params?.limit) query.set('limit', String(params.limit));
    if (params?.action) query.set('action', params.action);
    if (params?.targetType) query.set('targetType', params.targetType);
    const qs = query.toString();
    return apiRequest<PaginatedAuditEventsResponse>(
      `/projects/${projectId}/audit${qs ? `?${qs}` : ''}`,
      { method: 'GET' },
    );
  },
  cleanupRetention(projectId: string) {
    return apiRequest<{ cleanup: RetentionCleanupSummary }>(
      `/projects/${projectId}/retention/cleanup`,
      { method: 'POST' },
    );
  },
  exportData(projectId: string) {
    return downloadApiFile(
      `/projects/${projectId}/export`,
      `flowproof-project-${projectId}.json`,
    );
  },
};

export const membersApi = {
  list(projectId: string) {
    return apiRequest<{ members: ProjectMember[] }>(
      `/projects/${projectId}/members`,
      { method: 'GET' },
    );
  },
  add(projectId: string, input: { email: string; role: UserRole }) {
    return apiRequest<{ member: ProjectMember }>(
      `/projects/${projectId}/members`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
  },
  updateRole(projectId: string, memberId: string, role: UserRole) {
    return apiRequest<{ member: ProjectMember }>(
      `/projects/${projectId}/members/${memberId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      },
    );
  },
  remove(projectId: string, memberId: string) {
    return apiRequest<void>(`/projects/${projectId}/members/${memberId}`, {
      method: 'DELETE',
    });
  },
};

export const datasetsApi = {
  list(projectId: string) {
    return apiRequest<{ datasets: DatasetSummary[] }>(
      `/projects/${projectId}/datasets`,
      { method: 'GET' },
    );
  },
  get(projectId: string, datasetId: string) {
    return apiRequest<{ dataset: DatasetSummary }>(
      `/projects/${projectId}/datasets/${datasetId}`,
      { method: 'GET' },
    );
  },
  upload(
    projectId: string,
    files: File[],
    options?: { name?: string; allowUnmappedFields?: boolean },
  ) {
    const formData = new FormData();
    files.forEach((file) => formData.append('files', file));
    if (options?.name) {
      formData.append('name', options.name);
    }
    if (options?.allowUnmappedFields) {
      formData.append('allowUnmappedFields', 'true');
    }

    return apiRequest<{ dataset: DatasetSummary }>(
      `/projects/${projectId}/datasets`,
      {
        method: 'POST',
        body: formData,
      },
    );
  },
  getMappingPreview(projectId: string, datasetId: string) {
    return apiRequest<DatasetMappingPreview>(
      `/projects/${projectId}/datasets/${datasetId}/mapping-preview`,
      { method: 'GET' },
    );
  },
  previewMapping(
    projectId: string,
    datasetId: string,
    mapping: DatasetFieldMapping,
    defaultCurrency?: string,
  ) {
    return apiRequest<DatasetMappingPreview>(
      `/projects/${projectId}/datasets/${datasetId}/mapping-preview`,
      {
        method: 'POST',
        body: JSON.stringify({ mapping, defaultCurrency }),
      },
    );
  },
  normalise(
    projectId: string,
    datasetId: string,
    mapping: DatasetFieldMapping,
    defaultCurrency?: string,
  ) {
    return apiRequest<DatasetNormalisationResult>(
      `/projects/${projectId}/datasets/${datasetId}/normalise`,
      {
        method: 'POST',
        body: JSON.stringify({ mapping, defaultCurrency }),
      },
    );
  },
  deleteUploads(projectId: string, datasetId: string) {
    return apiRequest<{ dataset: DatasetSummary }>(
      `/projects/${projectId}/datasets/${datasetId}/uploads`,
      { method: 'DELETE' },
    );
  },
  remove(projectId: string, datasetId: string) {
    return apiRequest<void>(`/projects/${projectId}/datasets/${datasetId}`, {
      method: 'DELETE',
    });
  },
};

export const transactionsApi = {
  list(
    projectId: string,
    params?: { datasetId?: string; page?: number; limit?: number },
  ) {
    const query = new URLSearchParams();
    if (params?.datasetId) query.set('datasetId', params.datasetId);
    if (params?.page) query.set('page', String(params.page));
    if (params?.limit) query.set('limit', String(params.limit));
    const qs = query.toString();
    return apiRequest<{
      items: NormalisedTransactionRecord[];
      total: number;
      page: number;
      limit: number;
    }>(`/projects/${projectId}/transactions${qs ? `?${qs}` : ''}`, {
      method: 'GET',
    });
  },
  correlated(
    projectId: string,
    params?: string | { datasetId?: string; page?: number; limit?: number },
  ) {
    const query = new URLSearchParams();
    if (typeof params === 'string') {
      if (params) query.set('datasetId', params);
    } else if (params) {
      if (params.datasetId) query.set('datasetId', params.datasetId);
      if (params.page) query.set('page', String(params.page));
      if (params.limit) query.set('limit', String(params.limit));
    }
    const qs = query.toString();
    return apiRequest<{
      items: CorrelatedTransactionSummary[];
      total: number;
      page: number;
      limit: number;
      metrics: {
        totalTransactions: number;
        crossServiceTransactions: number;
        singleServiceTransactions: number;
        servicesDetected: string[];
        canCorrelate: boolean;
      };
    }>(`/projects/${projectId}/transactions/correlated${qs ? `?${qs}` : ''}`, {
      method: 'GET',
    });
  },
  timeline(projectId: string, transactionId: string, datasetId?: string) {
    const qs = datasetId ? `?datasetId=${encodeURIComponent(datasetId)}` : '';
    return apiRequest<TransactionTimelineResponse>(
      `/projects/${projectId}/transactions/${encodeURIComponent(transactionId)}/timeline${qs}`,
      { method: 'GET' },
    );
  },
};

export const issuesApi = {
  list(
    projectId: string,
    params?: {
      severity?: SeverityLevel;
      status?: IssueStatus;
      category?: IssueCategory;
      analysisRunId?: string;
      datasetId?: string;
      transactionId?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const query = new URLSearchParams();
    if (params?.severity) query.set('severity', params.severity);
    if (params?.status) query.set('status', params.status);
    if (params?.category) query.set('category', params.category);
    if (params?.analysisRunId) query.set('analysisRunId', params.analysisRunId);
    if (params?.datasetId) query.set('datasetId', params.datasetId);
    if (params?.transactionId) query.set('transactionId', params.transactionId);
    if (params?.page) query.set('page', String(params.page));
    if (params?.limit) query.set('limit', String(params.limit));
    const qs = query.toString();
    return apiRequest<PaginatedIssuesResponse>(
      `/projects/${projectId}/issues${qs ? `?${qs}` : ''}`,
      { method: 'GET' },
    );
  },
  get(projectId: string, issueId: string) {
    return apiRequest<IssueDetailResponse>(
      `/projects/${projectId}/issues/${issueId}`,
      { method: 'GET' },
    );
  },
  updateStatus(
    projectId: string,
    issueId: string,
    input: { status: IssueStatus; comment?: string },
  ) {
    return apiRequest<{ issue: IssueDetailResponse['issue'] }>(
      `/projects/${projectId}/issues/${issueId}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      },
    );
  },
  addNote(projectId: string, issueId: string, content: string) {
    return apiRequest<{ note: InvestigationNoteItem }>(
      `/projects/${projectId}/issues/${issueId}/notes`,
      {
        method: 'POST',
        body: JSON.stringify({ content }),
      },
    );
  },
  updateNote(
    projectId: string,
    issueId: string,
    noteId: string,
    content: string,
  ) {
    return apiRequest<{ note: InvestigationNoteItem }>(
      `/projects/${projectId}/issues/${issueId}/notes/${noteId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ content }),
      },
    );
  },
  deleteNote(projectId: string, issueId: string, noteId: string) {
    return apiRequest<void>(
      `/projects/${projectId}/issues/${issueId}/notes/${noteId}`,
      { method: 'DELETE' },
    );
  },
};

export const reportsApi = {
  list(projectId: string) {
    return apiRequest<{ runs: ReportRunSummary[] }>(
      `/projects/${projectId}/reports`,
      { method: 'GET' },
    );
  },
  preview(projectId: string, runId: string, runType: ReportRunType) {
    const typeParam = runType === 'SIMULATION' ? 'simulation' : 'analysis';
    return apiRequest<ReportPreviewResponse>(
      `/projects/${projectId}/reports/${runId}?type=${typeParam}`,
      { method: 'GET' },
    );
  },
  download(
    projectId: string,
    runId: string,
    runType: ReportRunType,
    format: ReportFormat,
  ) {
    const typeParam = runType === 'SIMULATION' ? 'simulation' : 'analysis';
    const formatParam = format === 'CSV' ? 'csv' : 'pdf';
    return downloadApiFile(
      `/projects/${projectId}/reports/${runId}/download?type=${typeParam}&format=${formatParam}`,
      `flowproof-${typeParam}-${runId}.${formatParam}`,
    );
  },
};

export interface CreateRulePayload {
  name: string;
  description?: string;
  category?: IssueCategory;
  conditionType: 'REQUIRED' | 'UNIQUE' | 'COMPARE' | 'SEQUENCE_DELAY';
  enabled?: boolean;
  severity: SeverityLevel;
  sourceService: string;
  targetService?: string;
  sourceField?: string;
  targetField?: string;
  operator?: RuleOperator;
  thresholdSeconds?: number;
  expectedBehavior?: string;
}

export interface UpdateRulePayload {
  name?: string;
  description?: string | null;
  enabled?: boolean;
  severity?: SeverityLevel;
  sourceService?: string;
  targetService?: string | null;
  sourceField?: string | null;
  targetField?: string | null;
  operator?: RuleOperator;
  thresholdSeconds?: number | null;
  expectedBehavior?: string | null;
}

export const rulesApi = {
  list(projectId: string) {
    return apiRequest<{ rules: IntegrityRuleConfig[] }>(
      `/projects/${projectId}/rules`,
      { method: 'GET' },
    );
  },
  create(projectId: string, input: CreateRulePayload) {
    return apiRequest<{ rule: IntegrityRuleConfig }>(
      `/projects/${projectId}/rules`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
  },
  update(projectId: string, ruleId: string, input: UpdateRulePayload) {
    return apiRequest<{ rule: IntegrityRuleConfig }>(
      `/projects/${projectId}/rules/${ruleId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      },
    );
  },
  remove(projectId: string, ruleId: string) {
    return apiRequest<void>(`/projects/${projectId}/rules/${ruleId}`, {
      method: 'DELETE',
    });
  },
};

export const analysisApi = {
  overview(projectId: string) {
    return apiRequest<ProjectOverviewStats>(
      `/projects/${projectId}/analysis/overview`,
      { method: 'GET' },
    );
  },
  listRuns(projectId: string) {
    return apiRequest<{ runs: AnalysisRunSummary[] }>(
      `/projects/${projectId}/analysis`,
      { method: 'GET' },
    );
  },
  getRun(projectId: string, runId: string) {
    return apiRequest<{ run: AnalysisRunSummary }>(
      `/projects/${projectId}/analysis/${runId}`,
      { method: 'GET' },
    );
  },
  run(projectId: string, input: { datasetId: string; ruleIds?: string[] }) {
    return apiRequest<{ run: AnalysisRunSummary }>(
      `/projects/${projectId}/analysis`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
  },
};

export interface SimulationScenarioInput {
  scenarioKey: SimulationScenarioKey;
  targetService?: string;
  transactionId?: string;
  delaySeconds?: number;
  mutatedAmount?: number;
  expectedBehavior?: string;
}

export const simulationsApi = {
  listScenarios(projectId: string) {
    return apiRequest<{ scenarios: SimulationScenarioDefinition[] }>(
      `/projects/${projectId}/simulations/scenarios`,
      { method: 'GET' },
    );
  },
  listRuns(projectId: string) {
    return apiRequest<{ runs: SimulationRunSummary[] }>(
      `/projects/${projectId}/simulations`,
      { method: 'GET' },
    );
  },
  run(
    projectId: string,
    input: { datasetId: string; scenarios: SimulationScenarioInput[] },
  ) {
    return apiRequest<{ runs: SimulationRunSummary[] }>(
      `/projects/${projectId}/simulations`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    );
  },
};

export interface CreateProjectVersionInput {
  file: File;
  versionNumber: string;
  releaseTitle?: string;
  releaseNotes?: string;
  releaseTag?: string;
  releaseDetails?: Record<string, unknown>;
  parentVersionId?: string;
  datasetName?: string;
  allowUnmappedFields?: boolean;
}

export const versionsApi = {
  list(projectId: string) {
    return apiRequest<{ versions: ProjectVersionSummary[] }>(
      `/projects/${projectId}/versions`,
      { method: 'GET' },
    );
  },
  get(projectId: string, versionId: string) {
    return apiRequest<{ version: ProjectVersionDetail }>(
      `/projects/${projectId}/versions/${versionId}`,
      { method: 'GET' },
    );
  },
  create(projectId: string, input: CreateProjectVersionInput) {
    const formData = new FormData();
    formData.append('files', input.file);
    formData.append('versionNumber', input.versionNumber);
    if (input.releaseTitle) formData.append('releaseTitle', input.releaseTitle);
    if (input.releaseNotes) formData.append('releaseNotes', input.releaseNotes);
    if (input.releaseTag) formData.append('releaseTag', input.releaseTag);
    if (input.releaseDetails) {
      formData.append('releaseDetails', JSON.stringify(input.releaseDetails));
    }
    if (input.parentVersionId) {
      formData.append('parentVersionId', input.parentVersionId);
    }
    if (input.datasetName) formData.append('datasetName', input.datasetName);
    if (input.allowUnmappedFields) {
      formData.append('allowUnmappedFields', 'true');
    }

    return apiRequest<{ version: ProjectVersionSummary }>(
      `/projects/${projectId}/versions`,
      {
        method: 'POST',
        body: formData,
      },
    );
  },
  analyze(
    projectId: string,
    versionId: string,
    input?: { ruleIds?: string[] },
  ) {
    return apiRequest<{
      version: ProjectVersionDetail;
      run: AnalysisRunSummary;
    }>(`/projects/${projectId}/versions/${versionId}/analyze`, {
      method: 'POST',
      body: JSON.stringify(input ?? {}),
    });
  },
  compare(
    projectId: string,
    params: {
      baseVersionId: string;
      targetVersionId: string;
      baseRunId?: string;
      targetRunId?: string;
    },
  ) {
    const query = new URLSearchParams({
      baseVersionId: params.baseVersionId,
      targetVersionId: params.targetVersionId,
    });
    if (params.baseRunId) query.set('baseRunId', params.baseRunId);
    if (params.targetRunId) query.set('targetRunId', params.targetRunId);
    return apiRequest<VersionComparisonResponse>(
      `/projects/${projectId}/versions/compare?${query.toString()}`,
      { method: 'GET' },
    );
  },
};

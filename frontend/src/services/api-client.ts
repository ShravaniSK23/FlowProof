import type {
  ApiErrorResponse,
  AuthResponse,
  DatasetSummary,
  HealthCheckResponse,
  ProjectEnvironment,
  ProjectMember,
  ProjectSummary,
  UserRole,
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
};

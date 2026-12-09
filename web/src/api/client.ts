import type {
  McpLogRecord,
  PlatformStructure,
  PlatformType,
  ProjectSummary,
  SvgTrashRecord,
  SvgVersionDetail,
  SvgVersionRecord,
  SystemInfo
} from '../types';

export const TOKEN_STORAGE_KEY = 'svg_studio_access_token';

let unauthorizedHandler: (() => void) | null = null;
let runtimeTokenGetter: (() => string) | null = null;

export function setUnauthorizedHandler(fn: () => void) {
  unauthorizedHandler = fn;
}

export function setTokenGetter(fn: () => string) {
  runtimeTokenGetter = fn;
}

export function getStoredToken(): string {
  return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const token = runtimeTokenGetter ? runtimeTokenGetter() : getStoredToken();
  const headers: Record<string, string> = {
    ...(options?.body ? { 'Content-Type': 'application/json' } : {}),
    ...((options?.headers as Record<string, string>) || {})
  };
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, {
    ...options,
    headers
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && url !== '/api/auth/verify' && unauthorizedHandler) {
    unauthorizedHandler();
  }
  if (!res.ok || data.ok === false) {
    const err = new Error(data.error || `请求失败 (${res.status})`) as Error & {
      status?: number;
      line?: number;
      col?: number;
    };
    err.status = res.status;
    err.line = data.line;
    err.col = data.col;
    throw err;
  }
  return data as T;
}

export const api = {
  // 鉴权与系统配置
  getAuthStatus: () =>
    request<{ ok: true; authRequired: boolean; authenticated: boolean }>('/api/auth/status'),
  verifyToken: (token: string) =>
    request<{ ok: true; authRequired: boolean; authenticated: boolean }>('/api/auth/verify', {
      method: 'POST',
      body: JSON.stringify({ token })
    }),
  getSystemInfo: () => request<{ ok: true } & SystemInfo>('/api/system/info'),
  updateSystemToken: (body: { token?: string; resetToEnv?: boolean }) =>
    request<{ ok: true } & SystemInfo>('/api/system/token', {
      method: 'PUT',
      body: JSON.stringify(body)
    }),

  // 项目管理
  listProjects: () => request<{ ok: true; projects: ProjectSummary[] }>('/api/projects'),
  createProject: (body: {
    id?: string;
    name: string;
    description?: string;
    pc_viewport?: string;
    mobile_viewport?: string;
  }) => request<{ ok: true; project: ProjectSummary }>('/api/projects', { method: 'POST', body: JSON.stringify(body) }),
  getProject: (id: string) => request<{ ok: true; project: ProjectSummary }>(`/api/projects/${encodeURIComponent(id)}`),
  updateProject: (
    id: string,
    body: { name?: string; description?: string; pc_viewport?: string; mobile_viewport?: string }
  ) =>
    request<{ ok: true; project: ProjectSummary }>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(body)
    }),
  deleteProject: (id: string) =>
    request<{ ok: true; deleted: boolean; projectId: string }>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    }),

  // SVG 结构与内容
  getStructure: (projectId: string, platform: PlatformType) =>
    request<{ ok: true; structure: PlatformStructure }>(
      `/api/projects/${encodeURIComponent(projectId)}/structure?platform=${platform}`
    ),
  saveSvg: (
    projectId: string,
    body: { platform: PlatformType; path: string; svgContent: string; commitMessage?: string }
  ) =>
    request<{ ok: true; version: number; versionId: number; filePath: string }>(
      `/api/projects/${encodeURIComponent(projectId)}/svg`,
      { method: 'PUT', body: JSON.stringify(body) }
    ),
  softDeleteSvg: (projectId: string, platform: PlatformType, path: string) =>
    request<{ ok: true; trashedCount: number }>(
      `/api/projects/${encodeURIComponent(projectId)}/svg?platform=${platform}&path=${encodeURIComponent(path)}`,
      { method: 'DELETE' }
    ),

  // 历史版本与回滚
  getSvgHistory: (projectId: string, platform: PlatformType, path: string) =>
    request<{ ok: true; versions: SvgVersionRecord[] }>(
      `/api/projects/${encodeURIComponent(projectId)}/svg/history?platform=${platform}&path=${encodeURIComponent(path)}`
    ),
  getHistoryVersion: (projectId: string, versionId: number) =>
    request<{ ok: true; version: SvgVersionDetail }>(
      `/api/projects/${encodeURIComponent(projectId)}/svg/history/${versionId}`
    ),
  rollbackSvg: (projectId: string, body: { platform: PlatformType; path: string; versionId: number }) =>
    request<{ ok: true; version: number; versionId: number }>(
      `/api/projects/${encodeURIComponent(projectId)}/svg/rollback`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  // 回收站
  listTrash: (projectId: string) =>
    request<{ ok: true; items: SvgTrashRecord[] }>(`/api/projects/${encodeURIComponent(projectId)}/trash`),
  restoreTrash: (projectId: string, trashId: string) =>
    request<{ ok: true; filePath: string; version: number }>(
      `/api/projects/${encodeURIComponent(projectId)}/trash/${encodeURIComponent(trashId)}/restore`,
      { method: 'POST' }
    ),

  // MCP 日志
  listMcpLogs: (params: Record<string, string | number | undefined>) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== '') sp.set(k, String(v));
    }
    return request<{
      ok: true;
      items: McpLogRecord[];
      total: number;
      page: number;
      pageSize: number;
    }>(`/api/mcp-logs?${sp.toString()}`);
  },
  getMcpLog: (id: number) => request<{ ok: true; log: McpLogRecord }>(`/api/mcp-logs/${id}`),
  clearMcpLogs: () => request<{ ok: true; deleted: number }>('/api/mcp-logs', { method: 'DELETE' })
};

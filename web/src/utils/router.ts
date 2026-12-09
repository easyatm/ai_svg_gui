import type { AppPageMode, PlatformType, WorkspaceViewMode } from '../types';

export interface ParsedRoute {
  pageMode: AppPageMode;
  projectId: string | null;
  platform: PlatformType;
  viewMode: WorkspaceViewMode;
  filePath: string | null;
  editorOpen: boolean;
  logId: number | null;
}

const VALID_PLATFORMS = new Set<PlatformType>(['pc', 'mobile']);
const VALID_VIEWS = new Set<WorkspaceViewMode>(['tree', 'topology', 'gallery']);

/**
 * 解析当前浏览器地址栏路径与查询参数
 */
export function parseLocationRoute(
  pathname = window.location.pathname,
  search = window.location.search
): ParsedRoute {
  const cleanPath = pathname.replace(/\/+$/, '') || '/';
  const sp = new URLSearchParams(search);

  if (cleanPath === '/mcp-logs') {
    const rawLog = sp.get('log');
    const logId = rawLog && !Number.isNaN(Number(rawLog)) ? Number(rawLog) : null;
    return {
      pageMode: 'mcp-logs',
      projectId: null,
      platform: 'pc',
      viewMode: 'tree',
      filePath: null,
      editorOpen: false,
      logId
    };
  }

  const projMatch = /^\/projects\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?$/.exec(cleanPath);
  if (projMatch) {
    const projectId = decodeURIComponent(projMatch[1]);
    const rawPlat = projMatch[2] as PlatformType | undefined;
    const rawView = projMatch[3] as WorkspaceViewMode | undefined;
    const platform: PlatformType = rawPlat && VALID_PLATFORMS.has(rawPlat) ? rawPlat : 'pc';
    const viewMode: WorkspaceViewMode = rawView && VALID_VIEWS.has(rawView) ? rawView : 'tree';
    const filePath = sp.get('file') || null;
    const editorOpen = sp.get('editor') === '1';
    return {
      pageMode: 'workspace',
      projectId,
      platform,
      viewMode,
      filePath,
      editorOpen,
      logId: null
    };
  }

  return {
    pageMode: 'dashboard',
    projectId: null,
    platform: 'pc',
    viewMode: 'tree',
    filePath: null,
    editorOpen: false,
    logId: null
  };
}

/**
 * 根据应用当前状态生成对应的浏览器 URL
 */
export function buildRouteUrl(state: {
  pageMode: AppPageMode;
  projectId: string | null;
  platform: PlatformType;
  viewMode: WorkspaceViewMode;
  filePath: string | null;
  editorOpen: boolean;
  logId?: number | null;
}): string {
  if (state.pageMode === 'mcp-logs') {
    return state.logId ? `/mcp-logs?log=${state.logId}` : '/mcp-logs';
  }

  if (state.pageMode === 'workspace' && state.projectId) {
    const base = `/projects/${encodeURIComponent(state.projectId)}/${state.platform}/${state.viewMode}`;
    const sp = new URLSearchParams();
    if (state.filePath) {
      sp.set('file', state.filePath);
    }
    if (state.editorOpen && state.filePath) {
      sp.set('editor', '1');
    }
    const qs = sp.toString();
    return qs ? `${base}?${qs}` : base;
  }

  return '/';
}

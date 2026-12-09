export type PlatformType = 'pc' | 'mobile';
export type WorkspaceViewMode = 'tree' | 'topology' | 'gallery';
export type AppPageMode = 'dashboard' | 'workspace' | 'mcp-logs';

export interface ProjectSummary {
  id: string;
  name: string;
  description: string;
  pc_viewport: string;
  mobile_viewport: string;
  created_at: number;
  updated_at: number;
  pc_count: number;
  mobile_count: number;
  orphan_count: number;
  latest_version: number;
  last_activity: string;
  preview_svg: string | null;
}

export interface ParsedLinkRef {
  rawHref: string;
  resolvedPath: string | null;
  label: string;
  kind: 'href' | 'back';
  broken: boolean;
  brokenReason?: string;
}

export interface SvgDimensions {
  viewBox: string;
  width: number;
  height: number;
}

export interface StructureNode {
  path: string;
  name: string;
  folder: string;
  size: number;
  dimensions: SvgDimensions;
  version: number;
  author: string;
  updatedAt: number;
  outLinks: ParsedLinkRef[];
  inLinks: Array<{ source: string; label: string }>;
  inDegree: number;
  outDegree: number;
  isOrphan: boolean;
  brokenLinksCount: number;
  hasBackAction: boolean;
  hasScript: boolean;
  svgContent: string;
}

export interface StructureEdge {
  id: string;
  source: string;
  target: string;
  label: string;
  kind: 'href' | 'back';
  broken: boolean;
  brokenReason?: string;
}

export interface DirectoryTreeItem {
  type: 'folder' | 'file';
  name: string;
  path: string;
  children?: DirectoryTreeItem[];
  node?: StructureNode;
}

export interface PlatformStructure {
  platform: PlatformType;
  totalCount: number;
  connectedCount: number;
  orphanCount: number;
  brokenLinksCount: number;
  nodes: StructureNode[];
  edges: StructureEdge[];
  orphanNodes: StructureNode[];
  tree: DirectoryTreeItem[];
}

export interface SvgVersionRecord {
  id: number;
  project_id: string;
  platform: PlatformType;
  file_path: string;
  version: number;
  snapshot_path: string;
  author: 'ai_mcp' | 'user_web';
  commit_message: string;
  created_at: number;
}

export interface SvgVersionDetail extends SvgVersionRecord {
  svgContent: string;
}

export interface SvgTrashRecord {
  id: string;
  project_id: string;
  platform: PlatformType;
  original_path: string;
  trash_file_path: string;
  deleted_by: 'ai_mcp' | 'user_web';
  deleted_at: number;
  size: number;
}

export interface McpLogRecord {
  id: number;
  request_id: string;
  tool_name: string;
  project_id: string | null;
  version_id: number | null;
  arguments_json: string;
  response_json: string;
  status: 'success' | 'error';
  error_message: string | null;
  duration_ms: number;
  source_ip: string;
  auth_mode: string;
  created_at: number;
}

export interface SystemInfo {
  port: number;
  dataDir: string;
  authEnabled: boolean;
  tokenSource: 'web' | 'env' | 'none';
  envTokenConfigured: boolean;
  webOverrideActive: boolean;
  publicTokenEnabled: boolean;
  publicTokenMasked: string;
  lanEndpoint: string;
  publicEndpointTemplate: string;
}

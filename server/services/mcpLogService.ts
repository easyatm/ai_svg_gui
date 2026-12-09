import { getDb } from '../db.js';
import { wsHub } from './wsHub.js';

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

export interface CreateMcpLogInput {
  request_id: string;
  tool_name: string;
  project_id?: string | null;
  version_id?: number | null;
  arguments_json: string;
  response_json: string;
  status: 'success' | 'error';
  error_message?: string | null;
  duration_ms: number;
  source_ip?: string;
  auth_mode?: string;
}

export interface QueryMcpLogsParams {
  project_id?: string;
  tool_name?: string;
  status?: string;
  auth_mode?: string;
  q?: string;
  from?: number;
  to?: number;
  page?: number;
  pageSize?: number;
}

/**
 * 写入一条 MCP 调用审计日志并实时通过 WebSocket 广播
 */
export function recordMcpLog(input: CreateMcpLogInput): McpLogRecord {
  const db = getDb();
  const createdAt = Date.now();
  const stmt = db.prepare(`
    INSERT INTO mcp_logs (
      request_id, tool_name, project_id, version_id,
      arguments_json, response_json, status, error_message,
      duration_ms, source_ip, auth_mode, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const info = stmt.run(
    input.request_id,
    input.tool_name,
    input.project_id ?? null,
    input.version_id ?? null,
    input.arguments_json,
    input.response_json,
    input.status,
    input.error_message ?? null,
    Math.max(0, Math.round(input.duration_ms)),
    input.source_ip ?? '',
    input.auth_mode ?? 'lan',
    createdAt
  );

  const insertedId = Number(info.lastInsertRowid);
  const record = getMcpLogById(insertedId)!;
  wsHub.broadcast('MCP_LOG_NEW', record);
  return record;
}

/**
 * 分页多维度筛选查询 MCP 日志
 */
export function queryMcpLogs(params: QueryMcpLogsParams): {
  items: McpLogRecord[];
  total: number;
  page: number;
  pageSize: number;
} {
  const db = getDb();
  const page = Math.max(1, Number(params.page || 1));
  const pageSize = Math.min(100, Math.max(1, Number(params.pageSize || 20)));
  const offset = (page - 1) * pageSize;

  const conditions: string[] = [];
  const bindings: Array<string | number> = [];

  if (params.project_id) {
    conditions.push('project_id = ?');
    bindings.push(params.project_id);
  }
  if (params.tool_name) {
    conditions.push('tool_name = ?');
    bindings.push(params.tool_name);
  }
  if (params.status === 'success' || params.status === 'error') {
    conditions.push('status = ?');
    bindings.push(params.status);
  }
  if (params.auth_mode) {
    conditions.push('auth_mode = ?');
    bindings.push(params.auth_mode);
  }
  if (params.from && !Number.isNaN(Number(params.from))) {
    conditions.push('created_at >= ?');
    bindings.push(Number(params.from));
  }
  if (params.to && !Number.isNaN(Number(params.to))) {
    conditions.push('created_at <= ?');
    bindings.push(Number(params.to));
  }
  if (params.q && params.q.trim()) {
    const kw = `%${params.q.trim()}%`;
    conditions.push('(request_id LIKE ? OR tool_name LIKE ? OR arguments_json LIKE ? OR error_message LIKE ?)');
    bindings.push(kw, kw, kw, kw);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const countRow = db
    .prepare(`SELECT COUNT(*) AS cnt FROM mcp_logs ${whereSql}`)
    .get(...bindings) as { cnt: number };

  const items = db
    .prepare(`SELECT * FROM mcp_logs ${whereSql} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`)
    .all(...bindings, pageSize, offset) as unknown as McpLogRecord[];

  return {
    items,
    total: Number(countRow?.cnt ?? 0),
    page,
    pageSize
  };
}

/**
 * 获取单条 MCP 日志详情
 */
export function getMcpLogById(id: number): McpLogRecord | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM mcp_logs WHERE id = ?').get(id) as McpLogRecord | undefined;
  return row ?? null;
}

/**
 * 清空全部 MCP 调用日志
 */
export function clearMcpLogs(): number {
  const db = getDb();
  const info = db.prepare('DELETE FROM mcp_logs').run();
  return Number(info.changes ?? 0);
}

import type { FastifyInstance } from 'fastify';
import { config } from '../config.js';
import {
  clearWebAccessTokenOverride,
  extractTokenFromFastifyRequest,
  getEffectiveTokenConfig,
  isAuthEnabled,
  maskToken,
  setWebAccessToken,
  verifyAccessToken
} from '../services/authService.js';
import { clearMcpLogs, getMcpLogById, queryMcpLogs } from '../services/mcpLogService.js';

function buildSystemInfoPayload(host: string, proto: string) {
  const tokenCfg = getEffectiveTokenConfig();
  const authEnabled = Boolean(tokenCfg.token);
  const masked = maskToken(tokenCfg.token);
  return {
    ok: true,
    port: config.port,
    dataDir: config.dataDir,
    authEnabled,
    tokenSource: tokenCfg.source,
    envTokenConfigured: tokenCfg.envTokenConfigured,
    webOverrideActive: tokenCfg.webOverrideActive,
    publicTokenEnabled: authEnabled,
    publicTokenMasked: masked,
    lanEndpoint: `${proto}://${host}/mcp/gui`,
    publicEndpointTemplate: authEnabled ? `${proto}://${host}/mcp/gui/${masked}` : ''
  };
}

export async function registerMcpLogRoutes(app: FastifyInstance): Promise<void> {
  // 公开接口：检查服务端是否开启了 Token 鉴权，以及当前请求携带的 Token 是否有效
  app.get('/api/auth/status', async (req) => {
    const authRequired = isAuthEnabled();
    if (!authRequired) {
      return { ok: true, authRequired: false, authenticated: true };
    }
    const token = extractTokenFromFastifyRequest(req);
    return {
      ok: true,
      authRequired: true,
      authenticated: verifyAccessToken(token)
    };
  });

  // 公开接口：校验用户输入的访问 Token
  app.post<{ Body: { token?: string } }>('/api/auth/verify', async (req, reply) => {
    if (!isAuthEnabled()) {
      return { ok: true, authRequired: false, authenticated: true };
    }
    const candidate = req.body?.token || extractTokenFromFastifyRequest(req);
    if (!verifyAccessToken(candidate)) {
      return reply.code(401).send({ ok: false, error: '访问 Token 不正确，请重新输入' });
    }
    return { ok: true, authRequired: true, authenticated: true };
  });

  // 在线配置或重置访问 Token（需先通过当前鉴权）
  app.put<{ Body: { token?: string; resetToEnv?: boolean } }>('/api/system/token', async (req) => {
    if (req.body?.resetToEnv) {
      clearWebAccessTokenOverride();
    } else {
      setWebAccessToken(req.body?.token ?? '');
    }
    const host = req.headers.host || `localhost:${config.port}`;
    const proto = (req.headers['x-forwarded-proto'] as string) || 'http';
    return buildSystemInfoPayload(host, proto);
  });

  app.get<{
    Querystring: {
      project_id?: string;
      tool_name?: string;
      status?: string;
      auth_mode?: string;
      q?: string;
      from?: string;
      to?: string;
      page?: string;
      pageSize?: string;
    };
  }>('/api/mcp-logs', async (req) => {
    const res = queryMcpLogs({
      project_id: req.query.project_id,
      tool_name: req.query.tool_name,
      status: req.query.status,
      auth_mode: req.query.auth_mode,
      q: req.query.q,
      from: req.query.from ? Number(req.query.from) : undefined,
      to: req.query.to ? Number(req.query.to) : undefined,
      page: req.query.page ? Number(req.query.page) : 1,
      pageSize: req.query.pageSize ? Number(req.query.pageSize) : 20
    });
    return { ok: true, ...res };
  });

  app.get<{ Params: { id: string } }>('/api/mcp-logs/:id', async (req, reply) => {
    const id = Number(req.params.id);
    if (Number.isNaN(id)) {
      return reply.code(400).send({ ok: false, error: '无效的日志 ID' });
    }
    const log = getMcpLogById(id);
    if (!log) {
      return reply.code(404).send({ ok: false, error: '日志记录不存在' });
    }
    return { ok: true, log };
  });

  app.delete('/api/mcp-logs', async () => {
    const deleted = clearMcpLogs();
    return { ok: true, deleted };
  });

  app.get('/api/system/info', async (req) => {
    const host = req.headers.host || `localhost:${config.port}`;
    const proto = (req.headers['x-forwarded-proto'] as string) || 'http';
    return buildSystemInfoPayload(host, proto);
  });
}
